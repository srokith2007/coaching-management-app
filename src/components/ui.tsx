import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, RADIUS } from '../utils/theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function Screen({ children }: { children: React.ReactNode }) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      {children}
    </SafeAreaView>
  );
}

export function Header({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        <Text style={s.title}>{title}</Text>
        {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

type ButtonVariant = 'primary' | 'success' | 'danger' | 'ghost' | 'soft';

export function Button({
  label,
  onPress,
  icon,
  variant = 'primary',
  small,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  variant?: ButtonVariant;
  small?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: colors.primary, fg: '#FFFFFF', border: colors.primary },
    success: { bg: colors.green, fg: '#FFFFFF', border: colors.green },
    danger: { bg: colors.red, fg: '#FFFFFF', border: colors.red },
    ghost: { bg: '#FFFFFF', fg: colors.text, border: colors.border },
    soft: { bg: colors.primarySoft, fg: colors.primary, border: colors.primarySoft },
  };
  const p = palette[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        small ? s.btnSmall : null,
        { backgroundColor: p.bg, borderColor: p.border, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={small ? 15 : 18} color={p.fg} style={{ marginRight: 6 }} /> : null}
      <Text style={[s.btnText, { color: p.fg, fontSize: small ? 12.5 : 15 }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: { label: string } & TextInputProps) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#94A3B8" {...props} style={[s.input, props.style]} />
    </View>
  );
}

type PillTone = 'green' | 'red' | 'amber' | 'slate';

export function Pill({ label, tone }: { label: string; tone: PillTone }) {
  const map: Record<PillTone, { bg: string; fg: string }> = {
    green: { bg: colors.greenSoft, fg: colors.green },
    red: { bg: colors.redSoft, fg: colors.red },
    amber: { bg: colors.amberSoft, fg: colors.amber },
    slate: { bg: '#F1F5F9', fg: colors.muted },
  };
  return (
    <View style={[s.pill, { backgroundColor: map[tone].bg }]}>
      <Text style={[s.pillText, { color: map[tone].fg }]}>{label}</Text>
    </View>
  );
}

export function ChipRow<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: Array<{ key: T; label: string }>;
  value: T | null;
  onChange: (key: T) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 4 }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={String(o.key)}
            onPress={() => onChange(o.key)}
            style={[s.chip, on ? { backgroundColor: colors.text, borderColor: colors.text } : null]}
          >
            <Text style={[s.chipText, on ? { color: '#FFFFFF' } : null]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Sheet({
  visible,
  title,
  onClose,
  children,
  tone,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  tone?: 'danger';
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1, justifyContent: 'flex-end' }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose}>
          <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' }} />
        </Pressable>
        <View style={[s.sheet, tone === 'danger' ? { borderTopColor: colors.red, borderTopWidth: 4 } : null]}>
          <View style={s.sheetHead}>
            <Text style={[s.sheetTitle, tone === 'danger' ? { color: colors.red } : null]}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function EmptyState({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 36 }}>
      <Ionicons name={icon} size={40} color="#CBD5E1" />
      <Text style={{ color: colors.muted, marginTop: 8, textAlign: 'center' }}>{text}</Text>
    </View>
  );
}

export const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
  card: {
    backgroundColor: colors.card,
    borderRadius: RADIUS,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: RADIUS - 2,
    borderWidth: 1,
  },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 11 },
  btnText: { fontWeight: '700' },
  label: { fontSize: 12.5, fontWeight: '600', color: colors.muted, marginBottom: 5 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: RADIUS - 4,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    color: colors.text,
    backgroundColor: '#FFFFFF',
  },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, alignSelf: 'flex-start' },
  pillText: { fontSize: 11.5, fontWeight: '800' },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    marginRight: 8,
  },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    maxHeight: '90%',
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
});
