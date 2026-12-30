import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';

import { dateToHhmm, dateToIso, formatDate, hhmmToDate, isoToDate } from '@/lib/dates';
import { useAppColors, radius, spacing } from '@/theme';

function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const colors = useAppColors();
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
        {children}
        <Button mode="text" onPress={onClose} style={{ marginTop: spacing.sm }}>
          Done
        </Button>
      </View>
    </Modal>
  );
}

export function DateField({
  label,
  value,
  onChange,
  minimumDate,
  maximumDate,
  disabled,
}: {
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  minimumDate?: string;
  maximumDate?: string;
  disabled?: boolean;
}) {
  const [show, setShow] = useState(false);
  const current = value ? isoToDate(value) : new Date();

  function handle(event: DateTimePickerEvent, selected?: Date) {
    if (Platform.OS === 'android') setShow(false);
    if (event.type === 'set' && selected) onChange(dateToIso(selected));
  }

  return (
    <View>
      <Pressable onPress={() => !disabled && setShow(true)}>
        <View pointerEvents="none">
          <TextInput
            mode="outlined"
            label={label}
            value={value ? formatDate(value) : ''}
            placeholder="Pick a date"
            editable={false}
            disabled={disabled}
            outlineStyle={{ borderRadius: radius.md }}
            right={<TextInput.Icon icon="calendar-outline" />}
          />
        </View>
      </Pressable>
      {show && Platform.OS === 'android' ? (
        <DateTimePicker
          value={current}
          mode="date"
          display="default"
          onChange={handle}
          minimumDate={minimumDate ? isoToDate(minimumDate) : undefined}
          maximumDate={maximumDate ? isoToDate(maximumDate) : undefined}
        />
      ) : null}
      {show && Platform.OS === 'ios' ? (
        <Sheet onClose={() => setShow(false)}>
          <Text variant="titleSmall" style={{ marginBottom: spacing.sm }}>
            {label}
          </Text>
          <DateTimePicker
            value={current}
            mode="date"
            display="inline"
            onChange={handle}
            minimumDate={minimumDate ? isoToDate(minimumDate) : undefined}
            maximumDate={maximumDate ? isoToDate(maximumDate) : undefined}
          />
        </Sheet>
      ) : null}
    </View>
  );
}

export function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [show, setShow] = useState(false);

  function handle(event: DateTimePickerEvent, selected?: Date) {
    if (Platform.OS === 'android') setShow(false);
    if (event.type === 'set' && selected) onChange(dateToHhmm(selected));
  }

  return (
    <View>
      <Pressable onPress={() => setShow(true)}>
        <View pointerEvents="none">
          <TextInput
            mode="outlined"
            label={label}
            value={value}
            editable={false}
            outlineStyle={{ borderRadius: radius.md }}
            right={<TextInput.Icon icon="clock-outline" />}
          />
        </View>
      </Pressable>
      {show && Platform.OS === 'android' ? (
        <DateTimePicker value={hhmmToDate(value)} mode="time" is24Hour display="default" onChange={handle} />
      ) : null}
      {show && Platform.OS === 'ios' ? (
        <Sheet onClose={() => setShow(false)}>
          <Text variant="titleSmall" style={{ marginBottom: spacing.sm }}>
            {label}
          </Text>
          <DateTimePicker value={hhmmToDate(value)} mode="time" is24Hour display="spinner" onChange={handle} />
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    bottom: spacing.xxl,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
});
