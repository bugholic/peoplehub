import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, Text, TouchableRipple } from 'react-native-paper';

import { radius, spacing, useAppColors } from '@/theme';

/** The web's Detail: icon tile, muted label, value under it. */
export function DetailRow({
  icon,
  label,
  value,
  mono = false,
  onPress,
}: {
  icon: string;
  label: string;
  value: ReactNode;
  mono?: boolean;
  onPress?: () => void;
}) {
  const colors = useAppColors();
  const content = (
    <View style={styles.row}>
      <View style={[styles.tile, { backgroundColor: colors.surface2, borderColor: colors.line }]}>
        <Icon source={icon} size={18} color={colors.ink3} />
      </View>
      <View style={styles.text}>
        <Text variant="bodySmall" style={{ color: colors.ink3 }}>
          {label}
        </Text>
        <Text variant="bodyLarge" style={[{ color: onPress ? colors.brandInk : colors.ink }, mono && styles.mono]}>
          {value}
        </Text>
      </View>
      {onPress ? <Icon source="chevron-right" size={20} color={colors.ink3} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <TouchableRipple accessibilityRole="link" onPress={onPress} borderless style={{ borderRadius: radius.md }}>
      {content}
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  tile: { width: 38, height: 38, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  mono: { fontFamily: 'monospace', fontSize: 15 },
});
