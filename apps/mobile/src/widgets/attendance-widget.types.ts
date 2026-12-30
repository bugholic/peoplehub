/** What the home screen widget shows. Serialised to native storage, so plain JSON values only. */
export type AttendanceWidgetProps = {
  state: 'signedOut' | 'unavailable' | 'out' | 'in';
  title: string;
  detail: string;
  /** Button label; null hides the button. */
  action: string | null;
  /** Deep link opened by the button, or by the whole widget when there is no button. */
  url: string;
  /**
   * What the button sends to punch in the background: punch:<action>:<one-time key>, read by modules/widget-punch.
   * Null when the punch has to run in the app; the button then opens `url`.
   */
  target: string | null;
  /** A punch is saved on the phone and hasn't reached the server yet. */
  pending: boolean;
};
