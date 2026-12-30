import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Icon, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CommuterStreet } from '@/components/office-scene';
import { radius, spacing, useAppColors } from '@/theme';

const markLight = require('../../assets/images/brand-mark-light.png');
const markDark = require('../../assets/images/brand-mark-dark.png');

/** Signed-out shell, as on the web (AuthShell): logo, a card, and people on their way to work underneath. */
export function AuthScaffold({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const colors = useAppColors();
  const { dark } = useTheme();

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <SafeAreaView style={styles.fill} edges={['top', 'bottom', 'left', 'right']}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.main}>
              <View style={styles.logo} accessible accessibilityLabel="PeoplesHub">
                <Image source={dark ? markDark : markLight} style={styles.mark} contentFit="contain" />
                <Text variant="headlineSmall" style={{ color: colors.ink, fontFamily: 'GoogleSans_700Bold' }}>
                  Peoples<Text style={{ color: dark ? '#3da9f5' : '#0080cc', fontFamily: 'GoogleSans_700Bold' }}>Hub</Text>
                </Text>
              </View>
              <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
                <Text variant="headlineSmall" style={{ color: colors.ink }}>
                  {title}
                </Text>
                {subtitle ? (
                  <Text variant="bodyMedium" style={{ color: colors.ink2, marginTop: spacing.xs }}>
                    {subtitle}
                  </Text>
                ) : null}
                <View style={styles.body}>{children}</View>
              </View>
            </View>
            <CommuterStreet />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

export function AuthMessage({ kind, children }: { kind: 'error' | 'success'; children: ReactNode }) {
  const colors = useAppColors();
  const tone = kind === 'error' ? { bg: colors.badSoft, fg: colors.bad } : { bg: colors.goodSoft, fg: colors.good };
  return (
    <View accessibilityLiveRegion="polite" style={[styles.message, { backgroundColor: tone.bg }]}>
      <Icon source={kind === 'error' ? 'alert-circle-outline' : 'check-circle-outline'} size={18} color={tone.fg} />
      <Text variant="bodySmall" style={{ color: tone.fg, flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1 },
  main: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.xl },
  logo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  mark: { height: 36, width: 44 },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.xl },
  body: { marginTop: spacing.xl, gap: spacing.md },
  message: { flexDirection: 'row', gap: spacing.sm, borderRadius: radius.sm, padding: spacing.md },
});
