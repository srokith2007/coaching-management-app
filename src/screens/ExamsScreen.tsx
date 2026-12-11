
import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  Text,
  TextInput,
  View,
  Pressable,
} from 'react-native';
import {
  Screen,
  Header,
  Card,
  Button,
  Field,
  Sheet,
  EmptyState,
  Pill,
} from '../components/ui';
import { colors } from '../utils/theme';
import {
  getBatches,
  getExams,
  saveExam,
  getActiveStudentsByBatch,
  getExamMarks,
  saveExamMark,
  type Exam,
} from '../database/db';
import type { Batch } from '../types';
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

type Student = Awaited<ReturnType<typeof getActiveStudentsByBatch>>[number];

type Tab = 'exams' | 'marks' | 'results';

const today = new Date().toISOString().slice(0, 10);

const emptyForm = {
  name: '',
  batch_id: 0,
  subject: '',
  exam_date: today,
  max_marks: '100',
  pass_marks: '35',
};

export default function ExamsScreen() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [marks, setMarks] = useState<Record<number, string>>({});
  const [savedMarks, setSavedMarks] = useState<Record<number, number>>({});
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<number | undefined>();
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedExam, setSelectedExam] = useState<Exam | null>(null);
  const [tab, setTab] = useState<Tab>('exams');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const [examData, batchData] = await Promise.all([
        getExams(),
        getBatches(),
      ]);
      setExams(examData);
      setBatches(batchData);
    } catch {
      Alert.alert('Error', 'Could not load exams.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const openNew = () => {
    setEditingId(undefined);
    setForm({ ...emptyForm, batch_id: batches[0]?.id ?? 0 });
    setVisible(true);
  };

  const openEdit = (exam: Exam) => {
    setEditingId(exam.id);
    setForm({
      name: exam.name,
      batch_id: exam.batch_id,
      subject: exam.subject,
      exam_date: exam.exam_date,
      max_marks: String(exam.max_marks),
      pass_marks: String(exam.pass_marks),
    });
    setVisible(true);
  };

  const update = (key: keyof typeof emptyForm, value: string) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const submit = async () => {
    const max = Number(form.max_marks);
    const pass = Number(form.pass_marks);

    if (!form.name.trim() || !form.subject.trim()) {
      Alert.alert('Missing details', 'Enter exam name and subject.');
      return;
    }
    if (!form.batch_id) {
      Alert.alert('Select batch', 'Please create a batch first.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.exam_date)) {
      Alert.alert('Invalid date', 'Use YYYY-MM-DD format.');
      return;
    }
    if (!Number.isFinite(max) || !Number.isFinite(pass) ||
      max <= 0 || pass < 0 || pass > max) {
      Alert.alert('Invalid marks', 'Check maximum and passing marks.');
      return;
    }

    try {
      await saveExam({
        id: editingId,
        name: form.name.trim(),
        batch_id: form.batch_id,
        subject: form.subject.trim(),
        exam_date: form.exam_date,
        max_marks: max,
        pass_marks: pass,
      });
      setVisible(false);
      await load();
      Alert.alert('Success', 'Exam saved successfully.');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Could not save exam.');
    }
  };

  const openExam = async (exam: Exam, destination: Tab) => {
    try {
      setLoading(true);
      const [studentData, markData] = await Promise.all([
        getActiveStudentsByBatch(exam.batch_id),
        getExamMarks(exam.id),
      ]);

      const markMap: Record<number, number> = {};
      markData.forEach((item) => {
        markMap[item.student_id] = item.marks_obtained;
      });

      setStudents(studentData);
      setSavedMarks(markMap);
      setMarks(
        Object.fromEntries(
          studentData.map((student) => [
            student.id,
            markMap[student.id] === undefined ? '' : String(markMap[student.id]),
          ])
        )
      );
      setSelectedExam(exam);
      setTab(destination);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Could not load students.');
    } finally {
      setLoading(false);
    }
  };

  const saveMarks = async () => {
    if (!selectedExam) return;

    for (const student of students) {
      const value = marks[student.id]?.trim();
      if (value === '') continue;

      const number = Number(value);
      if (!Number.isFinite(number) || number < 0 || number > selectedExam.max_marks) {
        Alert.alert(
          'Invalid marks',
          `Enter marks between 0 and ${selectedExam.max_marks} for ${student.name}.`
        );
        return;
      }
    }

    try {
      setSaving(true);
      for (const student of students) {
        const value = marks[student.id]?.trim();
        if (value === '') continue;

        await saveExamMark(
          selectedExam.id,
          student.id,
          Number(value)
        );
      }

      Alert.alert('Success', 'Marks saved successfully.');
      await openExam(selectedExam, 'marks');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Could not save marks.');
    } finally {
      setSaving(false);
    }
  };

  const results = students
    .map((student) => {
      const value = savedMarks[student.id];
      const entered = value !== undefined;
      const percentage = entered && selectedExam
        ? (value / selectedExam.max_marks) * 100
        : 0;

      let grade = '-';
      if (entered) {
        if (percentage >= 90) grade = 'A+';
        else if (percentage >= 80) grade = 'A';
        else if (percentage >= 70) grade = 'B+';
        else if (percentage >= 60) grade = 'B';
        else if (percentage >= 50) grade = 'C';
        else if (percentage >= 40) grade = 'D';
        else grade = 'F';
      }

      return {
        student,
        marks: value,
        entered,
        percentage,
        grade,
        passed: entered && selectedExam ? value >= selectedExam.pass_marks : false,
      };
    })
    .sort((a, b) => {
      if (!a.entered) return 1;
      if (!b.entered) return -1;
      return (b.marks ?? 0) - (a.marks ?? 0);
    });

  const enteredResults = results.filter((r) => r.entered);
  const passedCount = enteredResults.filter((r) => r.passed).length;
  const failedCount = enteredResults.length - passedCount;
  const average = enteredResults.length
    ? enteredResults.reduce((sum, r) => sum + (r.marks ?? 0), 0) / enteredResults.length
    : 0;
  const highest = enteredResults.length
    ? Math.max(...enteredResults.map((r) => r.marks ?? 0))
    : 0;

  
const printReport = async (studentId?: number) => {
  if (!selectedExam) return;

  const rows = studentId
    ? results.filter((r) => r.student.id === studentId)
    : results;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <style>
        body { font-family: Arial, sans-serif; padding: 28px; color: #1E293B; }
        h1, h2 { text-align: center; }
        .info { margin: 20px 0; line-height: 1.8; }
        table { width: 100%; border-collapse: collapse; margin-top: 20px; }
        th, td { border: 1px solid #CBD5E1; padding: 10px; text-align: left; }
        th { background: #F1F5F9; }
        .pass { color: green; font-weight: bold; }
        .fail { color: red; font-weight: bold; }
      </style>
    </head>
    <body>
      <h1>EXAM REPORT</h1>
      <h2>${selectedExam.name}</h2>
      <div class="info">
        <b>Subject:</b> ${selectedExam.subject}<br/>
        <b>Date:</b> ${selectedExam.exam_date}<br/>
        <b>Maximum Marks:</b> ${selectedExam.max_marks}<br/>
        <b>Passing Marks:</b> ${selectedExam.pass_marks}
      </div>
      <table>
        <tr><th>Student</th><th>Marks</th><th>Percentage</th><th>Grade</th><th>Status</th></tr>
        ${rows.map((r) => `
          <tr>
            <td>${r.student.name}</td>
            <td>${r.entered ? `${r.marks} / ${selectedExam.max_marks}` : 'Not entered'}</td>
            <td>${r.entered ? r.percentage.toFixed(1) + '%' : '-'}</td>
            <td>${r.grade}</td>
            <td class="${r.passed ? 'pass' : 'fail'}">
              ${r.entered ? (r.passed ? 'PASS' : 'FAIL') : 'Pending'}
            </td>
          </tr>
        `).join('')}
      </table>
    </body>
    </html>
  `;

  try {
    const fileName = `Exam_${selectedExam.name.replace(/[^a-zA-Z0-9]/g, '_')}`;

    if (Platform.OS === 'web') {
      const blob = new Blob([html], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      const printWindow = window.open(url, '_blank');

      if (!printWindow) {
        URL.revokeObjectURL(url);
        Alert.alert('Popup blocked', 'Allow popups and try again.');
        return;
      }

      printWindow.onload = () => {
        printWindow.print();
        URL.revokeObjectURL(url);
      };

      return;
    }

    const { base64 } = await Print.printToFileAsync({
      html,
      base64: true,
    });

    if (!base64) throw new Error('Could not generate PDF.');

    const pdfFile = new File(Paths.cache, `${fileName}.pdf`);

    if (pdfFile.exists) pdfFile.delete();
    pdfFile.create();

    const bytes = Uint8Array.from(
      atob(base64),
      (char) => char.charCodeAt(0)
    );

    await pdfFile.write(bytes);

    await Sharing.shareAsync(pdfFile.uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'Exam Report',
    });
  } catch (e) {
    Alert.alert(
      'Report failed',
      e instanceof Error ? e.message : 'Could not create report.'
    );
  }
};


  const backToExams = () => {
    setSelectedExam(null);
    setTab('exams');
    void load();
  };

  const navButton = (label: string, value: Tab) => (
    <Pressable
      onPress={() => setTab(value)}
      style={{
        flex: 1,
        padding: 12,
        borderRadius: 10,
        alignItems: 'center',
        backgroundColor: tab === value ? colors.primary : '#EEF1F5',
      }}
    >
      <Text style={{
        color: tab === value ? '#FFFFFF' : colors.text,
        fontWeight: '700',
        fontSize: 12,
      }}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen>
      <Header
        title={selectedExam ? selectedExam.name : 'Exams'}
        subtitle={selectedExam ? selectedExam.subject : 'Create exams and manage marks'}
        right={
          selectedExam
            ? <Button label="Back" small variant="soft" onPress={backToExams} />
            : <Button label="Create" icon="add" small onPress={openNew} />
        }
      />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 50 }}>
        {selectedExam ? (
          <>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
              {navButton('MARKS ENTRY', 'marks')}
              {navButton('RESULTS', 'results')}
            </View>

            {loading ? (
              <ActivityIndicatorPlaceholder />
            ) : tab === 'marks' ? (
              <>
                <Card>
                  <Text style={{ color: colors.muted }}>
                    Maximum: {selectedExam.max_marks} · Pass: {selectedExam.pass_marks}
                  </Text>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 20, marginTop: 5 }}>
                    {students.length} Students
                  </Text>
                </Card>

                {students.length === 0 ? (
                  <EmptyState icon="people-outline" text="No active students found in this batch." />
                ) : (
                  students.map((student) => (
                    <Card key={student.id}>
                      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
                        {student.name}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 3 }}>
                        {savedMarks[student.id] !== undefined ? 'Previously saved' : 'Not yet saved'}
                      </Text>
                      <TextInput
                        value={marks[student.id] ?? ''}
                        onChangeText={(value) =>
                          setMarks((previous) => ({ ...previous, [student.id]: value }))
                        }
                        placeholder="Enter marks"
                        keyboardType="decimal-pad"
                        style={{
                          borderWidth: 1,
                          borderColor: colors.border,
                          borderRadius: 9,
                          padding: 12,
                          marginTop: 10,
                          color: colors.text,
                          backgroundColor: '#FFFFFF',
                        }}
                      />
                    </Card>
                  ))
                )}

                {students.length > 0 && (
                  <Button
                    label={saving ? 'Saving...' : 'Save All Marks'}
                    icon="checkmark"
                    onPress={saveMarks}
                    disabled={saving}
                  />
                )}
              </>
            ) : (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  {[
                    ['Entered', enteredResults.length],
                    ['Passed', passedCount],
                    ['Failed', failedCount],
                    ['Average', average.toFixed(1)],
                    ['Highest', highest],
                    ['Pass %', enteredResults.length
                      ? `${((passedCount / enteredResults.length) * 100).toFixed(1)}%`
                      : '0%'],
                  ].map(([label, value]) => (
                    <View key={String(label)} style={{ width: '47%' }}>
                      <Card>
                        <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
                        <Text style={{ color: colors.text, fontSize: 23, fontWeight: '800' }}>
                          {value}
                        </Text>
                      </Card>
                    </View>
                  ))}
                </View>

                <Button
                  label="Print Class Report"
                  icon="print-outline"
                  onPress={() => void printReport()}
                />

                <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text, marginVertical: 14 }}>
                  Student Rankings
                </Text>

                {results.map((result, index) => (
                  <Card key={result.student.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontWeight: '800' }}>
                          {result.entered ? `#${index + 1} ` : ''}{result.student.name}
                        </Text>
                        <Text style={{ color: colors.muted, marginTop: 4, fontSize: 12 }}>
                          {result.entered
                            ? `${result.marks} / ${selectedExam.max_marks} · ${result.percentage.toFixed(1)}% · Grade ${result.grade}`
                            : 'Marks not entered'}
                        </Text>
                      </View>
                      {result.entered && (
                        <Pill
                          label={result.passed ? 'PASS' : 'FAIL'}
                          tone={result.passed ? 'green' : 'red'}
                        />
                      )}
                    </View>
                    {result.entered && (
                      <Button
                        label="Print Report Card"
                        icon="document-text-outline"
                        variant="soft"
                        small
                        onPress={() => void printReport(result.student.id)}
                        style={{ marginTop: 10 }}
                      />
                    )}
                  </Card>
                ))}
              </>
            )}
          </>
        ) : (
          <>
            <Card>
              <Text style={{ fontSize: 13, color: colors.muted }}>Total examinations</Text>
              <Text style={{ fontSize: 30, fontWeight: '800', color: colors.text }}>
                {exams.length}
              </Text>
            </Card>

            {loading ? (
              <Text style={{ color: colors.muted, padding: 20 }}>Loading exams...</Text>
            ) : exams.length === 0 ? (
              <EmptyState icon="school-outline" text="No exams created yet. Select Create to add your first exam." />
            ) : (
              exams.map((exam) => {
                const batch = batches.find((b) => b.id === exam.batch_id);
                return (
                  <Card key={exam.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>
                          {exam.name}
                        </Text>
                        <Text style={{ color: colors.muted, marginTop: 4 }}>
                          {exam.subject} · {batch?.name ?? 'Unknown batch'}
                        </Text>
                      </View>
                      <Pill label="EXAM" tone="green" />
                    </View>

                    <View style={{ marginTop: 12, gap: 5 }}>
                      <Text style={{ color: colors.muted, fontSize: 13 }}>Date: {exam.exam_date}</Text>
                      <Text style={{ color: colors.text, fontSize: 13 }}>
                        Maximum: {exam.max_marks} · Pass: {exam.pass_marks}
                      </Text>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                      <View style={{ flex: 1 }}>
                        <Button
                          label="Marks & Results"
                          icon="create-outline"
                          small
                          onPress={() => void openExam(exam, 'marks')}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button
                          label="Edit Exam"
                          icon="create"
                          variant="soft"
                          small
                          onPress={() => openEdit(exam)}
                        />
                      </View>
                    </View>
                  </Card>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <Sheet
        visible={visible}
        title={editingId ? 'Edit Exam' : 'Create Exam'}
        onClose={() => setVisible(false)}
      >
        <Field label="Exam Name" placeholder="e.g. Monthly Test 1"
          value={form.name} onChangeText={(v) => update('name', v)} />

        <Text style={{ fontWeight: '700', color: colors.text, marginBottom: 8 }}>
          Select Batch
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {batches.map((batch) => (
            <Button
              key={batch.id}
              label={batch.name}
              small
              variant={form.batch_id === batch.id ? 'primary' : 'ghost'}
              onPress={() => setForm((previous) => ({ ...previous, batch_id: batch.id }))}
            />
          ))}
        </View>

        <Field label="Subject" placeholder="e.g. Mathematics"
          value={form.subject} onChangeText={(v) => update('subject', v)} />
        <Field label="Exam Date (YYYY-MM-DD)" value={form.exam_date}
          onChangeText={(v) => update('exam_date', v)} />
        <Field label="Maximum Marks" keyboardType="decimal-pad"
          value={form.max_marks} onChangeText={(v) => update('max_marks', v)} />
        <Field label="Passing Marks" keyboardType="decimal-pad"
          value={form.pass_marks} onChangeText={(v) => update('pass_marks', v)} />

        <Button label={editingId ? 'Update Exam' : 'Save Exam'}
          icon="checkmark" onPress={submit} />
      </Sheet>
    </Screen>
  );
}

function ActivityIndicatorPlaceholder() {
  return (
    <Text style={{ color: colors.muted, padding: 20, textAlign: 'center' }}>
      Loading students and marks...
    </Text>
  );
}
