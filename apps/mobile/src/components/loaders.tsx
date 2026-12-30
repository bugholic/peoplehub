import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import Animated, { css, cubicBezier, useReducedMotion } from 'react-native-reanimated';

import { useAppColors } from '@/theme';

const SPIN = css.keyframes({ from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } });
const PULSE = css.keyframes({ '0%, 100%': { opacity: 1 }, '50%': { opacity: 0.5 } });
const BOUNCE = css.keyframes({
  '0%': { transform: [{ translateY: -1.5 }], animationTimingFunction: cubicBezier(0.8, 0, 1, 1) },
  '50%': { transform: [{ translateY: 0 }], animationTimingFunction: cubicBezier(0, 0, 0.2, 1) },
  '100%': { transform: [{ translateY: -1.5 }] },
});

/** The web's Spinner (peoplehub/src/components/ui.tsx). Holds still when the system asks for reduced motion. */
export function Spinner({ label = 'Loading…' }: { label?: string }) {
  const colors = useAppColors();
  const still = useReducedMotion();

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} style={styles.wrap}>
      <View style={styles.rings}>
        <View style={[styles.outer, { borderColor: colors.brand, opacity: 0.2 }]} />
        <Animated.View
          style={[
            styles.outer,
            { borderColor: 'transparent', borderTopColor: colors.brand },
            !still && {
              animationName: SPIN,
              animationDuration: '1s',
              animationTimingFunction: 'linear',
              animationIterationCount: 'infinite',
            },
          ]}
        />
        <Animated.View
          style={[
            styles.inner,
            !still && {
              animationName: SPIN,
              animationDuration: '2.2s',
              animationTimingFunction: 'linear',
              animationIterationCount: 'infinite',
              animationDirection: 'reverse',
            },
          ]}
        />
        <Animated.View
          style={[
            styles.dot,
            { backgroundColor: colors.brand },
            !still && {
              animationName: PULSE,
              animationDuration: '2s',
              animationTimingFunction: cubicBezier(0.4, 0, 0.6, 1),
              animationIterationCount: 'infinite',
            },
          ]}
        />
      </View>
      <View style={styles.dots}>
        {[-300, -150, 0].map((delay) => (
          // The 70% opacity sits on a wrapper so the bounce only owns the transform.
          <View key={delay} style={{ opacity: 0.7 }}>
            <Animated.View
              style={[
                styles.smallDot,
                { backgroundColor: colors.brand },
                !still && {
                  animationName: BOUNCE,
                  animationDuration: '1s',
                  animationDelay: delay,
                  animationIterationCount: 'infinite',
                },
              ]}
            />
          </View>
        ))}
      </View>
      <Text variant="labelMedium" style={{ color: colors.ink3 }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 40 },
  rings: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  outer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 28, borderWidth: 2 },
  inner: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    bottom: 8,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'transparent',
    borderBottomColor: '#38bdf8',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dots: { flexDirection: 'row', gap: 6 },
  smallDot: { width: 6, height: 6, borderRadius: 3 },
});
