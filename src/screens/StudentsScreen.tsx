import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { getBatches, getStudents, saveBatch, saveStudent, todayStr, deleteStudent} from '../database/db';
import type { Batch, StudentWithBatch } from '../types';
import { formatINR, importStudentsFromCsv } from '../utils/actions';
import { colors, RADIUS } from '../utils/theme';
import { Button, Card, ChipRow, EmptyState, Field, Header, Pill, Screen, Sheet } from '../components/ui';

interface StudentForm {
  id?: number;
  name: string;
  parent_name: string;
  parent_phone: string;
  batch_id: number | null;
  monthly_fee: string;
  registration_fee_paid: boolean;
  joined_date: string;
  active: boolean;
}

interface BatchForm {
  id?: number;
  name: string;
  subject: string;
  tutor_name: string;
  monthly_fee: string;
  registration_fee: string;
}

const ALL = -1;

function emptyStudent(batches: Batch[]): StudentForm {
  const first = batches.length > 0 ? batches[0] : null;
  return {
    name: '',
    parent_name: '',
    parent_phone: '',
    batch_id: first ? first.id : null,
    monthly_fee: first ? String(first.monthly_fee) : '',
    registration_fee_paid: false,
    joined_date: todayStr(),
    active: true,
  };
}

const emptyBatch: BatchForm = { name: '', subject: '', tutor_name: '', monthly_fee: '', registration_fee: '500' };

export default function StudentsScreen() {
  const [students, setStudents] = useState<StudentWithBatch[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [query, setQuery] = useState<string>('');
  const [filter, setFilter] = useState<number>(ALL);
  const [form, setForm] = useState<StudentForm | null>(null);
  const [batchSheet, setBatchSheet] = useState<boolean>(false);
  const [batchForm, setBatchForm] = useState<BatchForm>(emptyBatch);
  const [busy, setBusy] = useState<boolean>(false);

  const load = useCallback(async () => {
    const [st, bs] = await Promise.all([getStudents(), getBatches()]);
    setStudents(st);
    setBatches(bs);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((st) => {
      if (filter !== ALL && st.batch_id !== filter) return false;
      if (!q) return true;
      return (
        st.name.toLowerCase().includes(q) ||
        st.parent_name.toLowerCase().includes(q) ||
        st.parent_phone.includes(q)
      );
    });
  }, [students, query, filter]);

  const openEdit = (st: StudentWithBatch) =>
    setForm({
      id: st.id,
      name: st.name,
      parent_name: st.parent_name,
      parent_phone: st.parent_phone,
      batch_id: st.batch_id,
      monthly_fee: String(st.monthly_fee),
      registration_fee_paid: st.registration_fee_paid === 1,
      joined_date: st.joined_date,
      active: st.active === 1,
    });

  const confirmDelete = () => {
  if (form?.id === undefined) return;

  Alert.alert(
    'Delete Student?',
    'This permanently deletes the student and their attendance and fee/payment history.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteStudent(form.id!);
            setForm(null);
            await load();
          } catch {
            Alert.alert('Error', 'Could not delete student.');
          }
        },
      },
    ]
  );
};

  const submit = async () => {
    if (!form) return;
    const phone = form.parent_phone.replace(/\D/g, '');
    const fee = Number(form.monthly_fee);
    if (!form.name.trim()) return Alert.alert('Missing name', 'Please enter the student name.');
    if (!/^[6-9]\d{9}$/.test(phone)) return Alert.alert('Invalid phone', 'Enter a valid 10-digit Indian mobile number.');
    if (!Number.isFinite(fee) || fee < 0) return Alert.alert('Invalid fee', 'Enter a valid monthly fee.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.joined_date)) return Alert.alert('Invalid date', 'Use the format YYYY-MM-DD.');
    setBusy(true);
    try {
      await saveStudent({
        id: form.id,
        name: form.name.trim(),
        parent_name: form.parent_name.trim(),
        parent_phone: phone,
        batch_id: form.batch_id,
        monthly_fee: fee,
        registration_fee_paid: form.registration_fee_paid ? 1 : 0,
        joined_date: form.joined_date,
        active: form.active ? 1 : 0,
      });
      setForm(null);
      await load();
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  };

  const importCsv = async () => {
    try {
      const res = await importStudentsFromCsv();
      if (!res) return;
      await load();
      const detail = res.errors.length > 0 ? `\n\n${res.errors.slice(0, 6).join('\n')}${res.errors.length > 6 ? '\n...' : ''}` : '';
      Alert.alert('Import complete', `Added: ${res.added}\nSkipped: ${res.skipped}${detail}`);
    } catch (e) {
      Alert.alert('Import failed', e instanceof Error ? e.message : 'Unknown error');
    }
  };

  const submitBatch = async () => {
    const fee = Number(batchForm.monthly_fee);
    const reg = Number(batchForm.registration_fee);
    if (!batchForm.name.trim()) return Alert.alert('Missing name', 'Please enter the batch name.');
    if (!Number.isFinite(fee) || fee < 0 || !Number.isFinite(reg) || reg < 0) {
      return Alert.alert('Invalid fee', 'Enter valid fee amounts.');
    }
    try {
      await saveBatch({
        id: batchForm.id,
        name: batchForm.name.trim(),
        subject: batchForm.subject.trim(),
        tutor_name: batchForm.tutor_name.trim(),
        monthly_fee: fee,
        registration_fee: reg,
      });
      setBatchForm(emptyBatch);
      await load();
    } catch (e) {
      Alert.alert('Could not save batch', e instanceof Error ? e.message : 'Unknown error');
    }
  };

  const chooseBatch = (id: number) => {
    if (!form) return;
    const b = batches.find((x) => x.id === id);
    setForm({
      ...form,
      batch_id: id,
      monthly_fee: form.id === undefined && b ? String(b.monthly_fee) : form.monthly_fee,
    });
  };

  return (
    <Screen>
      <Header
        title="Students"
        subtitle={`${students.filter((x) => x.active === 1).length} active`}
        right={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small variant="ghost" icon="layers" label="Batches" onPress={() => setBatchSheet(true)} />
            <Button small variant="soft" icon="document-text" label="CSV" onPress={() => void importCsv()} />
          </View>
        }
      />
      <View style={{ paddingHorizontal: 16 }}>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search name, parent or phone"
            placeholderTextColor="#94A3B8"
            style={{ flex: 1, marginLeft: 8, color: colors.text, fontSize: 15 }}
          />
        </View>
        <ChipRow<number>
          options={[{ key: ALL, label: 'All' }, ...batches.map((b) => ({ key: b.id, label: b.name }))]}
          value={filter}
          onChange={setFilter}
        />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }} keyboardShouldPersistTaps="handled">
        {visible.length === 0 ? <EmptyState icon="people-outline" text="No students found." /> : null}
        {visible.map((st) => (
          <Pressable key={st.id} onPress={() => openEdit(st)}>
            <Card style={st.active === 1 ? undefined : { opacity: 0.55 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{st.name.charAt(0).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.name}>{st.name}</Text>
                  <Text style={styles.meta}>
                    {st.parent_name ? `${st.parent_name} | ` : ''}
                    {st.parent_phone}
                  </Text>
                  <Text style={styles.meta}>
                    {st.batch_name ?? 'No batch'} | {formatINR(st.monthly_fee)}/month
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Pill label={st.registration_fee_paid === 1 ? 'REG PAID' : 'REG DUE'} tone={st.registration_fee_paid === 1 ? 'green' : 'red'} />
                  {st.active === 0 ? <Pill label="INACTIVE" tone="slate" /> : null}
                </View>
              </View>
            </Card>
          </Pressable>
        ))}
      </ScrollView>

      <Pressable style={styles.fab} onPress={() => setForm(emptyStudent(batches))}>
        <Ionicons name="add" size={30} color="#FFFFFF" />
      </Pressable>

      <Sheet visible={form !== null} title={form && form.id !== undefined ? 'Edit Student' : 'Add Student'} onClose={() => setForm(null)}>
        {form ? (
          <View>
            <Field label="Student name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} placeholder="e.g. Aarav Krishnan" />
            <Field label="Parent name" value={form.parent_name} onChangeText={(v) => setForm({ ...form, parent_name: v })} placeholder="e.g. Krishnan M" />
            <Field
              label="Parent phone (10-digit)"
              value={form.parent_phone}
              onChangeText={(v) => setForm({ ...form, parent_phone: v.replace(/\D/g, '').slice(0, 10) })}
              keyboardType="phone-pad"
              placeholder="9876543210"
              maxLength={10}
            />
            <Text style={styles.fieldLabel}>Batch</Text>
            {batches.length === 0 ? (
              <Text style={{ color: colors.red, marginBottom: 12 }}>Add a batch first using the Batches button.</Text>
            ) : (
              <View style={{ marginBottom: 12 }}>
                <ChipRow<number>
                  options={batches.map((b) => ({ key: b.id, label: b.name }))}
                  value={form.batch_id}
                  onChange={chooseBatch}
                />
              </View>
            )}
            <Field
              label="Monthly fee (INR)"
              value={form.monthly_fee}
              onChangeText={(v) => setForm({ ...form, monthly_fee: v.replace(/[^0-9.]/g, '') })}
              keyboardType="numeric"
            />
            <Field label="Joined date (YYYY-MM-DD)" value={form.joined_date} onChangeText={(v) => setForm({ ...form, joined_date: v })} />
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Registration fee paid</Text>
              <Switch
                value={form.registration_fee_paid}
                onValueChange={(v) => setForm({ ...form, registration_fee_paid: v })}
                trackColor={{ true: colors.green, false: '#CBD5E1' }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Active student</Text>
              <Switch
                value={form.active}
                onValueChange={(v) => setForm({ ...form, active: v })}
                trackColor={{ true: colors.green, false: '#CBD5E1' }}
              />
            </View>
            <Button
                label={busy ? 'Saving...' : 'Save Student'}
                icon="checkmark"
                onPress={() => void submit()}
                disabled={busy}
                style={{ marginTop: 8 }}
            />

{form.id !== undefined ? (
  <Button
    label="Delete Student"
    variant="ghost"
    onPress={confirmDelete}
    style={{ marginTop: 8 }}
  />
) : null}
          </View>
        ) : null}
      </Sheet>

      <Sheet visible={batchSheet} title="Manage Batches" onClose={() => { setBatchSheet(false); setBatchForm(emptyBatch); }}>
        {batches.map((b) => (
          <Pressable
            key={b.id}
            onPress={() =>
              setBatchForm({
                id: b.id,
                name: b.name,
                subject: b.subject,
                tutor_name: b.tutor_name,
                monthly_fee: String(b.monthly_fee),
                registration_fee: String(b.registration_fee),
              })
            }
            style={styles.batchRow}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{b.name}</Text>
              <Text style={styles.meta}>
                {b.tutor_name || 'No tutor'} | {formatINR(b.monthly_fee)}/month
              </Text>
            </View>
            <Ionicons name="create-outline" size={20} color={colors.muted} />
          </Pressable>
        ))}
        <Text style={[styles.fieldLabel, { marginTop: 14, fontSize: 14, color: colors.text }]}>
          {batchForm.id !== undefined ? 'Edit batch' : 'Add new batch'}
        </Text>
        <Field label="Batch name" value={batchForm.name} onChangeText={(v) => setBatchForm({ ...batchForm, name: v })} placeholder="e.g. Class 11 Chemistry" />
        <Field label="Subject" value={batchForm.subject} onChangeText={(v) => setBatchForm({ ...batchForm, subject: v })} />
        <Field label="Tutor name" value={batchForm.tutor_name} onChangeText={(v) => setBatchForm({ ...batchForm, tutor_name: v })} />
        <Field
          label="Monthly fee (INR)"
          value={batchForm.monthly_fee}
          onChangeText={(v) => setBatchForm({ ...batchForm, monthly_fee: v.replace(/[^0-9.]/g, '') })}
          keyboardType="numeric"
        />
        <Field
          label="Registration fee (INR)"
          value={batchForm.registration_fee}
          onChangeText={(v) => setBatchForm({ ...batchForm, registration_fee: v.replace(/[^0-9.]/g, '') })}
          keyboardType="numeric"
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label={batchForm.id !== undefined ? 'Update Batch' : 'Add Batch'} icon="checkmark" onPress={() => void submitBatch()} style={{ flex: 1 }} />
          {batchForm.id !== undefined ? (
            <Button label="New" variant="ghost" onPress={() => setBatchForm(emptyBatch)} />
          ) : null}
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: RADIUS,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 8,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.primary, fontWeight: '800', fontSize: 18 },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12.5, color: colors.muted, marginTop: 2 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  fieldLabel: { fontSize: 12.5, fontWeight: '600', color: colors.muted, marginBottom: 5 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  switchLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  batchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: RADIUS - 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
});
