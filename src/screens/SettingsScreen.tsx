import React, { useCallback, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { DEFAULT_SETTINGS, getSettings, restoreAllTables, saveSettings } from '../database/db';
import type { Settings } from '../types';
import { exportBackup, pickAndPersistImage, pickBackupFile } from '../utils/actions';
import { colors, RADIUS } from '../utils/theme';
import { Button, Card, Field, Header, Screen } from '../components/ui';

export default function SettingsScreen() {
  const [form, setForm] = useState<Settings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState<boolean>(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getSettings().then((s) => {
        if (active) setForm(s);
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const pick = async (target: 'logo_uri' | 'static_qr_uri') => {
    try {
      const uri = await pickAndPersistImage(target === 'logo_uri' ? 'logo' : 'upi_qr');
      if (uri) set(target, uri);
    } catch (e) {
      Alert.alert('Could not pick image', e instanceof Error ? e.message : 'Unknown error');
    }
  };

  const save = async () => {
    if (!form.centre_name.trim()) {
      Alert.alert('Missing name', 'Centre name cannot be empty.');
      return;
    }
    const upi = form.upi_id.trim();
    if (upi && !/^[\w.\-]{2,}@[A-Za-z]{2,}$/.test(upi)) {
      Alert.alert('Invalid UPI ID', 'A UPI ID looks like name@bank, e.g. marksacademy@okicici.');
      return;
    }
    setSaving(true);
    try {
      await saveSettings({
        ...form,
        centre_name: form.centre_name.trim(),
        tagline: form.tagline.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        upi_id: upi,
        upi_payee_name: form.upi_payee_name.trim() || form.centre_name.trim(),
      });
      Alert.alert('Saved', 'Settings updated.');
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setSaving(false);
    }
  };

  const doExport = async () => {
    try {
      await exportBackup();
    } catch (e) {
      Alert.alert('Backup failed', e instanceof Error ? e.message : 'Unknown error');
    }
  };

  const doRestore = async () => {
    try {
      const backup = await pickBackupFile();
      if (!backup) return;
      const when = backup.exported_at ? new Date(backup.exported_at).toLocaleString() : 'unknown date';
      Alert.alert(
        'Restore backup?',
        `This will replace ALL current data with the backup from ${when} (${backup.tables.students.length} students, ${backup.tables.fee_records.length} fee records).`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            style: 'destructive',
            onPress: () => {
              void (async () => {
                try {
                  await restoreAllTables(backup);
                  setForm(await getSettings());
                  Alert.alert('Restored', 'All data has been restored from the backup.');
                } catch (e) {
                  Alert.alert('Restore failed', e instanceof Error ? e.message : 'Unknown error');
                }
              })();
            },
          },
        ]
      );
    } catch (e) {
      Alert.alert('Invalid backup', e instanceof Error ? e.message : 'Unknown error');
    }
  };

  return (
    <Screen>
      <Header title="Settings" subtitle="Branding, UPI and backup" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <Text style={styles.section}>Centre Branding</Text>
        <Card>
          <View style={styles.logoRow}>
            {form.logo_uri ? (
              <Image source={{ uri: form.logo_uri }} style={styles.logo} />
            ) : (
              <View style={[styles.logo, styles.logoEmpty]}>
                <Ionicons name="image-outline" size={26} color={colors.muted} />
              </View>
            )}
            <View style={{ flex: 1, marginLeft: 14, gap: 8 }}>
              <Button small variant="soft" icon="image" label="Choose Logo" onPress={() => void pick('logo_uri')} />
              {form.logo_uri ? <Button small variant="ghost" label="Remove Logo" onPress={() => set('logo_uri', null)} /> : null}
            </View>
          </View>
          <Field label="Centre name" value={form.centre_name} onChangeText={(v) => set('centre_name', v)} />
          <Field label="Tagline" value={form.tagline} onChangeText={(v) => set('tagline', v)} />
          <Field label="Phone" value={form.phone} onChangeText={(v) => set('phone', v)} keyboardType="phone-pad" />
          <Field label="Address" value={form.address} onChangeText={(v) => set('address', v)} multiline />
        </Card>

        <Text style={styles.section}>UPI Payments</Text>
        <Card>
          <Field label="UPI ID" value={form.upi_id} onChangeText={(v) => set('upi_id', v)} autoCapitalize="none" placeholder="marksacademy@okicici" />
          <Field label="Payee name" value={form.upi_payee_name} onChangeText={(v) => set('upi_payee_name', v)} />
          <Text style={styles.hint}>Optional: upload your own QR image as a fallback.</Text>
          {form.static_qr_uri ? <Image source={{ uri: form.static_qr_uri }} style={styles.qr} resizeMode="contain" /> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button small variant="soft" icon="qr-code" label="Choose QR Image" onPress={() => void pick('static_qr_uri')} />
            {form.static_qr_uri ? <Button small variant="ghost" label="Remove" onPress={() => set('static_qr_uri', null)} /> : null}
          </View>
        </Card>

        <Button label={saving ? 'Saving...' : 'Save Settings'} icon="save" onPress={() => void save()} disabled={saving} />

        <Text style={[styles.section, { marginTop: 24 }]}>Offline Backup</Text>
        <Card>
          <Text style={styles.hint}>
            Export all data to a single JSON file and save it to Google Drive or WhatsApp. Restoring replaces everything on this phone.
          </Text>
          <View style={{ gap: 10, marginTop: 8 }}>
            <Button variant="success" icon="cloud-upload" label="Export Backup" onPress={() => void doExport()} />
            <Button variant="ghost" icon="cloud-download" label="Restore Backup" onPress={() => void doRestore()} />
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 10, marginTop: 4 },
  logoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  logo: { width: 76, height: 76, borderRadius: RADIUS },
  logoEmpty: { backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 12.5, color: colors.muted, marginBottom: 10, lineHeight: 18 },
  qr: { width: 140, height: 140, alignSelf: 'center', marginBottom: 12 },
});
