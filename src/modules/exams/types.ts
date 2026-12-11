
export type ExamLite = {
  id: number;
  name: string;
  batchId: number;
  batchName: string;
  subject: string;
  examDate: string;
  maxMarks: number;
  passMarks: number;
};

export type StudentLite = {
  id: number;
  name: string;
  batchId: number;
  batchName: string;
};

export type ExamMarkLite = {
  id: number;
  examId: number;
  studentId: number;
  marksObtained: number;
};

export type CentreInfo = {
  name: string;
  tagline?: string;
  phone?: string;
  address?: string;
};

export type StudentResult = {
  student: StudentLite;
  marks: number | null;
  percentage: number;
  grade: string;
  status: 'PASS' | 'FAIL' | 'NOT_ENTERED';
};

export type ExamStats = {
  totalStudents: number;
  marksEntered: number;
  passed: number;
  failed: number;
  average: number;
  highest: number;
  lowest: number;
  passPercentage: number;
};

export type ExamResultSet = {
  exam: ExamLite;
  rows: StudentResult[];
  stats: ExamStats;
};
