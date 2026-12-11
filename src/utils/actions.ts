import { File, Paths } from 'expo-file-system';
import { Alert, Linking } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import {
  exportAllTables,
  getReceiptData,
  getSettings,
  importStudentRows,
  todayStr,
  validateBackup,
} from '../database/db';
import type {
  BackupFile,
  Batch,
  CsvStudentRow,
  FeeRecordView,
  ImportResult,
  Settings,
  StudentWithBatch,
  TimetableSlotView,
} from '../types';
import { DAYS } from '../types';


/* -------------------------------- formatting ------------------------------ */

export function formatINR(n: number): string {
  const v = Math.round(n * 100) / 100;
  const parts = v.toFixed(2).split('.');
  const intPart = parts[0];
  const dec = parts[1] === '00' ? '' : `.${parts[1]}`;
  let last3 = intPart.slice(-3);
  let rest = intPart.slice(0, -3);
  if (rest) last3 = `,${last3}`;
  rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `\u20B9${rest}${last3}${dec}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
}

export function monthLabel(monthYear: string): string {
  const [y, m] = monthYear.split('-').map(Number);
  if (!y || !m) return monthYear;
  return `${MONTHS[m - 1]} ${y}`;
}

export function shiftMonth(monthYear: string, delta: number): string {
  const [y, m] = monthYear.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftDate(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* --------------------------------- WhatsApp ------------------------------- */

export async function openWhatsApp(phone: string | null, message: string): Promise<void> {
  const digits = (phone ?? '').replace(/\D/g, '');
  const number = digits.length >= 10 ? `91${digits.slice(-10)}` : '';
  const url = `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('WhatsApp unavailable', 'Could not open WhatsApp. Please make sure it is installed.');
  }
}

export function absentMessage(
  settings: Settings,
  student: StudentWithBatch,
  batchName: string,
  date: string
): string {
  const parent = student.parent_name.trim() || 'Parent';
  return `Dear ${parent}, ${student.name} was absent from the ${batchName} class on ${formatDate(date)}. Kindly let us know the reason. - ${settings.centre_name}`;
}

export function feeReminderMessage(settings: Settings, rec: FeeRecordView): string {
  const balance = rec.total_amount - rec.amount_paid;
  const what =
    rec.fee_type === 'MONTHLY' ? `${monthLabel(rec.month_year)} tuition fee` : 'registration fee';
  const parent = rec.parent_name.trim() || 'Parent';
  const upi = settings.upi_id.trim() ? ` You can pay via UPI to ${settings.upi_id.trim()}.` : '';
  return `Dear ${parent}, this is a gentle reminder that the ${what} for ${rec.student_name} (${rec.batch_name}) has a pending balance of ${formatINR(balance)}.${upi} Kindly ignore if already paid. Thank you. - ${settings.centre_name}`;
}

export function timetableMessage(settings: Settings, batch: Batch, slots: TimetableSlotView[]): string {
  const lines: string[] = [`*${settings.centre_name}*`, `Timetable - ${batch.name}`, ''];
  for (const day of DAYS) {
    const daySlots = slots.filter((x) => x.day_of_week === day);
    for (const sl of daySlots) {
      const extras = [sl.tutor_name.trim(), sl.room.trim()].filter((x) => x !== '').join(', ');
      lines.push(`${day}: ${sl.start_time} - ${sl.end_time}${extras ? ` (${extras})` : ''}`);
    }
  }
  if (slots.length === 0) lines.push('No classes scheduled yet.');
  if (settings.phone.trim()) {
    lines.push('', `Contact: ${settings.phone.trim()}`);
  }
  return lines.join('\n');
}

/* ----------------------------------- UPI ---------------------------------- */

export function buildUpiUri(settings: Settings, amount: number, monthYear: string): string {
  const am = (Math.round(amount * 100) / 100).toFixed(2);
  const pn = encodeURIComponent(settings.upi_payee_name.trim() || settings.centre_name);
  const tn = encodeURIComponent(`${monthYear} Fee`);
  return `upi://pay?pa=${settings.upi_id.trim()}&pn=${pn}&am=${am}&tn=${tn}&cu=INR`;
}

/* ------------------------------- PDF receipt ------------------------------ */

async function imageDataUri(uri: string | null): Promise<string> {
  if (!uri) return '';
  try {
    const b64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const ext = uri.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
    return `data:image/${ext};base64,${b64}`;
  } catch {
    return '';
  }
}

export async function shareReceipt(paymentId: number): Promise<void> {
  try {
    const data = await getReceiptData(paymentId);
    if (!data) {
      Alert.alert('Receipt', 'Payment record not found.');
      return;
    }
    const settings = await getSettings();
    const logo = await imageDataUri(settings.logo_uri);
    const balance = Math.max(0, data.total_amount - data.amount_paid);
    const feeName =
      data.fee_type === 'MONTHLY' ? `Tuition Fee - ${monthLabel(data.month_year)}` : 'Registration Fee';
    const row = (k: string, v: string) =>
      `<tr><td class="k">${esc(k)}</td><td class="v">${esc(v)}</td></tr>`;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" />
<style>
  body { font-family: Helvetica, Arial, sans-serif; color: #1E293B; padding: 28px; }
  .head { display: flex; align-items: center; border-bottom: 3px solid #10B981; padding-bottom: 14px; }
  .head img { width: 64px; height: 64px; object-fit: contain; margin-right: 14px; border-radius: 10px; }
  h1 { margin: 0; font-size: 22px; } .tag { color: #64748B; font-size: 12px; margin-top: 3px; }
  h2 { text-align: center; letter-spacing: 2px; font-size: 16px; margin: 22px 0 12px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 10px 8px; border-bottom: 1px solid #E2E8F0; font-size: 14px; }
  td.k { color: #64748B; width: 42%; } td.v { font-weight: 600; }
  .paid { background: #E8F8F2; color: #10B981; font-size: 18px; font-weight: 800; }
  .due { background: ${balance > 0 ? '#FEE2E2' : '#E8F8F2'}; color: ${balance > 0 ? '#EF4444' : '#10B981'}; font-weight: 800; }
  .foot { margin-top: 30px; text-align: center; color: #64748B; font-size: 12px; }
</style></head><body>
  <div class="head">
    ${logo ? `<img src="${logo}" />` : ''}
    <div><h1>${esc(settings.centre_name)}</h1>
    <div class="tag">${esc(settings.tagline)}</div>
    <div class="tag">${esc(settings.address)}${settings.phone ? ` | ${esc(settings.phone)}` : ''}</div></div>
  </div>
  <h2>FEE RECEIPT</h2>
  <table>
    ${row('Receipt No.', data.receipt_no)}
    ${row('Payment Date', formatDate(data.paid_on))}
    ${row('Student Name', data.student_name)}
    ${row('Batch', data.batch_name)}
    ${row('Fee For', feeName)}
    ${row('Total Fee', formatINR(data.total_amount))}
    <tr class="paid"><td class="k paid">Amount Paid (this receipt)</td><td class="v paid">${esc(formatINR(data.amount))}</td></tr>
    ${row('Total Paid So Far', formatINR(data.amount_paid))}
    <tr class="due"><td class="k due">Remaining Balance</td><td class="v due">${esc(formatINR(balance))}</td></tr>
  </table>
  <div class="foot">This is a computer-generated receipt. Thank you!</div>
</body></html>`;
   if (Platform.OS === 'web') {
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);

  const printWindow = window.open(url, '_blank');

  if (!printWindow) {
    URL.revokeObjectURL(url);
    Alert.alert('Popup blocked', 'Allow popups for MarksAcademy and try again.');
    return;
  }

  printWindow.onload = () => {
    printWindow.print();
    URL.revokeObjectURL(url);
  };

  return;
}

// Android PDF generation
const { base64 } = await Print.printToFileAsync({
  html,
  base64: true,
});

if (!base64) throw new Error('Could not generate PDF data.');

const pdfFile = new File(Paths.cache, `Receipt_${data.receipt_no}.pdf`);

if (pdfFile.exists) pdfFile.delete();
pdfFile.create();

const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
await pdfFile.write(bytes);

await Sharing.shareAsync(pdfFile.uri, {
  mimeType: 'application/pdf',
  dialogTitle: `Receipt ${data.receipt_no}`,
});
  } catch (e) {
    Alert.alert('Receipt failed', e instanceof Error ? e.message : 'Could not create the receipt.');
  }
}

/* ---------------------------------- images -------------------------------- */

export async function pickAndPersistImage(prefix: string): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.8,
  });
  if (res.canceled || res.assets.length === 0) return null;
  const src = res.assets[0].uri;
  const dest = `${FileSystem.documentDirectory}${prefix}_${Date.now()}.jpg`;
  try {
    await FileSystem.copyAsync({ from: src, to: dest });
    return dest;
  } catch {
    return src;
  }
}

/* ------------------------------------ CSV --------------------------------- */

export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inQuotes) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(field.trim());
      field = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

/** Returns null if the picker was cancelled. */
export async function importStudentsFromCsv(): Promise<ImportResult | null> {
  const res = await File.pickFileAsync({
    mimeTypes: ['text/*'],
  });

  if (res.canceled) return null;

  const text = res.result.textSync();

  const parsed = parseCsv(text);

  const body =
    parsed.length > 0 && parsed[0][0].trim().toLowerCase() === 'name'
      ? parsed.slice(1)
      : parsed;

  if (body.length === 0) {
    return {
      added: 0,
      skipped: 0,
      errors: ['The file has no data rows.'],
    };
  }

  const rows: CsvStudentRow[] = body.map((c) => ({
    name: c[0] ?? '',
    parent_name: c[1] ?? '',
    parent_phone: c[2] ?? '',
    batch_name: c[3] ?? '',
    monthly_fee: c[4] ?? '',
  }));

  return importStudentRows(rows);
}