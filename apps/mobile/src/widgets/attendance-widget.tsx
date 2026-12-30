import type { AttendanceWidgetProps } from './attendance-widget.types';

/**
 * The widget is Android only (attendance-widget.android.tsx); elsewhere there is nothing to update.
 * Must stay .tsx like the Android file: Metro tries every .ts variant first, so a .ts here would win on Android too.
 */
export function renderAttendanceWidget(_props: AttendanceWidgetProps): void {}
