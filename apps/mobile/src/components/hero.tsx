import { Image } from 'expo-image';
import { type ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NotificationBell } from '@/components/notification-bell';
import { useAuth } from '@/hooks/use-auth';
import { absoluteUrl } from '@/lib/api';
import { useAppColors, radius, spacing } from '@/theme';

/**
 * The company banner uploaded by an admin (GET /api/organization/banner is auth-checked
 * and lives in a private bucket), so the request carries the bearer token like avatars do.
 */
export function BannerImage({ url }: { url: string | null | undefined }) {
  const { authHeaders } = useAuth();
  const uri = absoluteUrl(url);
  if (!uri) return null;

  return (
    <Image
      source={{ uri, headers: authHeaders }}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      transition={180}
      cachePolicy="memory-disk"
    />
  );
}

/**
 * Home-style layout: the company banner fills the top ~30% of the screen and a rounded
 * sheet slides up over it, holding everything you act on (thumb reach). Solid overlays
 * only, matching the app's no-gradient rule.
 */
export function HeroSheetScreen({
  bannerUrl,
  company,
  greeting,
  title,
  subtitle,
  avatar,
  refreshing = false,
  onRefresh,
  children,
  bottomInset = 120,
}: {
  bannerUrl?: string | null;
  company: string;
  greeting: string;
  title: string;
  subtitle?: string;
  avatar?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  children: ReactNode;
  bottomInset?: number;
}) {
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const heroHeight = Math.max(240, Math.min(300, Math.round(height * 0.3)));

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      {/* Fixed company banner: the top ~30% of the screen stays put while the sheet scrolls. */}
      <View style={{ height: heroHeight, backgroundColor: colors.night, overflow: 'hidden' }}>
        <BannerImage url={bannerUrl} />
        <View style={[StyleSheet.absoluteFill, styles.scrim]} />
        <View style={[styles.heroInner, { paddingTop: insets.top + spacing.sm }]}>
          <View style={styles.heroTop}>
            <Text variant="labelMedium" style={styles.company} numberOfLines={1}>
              {company}
            </Text>
            <NotificationBell color="#ffffff" />
            {avatar}
          </View>
          <View style={styles.heroBottom}>
            <Text variant="labelMedium" style={styles.eyebrow}>
              {greeting}
            </Text>
            <Text variant="displaySmall" style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text variant="bodyMedium" style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
      </View>

      {/* The sheet slides up over the banner and holds everything you act on (thumb reach). */}
      <View style={[styles.sheetWrap, { top: heroHeight - 32 }]}>
        <View style={[styles.sheet, { backgroundColor: colors.canvas }]}>
          <View style={[styles.handle, { backgroundColor: colors.line }]} />
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: bottomInset }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={colors.brand}
                  colors={[colors.brand]}
                />
              ) : undefined
            }
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(5,5,13,0.54)' },
  heroInner: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingBottom: 48,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  company: {
    flex: 1,
    color: 'rgba(255,255,255,0.86)',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  heroBottom: { flex: 1, justifyContent: 'flex-end' },
  eyebrow: { color: 'rgba(255,255,255,0.72)', letterSpacing: 1.2, textTransform: 'uppercase' },
  title: { color: '#ffffff', marginTop: 2 },
  subtitle: { color: 'rgba(255,255,255,0.76)', marginTop: 4 },
  sheetWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheet: {
    flex: 1,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: 'hidden',
    paddingTop: spacing.xs,
  },
  handle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: spacing.md,
  },
});
