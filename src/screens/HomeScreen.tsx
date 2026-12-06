import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import {
  DEFAULT_SETTINGS,
  getActiveStudentsByBatch,
  getAttendance,
  getBatches,
  getDashboardStats,
  getSettings,
  saveAttendance,
  todayStr,
} from '../database/db';
import type { AttendanceStatus, Batch, DashboardStats, Settings, StudentWithBatch } from '../types';
import { absentMessage, formatDate, formatINR, openWhatsApp, shiftDate } from '../utils/actions';
import { colors, RADIUS } from '../utils/theme';
import { Button, Card, ChipRow, EmptyState, Screen } from '../components/ui';

export default function HomeScreen() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState<number | null>(null);
  const [date, setDate] = useState<string>(todayStr());
  const [students, setStudents] = useState<StudentWithBatch[]>([]);
  const [marks, setMarks] = useState<Record<number, AttendanceStatus>>({});
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [alreadySaved, setAlreadySaved] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [tick, setTick] = useState<number>(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const [st, bs, ds] = await Promise.all([getSettings(), getBatches(), getDashboardStats()]);
        if (!active) return;
        setSettings(st);
        setBatches(bs);
        setStats(ds);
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
        setStudents([]);
        setMarks({});
        setAlreadySaved(false);
        return;
      }
      const list = await getActiveStudentsByBatch(batchId);
      const saved = await getAttendance(batchId, date);
      if (!active) return;
      const m: Record<number, AttendanceStatus> = {};
      list.forEach((st) => {
        m[st.id] = 'PRESENT';
      });
      saved.forEach((a) => {
        m[a.student_id] = a.status;
      });
      setStudents(list);
      setMarks(m);
      setAlreadySaved(saved.length > 0);
    })();
    return () => {
      active = false;
    };
  }, [batchId, date, tick]);

  const toggle = (id: number) => {
    setMarks((prev) => ({ ...prev, [id]: prev[id] === 'ABSENT' ? 'PRESENT' : 'ABSENT' }));
  };

  const markAll = () => {
    const m: Record<number, AttendanceStatus> = {};
    students.forEach((st) => {
      m[st.id] = 'PRESENT';
    });
    setMarks(m);
  };

  const save = async () => {
    if (batchId === null || students.length === 0) return;
    setSaving(true);
    try {
      await saveAttendance(
        batchId,
        date,
        students.map((st) => ({ student_id: st.id, status: marks[st.id] ?? 'PRESENT' }))
      );
      setAlreadySaved(true);
      Alert.alert('Saved', `Attendance saved for ${formatDate(date)}.`);
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setSaving(false);
    }
  };

  const batch = batches.find((b) => b.id === batchId) ?? null;
  const absentCount = students.filter((st) => marks[st.id] === 'ABSENT').length;
  const presentCount = students.length - absentCount;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <View style={styles.brandRow}>
          {settings.logo_uri ? (
            <Image source={{ uri: settings.logo_uri }} style={styles.logo} />
          ) : (
            <View style={[styles.logo, { backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }]}>
              <Ionicons name="school" size={28} color={colors.primary} />
            </View>
          )}
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.brand}>{settings.centre_name}</Text>
            <Text style={styles.tag}>{settings.tagline}</Text>
          </View>
        </View>

        <View style={styles.statsGrid}>
          <StatTile icon="people" label="Active Students" value={String(stats?.activeStudents ?? 0)} bg={colors.primarySoft} fg={colors.primary} />
          <StatTile icon="alert-circle" label="Pending Fees" value={formatINR(stats?.totalPending ?? 0)} bg={colors.redSoft} fg={colors.red} />
          <StatTile icon="checkmark-circle" label="Collected (Month)" value={formatINR(stats?.collectedThisMonth ?? 0)} bg={colors.greenSoft} fg={colors.green} />
          <StatTile icon="time" label="Classes Today" value={String(stats?.classesToday ?? 0)} bg={colors.amberSoft} fg={colors.amber} />
        </View>

        <Text style={styles.section}>Daily Attendance</Text>
        <Card>
          {batches.length === 0 ? (
            <EmptyState icon="school-outline" text="No batches yet. Add one from the Students tab." />
          ) : (
            <>
              <ChipRow<number>
                options={batches.map((b) => ({ key: b.id, label: b.name }))}
                value={batchId}
                onChange={setBatchId}
              />
              <View style={styles.dateRow}>
                <Pressable onPress={() => setDate(shiftDate(date, -1))} hitSlop={10} style={styles.dateBtn}>
                  <Ionicons name="chevron-back" size={20} color={colors.text} />
                </Pressable>
                <Pressable onPress={() => setDate(todayStr())} style={{ alignItems: 'center' }}>
                  <Text style={styles.dateText}>{formatDate(date)}</Text>
                  <Text style={styles.dateHint}>{date === todayStr() ? 'Today' : 'Tap for today'}</Text>
                </Pressable>
                <Pressable onPress={() => setDate(shiftDate(date, 1))} hitSlop={10} style={styles.dateBtn}>
                  <Ionicons name="chevron-forward" size={20} color={colors.text} />
                </Pressable>
              </View>
              {students.length > 0 ? (
                <View style={styles.summaryRow}>
                  <Text style={[styles.summaryText, { color: colors.green }]}>Present {presentCount}</Text>
                  <Text style={[styles.summaryText, { color: colors.red }]}>Absent {absentCount}</Text>
                  {alreadySaved ? <Text style={styles.summaryText}>Saved</Text> : null}
                  <View style={{ flex: 1 }} />
                  <Pressable onPress={markAll} hitSlop={8}>
                    <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>All present</Text>
                  </Pressable>
                </View>
              ) : null}
            </>
          )}
        </Card>

        {batchId !== null && students.length === 0 ? (
          <EmptyState icon="people-outline" text="No active students in this batch." />
        ) : null}

        {students.map((st) => {
          const absent = marks[st.id] === 'ABSENT';
          return (
            <Pressable
              key={st.id}
              onPress={() => toggle(st.id)}
              style={[
                styles.studentCard,
                { backgroundColor: absent ? colors.redSoft : colors.greenSoft, borderColor: absent ? '#FECACA' : '#BBF0DA' },
              ]}
            >
              <Ionicons
                name={absent ? 'close-circle' : 'checkmark-circle'}
                size={30}
                color={absent ? colors.red : colors.green}
              />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.studentName}>{st.name}</Text>
                <Text style={[styles.studentStatus, { color: absent ? colors.red : colors.green }]}>
                  {absent ? 'ABSENT' : 'PRESENT'}
                </Text>
              </View>
              {absent ? (
                <Button
                  small
                  variant="success"
                  icon="logo-whatsapp"
                  label="WhatsApp Parent"
                  onPress={() => {
                    void openWhatsApp(st.parent_phone, absentMessage(settings, st, batch ? batch.name : '', date));
                  }}
                />
              ) : null}
            </Pressable>
          );
        })}

        {students.length > 0 ? (
          <Button
            label={saving ? 'Saving...' : alreadySaved ? 'Update Attendance' : 'Save Attendance'}
            icon="save"
            onPress={() => {
              void save();
            }}
            disabled={saving}
            style={{ marginTop: 8 }}
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function StatTile({
  icon,
  label,
  value,
  bg,
  fg,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  bg: string;
  fg: string;
}) {
  return (
    <View style={[styles.tile, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={22} color={fg} />
      <Text style={[styles.tileValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brandRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  logo: { width: 54, height: 54, borderRadius: RADIUS },
  brand: { fontSize: 20, fontWeight: '800', color: colors.text },
  tag: { fontSize: 13, color: colors.muted, marginTop: 2 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  tile: { width: '48.5%', borderRadius: RADIUS, padding: 14, marginBottom: 10 },
  tileValue: { fontSize: 20, fontWeight: '800', marginTop: 8 },
  tileLabel: { fontSize: 12, color: colors.muted, marginTop: 2, fontWeight: '600' },
  section: { fontSize: 17, fontWeight: '800', color: colors.text, marginTop: 10, marginBottom: 10 },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  dateBtn: { padding: 8, borderRadius: 20, backgroundColor: '#F1F5F9' },
  dateText: { fontSize: 16, fontWeight: '800', color: colors.text },
  dateHint: { fontSize: 11.5, color: colors.muted, marginTop: 1 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 14 },
  summaryText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  studentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: RADIUS,
    borderWidth: 1,
    marginBottom: 10,
  },
  studentName: { fontSize: 16, fontWeight: '700', color: colors.text },
  studentStatus: { fontSize: 11.5, fontWeight: '800', marginTop: 2 },
});
