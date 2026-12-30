import { IconButton, Text } from 'react-native-paper';
import { StyleSheet, View } from 'react-native';

import { currentMonth, monthLabel, shiftMonth } from '@/lib/dates';
import { useAppColors, radius, spacing } from '@/theme';

export function MonthSwitcher({
  month,
  onChange,
}: {
  month: string;
  onChange: (month: string) => void;
}) {
  const colors = useAppColors();
  const canGoForward = month < currentMonth();

  return (
    <View style={[styles.track, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <IconButton icon="chevron-left" accessibilityLabel="Previous month" size={20} onPress={() => onChange(shiftMonth(month, -1))} />
      <View style={styles.label}>
        <Text variant="titleSmall" style={{ color: colors.ink }}>
          {monthLabel(month)}
        </Text>
        {month !== currentMonth() ? (
          <Text
            variant="labelSmall"
            style={{ color: colors.brandInk }}
            onPress={() => onChange(currentMonth())}
          >
            Back to this month
          </Text>
        ) : null}
      </View>
      <IconButton
        icon="chevron-right"
        accessibilityLabel="Next month"
        size={20}
        disabled={!canGoForward}
        onPress={() => canGoForward && onChange(shiftMonth(month, 1))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.xs,
    minHeight: 52,
  },
  label: { alignItems: 'center', gap: 1 },
});
