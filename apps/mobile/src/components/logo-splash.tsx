import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { useAppColors } from '@/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// Same geometry as the web logo (peoplehub/public/brand/mark-light.svg): one ribbon that forms three people.
const RIBBON = 'M9 82V67C9 47 33 47 33 64C33 74 34 74 34 62C34 38 62 38 62 62C62 74 63 74 63 64C63 47 87 47 87 67V82';
// react-native-svg has no pathLength, so this is the ribbon's measured length, rounded up.
const RIBBON_LENGTH = 197;
// `at` (ms) is when the drawing reaches that person.
const HEADS = [
  { cx: 21, cy: 34.5, r: 9, at: 350 },
  { cx: 48, cy: 25, r: 10.5, at: 650 },
  { cx: 75, cy: 34.5, r: 9, at: 950 },
];

const FADE_AT = 1900;
const DURATION = 2250;
/** Must match `imageWidth` of expo-splash-screen in app.json, so this lines up with the native splash. */
const MARK_WIDTH = 140;
const MARK_HEIGHT = (MARK_WIDTH * 76) / 92;

/**
 * Opening animation, played once per app start on top of the app. The native splash shows the same mark at 18%
 * opacity in the same place; here the ribbon draws over it, the heads land and the name appears.
 * Mount it when the native splash is about to hide. With reduced motion it renders nothing.
 */
export function LogoSplash() {
  const colors = useAppColors();
  const { dark } = useTheme();
  const still = useReducedMotion();
  const [done, setDone] = useState(false);
  const clock = useSharedValue(0);
  const color = dark ? '#3da9f5' : '#0080cc';

  useEffect(() => {
    clock.set(withTiming(DURATION, { duration: DURATION, easing: Easing.linear }));
    // A timer rather than the animation's callback: an interrupted animation must never leave the app covered.
    const timer = setTimeout(() => setDone(true), DURATION + 50);
    return () => clearTimeout(timer);
  }, [clock]);

  const cover = useAnimatedStyle(() => ({ opacity: interpolate(clock.get(), [FADE_AT, DURATION], [1, 0], 'clamp') }));
  const ribbon = useAnimatedProps(() => {
    const p = interpolate(clock.get(), [100, 1250], [0, 1], 'clamp');
    // Hidden until it starts, or the round cap would show as a dot.
    return { strokeDashoffset: RIBBON_LENGTH * (1 - Easing.inOut(Easing.quad)(p)), strokeOpacity: p > 0 ? 1 : 0 };
  });
  const name = useAnimatedStyle(() => {
    const p = interpolate(clock.get(), [1150, 1600], [0, 1], 'clamp');
    return { opacity: p, transform: [{ translateY: 10 * (1 - Easing.out(Easing.quad)(p)) }] };
  });

  if (done || still) return null;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: colors.canvas }, cover]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.mark}>
        <Svg width={MARK_WIDTH} height={MARK_HEIGHT} viewBox="2 13 92 76">
          {/* The faint mark of the native splash. Group opacity isn't needed: these shapes don't overlap. */}
          <Path d={RIBBON} fill="none" stroke={color} strokeOpacity={0.18} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" />
          {HEADS.map(({ at, ...head }) => (
            <Circle key={at} {...head} fill={color} fillOpacity={0.18} />
          ))}
          <AnimatedPath
            d={RIBBON}
            fill="none"
            stroke={color}
            strokeWidth={11}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={[RIBBON_LENGTH, RIBBON_LENGTH * 2]}
            animatedProps={ribbon}
          />
          {HEADS.map((head) => (
            <Head key={head.at} {...head} color={color} clock={clock} />
          ))}
        </Svg>
        <Animated.View style={[styles.name, name]}>
          <Text style={[styles.nameText, { color: colors.ink }]}>
            Peoples<Text style={[styles.nameText, { color }]}>Hub</Text>
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

function Head({ cx, cy, r, at, color, clock }: (typeof HEADS)[number] & { color: string; clock: SharedValue<number> }) {
  const animatedProps = useAnimatedProps(() => {
    const p = interpolate(clock.get(), [at, at + 450], [0, 1], 'clamp');
    const landed = Easing.out(Easing.back(1.7))(p);
    return { cy: cy - 14 * (1 - landed), r: r * (0.3 + 0.7 * landed), fillOpacity: Math.min(1, p * 3) };
  });
  return <AnimatedCircle cx={cx} fill={color} animatedProps={animatedProps} />;
}

const styles = StyleSheet.create({
  cover: { alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  // Only the mark is centred, as on the native splash; the name hangs below it.
  mark: { width: MARK_WIDTH, height: MARK_HEIGHT },
  name: { position: 'absolute', top: MARK_HEIGHT + 24, left: -100, right: -100, alignItems: 'center' },
  nameText: { fontFamily: 'GoogleSans_700Bold', fontSize: 34, lineHeight: 42 },
});
