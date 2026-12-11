import * as SQLite from 'expo-sqlite';
import type {
  AttendanceRecord,
  AttendanceStatus,
  BackupFile,
  BackupRow,
  BackupTable,
  Batch,
  CsvStudentRow,
  DashboardStats,
  DayOfWeek,
  FeeRecord,
  FeeRecordView,
  FeeStatus,
  ImportResult,
  ReceiptData,
  Settings,
  Student,
  StudentWithBatch,
  TimetableSlot,
  TimetableSlotView,
} from '../types';

/* ----------------------------- date helpers ----------------------------- */

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayStr(): string {
  return toDateStr(new Date());
}

export function currentMonthYear(): string {
  return todayStr().slice(0, 7);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeStatus(total: number, paid: number): FeeStatus {
  if (paid <= 0) return 'PENDING';
  if (paid >= total) return 'PAID';
  return 'PARTIAL';
}

/* ------------------------------- connection ------------------------------ */

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync('marks_academy.db');
  }
  return dbPromise;
}

export const DEFAULT_SETTINGS: Settings = {
  id: 1,
  centre_name: 'Marks Educational Academy',
  tagline: 'Excellence in Every Subject',
  phone: '',
  address: '',
  logo_uri: null,
  upi_id: 'marksacademy@okicici',
  upi_payee_name: 'Marks Educational Academy',
  static_qr_uri: null,
};

const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  centre_name TEXT NOT NULL DEFAULT 'Marks Educational Academy',
  tagline TEXT NOT NULL DEFAULT 'Excellence in Every Subject',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  logo_uri TEXT,
  upi_id TEXT NOT NULL DEFAULT '',
  upi_payee_name TEXT NOT NULL DEFAULT 'Marks Educational Academy',
  static_qr_uri TEXT
);
CREATE TABLE IF NOT EXISTS batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  tutor_name TEXT NOT NULL DEFAULT '',
  monthly_fee REAL NOT NULL DEFAULT 0,
  registration_fee REAL NOT NULL DEFAULT 500
);
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  parent_name TEXT NOT NULL DEFAULT '',
  parent_phone TEXT NOT NULL DEFAULT '',
  batch_id INTEGER,
  monthly_fee REAL NOT NULL DEFAULT 0,
  registration_fee_paid INTEGER NOT NULL DEFAULT 0,
  joined_date TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  batch_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PRESENT','ABSENT')),
  UNIQUE (student_id, date)
);
CREATE TABLE IF NOT EXISTS timetable (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL,
  day_of_week TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  tutor_name TEXT NOT NULL DEFAULT '',
  room TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS fee_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  month_year TEXT NOT NULL,
  fee_type TEXT NOT NULL CHECK (fee_type IN ('MONTHLY','REGISTRATION')),
  total_amount REAL NOT NULL,
  amount_paid REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PARTIAL','PAID')),
  UNIQUE (student_id, month_year, fee_type)
);
CREATE TABLE IF NOT EXISTS fee_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fee_record_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  paid_on TEXT NOT NULL,
  receipt_no TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_attendance_batch_date ON attendance (batch_id, date);
CREATE INDEX IF NOT EXISTS idx_fee_month ON fee_records (month_year);
CREATE INDEX IF NOT EXISTS idx_timetable_day ON timetable (day_of_week);
CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  batch_id INTEGER NOT NULL,
  subject TEXT NOT NULL,
  exam_date TEXT NOT NULL,
  max_marks REAL NOT NULL,
  pass_marks REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS exam_marks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  marks_obtained REAL NOT NULL,
  UNIQUE (exam_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_exams_batch ON exams (batch_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_exam ON exam_marks (exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_student ON exam_marks (student_id);
`;

export async function initDatabase(): Promise<void> {
  const db = await getDb();
  await db.execAsync(SCHEMA);
  const row = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM settings');
  if (!row || row.c === 0) {
    await seedDatabase(db);
  }
  await generateMonthlyFees();
}

/* --------------------------------- seeding -------------------------------- */

async function seedDatabase(db: SQLite.SQLiteDatabase): Promise<void> {
  const s = DEFAULT_SETTINGS;
  const batches: Array<[string, string, string, number, number]> = [
    ['Class 10 Maths & Science', 'Maths & Science', 'Mr. Karthik R', 1500, 500],
    ['Class 9 English & Social', 'English & Social Science', 'Ms. Priya S', 1200, 500],
    ['Class 12 Physics', 'Physics', 'Dr. Suresh Kumar', 2000, 500],
    ['Class 8 All Subjects', 'All Subjects', 'Ms. Lakshmi N', 1000, 500],
  ];
  const students: Array<[string, string, string, number, number, number, string]> = [
    ['Aarav Krishnan', 'Krishnan M', '9876500001', 1, 1500, 1, '2026-06-03'],
    ['Diya Raghavan', 'Raghavan S', '9876500002', 1, 1500, 1, '2026-06-03'],
    ['Harini Sundaram', 'Sundaram K', '9876500003', 1, 1500, 1, '2026-06-10'],
    ['Mohamed Faiz', 'Abdul Rahman', '9876500004', 1, 1500, 1, '2026-07-01'],
    ['Keerthana M', 'Murugan P', '9876500005', 2, 1200, 1, '2026-06-15'],
    ['Sanjay Venkat', 'Venkatesh R', '9876500006', 2, 1200, 1, '2026-06-15'],
    ['Nithya Priya', 'Selvam T', '9876500007', 2, 1200, 1, '2026-07-12'],
    ['Arjun Balaji', 'Balaji N', '9876500008', 3, 2000, 1, '2026-05-20'],
    ['Fathima Zahra', 'Imran Khan', '9876500009', 3, 2000, 1, '2026-05-20'],
    ['Vishal Anand', 'Anand G', '9876500010', 3, 2000, 0, '2026-11-25'],
    ['Meenakshi Iyer', 'Subramanian V', '9876500011', 4, 1000, 1, '2026-08-05'],
    ['Rohan Nair', 'Gopalan Nair', '9876500012', 4, 1000, 0, '2026-11-28'],
  ];
  const slots: Array<[number, DayOfWeek, string, string, string, string]> = [
    [1, 'Mon', '17:00', '18:30', 'Mr. Karthik R', 'Room 1'],
    [1, 'Wed', '17:00', '18:30', 'Mr. Karthik R', 'Room 1'],
    [1, 'Fri', '17:00', '18:30', 'Mr. Karthik R', 'Room 1'],
    [2, 'Tue', '17:00', '18:00', 'Ms. Priya S', 'Room 2'],
    [2, 'Thu', '17:00', '18:00', 'Ms. Priya S', 'Room 2'],
    [3, 'Mon', '18:45', '20:15', 'Dr. Suresh Kumar', 'Room 1'],
    [3, 'Wed', '18:45', '20:15', 'Dr. Suresh Kumar', 'Room 1'],
    [4, 'Sat', '10:00', '12:00', 'Ms. Lakshmi N', 'Room 2'],
  ];

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO settings (id, centre_name, tagline, phone, address, logo_uri, upi_id, upi_payee_name, static_qr_uri) VALUES (1,?,?,?,?,?,?,?,?)',
      [s.centre_name, s.tagline, '9876543210', '12, Anna Nagar Main Road, Chennai - 600040', null, s.upi_id, s.upi_payee_name, null]
    );
    for (const b of batches) {
      await db.runAsync(
        'INSERT INTO batches (name, subject, tutor_name, monthly_fee, registration_fee) VALUES (?,?,?,?,?)',
        b
      );
    }
    for (const st of students) {
      await db.runAsync(
        'INSERT INTO students (name, parent_name, parent_phone, batch_id, monthly_fee, registration_fee_paid, joined_date, active) VALUES (?,?,?,?,?,?,?,1)',
        st
      );
    }
    for (const sl of slots) {
      await db.runAsync(
        'INSERT INTO timetable (batch_id, day_of_week, start_time, end_time, tutor_name, room) VALUES (?,?,?,?,?,?)',
        sl
      );
    }
  });

  await generateMonthlyFees();

  const recs = await db.getAllAsync<FeeRecord>(
    "SELECT * FROM fee_records WHERE fee_type = 'MONTHLY' ORDER BY id LIMIT 6"
  );
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (i < 4) await recordPayment(r.id, r.total_amount);
    else await recordPayment(r.id, 500);
  }
}

/* ------------------------------ fee generation ---------------------------- */

export async function generateMonthlyFees(): Promise<void> {
  const db = await getDb();
  const my = currentMonthYear();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT OR IGNORE INTO fee_records (student_id, month_year, fee_type, total_amount, amount_paid, status)
       SELECT s.id, ?, 'MONTHLY', s.monthly_fee, 0, 'PENDING'
       FROM students s WHERE s.active = 1 AND s.monthly_fee > 0`,
      [my]
    );
    await db.runAsync(
      `INSERT OR IGNORE INTO fee_records (student_id, month_year, fee_type, total_amount, amount_paid, status)
       SELECT s.id, ?, 'REGISTRATION', COALESCE(b.registration_fee, 500), 0, 'PENDING'
       FROM students s LEFT JOIN batches b ON b.id = s.batch_id
       WHERE s.active = 1 AND s.registration_fee_paid = 0 AND COALESCE(b.registration_fee, 500) > 0
         AND NOT EXISTS (SELECT 1 FROM fee_records r WHERE r.student_id = s.id AND r.fee_type = 'REGISTRATION')`,
      [my]
    );
  });
}

/* --------------------------------- settings ------------------------------- */

export async function getSettings(): Promise<Settings> {
  const db = await getDb();
  const row = await db.getFirstAsync<Settings>('SELECT * FROM settings WHERE id = 1');
  return row ?? DEFAULT_SETTINGS;
}

export async function saveSettings(s: Settings): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO settings (id, centre_name, tagline, phone, address, logo_uri, upi_id, upi_payee_name, static_qr_uri)
     VALUES (1,?,?,?,?,?,?,?,?)`,
    [s.centre_name, s.tagline, s.phone, s.address, s.logo_uri, s.upi_id, s.upi_payee_name, s.static_qr_uri]
  );
}

/* ---------------------------------- batches ------------------------------- */

export async function getBatches(): Promise<Batch[]> {
  const db = await getDb();
  return db.getAllAsync<Batch>('SELECT * FROM batches ORDER BY name COLLATE NOCASE');
}

export type BatchInput = Omit<Batch, 'id'> & { id?: number };

export async function saveBatch(b: BatchInput): Promise<void> {
  const db = await getDb();

  const duplicate = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM batches
     WHERE LOWER(TRIM(name)) = LOWER(?)
     AND id != ?
     LIMIT 1`,
    [b.name.trim(), b.id ?? -1]
  );

  if (duplicate) {
    throw new Error('A batch with this name already exists.');
  }

  if (b.id === undefined) {
    await db.runAsync(
      'INSERT INTO batches (name, subject, tutor_name, monthly_fee, registration_fee) VALUES (?,?,?,?,?)',
      [b.name.trim(), b.subject, b.tutor_name, b.monthly_fee, b.registration_fee]
    );
  } else {
    await db.runAsync(
      'UPDATE batches SET name=?, subject=?, tutor_name=?, monthly_fee=?, registration_fee=? WHERE id=?',
      [b.name.trim(), b.subject, b.tutor_name, b.monthly_fee, b.registration_fee, b.id]
    );
  }
}
/* --------------------------------- students ------------------------------- */

export async function getStudents(): Promise<StudentWithBatch[]> {
  const db = await getDb();
  return db.getAllAsync<StudentWithBatch>(
    `SELECT s.*, b.name AS batch_name FROM students s
     LEFT JOIN batches b ON b.id = s.batch_id
     ORDER BY s.active DESC, s.name COLLATE NOCASE`
  );
}

export async function getActiveStudentsByBatch(batchId: number): Promise<StudentWithBatch[]> {
  const db = await getDb();
  return db.getAllAsync<StudentWithBatch>(
    `SELECT s.*, b.name AS batch_name FROM students s
     LEFT JOIN batches b ON b.id = s.batch_id
     WHERE s.batch_id = ? AND s.active = 1 ORDER BY s.name COLLATE NOCASE`,
    [batchId]
  );
}

export type StudentInput = Omit<Student, 'id'> & { id?: number };

export async function saveStudent(input: StudentInput): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    let studentId: number;
    if (input.id === undefined) {
      const res = await db.runAsync(
        `INSERT INTO students (name, parent_name, parent_phone, batch_id, monthly_fee, registration_fee_paid, joined_date, active)
         VALUES (?,?,?,?,?,?,?,?)`,
        [input.name, input.parent_name, input.parent_phone, input.batch_id, input.monthly_fee, input.registration_fee_paid, input.joined_date, input.active]
      );
      studentId = res.lastInsertRowId;
    } else {
      studentId = input.id;
      await db.runAsync(
        `UPDATE students SET name=?, parent_name=?, parent_phone=?, batch_id=?, monthly_fee=?, registration_fee_paid=?, joined_date=?, active=? WHERE id=?`,
        [input.name, input.parent_name, input.parent_phone, input.batch_id, input.monthly_fee, input.registration_fee_paid, input.joined_date, input.active, studentId]
      );
    }
    if (input.registration_fee_paid === 1) {
      await db.runAsync(
        "DELETE FROM fee_records WHERE student_id = ? AND fee_type = 'REGISTRATION' AND amount_paid = 0",
        [studentId]
      );
    }
    await db.runAsync(
      "UPDATE fee_records SET total_amount = ? WHERE student_id = ? AND month_year = ? AND fee_type = 'MONTHLY' AND amount_paid = 0",
      [input.monthly_fee, studentId, currentMonthYear()]
    );
  });
  await generateMonthlyFees();
}

export async function deleteStudent(id: number): Promise<void> {
  const db = await getDb();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `DELETE FROM fee_payments
       WHERE fee_record_id IN (
         SELECT id FROM fee_records WHERE student_id = ?
       )`,
      [id]
    );

    await db.runAsync('DELETE FROM fee_records WHERE student_id = ?', [id]);
    await db.runAsync('DELETE FROM attendance WHERE student_id = ?', [id]);
    await db.runAsync('DELETE FROM students WHERE id = ?', [id]);
  });
}

export async function importStudentRows(rows: CsvStudentRow[]): Promise<ImportResult> {
  const db = await getDb();
  const result: ImportResult = { added: 0, skipped: 0, errors: [] };
  await db.withTransactionAsync(async () => {
    const existing = await db.getAllAsync<Batch>('SELECT * FROM batches');
    const byName = new Map<string, number>();
    existing.forEach((b) => byName.set(b.name.trim().toLowerCase(), b.id));
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const line = i + 1;
      const phone = r.parent_phone.replace(/\D/g, '').slice(-10);
      const fee = Number(r.monthly_fee);
      if (!r.name.trim()) {
        result.skipped++;
        result.errors.push(`Row ${line}: missing student name`);
        continue;
      }
      if (!/^[6-9]\d{9}$/.test(phone)) {
        result.skipped++;
        result.errors.push(`Row ${line} (${r.name}): invalid 10-digit phone`);
        continue;
      }
      if (!Number.isFinite(fee) || fee < 0) {
        result.skipped++;
        result.errors.push(`Row ${line} (${r.name}): invalid monthly fee`);
        continue;
      }
      // Check whether this student already exists
      const duplicate = await db.getFirstAsync<{ id: number }>(
        `SELECT id FROM students
        WHERE LOWER(TRIM(name)) = LOWER(?)
        AND parent_phone = ?
        LIMIT 1`,
        [r.name.trim(), phone]
      );

      if (duplicate) {
        result.skipped++;
        result.errors.push(`Row ${line} (${r.name}): student already exists`);
        continue;
      }
      const key = r.batch_name.trim().toLowerCase();
      let batchId: number | null = key ? byName.get(key) ?? null : null;
      if (batchId === null && key) {
        const res = await db.runAsync(
          'INSERT INTO batches (name, subject, tutor_name, monthly_fee, registration_fee) VALUES (?,?,?,?,500)',
          [r.batch_name.trim(), r.batch_name.trim(), '', fee]
        );
        batchId = res.lastInsertRowId;
        byName.set(key, batchId);
      }
      await db.runAsync(
        `INSERT INTO students (name, parent_name, parent_phone, batch_id, monthly_fee, registration_fee_paid, joined_date, active)
         VALUES (?,?,?,?,?,0,?,1)`,
        [r.name.trim(), r.parent_name.trim(), phone, batchId, fee, todayStr()]
      );
      result.added++;
    }
  });
  await generateMonthlyFees();
  return result;
}

/* -------------------------------- attendance ------------------------------ */

export async function getAttendance(batchId: number, date: string): Promise<AttendanceRecord[]> {
  const db = await getDb();
  return db.getAllAsync<AttendanceRecord>(
    'SELECT * FROM attendance WHERE batch_id = ? AND date = ?',
    [batchId, date]
  );
}

export async function saveAttendance(
  batchId: number,
  date: string,
  entries: Array<{ student_id: number; status: AttendanceStatus }>
): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM attendance WHERE batch_id = ? AND date = ?', [batchId, date]);
    for (const e of entries) {
      await db.runAsync('DELETE FROM attendance WHERE student_id = ? AND date = ?', [e.student_id, date]);
      await db.runAsync(
        'INSERT INTO attendance (student_id, batch_id, date, status) VALUES (?,?,?,?)',
        [e.student_id, batchId, date, e.status]
      );
    }
  });
}

/* --------------------------------- timetable ------------------------------ */

export async function getTimetable(batchId: number): Promise<TimetableSlotView[]> {
  const db = await getDb();
  return db.getAllAsync<TimetableSlotView>(
    `SELECT t.*, b.name AS batch_name FROM timetable t
     LEFT JOIN batches b ON b.id = t.batch_id
     WHERE t.batch_id = ?
     ORDER BY CASE t.day_of_week WHEN 'Mon' THEN 1 WHEN 'Tue' THEN 2 WHEN 'Wed' THEN 3 WHEN 'Thu' THEN 4
              WHEN 'Fri' THEN 5 WHEN 'Sat' THEN 6 ELSE 7 END, t.start_time`,
    [batchId]
  );
}

export type SlotInput = Omit<TimetableSlot, 'id'> & { id?: number };

export async function findClashes(slot: SlotInput): Promise<TimetableSlotView[]> {
  const db = await getDb();
  const tutor = slot.tutor_name.trim();
  const room = slot.room.trim();
  return db.getAllAsync<TimetableSlotView>(
    `SELECT t.*, b.name AS batch_name FROM timetable t
     LEFT JOIN batches b ON b.id = t.batch_id
     WHERE t.day_of_week = ? AND t.id != ? AND t.start_time < ? AND t.end_time > ?
       AND ( (? != '' AND t.tutor_name = ? COLLATE NOCASE)
          OR (? != '' AND t.room = ? COLLATE NOCASE)
          OR t.batch_id = ? )`,
    [slot.day_of_week, slot.id ?? -1, slot.end_time, slot.start_time, tutor, tutor, room, room, slot.batch_id]
  );
}

export async function saveSlot(slot: SlotInput): Promise<void> {
  const db = await getDb();
  if (slot.id === undefined) {
    await db.runAsync(
      'INSERT INTO timetable (batch_id, day_of_week, start_time, end_time, tutor_name, room) VALUES (?,?,?,?,?,?)',
      [slot.batch_id, slot.day_of_week, slot.start_time, slot.end_time, slot.tutor_name.trim(), slot.room.trim()]
    );
  } else {
    await db.runAsync(
      'UPDATE timetable SET batch_id=?, day_of_week=?, start_time=?, end_time=?, tutor_name=?, room=? WHERE id=?',
      [slot.batch_id, slot.day_of_week, slot.start_time, slot.end_time, slot.tutor_name.trim(), slot.room.trim(), slot.id]
    );
  }
}

export async function deleteSlot(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM timetable WHERE id = ?', [id]);
}

/* ----------------------------------- fees --------------------------------- */

export async function getFeeRecords(monthYear: string | null): Promise<FeeRecordView[]> {
  const db = await getDb();
  return db.getAllAsync<FeeRecordView>(
    `SELECT r.*, s.name AS student_name, s.parent_name AS parent_name, s.parent_phone AS parent_phone,
            COALESCE(b.name, '-') AS batch_name
     FROM fee_records r
     JOIN students s ON s.id = r.student_id
     LEFT JOIN batches b ON b.id = s.batch_id
     WHERE (? IS NULL OR r.month_year = ?)
     ORDER BY r.month_year DESC, s.name COLLATE NOCASE`,
    [monthYear, monthYear]
  );
}

export async function recordPayment(feeRecordId: number, amount: number): Promise<number> {
  const db = await getDb();
  let paymentId = 0;
  await db.withTransactionAsync(async () => {
    const rec = await db.getFirstAsync<FeeRecord>('SELECT * FROM fee_records WHERE id = ?', [feeRecordId]);
    if (!rec) throw new Error('Fee record not found');
    const balance = round2(rec.total_amount - rec.amount_paid);
    const pay = round2(Math.min(amount, balance));
    if (!(pay > 0)) throw new Error('Nothing left to pay on this record');
    const res = await db.runAsync(
      'INSERT INTO fee_payments (fee_record_id, amount, paid_on, receipt_no) VALUES (?,?,?,?)',
      [feeRecordId, pay, todayStr(), '']
    );
    paymentId = res.lastInsertRowId;
    const receiptNo = `RCP-${todayStr().replace(/-/g, '')}-${String(paymentId).padStart(4, '0')}`;
    await db.runAsync('UPDATE fee_payments SET receipt_no = ? WHERE id = ?', [receiptNo, paymentId]);
    const newPaid = round2(rec.amount_paid + pay);
    const status = computeStatus(rec.total_amount, newPaid);
    await db.runAsync('UPDATE fee_records SET amount_paid = ?, status = ? WHERE id = ?', [newPaid, status, feeRecordId]);
    if (rec.fee_type === 'REGISTRATION' && status === 'PAID') {
      await db.runAsync('UPDATE students SET registration_fee_paid = 1 WHERE id = ?', [rec.student_id]);
    }
  });
  return paymentId;
}

export async function getLastPaymentId(feeRecordId: number): Promise<number | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM fee_payments WHERE fee_record_id = ? ORDER BY id DESC LIMIT 1',
    [feeRecordId]
  );
  return row ? row.id : null;
}

export async function getReceiptData(paymentId: number): Promise<ReceiptData | null> {
  const db = await getDb();
  return db.getFirstAsync<ReceiptData>(
    `SELECT p.receipt_no AS receipt_no, p.paid_on AS paid_on, p.amount AS amount,
            r.fee_type AS fee_type, r.month_year AS month_year, r.total_amount AS total_amount,
            r.amount_paid AS amount_paid, s.name AS student_name, COALESCE(b.name, '-') AS batch_name
     FROM fee_payments p
     JOIN fee_records r ON r.id = p.fee_record_id
     JOIN students s ON s.id = r.student_id
     LEFT JOIN batches b ON b.id = s.batch_id
     WHERE p.id = ?`,
    [paymentId]
  );
}

/* -------------------------------- dashboard ------------------------------- */

const DAY_NAMES: DayOfWeek[] = ['Sun' as DayOfWeek, 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export async function getDashboardStats(): Promise<DashboardStats> {
  const db = await getDb();
  const students = await db.getFirstAsync<{ v: number }>('SELECT COUNT(*) AS v FROM students WHERE active = 1');
  const pending = await db.getFirstAsync<{ v: number }>(
    `SELECT COALESCE(SUM(r.total_amount - r.amount_paid), 0) AS v FROM fee_records r
     JOIN students s ON s.id = r.student_id WHERE r.status != 'PAID' AND s.active = 1`
  );
  const collected = await db.getFirstAsync<{ v: number }>(
    'SELECT COALESCE(SUM(amount), 0) AS v FROM fee_payments WHERE paid_on LIKE ?',
    [`${currentMonthYear()}%`]
  );
  const classes = await db.getFirstAsync<{ v: number }>(
    'SELECT COUNT(*) AS v FROM timetable WHERE day_of_week = ?',
    [DAY_NAMES[new Date().getDay()]]
  );
  return {
    activeStudents: students ? students.v : 0,
    totalPending: pending ? pending.v : 0,
    collectedThisMonth: collected ? collected.v : 0,
    classesToday: classes ? classes.v : 0,
  };
}

/* ------------------------------ backup / restore -------------------------- */

export const BACKUP_TABLES: BackupTable[] = [
  'settings',
  'batches',
  'students',
  'attendance',
  'timetable',
  'fee_records',
  'fee_payments',
];

const TABLE_COLUMNS: Record<BackupTable, string[]> = {
  settings: ['id', 'centre_name', 'tagline', 'phone', 'address', 'logo_uri', 'upi_id', 'upi_payee_name', 'static_qr_uri'],
  batches: ['id', 'name', 'subject', 'tutor_name', 'monthly_fee', 'registration_fee'],
  students: ['id', 'name', 'parent_name', 'parent_phone', 'batch_id', 'monthly_fee', 'registration_fee_paid', 'joined_date', 'active'],
  attendance: ['id', 'student_id', 'batch_id', 'date', 'status'],
  timetable: ['id', 'batch_id', 'day_of_week', 'start_time', 'end_time', 'tutor_name', 'room'],
  fee_records: ['id', 'student_id', 'month_year', 'fee_type', 'total_amount', 'amount_paid', 'status'],
  fee_payments: ['id', 'fee_record_id', 'amount', 'paid_on', 'receipt_no'],
};

export async function exportAllTables(): Promise<BackupFile> {
  const db = await getDb();
  const tables = {} as Record<BackupTable, BackupRow[]>;
  for (const t of BACKUP_TABLES) {
    tables[t] = await db.getAllAsync<BackupRow>(`SELECT * FROM ${t} ORDER BY id`);
  }
  return { app: 'MarksAcademyBackup', version: 1, exported_at: new Date().toISOString(), tables };
}

export function validateBackup(data: unknown): BackupFile {
  if (typeof data !== 'object' || data === null) throw new Error('Backup file is not a valid JSON object.');
  const obj = data as Record<string, unknown>;
  if (obj.app !== 'MarksAcademyBackup') throw new Error('This is not a Marks Academy backup file.');
  if (obj.version !== 1) throw new Error('Unsupported backup version.');
  if (typeof obj.tables !== 'object' || obj.tables === null) throw new Error('Backup is missing its tables.');
  const tables = obj.tables as Record<string, unknown>;
  for (const t of BACKUP_TABLES) {
    const rows = tables[t];
    if (!Array.isArray(rows)) throw new Error(`Backup is missing table "${t}".`);
    for (const row of rows) {
      if (typeof row !== 'object' || row === null || Array.isArray(row)) {
        throw new Error(`Table "${t}" contains an invalid row.`);
      }
      const r = row as Record<string, unknown>;
      for (const key of Object.keys(r)) {
        const v = r[key];
        if (v !== null && typeof v !== 'string' && typeof v !== 'number') {
          throw new Error(`Table "${t}" has an unsupported value in "${key}".`);
        }
      }
      if (typeof r.id !== 'number') throw new Error(`Table "${t}" has a row without a numeric id.`);
    }
  }
  return {
    app: 'MarksAcademyBackup',
    version: 1,
    exported_at: typeof obj.exported_at === 'string' ? obj.exported_at : '',
    tables: tables as unknown as Record<BackupTable, BackupRow[]>,
  };
}

export async function restoreAllTables(backup: BackupFile): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const t of [...BACKUP_TABLES].reverse()) {
      await db.runAsync(`DELETE FROM ${t}`);
    }
    for (const t of BACKUP_TABLES) {
      const cols = TABLE_COLUMNS[t];
      const sql = `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
      for (const row of backup.tables[t]) {
        const values = cols.map((c) => (row[c] === undefined ? null : row[c]));
        await db.runAsync(sql, values);
      }
    }
    const s = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM settings');
    if (!s || s.c === 0) {
      await db.runAsync(
        'INSERT INTO settings (id, centre_name, tagline, phone, address, logo_uri, upi_id, upi_payee_name, static_qr_uri) VALUES (1,?,?,?,?,?,?,?,?)',
        [DEFAULT_SETTINGS.centre_name, DEFAULT_SETTINGS.tagline, '', '', null, DEFAULT_SETTINGS.upi_id, DEFAULT_SETTINGS.upi_payee_name, null]
      );
    }
  });
  await generateMonthlyFees();
}
export type Exam = {
  id: number;
  name: string;
  batch_id: number;
  subject: string;
  exam_date: string;
  max_marks: number;
  pass_marks: number;
};

export type ExamInput = Omit<Exam, 'id'> & {
  id?: number;
};

export type ExamMark = {
  id: number;
  exam_id: number;
  student_id: number;
  marks_obtained: number;
};

export async function getExams(batchId?: number): Promise<Exam[]> {
  const db = await getDb();

  if (batchId !== undefined) {
    return db.getAllAsync<Exam>(
      'SELECT * FROM exams WHERE batch_id = ? ORDER BY exam_date DESC',
      [batchId]
    );
  }

  return db.getAllAsync<Exam>(
    'SELECT * FROM exams ORDER BY exam_date DESC'
  );
}

export async function saveExam(exam: ExamInput): Promise<void> {
  const db = await getDb();

  if (exam.id === undefined) {
    await db.runAsync(
      `INSERT INTO exams
       (name, batch_id, subject, exam_date, max_marks, pass_marks)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        exam.name,
        exam.batch_id,
        exam.subject,
        exam.exam_date,
        exam.max_marks,
        exam.pass_marks,
      ]
    );
  } else {
    await db.runAsync(
      `UPDATE exams SET
       name = ?, batch_id = ?, subject = ?, exam_date = ?,
       max_marks = ?, pass_marks = ?
       WHERE id = ?`,
      [
        exam.name,
        exam.batch_id,
        exam.subject,
        exam.exam_date,
        exam.max_marks,
        exam.pass_marks,
        exam.id,
      ]
    );
  }
}

export async function getExamMarks(examId: number): Promise<ExamMark[]> {
  const db = await getDb();

  return db.getAllAsync<ExamMark>(
    'SELECT * FROM exam_marks WHERE exam_id = ?',
    [examId]
  );
}

export async function saveExamMark(
  examId: number,
  studentId: number,
  marks: number
): Promise<void> {
  const db = await getDb();

  await db.runAsync(
    `INSERT INTO exam_marks (exam_id, student_id, marks_obtained)
     VALUES (?, ?, ?)
     ON CONFLICT(exam_id, student_id)
     DO UPDATE SET marks_obtained = excluded.marks_obtained`,
    [examId, studentId, marks]
  );
}