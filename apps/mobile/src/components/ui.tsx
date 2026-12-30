import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  Appbar,
  Button,
  Icon,
  Menu,
  Surface,
  Text,
  TextInput,
  TouchableRipple,
  useTheme,
} from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spinner } from '@/components/loaders';
import { NotificationBell } from '@/components/notification-bell';
import { errorMessage } from '@/lib/api';
import { useAppColors, radius, spacing } from '@/theme';

export function Screen({
  children,
  scroll = false,
  refreshing = false,
  onRefresh,
  padded = true,
  bottomInset = spacing.xxl,
  style,
}: {
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  padded?: boolean;
  bottomInset?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useAppColors();
  const theme = useTheme();
  const padding = padded ? { paddingHorizontal: spacing.lg } : undefined;

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.fill}>
        <KeyboardAvoidingView
          style={styles.fill}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        >
          {scroll ? (
            <ScrollView
              style={styles.fill}
              contentContainerStyle={[padding, { paddingTop: spacing.sm, paddingBottom: bottomInset }, style]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              refreshControl={
                onRefresh ? (
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={onRefresh}
                    tintColor={theme.colors.primary}
                    colors={[theme.colors.primary]}
                  />
                ) : undefined
              }
            >
              {children}
            </ScrollView>
          ) : (
            <View style={[styles.fill, padding, style]}>{children}</View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

export function Header({
  title,
  subtitle,
  right,
  eyebrow,
  bell = true,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  eyebrow?: string;
  /** The notification bell; on for tab screens. */
  bell?: boolean;
}) {
  const colors = useAppColors();
  return (
    <View style={styles.header}>
      <View style={styles.flex}>
        {eyebrow ? (
          <Text variant="labelMedium" style={{ color: colors.ink3, letterSpacing: 1.2, textTransform: 'uppercase' }}>
            {eyebrow}
          </Text>
        ) : null}
        <Text variant="headlineSmall" style={{ color: colors.ink, marginTop: eyebrow ? 2 : 0 }}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="bodyMedium" style={{ color: colors.ink2, marginTop: 4 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right || bell ? (
        <View style={styles.headerRight}>
          {right}
          {bell ? <NotificationBell color={colors.ink} /> : null}
        </View>
      ) : null}
    </View>
  );
}

export function StackHeader({ title, right }: { title: string; right?: ReactNode }) {
  const colors = useAppColors();
  return (
    <Appbar.Header statusBarHeight={0} elevated={false} style={{ backgroundColor: colors.canvas }}>
      <Appbar.BackAction onPress={() => router.back()} color={colors.ink} />
      <Appbar.Content
        title={title}
        titleStyle={{ fontFamily: 'GoogleSans_600SemiBold', fontSize: 19, color: colors.ink }}
      />
      {right}
    </Appbar.Header>
  );
}

export function Card({
  children,
  onPress,
  style,
  padded = true,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  const colors = useAppColors();
  const content = <View style={padded ? { padding: spacing.lg } : undefined}>{children}</View>;

  return (
    <Surface
      elevation={0}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.line },
        style,
      ]}
    >
      {onPress ? (
        <TouchableRipple onPress={onPress} borderless style={{ borderRadius: radius.lg }}>
          {content}
        </TouchableRipple>
      ) : (
        content
      )}
    </Surface>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const colors = useAppColors();
  return (
    <View style={styles.sectionTitle}>
      <Text variant="titleMedium" style={{ color: colors.ink }}>
        {children}
      </Text>
      {action}
    </View>
  );
}

export function Row({
  children,
  gap = spacing.sm,
  style,
  align = 'center',
}: {
  children: ReactNode;
  gap?: number;
  style?: StyleProp<ViewStyle>;
  align?: ViewStyle['alignItems'];
}) {
  return <View style={[styles.row, { gap, alignItems: align }, style]}>{children}</View>;
}

export function StatTile({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: string;
  icon: string;
  tone?: 'brand' | 'green' | 'amber' | 'rose';
}) {
  const colors = useAppColors();
  const map = {
    brand: { bg: colors.brandSoft, fg: colors.brandInk },
    green: { bg: colors.goodSoft, fg: colors.good },
    amber: { bg: colors.warnSoft, fg: colors.warn },
    rose: { bg: colors.badSoft, fg: colors.bad },
  } as const;
  const selected = map[tone ?? 'brand'];

  return (
    <Surface elevation={0} style={[styles.stat, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <View style={[styles.iconBadge, { backgroundColor: selected.bg }]}>
        <Icon source={icon} size={18} color={selected.fg} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="titleLarge" numberOfLines={1} adjustsFontSizeToFit style={{ color: colors.ink }}>
          {value}
        </Text>
        <Text variant="labelMedium" numberOfLines={1} style={{ color: colors.ink3 }}>
          {label}
        </Text>
      </View>
    </Surface>
  );
}

/** Same status colours and wording as the web Badge (peoplehub/src/components/ui.tsx). */
export function StatusPill({ status, label }: { status: string; label?: string }) {
  const colors = useAppColors();
  const green = { bg: colors.goodSoft, fg: colors.good, line: colors.goodLine };
  const red = { bg: colors.badSoft, fg: colors.bad, line: colors.badLine };
  const amber = { bg: colors.warnSoft, fg: colors.warn, line: colors.warnLine };
  const sky = { bg: colors.infoSoft, fg: colors.info, line: colors.infoLine };
  const violet = { bg: colors.violetSoft, fg: colors.violet, line: colors.violetLine };
  const neutral = { bg: colors.surface2, fg: colors.ink3, line: colors.line };
  const tones: Record<string, typeof green> = {
    PENDING: amber,
    APPROVED: green,
    REJECTED: red,
    PRESENT: green,
    HALF_DAY: amber,
    ABSENT: red,
    LEAVE: sky,
    HALF_DAY_LEAVE: sky,
    HOLIDAY: violet,
    ACTIVE: green,
    OFFICE: violet,
    REMOTE: amber,
  };
  const tone = tones[status] ?? neutral;
  const text = label ?? status.charAt(0) + status.slice(1).toLowerCase().replaceAll('_', ' ');

  return (
    <View style={[styles.pill, { backgroundColor: tone.bg, borderColor: tone.line }]}>
      <View style={[styles.pillDot, { backgroundColor: tone.fg }]} />
      <Text variant="labelSmall" style={{ color: tone.fg }}>
        {text}
      </Text>
    </View>
  );
}

/** Inline message, like the web Alert. */
export function Notice({ kind = 'error', children }: { kind?: 'error' | 'success' | 'warning'; children: ReactNode }) {
  const colors = useAppColors();
  const tone = {
    error: { bg: colors.badSoft, fg: colors.bad, line: colors.badLine, icon: 'alert-circle-outline' },
    success: { bg: colors.goodSoft, fg: colors.good, line: colors.goodLine, icon: 'check-circle-outline' },
    warning: { bg: colors.warnSoft, fg: colors.warn, line: colors.warnLine, icon: 'alert-outline' },
  }[kind];
  return (
    <View
      accessibilityRole={kind === 'error' ? 'alert' : undefined}
      style={[styles.notice, { backgroundColor: tone.bg, borderColor: tone.line }]}
    >
      <Icon source={tone.icon} size={18} color={tone.fg} />
      <Text variant="bodySmall" style={{ color: tone.fg, flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

export function EmptyState({
  icon = 'inbox-outline',
  title,
  message,
  action,
}: {
  icon?: string;
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  const colors = useAppColors();
  return (
    <View style={styles.center}>
      <View style={[styles.iconBadgeLarge, { backgroundColor: colors.surface2 }]}>
        <Icon source={icon} size={28} color={colors.ink3} />
      </View>
      <Text variant="titleMedium" style={{ color: colors.ink, marginTop: spacing.md }}>
        {title}
      </Text>
      {message ? (
        <Text variant="bodySmall" style={{ color: colors.ink2, textAlign: 'center', marginTop: 4, maxWidth: 280 }}>
          {message}
        </Text>
      ) : null}
      {action ? <View style={{ marginTop: spacing.md }}>{action}</View> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const colors = useAppColors();
  return (
    <View style={styles.center}>
      <View style={[styles.iconBadgeLarge, { backgroundColor: colors.surface2 }]}>
        <Icon source="cloud-alert-outline" size={28} color={colors.ink3} />
      </View>
      <Text variant="titleMedium" style={{ color: colors.ink, marginTop: spacing.md }}>
        Could not load this
      </Text>
      <Text variant="bodySmall" style={{ color: colors.ink2, textAlign: 'center', marginTop: 4, maxWidth: 300 }}>
        {errorMessage(error)}
      </Text>
      {onRetry ? (
        <Button mode="outlined" onPress={onRetry} style={{ marginTop: spacing.md, borderRadius: radius.pill }}>
          Try again
        </Button>
      ) : null}
    </View>
  );
}

export function Loader({ label }: { label?: string }) {
  return (
    <View style={styles.center}>
      <Spinner label={label} />
    </View>
  );
}

export function Field(props: React.ComponentProps<typeof TextInput>) {
  return (
    <TextInput
      mode="outlined"
      autoCapitalize="none"
      style={[{ backgroundColor: 'transparent' }, props.style]}
      outlineStyle={{ borderRadius: radius.md }}
      {...props}
    />
  );
}

export type Option = { value: string; label: string; hint?: string };

export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder = 'Select',
  disabled,
}: {
  label: string;
  value: string | null;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <View>
      <Menu
        visible={open}
        onDismiss={() => setOpen(false)}
        anchor={
          <Pressable onPress={() => !disabled && setOpen(true)}>
            <View pointerEvents="none">
              <TextInput
                mode="outlined"
                label={label}
                value={selected?.label ?? ''}
                placeholder={placeholder}
                editable={false}
                outlineStyle={{ borderRadius: radius.md }}
                right={<TextInput.Icon icon={open ? 'menu-up' : 'menu-down'} />}
              />
            </View>
          </Pressable>
        }
        anchorPosition="bottom"
        contentStyle={{ borderRadius: radius.md }}
      >
        <ScrollView style={{ maxHeight: 340 }}>
          {options.length === 0 ? (
            <Menu.Item title="Nothing to pick yet" disabled />
          ) : (
            options.map((option) => (
              <Menu.Item
                key={option.value}
                title={option.hint ? `${option.label} · ${option.hint}` : option.label}
                leadingIcon={option.value === value ? 'check' : undefined}
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
              />
            ))
          )}
        </ScrollView>
      </Menu>
    </View>
  );
}

export function PrimaryButton({
  children,
  onPress,
  loading,
  disabled,
  icon,
  style,
}: {
  children: ReactNode;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Button
      mode="contained"
      onPress={onPress}
      loading={loading}
      disabled={disabled || loading}
      icon={icon}
      style={[{ borderRadius: radius.md }, style]}
      contentStyle={{ height: 52 }}
      labelStyle={{ fontSize: 15 }}
    >
      {children}
    </Button>
  );
}

export function SecondaryButton({
  children,
  onPress,
  icon,
  disabled,
  style,
}: {
  children: ReactNode;
  onPress: () => void;
  icon?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Button
      mode="outlined"
      onPress={onPress}
      icon={icon}
      disabled={disabled}
      style={[{ borderRadius: radius.md }, style]}
      contentStyle={{ height: 46 }}
      labelStyle={{ fontSize: 14 }}
    >
      {children}
    </Button>
  );
}

export function InfoRow({ label, value }: { label: string; value: string }) {
  const colors = useAppColors();
  return (
    <View style={styles.infoRow}>
      <Text variant="bodySmall" style={{ color: colors.ink3 }}>
        {label}
      </Text>
      <Text variant="bodyMedium" style={{ color: colors.ink, flexShrink: 1, textAlign: 'right' }}>
        {value}
      </Text>
    </View>
  );
}

export function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
  right,
  tone,
}: {
  icon: string;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  tone?: string;
}) {
  const colors = useAppColors();
  return (
    <TouchableRipple onPress={onPress} borderless style={{ borderRadius: radius.md }}>
      <View style={styles.menuRow}>
        <View style={[styles.iconBadge, { backgroundColor: colors.surface2 }]}>
          <Icon source={icon} size={19} color={tone ?? colors.ink2} />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyLarge" style={{ color: colors.ink }}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="bodySmall" style={{ color: colors.ink3, marginTop: 1 }}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right ?? <Icon source="chevron-right" size={20} color={colors.ink3} />}
      </View>
    </TouchableRipple>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const colors = useAppColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: inset }} />;
}

/** The web's tab strip: a muted track with the active item raised on it. `scrollable` for more than ~4 items. */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  scrollable = false,
}: {
  value: T;
  options: { value: T; label: string; icon?: string }[];
  onChange: (value: T) => void;
  scrollable?: boolean;
}) {
  const colors = useAppColors();
  const content = options.map((option) => {
    const active = option.value === value;
    const tint = active ? colors.ink : colors.ink3;
    return (
      <Pressable
        key={option.value}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        onPress={() => onChange(option.value)}
        style={[
          styles.segment,
          !scrollable && { flex: 1 },
          active && { backgroundColor: colors.surface, borderColor: colors.line },
        ]}
      >
        {option.icon ? <Icon source={option.icon} size={16} color={tint} /> : null}
        <Text variant="labelLarge" style={{ color: tint }} numberOfLines={1}>
          {option.label}
        </Text>
      </Pressable>
    );
  });

  const track = [styles.segmentTrack, { backgroundColor: colors.surface2 }];
  if (scrollable) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={track}>
        {content}
      </ScrollView>
    );
  }
  return <View style={track}>{content}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: spacing.md,
  },
  row: { flexDirection: 'row' },
  stat: {
    flex: 1,
    flexDirection: 'row',
    gap: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.lg,
    alignItems: 'center',
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBadgeLarge: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  notice: {
    flexDirection: 'row',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingVertical: 7,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  segmentTrack: {
    flexDirection: 'row',
    borderRadius: radius.md,
    padding: 3,
    gap: 3,
  },
  segment: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: radius.md,
    minHeight: 40,
    paddingHorizontal: 12,
  },
});
