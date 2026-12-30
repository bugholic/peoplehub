import * as Application from 'expo-application';
import { Directory, File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';

import { request } from '@/lib/api';

/** GET /api/mobile/version */
export type AndroidRelease = {
  versionName: string;
  versionCode: number;
  /** Installed versions below this can't be used until updated. */
  minVersionCode: number;
  apkUrl: string;
  sha256: string;
  size: number;
};

/** The app isn't in a store, so it updates itself. Off in development, where the debug-signed build can't be updated. */
export const canSelfUpdate = Platform.OS === 'android' && !__DEV__;

const installedVersionCode = Number(Application.nativeBuildVersion ?? 0);

const FLAG_GRANT_READ_URI_PERMISSION = 1;
const updatesDir = () => new Directory(Paths.cache, 'updates');

/** The published release when it is newer than this app, else null. Throws when the server can't be reached. */
export async function findUpdate(): Promise<AndroidRelease | null> {
  const { android } = await request<{ android: AndroidRelease | null }>('/api/mobile/version');
  return android && android.versionCode > installedVersionCode ? android : null;
}

export const isRequired = (release: AndroidRelease) => installedVersionCode < release.minVersionCode;

/** Deletes downloaded APKs, e.g. the one this version was installed from. */
export function clearDownloads(): void {
  try {
    const dir = updatesDir();
    if (dir.exists) dir.delete();
  } catch {
    // In the cache folder: Android clears it when it needs the space.
  }
}

const isIntact = async (file: File, release: AndroidRelease) =>
  file.exists && file.size === release.size && (await file.digest('SHA-256')) === release.sha256;

export type UpdateDownload = { file: Promise<File>; cancel: () => void };

/** Downloads the APK into the cache and checks it against the release's checksum. An intact earlier download is reused. */
export function downloadUpdate(release: AndroidRelease, onPercent: (percent: number) => void): UpdateDownload {
  const target = new File(updatesDir(), `peopleshub-${release.versionCode}.apk`);
  let cancelled = false;
  let stop: (() => void) | null = null;

  async function run(): Promise<File> {
    if (await isIntact(target, release)) return target;
    if (cancelled) throw new Error('Download cancelled');
    clearDownloads();
    updatesDir().create({ intermediates: true, idempotent: true });
    let last = -1;
    const task = File.createDownloadTask(release.apkUrl, target, {
      onProgress: ({ bytesWritten }) => {
        const percent = Math.min(100, Math.floor((bytesWritten / release.size) * 100));
        if (percent !== last) onPercent((last = percent));
      },
    });
    stop = () => task.cancel();
    await task.downloadAsync();
    if (!(await isIntact(target, release))) {
      clearDownloads();
      throw new Error('The download was incomplete. Please try again.');
    }
    return target;
  }

  return {
    file: run(),
    cancel: () => {
      cancelled = true;
      stop?.();
    },
  };
}

/**
 * Opens Android's installer on the APK; resolves when the person comes back without installing (installing restarts the
 * app). The first time, Android itself sends them to "Install unknown apps" to allow PeoplesHub. It also refuses an APK
 * that isn't signed with this app's key.
 */
export async function installUpdate(file: File): Promise<void> {
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: file.contentUri,
    type: 'application/vnd.android.package-archive',
    flags: FLAG_GRANT_READ_URI_PERMISSION,
  });
}
