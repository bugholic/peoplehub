import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from 'react-native-paper';
import type { BottomTabBarProps } from 'expo-router/js-tabs';

import { radius, useAppColors } from '@/theme';

const ROUTES: Record<string, { title: string; icon: string; iconFocused: string }> = {
  index: { title: 'Home', icon: 'home-variant-outline', iconFocused: 'home-variant' },
  attendance: { title: 'Attendance', icon: 'calendar-check-outline', iconFocused: 'calendar-check' },
  leave: { title: 'Leave', icon: 'beach', iconFocused: 'beach' },
  people: { title: 'People', icon: 'account-group-outline', iconFocused: 'account-group' },
  more: { title: 'More', icon: 'dots-horizontal-circle-outline', iconFocused: 'dots-horizontal-circle' },
};

/**
 * Fixed-geometry tab bar. Every slot is an equal share of the full width (flex 1, basis 0) and the
 * indicator pill is always mounted at a fixed size, so focusing a tab only changes colors: nothing
 * in the row can resize or re-center. (Paper's BottomNavigation.Bar sized its item row to its content
 * and centered it, which made the icons drift sideways between tabs.)
 */
export function AppTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const colors = useAppColors();

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          paddingBottom: Math.max(insets.bottom, 8),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        // Tabs outside the organization's plan have `href: null`, which expo-router turns into display: none.
        if (StyleSheet.flatten(descriptors[route.key].options.tabBarItemStyle)?.display === 'none') return null;
        const focused = state.index === index;
        const meta = ROUTES[route.name];
        const title = meta?.title ?? route.name;
        const tint = focused ? colors.brand : colors.ink3;

        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };

        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={title}
            onPress={onPress}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            android_ripple={{ color: colors.brandSoft, borderless: true, radius: 36 }}
            style={({ pressed }) => [styles.item, Platform.OS === 'ios' && pressed && styles.pressed]}
          >
            <View style={[styles.indicator, { backgroundColor: focused ? colors.brandSoft : 'transparent' }]}>
              <Icon source={focused ? meta?.iconFocused : meta?.icon} size={22} color={tint} />
            </View>
            <Text
              variant="labelSmall"
              numberOfLines={1}
              allowFontScaling={false}
              style={[styles.label, { color: tint, fontFamily: focused ? 'GoogleSans_600SemiBold' : undefined }]}
            >
              {title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    width: '100%',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  item: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  indicator: {
    width: 56,
    height: 32,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    marginTop: 4,
    height: 16,
    lineHeight: 16,
    fontSize: 12,
    textAlign: 'center',
    alignSelf: 'stretch',
  },
});
