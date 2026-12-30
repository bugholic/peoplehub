import { Alert, PixelRatio, Platform, ToastAndroid } from 'react-native';

type Tone = 'success' | 'error' | 'info';

type ToastApi = {
  success: (text: string) => void;
  error: (text: string) => void;
  info: (text: string) => void;
};

/**
 * Android 12+ cuts an app's toast off after two lines. The system toast is about 300dp wide with 14sp text and an
 * app icon, so roughly 30 characters fit on a line; a larger system font fits fewer.
 */
const TOAST_LINES = 2;
const CHARS_PER_LINE = 30;

function fitsToast(text: string): boolean {
  const perLine = CHARS_PER_LINE / Math.max(1, PixelRatio.getFontScale());
  const lines = text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0);
  return lines <= TOAST_LINES;
}

function show(tone: Tone, message: string) {
  const text = message.trim();
  if (!text) return;
  const fits = fitsToast(text);

  if (Platform.OS === 'web') {
    // react-native-web has no toast and its Alert does nothing.
    if (typeof window !== 'undefined') window.alert(text);
  } else if (Platform.OS === 'android' && fits) {
    ToastAndroid.show(text, tone === 'error' ? ToastAndroid.LONG : ToastAndroid.SHORT);
  } else if (fits) {
    Alert.alert(text);
  } else {
    Alert.alert(tone === 'error' ? "That didn't work" : 'Please note', text);
  }
}

const toast: ToastApi = {
  success: (text) => show('success', text),
  error: (text) => show('error', text),
  info: (text) => show('info', text),
};

/**
 * Short feedback in the phone's own UI: a system toast on Android, an alert on iOS (which has no toast) and for text
 * too long for a toast. Both are system windows, so they also show above an open <Modal>. Always returns the same
 * object, so it is safe in effect dependencies.
 */
export function useToast(): ToastApi {
  return toast;
}
