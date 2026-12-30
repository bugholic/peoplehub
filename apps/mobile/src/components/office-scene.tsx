import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import { useAppColors } from '@/theme';

/**
 * Port of the web's src/components/office-scene.tsx. Every moving part is an Animated.View around its own
 * Svg layer, driven by Reanimated CSS animations (UI thread, dropped on unmount), so no SVG prop is animated.
 */

const SKIN = '#e8b48c';
const HAIR = '#3b2b25';
const TROUSERS = '#6b749c';
const SCREEN_OFF = '#1f2233';
const SCREEN_ON = '#bae6fd';

type Luggage = 'briefcase' | 'roller';

const swing = (from: number, to: number) =>
  css.keyframes({
    from: { transform: [{ rotate: `${from}deg` }] },
    to: { transform: [{ rotate: `${to}deg` }] },
  });
const LEG_SWING = swing(26, -26);
const ARM_SWING = swing(10, -14);

/** A layer of a scene, in viewBox units (x, y, w, h) scaled by `s`. */
const box = (s: number, x: number, y: number, w: number, h: number): ViewStyle => ({
  position: 'absolute',
  left: x * s,
  top: y * s,
  width: w * s,
  height: h * s,
});

function Layer({ s, x = 0, y = 0, w, h, children }: { s: number; x?: number; y?: number; w: number; h: number; children: ReactNode }) {
  return (
    <Svg style={box(s, x, y, w, h)} width={w * s} height={h * s} viewBox={`${x} ${y} ${w} ${h}`}>
      {children}
    </Svg>
  );
}

/** A side-on person walking to the right, drawn in a 60×100 box with their feet at y=92. `s` = px per unit. */
function Walker({ s, coat, luggage = 'briefcase' }: { s: number; coat: string; luggage?: Luggage }) {
  const colors = useAppColors();
  const still = useReducedMotion();
  const bob = useMemo(
    () => css.keyframes({ from: { transform: [{ translateY: 0 }] }, to: { transform: [{ translateY: -2 * s }] } }),
    [s],
  );
  const full = box(s, 0, 0, 60, 100);
  const leg = (reverse: boolean) => (
    <Animated.View
      style={[
        // A 7-wide round-capped line from the hip (30,58) down 33, turning around the hip.
        box(s, 26.5, 54.5, 7, 40),
        { borderRadius: 3.5 * s, backgroundColor: TROUSERS, transformOrigin: [3.5 * s, 3.5 * s, 0] },
        !still && {
          animationName: LEG_SWING,
          animationDuration: '0.7s',
          animationTimingFunction: 'ease-in-out',
          animationIterationCount: 'infinite',
          animationDirection: reverse ? 'alternate-reverse' : 'alternate',
        },
      ]}
    />
  );

  return (
    <Animated.View
      style={[
        full,
        !still && {
          animationName: bob,
          animationDuration: '0.35s',
          animationTimingFunction: 'ease-in-out',
          animationIterationCount: 'infinite',
          animationDirection: 'alternate',
        },
      ]}
    >
      {luggage === 'roller' ? (
        <Layer s={s} w={60} h={100}>
          <Path d="M30 52 L14 62" stroke="#8b8fa8" strokeWidth={2} fill="none" />
          <Rect x={3} y={62} width={17} height={25} rx={3} fill={colors.marigold} />
          <Circle cx={7} cy={90} r={2.5} fill="#44475c" />
          <Circle cx={16} cy={90} r={2.5} fill="#44475c" />
        </Layer>
      ) : null}
      {leg(true)}
      {leg(false)}
      <Layer s={s} w={60} h={100}>
        <Line x1={30} y1={32} x2={30} y2={58} stroke={coat} strokeWidth={15} strokeLinecap="round" />
        <Circle cx={31} cy={16} r={9} fill={SKIN} />
        <Path d="M22 15 a9 9 0 0 1 18 -2 q-8 1 -12 -3 q-1 5 -6 5z" fill={HAIR} />
      </Layer>
      <Animated.View
        style={[
          full,
          { transformOrigin: [31 * s, 33 * s, 0] },
          !still && {
            animationName: ARM_SWING,
            animationDuration: '0.7s',
            animationTimingFunction: 'ease-in-out',
            animationIterationCount: 'infinite',
            animationDirection: 'alternate',
          },
        ]}
      >
        <Layer s={s} w={60} h={100}>
          <G x={31} y={33}>
            <Line x1={0} y1={0} x2={0} y2={22} stroke={coat} strokeWidth={6} strokeLinecap="round" />
            <Circle cx={0} cy={24} r={3} fill={SKIN} />
            {luggage === 'briefcase' ? (
              <>
                <Path d="M-3 28 v-3 h6 v3" stroke="#7c4a21" strokeWidth={2} fill="none" />
                <Rect x={-9} y={28} width={18} height={13} rx={2.5} fill="#a5652f" />
              </>
            ) : null}
          </G>
        </Layer>
      </Animated.View>
    </Animated.View>
  );
}

// `coat: null` = the brand colour. `rest` = where they stand (share of the width) under reduced motion.
const COMMUTERS: { coat: string | null; luggage: Luggage; seconds: number; delay: number; size: number; rest: number }[] = [
  { coat: null, luggage: 'briefcase', seconds: 22, delay: 0, size: 96, rest: 0.08 },
  { coat: '#10b981', luggage: 'roller', seconds: 30, delay: -8, size: 84, rest: 0.26 },
  { coat: '#f43f5e', luggage: 'briefcase', seconds: 26, delay: -17, size: 90, rest: 0.47 },
  { coat: '#0ea5e9', luggage: 'roller', seconds: 34, delay: -26, size: 76, rest: 0.66 },
  { coat: '#a855f7', luggage: 'briefcase', seconds: 19, delay: -13, size: 104, rest: 0.84 },
];

const BUILDINGS = [44, 70, 52, 92, 60, 40, 78, 56, 100, 48, 66, 84];

/** The street under the sign-in panel: people with their bags on the way to work. Decorative. */
export function CommuterStreet() {
  const colors = useAppColors();
  const { dark } = useTheme();
  const still = useReducedMotion();
  const window = useWindowDimensions();
  const [measured, setMeasured] = useState<number | null>(null);
  const width = measured ?? window.width;
  const height = Math.min(320, Math.max(176, window.height * 0.3));
  const commute = useMemo(
    () =>
      css.keyframes({
        from: { transform: [{ translateX: -200 }] },
        to: { transform: [{ translateX: width + 200 }] },
      }),
    [width],
  );

  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width: '100%', height, overflow: 'hidden' }}
      onLayout={(e) => setMeasured(e.nativeEvent.layout.width)}
    >
      <View style={[styles.buildings, { opacity: dark ? 0.2 : 0.1 }]}>
        {BUILDINGS.map((h, i) => (
          <View key={i} style={[styles.building, { height: `${h * 0.82}%`, backgroundColor: colors.brand }]} />
        ))}
      </View>
      <View style={[styles.pavement, { backgroundColor: colors.surface2, borderTopColor: colors.line }]} />
      {COMMUTERS.map((c) => {
        const h = (height * c.size * 0.66) / 100;
        return (
          <Animated.View
            key={c.seconds}
            style={[
              { position: 'absolute', bottom: 8, left: 0, width: h * 0.6, height: h },
              still
                ? { transform: [{ translateX: width * c.rest }] }
                : {
                    animationName: commute,
                    animationDuration: `${c.seconds}s`,
                    animationDelay: `${c.delay}s`,
                    animationTimingFunction: 'linear',
                    animationIterationCount: 'infinite',
                  },
            ]}
          >
            <Walker s={h / 100} coat={c.coat ?? colors.brand} luggage={c.luggage} />
          </Animated.View>
        );
      })}
    </View>
  );
}

/** A head-and-shoulders portrait of the same employee who walks the street and sits at the desk. */
export function EmployeeAvatar({ size = 64 }: { size?: number }) {
  const colors = useAppColors();
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size + 4, height: size + 4, padding: 2, borderRadius: size, backgroundColor: `${colors.brand}4d` }}
    >
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: colors.brandSoft }}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Path d="M10 64 c0 -17 10 -24 22 -24 s22 7 22 24z" fill={colors.brand} />
          <Path d="M26 41 l6 8 6 -8z" fill="#fff" />
          <Path d="M31 46 h2 l2 12 -3 3 -3 -3z" fill={colors.marigold} />
          <Circle cx={32} cy={27} r={13} fill={SKIN} />
          <Path d="M19 27 a13 14 0 0 1 26 -3 q-10 1 -16 -6 q-2 7 -10 9z" fill={HAIR} />
          <Circle cx={27} cy={28} r={1.5} fill={HAIR} />
          <Circle cx={37} cy={28} r={1.5} fill={HAIR} />
          <Path d="M27 33 q5 4 10 0" stroke={HAIR} strokeWidth={1.5} strokeLinecap="round" fill="none" />
        </Svg>
      </View>
    </View>
  );
}

const SETUP_FADE = css.keyframes({
  '0%': { opacity: 0 },
  '8%, 82%': { opacity: 1 },
  '92%, 100%': { opacity: 0 },
});
const SETUP_POP = css.keyframes({
  '0%, 14%': { transform: [{ scale: 0.4 }], opacity: 0 },
  '24%': { transform: [{ scale: 1.08 }], opacity: 1 },
  '30%, 92%': { transform: [{ scale: 1 }], opacity: 1 },
  '100%': { transform: [{ scale: 1 }], opacity: 0 },
});
const SETUP_LIGHT = css.keyframes({
  '0%, 30%': { opacity: 0 },
  '40%, 100%': { opacity: 1 },
});

/**
 * Full-screen "setting up the desk" animation shown while the signed-in data loads: a person walks in, the
 * monitor and plant pop onto the desk and the screen lights up, on a loop. Reduced motion shows the finished desk.
 */
export function DeskSetupScreen({ label = 'Setting up your desk…' }: { label?: string }) {
  const colors = useAppColors();
  const still = useReducedMotion();
  const { width } = useWindowDimensions();
  const s = Math.min(448, width - 48) / 340;
  const arrive = useMemo(
    () =>
      css.keyframes({
        '0%': { transform: [{ translateX: -160 * s }] },
        '34%, 100%': { transform: [{ translateX: 0 }] },
      }),
    [s],
  );
  const loop = { animationDuration: '5s', animationIterationCount: 'infinite' } as const;
  // Each item grows from the middle of its own bottom edge (x, y).
  const pop = (x: number, y: number, delay: number) => [
    box(s, 0, 0, 340, 190),
    { transformOrigin: [x * s, y * s, 0] },
    !still && {
      ...loop,
      animationName: SETUP_POP,
      animationTimingFunction: 'ease-out' as const,
      animationDelay: `${delay}s` as const,
      animationFillMode: 'backwards' as const,
    },
  ];
  const ink = colors.ink;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={[styles.setup, { backgroundColor: colors.canvas }]}
    >
      <View style={{ width: 340 * s, height: 190 * s, overflow: 'hidden' }}>
        <Layer s={s} w={340} h={190}>
          <Line x1={20} y1={168} x2={320} y2={168} stroke={ink} strokeOpacity={0.2} strokeWidth={2} />
          <G stroke={ink} strokeOpacity={0.45} strokeWidth={4} strokeLinecap="round" fill="none">
            <Path d="M112 112 V138 H136" />
            <Path d="M124 140 V160 M114 163 L124 158 L134 163" />
          </G>
          <Rect x={150} y={118} width={162} height={7} rx={2} fill={ink} fillOpacity={0.65} />
          <Rect x={158} y={125} width={5} height={43} fill={ink} fillOpacity={0.35} />
          <Rect x={299} y={125} width={5} height={43} fill={ink} fillOpacity={0.35} />
        </Layer>

        <Animated.View style={pop(229, 122, 0)}>
          <Layer s={s} w={340} h={190}>
            <Rect x={190} y={78} width={78} height={40} rx={3} fill={ink} fillOpacity={0.6} />
            <Rect x={194} y={82} width={70} height={32} rx={2} fill={SCREEN_OFF} />
            <Rect x={225} y={118} width={8} height={4} fill={ink} fillOpacity={0.45} />
            <Rect x={206} y={115} width={46} height={3} rx={1.5} fill={ink} fillOpacity={0.45} />
          </Layer>
          <Animated.View
            style={[
              box(s, 194, 82, 70, 32),
              { borderRadius: 2 * s, backgroundColor: SCREEN_ON },
              !still && { ...loop, animationName: SETUP_LIGHT, animationTimingFunction: 'ease-in-out' },
            ]}
          />
        </Animated.View>
        <Animated.View style={pop(283, 118, 0.5)}>
          <Layer s={s} w={340} h={190}>
            <Rect x={278} y={109} width={10} height={9} rx={1.5} fill={colors.marigold} />
            <Path d="M283 109 q-8 -14 0 -22 q8 8 0 22z" fill="#10b981" />
          </Layer>
        </Animated.View>
        <Animated.View style={pop(215, 118, 0.25)}>
          <Layer s={s} w={340} h={190}>
            <Rect x={160} y={114} width={26} height={4} rx={1.5} fill={ink} fillOpacity={0.45} />
            <Rect x={262} y={112} width={8} height={6} rx={1.5} fill={ink} fillOpacity={0.5} />
          </Layer>
        </Animated.View>

        <Animated.View
          style={[
            box(s, 48, 68, 61.2, 102),
            !still && {
              ...loop,
              animationName: [arrive, SETUP_FADE],
              animationTimingFunction: 'ease-in-out',
            },
          ]}
        >
          <Walker s={s * 1.02} coat={colors.brand} />
        </Animated.View>
      </View>
      <Text variant="bodyMedium" style={{ color: colors.ink3 }}>
        {label}
      </Text>
    </View>
  );
}

/**
 * An office desk for the check-in card. Empty until `seated`; then someone walks in, sits down and starts
 * typing. On check-out they get up and walk away.
 */
export function DeskScene({ seated, height = 112 }: { seated: boolean; height?: number }) {
  const colors = useAppColors();
  const still = useReducedMotion();
  // Only animate someone leaving if they were here: an empty desk on first load stays still.
  const [wasSeated, setWasSeated] = useState(seated);
  if (seated && !wasSeated) setWasSeated(true);
  const leaving = !seated && wasSeated;

  // Drawn in the web's coordinates (0..260 × 0..116); the web's viewBox shows x 46..260 centred in the card.
  const s = height / 116;
  const ink = colors.ink;
  const frames = useMemo(() => {
    const at = (x: number) => [{ translateX: x * s }, { translateY: 21 * s }];
    return {
      walkIn: css.keyframes({
        '0%': { transform: at(-70), opacity: 1 },
        '92%': { opacity: 1 },
        '100%': { transform: at(66), opacity: 0 },
      }),
      walkOut: css.keyframes({
        '0%': { transform: at(66), opacity: 0 },
        '8%': { opacity: 1 },
        '100%': { transform: at(-70), opacity: 0 },
      }),
      sit: css.keyframes({
        from: { opacity: 0, transform: [{ translateY: -9 * s }] },
        to: { opacity: 1, transform: [{ translateY: 0 }] },
      }),
      stand: css.keyframes({
        from: { opacity: 1, transform: [{ translateY: 0 }] },
        to: { opacity: 0, transform: [{ translateY: -9 * s }] },
      }),
      typing: css.keyframes({
        from: { transform: [{ translateY: 0 }] },
        to: { transform: [{ translateY: -1.5 * s }] },
      }),
    };
  }, [s]);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={seated ? 'You are at your desk' : 'Your desk is empty'}
      style={{ width: '100%', height, alignItems: 'center', overflow: 'hidden' }}
    >
      <View style={{ width: 260 * s, height, transform: [{ translateX: -23 * s }] }}>
        <Layer s={s} w={260} h={116}>
          <Line x1={0} y1={113} x2={260} y2={113} stroke={ink} strokeOpacity={0.2} strokeWidth={2} />
          <G stroke={ink} strokeOpacity={0.45} strokeWidth={4} strokeLinecap="round" fill="none">
            <Path d="M80 48 V81 H108" />
            <Path d="M94 83 V106 M82 110 L94 104 L106 110" />
          </G>
        </Layer>

        {seated || (leaving && !still) ? (
          <Animated.View
            key={seated ? 'sit' : 'stand'}
            style={[
              box(s, 0, 0, 260, 116),
              !still && {
                animationName: seated ? frames.sit : frames.stand,
                animationDuration: seated ? '0.45s' : '0.2s',
                animationDelay: seated ? '1.5s' : '0s',
                animationTimingFunction: seated ? 'ease-out' : 'ease-in',
                animationFillMode: 'both',
              },
            ]}
          >
            <Layer s={s} w={260} h={116}>
              <Path d="M96 76 H122 V108" stroke={TROUSERS} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Line x1={96} y1={74} x2={100} y2={50} stroke={colors.brand} strokeWidth={15} strokeLinecap="round" />
              <Circle cx={104} cy={35} r={9} fill={SKIN} />
              <Path d="M95 34 a9 9 0 0 1 18 -2 q-8 1 -12 -3 q-1 5 -6 5z" fill={HAIR} />
            </Layer>
            <Animated.View
              style={[
                box(s, 0, 0, 260, 116),
                seated &&
                  !still && {
                    animationName: frames.typing,
                    animationDuration: '0.28s',
                    animationDelay: '2s',
                    animationTimingFunction: 'ease-in-out',
                    animationIterationCount: 'infinite',
                    animationDirection: 'alternate',
                  },
              ]}
            >
              <Layer s={s} w={260} h={116}>
                <Path d="M101 52 L116 67 L138 67" stroke={colors.brand} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                <Circle cx={141} cy={67} r={3} fill={SKIN} />
              </Layer>
            </Animated.View>
          </Animated.View>
        ) : null}

        {/* desk, keyboard, monitor, mug and plant */}
        <Layer s={s} w={260} h={116}>
          <G fill={ink}>
            <Rect x={126} y={72} width={132} height={6} rx={2} fillOpacity={0.6} />
            <Rect x={132} y={78} width={5} height={35} fillOpacity={0.35} />
            <Rect x={246} y={78} width={5} height={35} fillOpacity={0.35} />
            <Rect x={136} y={69} width={24} height={3} rx={1} fillOpacity={0.45} />
            <Rect x={193} y={60} width={8} height={12} fillOpacity={0.45} />
            <Rect x={147} y={4} width={100} height={59} rx={4} fillOpacity={0.55} />
          </G>
          <Rect x={150} y={7} width={94} height={53} rx={2} fill={SCREEN_OFF} />
          <Rect x={164} y={63} width={8} height={9} rx={1.5} fill={colors.marigold} />
          <Path d="M254 72 q-6 -12 1 -18 q6 8 1 18z" fill="#10b981" />
        </Layer>
        {/* The screen lights up once they have sat down, and goes dark as they leave. */}
        <Animated.View
          style={[
            box(s, 150, 7, 94, 53),
            {
              borderRadius: 2 * s,
              backgroundColor: SCREEN_ON,
              opacity: seated ? 1 : 0,
              transitionProperty: 'opacity',
              transitionDuration: still ? 0 : 300,
              transitionDelay: seated && !still ? 1600 : 0,
            },
          ]}
        />

        {!still && (seated || leaving) ? (
          <Animated.View
            key={seated ? 'in' : 'out'}
            style={[
              box(s, 0, 0, 60, 100),
              {
                animationName: seated ? frames.walkIn : frames.walkOut,
                animationDuration: '1.6s',
                animationDelay: seated ? '0s' : '0.2s',
                animationTimingFunction: 'linear',
                animationFillMode: 'both',
              },
            ]}
          >
            <View style={[box(s, 0, 0, 60, 100), !seated && { transform: [{ scaleX: -1 }] }]}>
              <Walker s={s} coat={colors.brand} />
            </View>
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  buildings: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 28,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 8,
  },
  building: { flex: 1, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  pavement: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 28, borderTopWidth: 1 },
  setup: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 24 },
});
