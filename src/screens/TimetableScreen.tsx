import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import {
  DEFAULT_SETTINGS,
  deleteSlot,
  findClashes,
  getBatches,
  getSettings,
  getTimetable,
  saveSlot,
} from '../database/db';
import { DAYS } from '../types';
import type { Batch, DayOfWeek, Settings, TimetableSlotView } from '../types';
import { openWhatsApp, timetableMessage } from '../utils/actions';
import { colors, RADIUS } from '../utils/theme';
import { Button, Card, ChipRow, EmptyState, Field, Header, Screen, Sheet } from '../components/ui';

interface SlotForm {
  id?: number;
  batch_id: number;
  day: DayOfWeek;
  start: string;
  end: string;
  tutor: string;
  room: string;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function reasonFor(c: TimetableSlotView, f: SlotForm): string {
  const reasons: string[] = [];
  if (f.tutor.trim() && c.tutor_name.trim().toLowerCase() === f.tutor.trim().toLowerCase()) {
    reasons.push(`Tutor "${c.tutor_name}" is already teaching`);
  }
  if (f.room.trim() && c.room.trim().toLowerCase() === f.room.trim().toLowerCase()) {
    reasons.push(`${c.room} is already booked`);
  }
  if (c.batch_id === f.batch_id) {
    reasons.push('This batch already has a class');
  }
  return reasons.join('. ');
}

export default function TimetableScreen() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState<number | null>(null);
  const [slots, setSlots] = useState<TimetableSlotView[]>([]);
  const [form, setForm] = useState<SlotForm | null>(null);
  const [clashes, setClashes] = useState<TimetableSlotView[]>([]);
  const [tick, setTick] = useState<number>(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const [st, bs] = await Promise.all([getSettings(), getBatches()]);
        if (!active) return;
        setSettings(st);
        setBatches(bs);
        setBatchId((cur) => (cur !== null && bs.some((b) => b.id === cur) ? cur : bs.length > 0 ? bs[0].id : null));
        setTick((t) => t + 1);
      })();
      return () => {
        active = false;
      };
    }, [])
  );

  useEffect(() => {
    let active = true;
    (async () => {
      if (batchId === null) {
        setSlots([]);
        return;
      }
      const list = await getTimetable(batchId);
      if (active) setSlots(list);
    })();
    return () => {
      active = false;
    };
  }, [batchId, tick]);

  const batch = batches.find((b) => b.id === batchId) ?? null;

  const openAdd = () => {
    if (!batch) {
      Alert.alert('No batch', 'Add a batch in the Students tab first.');
      return;
    }
    setForm({ batch_id: batch.id, day: 'Mon', start: '17:00', end: '18:00', tutor: batch.tutor_name, room: '' });
  };

  const openEdit = (sl: TimetableSlotView) =>
    setForm({
      id: sl.id,
      batch_id: sl.batch_id,
      day: sl.day_of_week,
      start: sl.start_time,
      end: sl.end_time,
      tutor: sl.tutor_name,
      room: sl.room,
    });

  const chooseBatch = (id: number) => {
    if (!form) return;
    const b = batches.find((x) => x.id === id);
    setForm({ ...form, batch_id: id, tutor: form.tutor.trim() === '' && b ? b.tutor_name : form.tutor });
  };

  const submit = async () => {
    if (!form) return;
    if (!TIME_RE.test(form.start) || !TIME_RE.test(form.end)) {
      Alert.alert('Invalid time', 'Use 24-hour HH:MM format, e.g. 17:30.');
      return;
    }
    if (form.start >= form.end) {
      Alert.alert('Invalid time', 'End time must be after start time.');
      return;
    }
    try {
      const found = await findClashes({
        id: form.id,
        batch_id: form.batch_id,
        day_of_week: form.day,
        start_time: form.start,
        end_time: form.end,
        tutor_name: form.tutor,
        room: form.room,
      });
      if (found.length > 0) {
        setClashes(found);
        return;
      }
      await saveSlot({
        id: form.id,
        batch_id: form.batch_id,
        day_of_week: form.day,
        start_time: form.start,
        end_time: form.end,
        tutor_name: form.tutor,
        room: form.room,
      });
      setForm(null);
      setBatchId(form.batch_id);
      setTick((t) => t + 1);
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Unknown error');
    }
  };

  const remove = (sl: TimetableSlotView) => {
    Alert.alert('Delete class?', `${sl.day_of_week} ${sl.start_time} - ${sl.end_time}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await deleteSlot(sl.id);
            setTick((t) => t + 1);
          })();
        },
      },
    ]);
  };

  return (
    <Screen>
      <Header
        title="Timetable"
        subtitle={batch ? batch.name : 'No batches yet'}
        right={<Button small icon="add" label="Add Slot" onPress={openAdd} />}
      />
      <View style={{ paddingHorizontal: 16 }}>
        <ChipRow<number>
          options={batches.map((b) => ({ key: b.id, label: b.name }))}
          value={batchId}
          onChange={setBatchId}
        />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {batch ? (
          <Button
            variant="success"
            icon="logo-whatsapp"
            label="Share Timetable on WhatsApp"
            onPress={() => {
              void openWhatsApp(null, timetableMessage(settings, batch, slots));
            }}
            style={{ marginBottom: 14 }}
          />
        ) : null}
        {slots.length === 0 ? <EmptyState icon="calendar-outline" text="No classes scheduled for this batch." /> : null}
        {DAYS.map((day) => {
          const daySlots = slots.filter((x) => x.day_of_week === day);
          if (daySlots.length === 0) return null;
          return (
            <View key={day} style={{ marginBottom: 6 }}>
              <Text style={styles.day}>{day}</Text>
              {daySlots.map((sl) => (
                <Pressable key={sl.id} onPress={() => openEdit(sl)}>
                  <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View style={styles.timeBox}>
                      <Text style={styles.time}>{sl.start_time}</Text>
                      <Text style={styles.timeSub}>{sl.end_time}</Text>
                    </View>
                    <View style={{ flex: 1, marginLeft: 14 }}>
                      <Text style={styles.tutor}>{sl.tutor_name || 'Tutor not set'}</Text>
                      <Text style={styles.room}>{sl.room || 'Room not set'}</Text>
                    </View>
                    <Pressable onPress={() => remove(sl)} hitSlop={10}>
                      <Ionicons name="trash-outline" size={20} color={colors.red} />
                    </Pressable>
                  </Card>
                </Pressable>
              ))}
            </View>
          );
        })}
      </ScrollView>

      <Sheet visible={form !== null} title={form && form.id !== undefined ? 'Edit Class Slot' : 'Add Class Slot'} onClose={() => setForm(null)}>
        {form ? (
          <View>
            <Text style={styles.label}>Batch</Text>
            <View style={{ marginBottom: 12 }}>
              <ChipRow<number> options={batches.map((b) => ({ key: b.id, label: b.name }))} value={form.batch_id} onChange={chooseBatch} />
            </View>
            <Text style={styles.label}>Day</Text>
            <View style={{ marginBottom: 12 }}>
              <ChipRow<DayOfWeek>
                options={DAYS.map((d) => ({ key: d, label: d }))}
                value={form.day}
                onChange={(d) => setForm({ ...form, day: d })}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Field label="Start (HH:MM)" value={form.start} onChangeText={(v) => setForm({ ...form, start: v })} placeholder="17:00" maxLength={5} />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="End (HH:MM)" value={form.end} onChangeText={(v) => setForm({ ...form, end: v })} placeholder="18:30" maxLength={5} />
              </View>
            </View>
            <Field label="Tutor name" value={form.tutor} onChangeText={(v) => setForm({ ...form, tutor: v })} />
            <Field label="Room" value={form.room} onChangeText={(v) => setForm({ ...form, room: v })} placeholder="e.g. Room 1" />
            <Button label="Save Slot" icon="checkmark" onPress={() => void submit()} style={{ marginTop: 6 }} />
          </View>
        ) : null}
      </Sheet>

      <Sheet visible={clashes.length > 0} tone="danger" title="Schedule Conflict" onClose={() => setClashes([])}>
        <View style={styles.warnBox}>
          <Ionicons name="warning" size={28} color={colors.red} />
          <Text style={styles.warnText}>
            This slot overlaps with an existing class, so it was not saved. Change the time, tutor or room and try again.
          </Text>
        </View>
        {form
          ? clashes.map((c) => (
              <View key={c.id} style={styles.clashRow}>
                <Text style={styles.clashTitle}>
                  {c.day_of_week} {c.start_time} - {c.end_time} | {c.batch_name ?? 'Batch'}
                </Text>
                <Text style={styles.clashSub}>
                  {c.tutor_name || 'No tutor'} | {c.room || 'No room'}
                </Text>
                <Text style={styles.clashReason}>{reasonFor(c, form)}</Text>
              </View>
            ))
          : null}
        <Button label="Go Back and Edit" variant="danger" onPress={() => setClashes([])} style={{ marginTop: 10 }} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  day: { fontSize: 14, fontWeight: '800', color: colors.primary, marginBottom: 8, marginTop: 4 },
  timeBox: { backgroundColor: colors.primarySoft, borderRadius: RADIUS - 4, paddingVertical: 8, paddingHorizontal: 12, alignItems: 'center' },
  time: { fontSize: 16, fontWeight: '800', color: colors.primary },
  timeSub: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  tutor: { fontSize: 15.5, fontWeight: '700', color: colors.text },
  room: { fontSize: 13, color: colors.muted, marginTop: 2 },
  label: { fontSize: 12.5, fontWeight: '600', color: colors.muted, marginBottom: 5 },
  warnBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.redSoft, borderRadius: RADIUS, padding: 14, marginBottom: 12 },
  warnText: { flex: 1, marginLeft: 12, color: colors.text, fontSize: 14, lineHeight: 20 },
  clashRow: { borderWidth: 1, borderColor: '#FECACA', borderRadius: RADIUS - 4, padding: 12, marginBottom: 8 },
  clashTitle: { fontWeight: '800', color: colors.text, fontSize: 14 },
  clashSub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  clashReason: { color: colors.red, fontWeight: '700', fontSize: 13, marginTop: 4 },
});
