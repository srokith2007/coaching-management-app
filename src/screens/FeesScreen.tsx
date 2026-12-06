import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import QRCode from 'react-native-qrcode-svg';
import {
  currentMonthYear,
  DEFAULT_SETTINGS,
  getFeeRecords,
  getLastPaymentId,
  getSettings,
  recordPayment,
} from '../database/db';
import type { FeeRecordView, FeeStatus, Settings } from '../types';
import {
  buildUpiUri,
  feeReminderMessage,
  formatINR,
  monthLabel,
  openWhatsApp,
  shareReceipt,
  shiftMonth,
} from '../utils/actions';
import { colors, RADIUS } from '../utils/theme';
import { Button, Card, ChipRow, EmptyState, Field, Header, Pill, Screen, Sheet } from '../components/ui';

type StatusFilter = 'ALL' | FeeStatus;
type QrMode = 'UPI' | 'STATIC';

export default function FeesScreen() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [month, setMonth] = useState<string>(currentMonthYear());
  const [allMonths, setAllMonths] = useState<boolean>(false);
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [records, setRecords] = useState<FeeRecordView[]>([]);
  const [collect, setCollect] = useState<FeeRecordView | null>(null);
  const [amountText, setAmountText] = useState<string>('');
  const [qrMode, setQrMode] = useState<QrMode>('UPI');
  const [busy, setBusy] = useState<boolean>(false);

  const load = useCallback(async () => {
    const [st, recs] = await Promise.all([getSettings(), getFeeRecords(allMonths ? null : month)]);
    setSettings(st);
    setRecords(recs);
  }, [month, allMonths]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const shown = useMemo(() => {
    let list = records;
    if (allMonths) list = list.filter((r) => r.status !== 'PAID');
    if (filter !== 'ALL') list = list.filter((r) => r.status === filter);
    return list;
  }, [records, filter, allMonths]);

  const totals = useMemo(() => {
    const due = shown.reduce((a, r) => a + r.total_amount, 0);
    const paid = shown.reduce((a, r) => a + r.amount_paid, 0);
    return { due, paid, pending: due - paid };
  }, [shown]);

  const openCollect = (rec: FeeRecordView) => {
    setCollect(rec);
    setAmountText(String(Math.round((rec.total_amount - rec.amount_paid) * 100) / 100));
    setQrMode('UPI');
  };

  const markPaid = async () => {
    if (!collect) return;
    const balance = collect.total_amount - collect.amount_paid;
    const amt = Number(amountText);
    if (!Number.isFinite(amt) || amt <= 0) {
      Alert.alert('Invalid amount', 'Enter the amount received.');
      return;
    }
    if (amt > balance + 0.001) {
      Alert.alert('Amount too high', `The balance due is only ${formatINR(balance)}.`);
      return;
    }
    setBusy(true);
    try {
      const paymentId = await recordPayment(collect.id, amt);
      setCollect(null);
      await load();
      Alert.alert('Payment recorded', `${formatINR(amt)} received from ${collect.student_name}.`, [
        { text: 'Later', style: 'cancel' },
        {
          text: 'Share Receipt',
          onPress: () => {
            void shareReceipt(paymentId);
          },
        },
      ]);
    } catch (e) {
      Alert.alert('Could not save payment', e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  };

  const sendReceipt = async (rec: FeeRecordView) => {
    const id = await getLastPaymentId(rec.id);
    if (id === null) {
      Alert.alert('No payment yet', 'There is no payment to generate a receipt for.');
      return;
    }
    await shareReceipt(id);
  };

  const amountNum = Number(amountText);
  const qrAmount = Number.isFinite(amountNum) && amountNum > 0 ? amountNum : collect ? collect.total_amount - collect.amount_paid : 0;
  const tone = (st: FeeStatus): 'green' | 'red' | 'amber' => (st === 'PAID' ? 'green' : st === 'PARTIAL' ? 'amber' : 'red');

  return (
    <Screen>
      <Header title="Fees" subtitle={allMonths ? 'All outstanding dues' : monthLabel(month)} />
      <View style={{ paddingHorizontal: 16 }}>
        <View style={styles.monthRow}>
          <Pressable
            disabled={allMonths}
            onPress={() => setMonth(shiftMonth(month, -1))}
            hitSlop={10}
            style={[styles.navBtn, allMonths ? { opacity: 0.3 } : null]}
          >
            <Ionicons name="chevron-back" size={20} color={colors.text} />
          </Pressable>
          <Text style={styles.monthText}>{allMonths ? 'All months' : monthLabel(month)}</Text>
          <Pressable
            disabled={allMonths || month >= currentMonthYear()}
            onPress={() => setMonth(shiftMonth(month, 1))}
            hitSlop={10}
            style={[styles.navBtn, allMonths || month >= currentMonthYear() ? { opacity: 0.3 } : null]}
          >
            <Ionicons name="chevron-forward" size={20} color={colors.text} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Button small variant={allMonths ? 'primary' : 'ghost'} label="All dues" icon="list" onPress={() => setAllMonths(!allMonths)} />
        </View>
        <ChipRow<StatusFilter>
          options={[
            { key: 'ALL', label: 'All' },
            { key: 'PENDING', label: 'Pending' },
            { key: 'PARTIAL', label: 'Partial' },
            { key: 'PAID', label: 'Paid' },
          ]}
          value={filter}
          onChange={setFilter}
        />
        <View style={styles.totalsRow}>
          <View style={[styles.totalBox, { backgroundColor: colors.primarySoft }]}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{formatINR(totals.due)}</Text>
          </View>
          <View style={[styles.totalBox, { backgroundColor: colors.greenSoft }]}>
            <Text style={styles.totalLabel}>Collected</Text>
            <Text style={[styles.totalValue, { color: colors.green }]}>{formatINR(totals.paid)}</Text>
          </View>
          <View style={[styles.totalBox, { backgroundColor: colors.redSoft }]}>
            <Text style={styles.totalLabel}>Pending</Text>
            <Text style={[styles.totalValue, { color: colors.red }]}>{formatINR(totals.pending)}</Text>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {shown.length === 0 ? <EmptyState icon="wallet-outline" text="No fee records to show." /> : null}
        {shown.map((rec) => {
          const balance = rec.total_amount - rec.amount_paid;
          return (
            <Card key={rec.id}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{rec.student_name}</Text>
                  <Text style={styles.meta}>
                    {rec.batch_name} | {rec.fee_type === 'MONTHLY' ? `${monthLabel(rec.month_year)} fee` : 'Registration fee'}
                  </Text>
                  <Text style={styles.amounts}>
                    {formatINR(rec.amount_paid)} paid of {formatINR(rec.total_amount)}
                  </Text>
                </View>
                <Pill label={rec.status} tone={tone(rec.status)} />
              </View>
              {balance > 0 ? (
                <Text style={[styles.balance, { color: colors.red }]}>Balance due: {formatINR(balance)}</Text>
              ) : null}
              <View style={styles.actions}>
                {balance > 0 ? (
                  <Button small variant="success" icon="cash" label="Collect" onPress={() => openCollect(rec)} />
                ) : null}
                {rec.amount_paid > 0 ? (
                  <Button small variant="soft" icon="receipt" label="Receipt" onPress={() => void sendReceipt(rec)} />
                ) : null}
                {balance > 0 ? (
                  <Button
                    small
                    variant="ghost"
                    icon="logo-whatsapp"
                    label="Remind"
                    onPress={() => {
                      void openWhatsApp(rec.parent_phone, feeReminderMessage(settings, rec));
                    }}
                  />
                ) : null}
              </View>
            </Card>
          );
        })}
      </ScrollView>

      <Sheet visible={collect !== null} title="Collect Fee" onClose={() => setCollect(null)}>
        {collect ? (
          <View>
            <Text style={styles.name}>{collect.student_name}</Text>
            <Text style={styles.meta}>
              {collect.batch_name} | {collect.fee_type === 'MONTHLY' ? `${monthLabel(collect.month_year)} fee` : 'Registration fee'}
            </Text>
            <Text style={[styles.balance, { color: colors.red, marginBottom: 12 }]}>
              Balance due: {formatINR(collect.total_amount - collect.amount_paid)}
            </Text>

            {settings.static_qr_uri ? (
              <View style={{ marginBottom: 8 }}>
                <ChipRow<QrMode>
                  options={[
                    { key: 'UPI', label: 'Dynamic UPI QR' },
                    { key: 'STATIC', label: 'Uploaded QR' },
                  ]}
                  value={qrMode}
                  onChange={setQrMode}
                />
              </View>
            ) : null}

            <View style={styles.qrBox}>
              {qrMode === 'STATIC' && settings.static_qr_uri ? (
                <Image source={{ uri: settings.static_qr_uri }} style={{ width: 220, height: 220 }} resizeMode="contain" />
              ) : settings.upi_id.trim() ? (
                <>
                  <QRCode value={buildUpiUri(settings, qrAmount, collect.month_year)} size={200} />
                  <Text style={styles.qrCaption}>
                    Scan to pay {formatINR(qrAmount)} to {settings.upi_id.trim()}
                  </Text>
                </>
              ) : (
                <Text style={{ color: colors.muted, textAlign: 'center' }}>
                  Add your UPI ID in Settings to show a payment QR code.
                </Text>
              )}
            </View>

            <Field
              label="Amount received (INR) - full or partial"
              value={amountText}
              onChangeText={(v) => setAmountText(v.replace(/[^0-9.]/g, ''))}
              keyboardType="numeric"
            />
            <Button
              label={busy ? 'Saving...' : 'Mark as Paid'}
              variant="success"
              icon="checkmark-circle"
              onPress={() => void markPaid()}
              disabled={busy}
            />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  navBtn: { padding: 8, borderRadius: 20, backgroundColor: '#F1F5F9' },
  monthText: { fontSize: 16, fontWeight: '800', color: colors.text, marginHorizontal: 12, minWidth: 90, textAlign: 'center' },
  totalsRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  totalBox: { flex: 1, borderRadius: RADIUS - 2, padding: 10 },
  totalLabel: { fontSize: 11.5, color: colors.muted, fontWeight: '700' },
  totalValue: { fontSize: 15, fontWeight: '800', color: colors.text, marginTop: 2 },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12.5, color: colors.muted, marginTop: 2 },
  amounts: { fontSize: 13, color: colors.text, marginTop: 6, fontWeight: '600' },
  balance: { fontSize: 14, fontWeight: '800', marginTop: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  qrBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: RADIUS,
    padding: 16,
    marginBottom: 14,
    minHeight: 120,
  },
  qrCaption: { marginTop: 10, color: colors.muted, fontSize: 12.5, textAlign: 'center' },
});
