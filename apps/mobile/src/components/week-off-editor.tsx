import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { Row, SegmentedControl } from '@/components/ui';
import { describeWeekOff, formatWeekOff, parseWeekOff, WEEKDAY_NAMES, type WeekOffRule } from '@/lib/week-off';
import { radius, spacing, useAppColors } from '@/theme';

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];
type Mode = 'working' | 'all' | 'some';

const MODES: { value: Mode; label: string }[] = [
  { value: 'working', label: 'Working' },
  { value: 'all', label: 'Every week' },
  { value: 'some', label: 'Some weeks' },
];

/**
 * Edits a week-off pattern (lib/week-off.ts): per weekday, working, off every week, or off on chosen weeks of
 * the month (e.g. 2nd and 4th Saturday). `value` / `onChange` use the canonical text form, e.g. "0,6#2,6#4".
 */
export function WeekOffEditor({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (pattern: string) => void;
  disabled?: boolean;
}) {
  const colors = useAppColors();
  const rules = parseWeekOff(value);
  const allOff = rules.every((rule) => rule === 'all');

  function update(day: number, rule: WeekOffRule) {
    const next = [...rules];
    next[day] = rule;
    onChange(formatWeekOff(next));
  }

  return (
    <View
      style={{ gap: spacing.md, opacity: disabled ? 0.5 : 1 }}
      pointerEvents={disabled ? 'none' : 'auto'}
      accessibilityState={{ disabled }}
    >
      {[1, 2, 3, 4, 5, 6, 0].map((day) => {
        const rule = rules[day];
        const mode: Mode = rule === 'all' ? 'all' : rule ? 'some' : 'working';
        const weeks = rule instanceof Set ? rule : new Set<number>();
        return (
          <View key={day} style={{ gap: 6 }}>
            <Text variant="labelLarge" style={{ color: colors.ink }}>
              {WEEKDAY_NAMES[day]}
            </Text>
            <SegmentedControl
              value={mode}
              options={MODES}
              onChange={(next) => {
                if (disabled || next === mode) return;
                update(day, next === 'all' ? 'all' : next === 'some' ? new Set([2, 4]) : undefined);
              }}
            />
            {mode === 'some' ? (
              <Row gap={6}>
                {ORDINALS.map((label, index) => {
                  const week = index + 1;
                  const checked = weeks.has(week);
                  return (
                    <Pressable
                      key={week}
                      disabled={disabled}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked, disabled }}
                      accessibilityLabel={`${label} ${WEEKDAY_NAMES[day]} off`}
                      onPress={() => {
                        const next = new Set(weeks);
                        if (checked) next.delete(week);
                        else next.add(week);
                        update(day, next.size ? next : undefined);
                      }}
                      style={[
                        styles.week,
                        {
                          backgroundColor: checked ? colors.brandSoft : colors.surface,
                          borderColor: checked ? colors.brand : colors.line,
                        },
                      ]}
                    >
                      <Text variant="labelMedium" style={{ color: checked ? colors.brandInk : colors.ink3 }}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </Row>
            ) : null}
          </View>
        );
      })}
      <Text variant="bodySmall" style={{ color: allOff ? colors.bad : colors.ink3 }}>
        {allOff ? 'At least one day must be a working day.' : `Weekly off: ${describeWeekOff(value)}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  week: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
  },
});
