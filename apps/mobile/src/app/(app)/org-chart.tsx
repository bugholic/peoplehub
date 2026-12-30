import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { Button, Icon, IconButton, Text } from 'react-native-paper';

import { Avatar } from '@/components/avatar';
import { buildTree, CARD, foldable, layoutTree, type Layout, type PlacedNode } from '@/components/employee/org-tree';
import { EmptyState, ErrorState, Loader, Row, Screen, StackHeader } from '@/components/ui';
import { useLocalQuery } from '@/hooks/use-local-query';
import { useMe } from '@/hooks/use-me';
import type { OrgChart } from '@/lib/types';
import { radius, spacing, useAppColors } from '@/theme';

const ZOOM_STEPS = [0.5, 0.65, 0.8, 1, 1.15];
/** One step below the web's 100%, so a manager and two reports fit across a phone. */
const START_ZOOM = 2;

type Point = { x: number; y: number };
/** Works out which point of the new layout (unscaled) to centre once it's on screen. */
type Target = (layout: Layout) => Point | null;

const cardCentre =
  (id: string | null): Target =>
  (layout) => {
    const card = layout.cards.find((item) => item.node.id === id);
    return card ? { x: card.x + CARD.width / 2, y: card.y + CARD.height / 2 } : null;
  };

export default function OrgChartScreen() {
  const { employeeId } = useMe();
  const colors = useAppColors();
  const chart = useLocalQuery<OrgChart>('/api/org-chart', { enabled: Boolean(employeeId) });
  const nodes = chart.data?.nodes;

  const roots = useMemo(() => buildTree(nodes ?? []), [nodes]);
  const { parents, initiallyCollapsed } = useMemo(() => foldable(roots, employeeId), [roots, employeeId]);
  // null until the person folds something, so a background refresh keeps their choices.
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const collapsed = chosen ?? initiallyCollapsed;
  const layout = useMemo(() => layoutTree(roots, collapsed), [roots, collapsed]);

  const [zoom, setZoom] = useState(START_ZOOM);
  const scale = ZOOM_STEPS[zoom];
  const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null);
  // Centre charts narrower than the screen.
  const inset = viewport ? Math.max(0, (viewport.width - layout.width * scale) / 2) : 0;

  const vertical = useRef<ScrollViewInstance>(null);
  const horizontal = useRef<ScrollViewInstance>(null);
  const offset = useRef<Point>({ x: 0, y: 0 });
  const target = useRef<Target | null>(null);
  const placed = useRef(false);

  function centreOn(point: Point, animated: boolean) {
    if (!viewport) return;
    horizontal.current?.scrollTo({ x: Math.max(0, inset + point.x * scale - viewport.width / 2), animated });
    vertical.current?.scrollTo({ y: Math.max(0, point.y * scale - viewport.height / 2), animated });
  }

  useEffect(() => {
    if (!viewport || layout.cards.length === 0) return;
    // First paint: centre on the viewer, or on the top of the chart if they're not in it.
    const point = placed.current
      ? (target.current?.(layout) ?? null)
      : (cardCentre(employeeId)(layout) ?? { x: layout.width / 2, y: 0 });
    placed.current = true;
    target.current = null;
    if (!point) return;
    // After the resized content is on screen; before that the native scroll views clamp to the old size.
    const frame = requestAnimationFrame(() => {
      horizontal.current?.scrollTo({ x: Math.max(0, inset + point.x * scale - viewport.width / 2), animated: false });
      vertical.current?.scrollTo({ y: Math.max(0, point.y * scale - viewport.height / 2), animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [layout, viewport, scale, inset, employeeId]);

  function fold(next: Set<string>, keepInView: string | null) {
    target.current = cardCentre(keepInView);
    setChosen(next);
  }

  function toggle(id: string) {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    fold(next, id);
  }

  function changeZoom(step: number) {
    if (viewport) {
      const middle = {
        x: (offset.current.x + viewport.width / 2 - inset) / scale,
        y: (offset.current.y + viewport.height / 2) / scale,
      };
      target.current = () => middle;
    }
    setZoom(step);
  }

  const me = cardCentre(employeeId)(layout);
  const total = nodes?.length ?? 0;

  return (
    <Screen padded={false} bottomInset={0}>
      <StackHeader title="Organization Chart" />
      {chart.data ? (
        <Text variant="bodyMedium" style={[styles.note, { color: colors.ink2 }]}>
          {chart.data.scope === 'team'
            ? 'Your reporting manager and the people who report directly to you'
            : `Who reports to whom, across ${total} ${total === 1 ? 'person' : 'people'}`}
        </Text>
      ) : null}

      {!chart.data ? (
        chart.error ? (
          <ErrorState error={chart.error} onRetry={chart.reload} />
        ) : (
          <Loader label="Drawing the chart…" />
        )
      ) : roots.length === 0 ? (
        <EmptyState icon="sitemap-outline" title="No reporting lines yet" message="Assign reporting managers to build the chart." />
      ) : (
        <>
          <Row gap={0} style={[styles.toolbar, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <IconButton icon="minus" size={18} disabled={zoom === 0} accessibilityLabel="Zoom out" onPress={() => changeZoom(zoom - 1)} />
            <Text variant="labelMedium" style={{ color: colors.ink2, width: 40, textAlign: 'center' }}>
              {Math.round(scale * 100)}%
            </Text>
            <IconButton
              icon="plus"
              size={18}
              disabled={zoom === ZOOM_STEPS.length - 1}
              accessibilityLabel="Zoom in"
              onPress={() => changeZoom(zoom + 1)}
            />
            <View style={{ flex: 1 }} />
            <IconButton
              icon="unfold-more-horizontal"
              size={20}
              accessibilityLabel="Expand all"
              onPress={() => fold(new Set(), employeeId)}
            />
            <IconButton
              icon="unfold-less-horizontal"
              size={20}
              accessibilityLabel="Collapse all"
              onPress={() => {
                fold(new Set(parents), roots[0].id);
              }}
            />
            {me ? (
              <Button compact mode="text" icon="crosshairs-gps" onPress={() => centreOn(me, true)}>
                Find me
              </Button>
            ) : null}
          </Row>

          <View
            style={[styles.viewport, { backgroundColor: colors.surface2 }]}
            onLayout={(event) => {
              const { width, height } = event.nativeEvent.layout;
              setViewport((current) => (current?.width === width && current.height === height ? current : { width, height }));
            }}
          >
            <ScrollView
              ref={vertical}
              nestedScrollEnabled
              scrollEventThrottle={32}
              onScroll={(event) => {
                offset.current.y = event.nativeEvent.contentOffset.y;
              }}
            >
              <ScrollView
                ref={horizontal}
                horizontal
                nestedScrollEnabled
                scrollEventThrottle={32}
                onScroll={(event) => {
                  offset.current.x = event.nativeEvent.contentOffset.x;
                }}
              >
                <View
                  style={{
                    width: Math.max(viewport?.width ?? 0, layout.width * scale),
                    height: Math.max(viewport?.height ?? 0, layout.height * scale),
                  }}
                >
                  {layout.lines.map((line) => (
                    <View
                      key={line.key}
                      style={{
                        position: 'absolute',
                        left: inset + line.x * scale - 0.75,
                        top: line.y * scale - 0.75,
                        width: line.width * scale + 1.5,
                        height: line.height * scale + 1.5,
                        backgroundColor: colors.ink3,
                        opacity: 0.45,
                      }}
                    />
                  ))}
                  {layout.cards.map((card) => (
                    <NodeCard
                      key={card.node.id}
                      card={card}
                      left={inset + card.x * scale}
                      scale={scale}
                      isMe={card.node.id === employeeId}
                      onToggle={toggle}
                    />
                  ))}
                </View>
              </ScrollView>
            </ScrollView>
          </View>
        </>
      )}
    </Screen>
  );
}

function NodeCard({
  card,
  left,
  scale,
  isMe,
  onToggle,
}: {
  card: PlacedNode;
  left: number;
  scale: number;
  isMe: boolean;
  onToggle: (id: string) => void;
}) {
  const colors = useAppColors();
  const { node, open, root } = card;
  const reports = node.children.length;
  const pill = open ? { bg: colors.surface, fg: colors.ink2, line: colors.line } : { bg: colors.brand, fg: colors.onBrand, line: colors.brand };

  return (
    // Taller than the card so the pill hanging off it stays inside: Android ignores touches outside the parent.
    <View style={{ position: 'absolute', left, top: card.y * scale, width: CARD.width * scale, height: (CARD.height + 12) * scale }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${node.name}, ${node.title ?? 'No designation'}${isMe ? ', you' : ''}`}
        onPress={() => router.push(`/employee/${node.id}`)}
        style={({ pressed }) => [
          styles.card,
          {
            height: CARD.height * scale,
            paddingTop: 14 * scale,
            paddingHorizontal: 10 * scale,
            backgroundColor: pressed ? colors.brandSoft : colors.surface,
            borderColor: isMe ? colors.brand : colors.line,
            borderWidth: isMe ? 2 : 1,
          },
        ]}
      >
        <View style={[styles.accent, { height: 4 * scale, backgroundColor: isMe || root ? colors.brand : colors.line }]} />
        <Avatar name={node.name} photoUrl={node.photoUrl} size={Math.round(48 * scale)} />
        {/* The card's height is fixed by the layout, so very large system fonts are capped here. */}
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.15}
          style={[styles.name, { color: colors.ink, fontSize: 15 * scale, lineHeight: 20 * scale, marginTop: 6 * scale }]}
        >
          {node.name}
        </Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ color: colors.ink3, fontSize: 12.5 * scale, lineHeight: 17 * scale }}>
          {node.title ?? 'No designation'}
        </Text>
        {isMe ? (
          <View style={[styles.you, { backgroundColor: colors.brandSoft, paddingHorizontal: 8 * scale, marginTop: 2 * scale }]}>
            <Text maxFontSizeMultiplier={1.15} style={[styles.name, { color: colors.brandInk, fontSize: 11 * scale, lineHeight: 15 * scale }]}>
              You
            </Text>
          </View>
        ) : null}
      </Pressable>
      {reports > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={open ? `Collapse ${node.name}'s team` : `Expand ${node.name}'s team (${node.size} people)`}
          hitSlop={12}
          onPress={() => onToggle(node.id)}
          style={[
            styles.pill,
            { bottom: scale, height: 22 * scale, paddingHorizontal: 9 * scale, backgroundColor: pill.bg, borderColor: pill.line },
          ]}
        >
          <Text maxFontSizeMultiplier={1.15} style={[styles.name, { color: pill.fg, fontSize: 12 * scale, lineHeight: 16 * scale }]}>
            {open ? reports : node.size}
          </Text>
          <Icon source={open ? 'chevron-up' : 'chevron-down'} size={14 * scale} color={pill.fg} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  toolbar: { borderTopWidth: 1, borderBottomWidth: 1, paddingHorizontal: spacing.xs },
  viewport: { flex: 1 },
  card: { alignItems: 'center', borderRadius: radius.lg, overflow: 'hidden' },
  accent: { position: 'absolute', top: 0, left: 0, right: 0 },
  name: { fontFamily: 'GoogleSans_600SemiBold' },
  you: { borderRadius: radius.pill },
  pill: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
});
