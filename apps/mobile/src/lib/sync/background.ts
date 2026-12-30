import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { syncEngine } from '@/lib/sync/engine';
import { refreshWidget } from '@/lib/widget-state';

/**
 * OS-scheduled sync (Android WorkManager / iOS BGTaskScheduler via expo-background-task): pushes queued writes
 * and punches and refreshes recently read data while the app is in the background. The OS decides when it
 * runs (at least `MINIMUM_INTERVAL_MINUTES` apart, often later); it stops if the user force-quits the app and
 * resumes on the next launch. Foreground sync (network regained, app resumed, retry timer) is in the engine.
 *
 * `defineTask` must run at module scope, so this file is imported from index.ts: a background start loads no route module.
 */

export const BACKGROUND_SYNC_TASK = 'peoplehub-background-sync';
const MINIMUM_INTERVAL_MINUTES = 15;

TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  try {
    const identity = await syncEngine.restoreIdentity();
    if (!identity) return BackgroundTask.BackgroundTaskResult.Success;
    await syncEngine.syncAll();
    // Also moves the widget on to the new day after midnight.
    await refreshWidget().catch(() => undefined);
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerBackgroundSync(): Promise<void> {
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK)) return;
    await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, { minimumInterval: MINIMUM_INTERVAL_MINUTES });
  } catch {
    // Unsupported (web, simulator) or denied: foreground sync still works.
  }
}

export async function unregisterBackgroundSync(): Promise<void> {
  try {
    if (await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK)) {
      await BackgroundTask.unregisterTaskAsync(BACKGROUND_SYNC_TASK);
    }
  } catch {
    // Nothing to undo.
  }
}
