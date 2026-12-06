export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type DayOfWeek = (typeof DAYS)[number];

export type AttendanceStatus = 'PRESENT' | 'ABSENT';
export type FeeType = 'MONTHLY' | 'REGISTRATION';
export type FeeStatus = 'PENDING' | 'PARTIAL' | 'PAID';

export interface Settings {
  id: number;
  centre_name: string;
  tagline: string;
  phone: string;
  address: string;
  logo_uri: string | null;
  upi_id: string;
  upi_payee_name: string;
  static_qr_uri: string | null;
}

export interface Batch {
  id: number;
  name: string;
  subject: string;
  tutor_name: string;
  monthly_fee: number;
  registration_fee: number;
}

export interface Student {
  id: number;
  name: string;
  parent_name: string;
  parent_phone: string;
  batch_id: number | null;
  monthly_fee: number;
  registration_fee_paid: number;
  joined_date: string;
  active: number;
}

export interface StudentWithBatch extends Student {
  batch_name: string | null;
}

export interface AttendanceRecord {
  id: number;
  student_id: number;
  batch_id: number;
  date: string;
  status: AttendanceStatus;
}

export interface TimetableSlot {
  id: number;
  batch_id: number;
  day_of_week: DayOfWeek;
  start_time: string;
  end_time: string;
  tutor_name: string;
  room: string;
}

export interface TimetableSlotView extends TimetableSlot {
  batch_name: string | null;
}

export interface FeeRecord {
  id: number;
  student_id: number;
  month_year: string;
  fee_type: FeeType;
  total_amount: number;
  amount_paid: number;
  status: FeeStatus;
}

export interface FeeRecordView extends FeeRecord {
  student_name: string;
  parent_name: string;
  parent_phone: string;
  batch_name: string;
}

export interface FeePayment {
  id: number;
  fee_record_id: number;
  amount: number;
  paid_on: string;
  receipt_no: string;
}

export interface ReceiptData {
  receipt_no: string;
  paid_on: string;
  amount: number;
  fee_type: FeeType;
  month_year: string;
  total_amount: number;
  amount_paid: number;
  student_name: string;
  batch_name: string;
}

export interface DashboardStats {
  activeStudents: number;
  totalPending: number;
  collectedThisMonth: number;
  classesToday: number;
}

export interface CsvStudentRow {
  name: string;
  parent_name: string;
  parent_phone: string;
  batch_name: string;
  monthly_fee: string;
}

export interface ImportResult {
  added: number;
  skipped: number;
  errors: string[];
}

export type BackupTable =
  | 'settings'
  | 'batches'
  | 'students'
  | 'attendance'
  | 'timetable'
  | 'fee_records'
  | 'fee_payments';

export type BackupRow = Record<string, string | number | null>;

export interface BackupFile {
  app: 'MarksAcademyBackup';
  version: 1;
  exported_at: string;
  tables: Record<BackupTable, BackupRow[]>;
}
