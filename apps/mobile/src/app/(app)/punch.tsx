import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { Spinner } from '@/components/loaders';
import { punchMessage } from '@/components/punch-card';
import { useToast } from '@/components/toast';
import { useAuth } from '@/hooks/use-auth';
import { useMe } from '@/hooks/use-me';
import { usePunchSync } from '@/hooks/use-punch-sync';
import { errorMessage } from '@/lib/api';
import type { PunchAction } from '@/lib/punch-outbox';
import { isAlreadyDone } from '@/lib/punch-state';
import { consumeWidgetKey, refreshWidget } from '@/lib/widget-state';
import { useAppColors } from '@/theme';

const isAction = (value: unknown): value is PunchAction => value === 'check-in' || value === 'check-out';

/**
 * Fallback of the home screen widget's button: peoplehub://punch?action=check-in|check-out&key=<one-time key>.
 * Taps normally punch in the background (src/lib/widget-punch.ts); this runs when that can't work, e.g. to ask for
 * the location permission. The key works once: Android can deliver the same link again from Recents, and any web page can open it.
 */
export default function PunchScreen() {
  const colors = useAppColors();
  const toast = useToast();
  const { orgId } = useAuth();
  const { employeeId, session, error, has } = useMe();
  const { punch } = usePunchSync();
  const params = useLocalSearchParams<{ action?: string; key?: string }>();
  const action = isAction(params.action) ? params.action : null;
  const key = typeof params.key === 'string' && params.key ? params.key : null;

  const mounted = useRef(false);
  /** The link being handled, so an effect re-run doesn't start it again. */
  const latest = useRef<string | null>(null);
  /** A second link waits for the first, so it sees that punch. */
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const valid = Boolean(action && key);
  // `loading` is also false before the engine knows the account, so only a loaded profile or an error counts.
  const unavailable = Boolean(session ? !employeeId || !has('attendance') : error);

  useEffect(() => {
    if (!valid || unavailable) {
      router.replace('/');
      return;
    }
    if (!action || !key || !employeeId || !orgId || latest.current === key) return;
    latest.current = key;

    const run = async () => {
      try {
        if (!(await consumeWidgetKey(key))) return;

        const wantsIn = action === 'check-in';
        if (await isAlreadyDone(action, employeeId, orgId)) {
          toast.info(wantsIn ? 'You are already checked in.' : 'You are not checked in.');
          return;
        }

        const outcome = await punch(action);
        if (outcome.status === 'failed') {
          toast.error(outcome.error);
        } else if (outcome.status === 'queued') {
          toast.info(
            `${wantsIn ? 'Check-in' : 'Check-out'} saved. It will sync when you're online.`,
          );
        } else if (outcome.status === 'synced') {
          toast.success(punchMessage(action, outcome.log));
        }
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        refreshWidget().catch(() => undefined);
        // Not when the user has left, or when a newer link is waiting on this screen.
        if (mounted.current && latest.current === key) router.replace('/');
      }
    };
    queue.current = queue.current.then(run);
  }, [valid, unavailable, action, key, employeeId, orgId, punch, toast]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.canvas }}>
      <Spinner label={action === 'check-out' ? 'Checking you out…' : 'Checking you in…'} />
    </View>
  );
}
