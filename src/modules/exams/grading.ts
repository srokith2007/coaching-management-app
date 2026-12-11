
import type {
  StudentLite,
  StudentResult,
  ExamStats,
} from './types';

export function calculateGrade(percentage: number): string {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B+';
  if (percentage >= 60) return 'B';
  if (percentage >= 50) return 'C';
  if (percentage >= 40) return 'D';
  return 'F';
}

export function buildStudentResults(
  students: StudentLite[],
  marksMap: Map<number, number>,
  maxMarks: number,
  passMarks: number
): StudentResult[] {
  return students.map((student) => {
    const marks = marksMap.has(student.id)
      ? marksMap.get(student.id)!
      : null;

    if (marks === null) {
      return {
        student,
        marks: null,
        percentage: 0,
        grade: '-',
        status: 'NOT_ENTERED',
      };
    }

    const percentage = maxMarks > 0
      ? (marks / maxMarks) * 100
      : 0;

    return {
      student,
      marks,
      percentage,
      grade: calculateGrade(percentage),
      status: marks >= passMarks ? 'PASS' : 'FAIL',
    };
  });
}

export function calculateExamStats(
  rows: StudentResult[]
): ExamStats {
  const entered = rows.filter((row) => row.marks !== null);
  const passed = entered.filter((row) => row.status === 'PASS');
  const failed = entered.filter((row) => row.status === 'FAIL');

  const values = entered.map((row) => row.marks as number);

  const total = values.reduce((sum, value) => sum + value, 0);

  return {
    totalStudents: rows.length,
    marksEntered: entered.length,
    passed: passed.length,
    failed: failed.length,
    average: values.length ? total / values.length : 0,
    highest: values.length ? Math.max(...values) : 0,
    lowest: values.length ? Math.min(...values) : 0,
    passPercentage: entered.length
      ? (passed.length / entered.length) * 100
      : 0,
  };
}

export function formatPercentage(value: number): string {
  return `${value.toFixed(1)}%`;
}

export function formatMarks(
  marks: number | null,
  maxMarks: number
): string {
  return marks === null ? 'Not entered' : `${marks} / ${maxMarks}`;
}

export function getRankedResults(rows: StudentResult[]): StudentResult[] {
  return [...rows]
    .filter((row) => row.marks !== null)
    .sort((a, b) => (b.marks ?? 0) - (a.marks ?? 0));
}
