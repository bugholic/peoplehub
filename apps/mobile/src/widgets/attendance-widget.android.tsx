import { Box, Column, Image, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  clickable,
  cornerRadius,
  fillMaxSize,
  fillMaxWidth,
  height,
  openURL,
  padding,
  paddingAll,
  size,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { AttendanceWidgetProps } from './attendance-widget.types';

/**
 * Check-in / check-out home screen widget.
 *
 * The 'widget' directive makes Babel turn this function into a string that a separate native JS runtime
 * evaluates: no hooks, and nothing from this module's scope except @expo/ui components and modifiers. That is
 * why the colours (copied from src/theme.ts, tints flattened over the surface) live inside the function.
 *
 * The button punches in the background when it has a `target` (modules/widget-punch handles the tap; the handler
 * here only repaints the widget, with no app process needed). Otherwise it opens `props.url`.
 * Only the button does either, so touching the rest of the widget opens the app without punching.
 */
const AttendanceWidgetLayout = (props: AttendanceWidgetProps, environment: WidgetEnvironment) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const colors = dark
    ? { surface: '#222e3d', ink: '#f2f3f7', ink2: '#d3dae3', warn: '#fcd34d' }
    : { surface: '#fcfdfe', ink: '#0f111a', ink2: '#454858', warn: '#b45309' };
  // Same tones as the punch card: rose to check out, brand to check in.
  const button =
    props.state === 'in'
      ? dark
        ? { fill: '#583d50', text: '#fda4af' }
        : { fill: '#ffe4e8', text: '#be123c' }
      : { fill: dark ? '#0072b5' : '#007fc8', text: '#ffffff' };

  // Still version of the app's DeskScene (plugins/with-widget-drawables.js): widgets can't animate.
  const desk = `widget_desk_${props.state === 'in' ? 'seated' : 'empty'}_${dark ? 'dark' : 'light'}`;

  const checkingOut = props.state === 'in';
  const press = props.target
    ? {
        // Same content as `busyProps` in src/lib/widget-state.ts, which takes over once the app's JS is up.
        ...clickable(() => ({
          title: checkingOut ? 'Checking out…' : 'Checking in…',
          detail: 'Getting your location',
          action: null,
          url: 'peoplehub://',
          target: null,
        })),
        target: props.target,
      }
    : openURL(props.url);

  return (
    <Column
      verticalAlignment="center"
      modifiers={[
        fillMaxSize(),
        background(colors.surface),
        cornerRadius(20),
        openURL(props.action ? 'peoplehub://' : props.url),
        padding(16, 12, 16, 12),
      ]}
    >
      <Box modifiers={[fillMaxWidth()]}>
        <Box contentAlignment="topEnd" modifiers={[fillMaxWidth()]}>
          <Image source={{ uri: desk }} contentDescription={null} modifiers={[size(100, 54)]} />
        </Box>
        {/* Keeps clear of the scene: 100dp wide plus a gap. */}
        <Column modifiers={[fillMaxWidth(), padding(0, 0, 108, 0)]}>
          <Text color={colors.ink} maxLines={1} style={{ fontSize: 17, fontWeight: 'bold' }}>
            {props.title}
          </Text>
          <Text color={colors.ink2} maxLines={2} style={{ fontSize: 13 }}>
            {props.detail}
          </Text>
          {props.pending ? (
            <Text color={colors.warn} maxLines={1} style={{ fontSize: 12 }}>
              Waiting to sync
            </Text>
          ) : null}
        </Column>
      </Box>
      {props.action ? <Spacer modifiers={[height(8)]} /> : null}
      {props.action ? (
        <Box
          contentAlignment="center"
          modifiers={[fillMaxWidth(), background(button.fill), cornerRadius(12), press, paddingAll(11)]}
        >
          <Text color={button.text} maxLines={1} style={{ fontSize: 14, fontWeight: 'bold' }}>
            {props.action}
          </Text>
        </Box>
      ) : null}
    </Column>
  );
};

/** The name must match `widgets[].name` of the expo-widgets plugin in app.json. */
const AttendanceWidget = createWidget<AttendanceWidgetProps>('AttendanceWidget', AttendanceWidgetLayout, {
  state: 'signedOut',
  title: 'PeoplesHub',
  detail: 'Open the app to sign in',
  action: null,
  url: 'peoplehub://',
  target: null,
  pending: false,
});

/** Stores the props natively and redraws every placed widget. */
export function renderAttendanceWidget(props: AttendanceWidgetProps): void {
  AttendanceWidget.updateSnapshot(props);
}
