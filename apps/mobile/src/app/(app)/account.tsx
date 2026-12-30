import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';

import { Card, Field, Notice, PrimaryButton, Screen, SecondaryButton, SectionTitle, StackHeader } from '@/components/ui';
import { authClient, authErrorMessage } from '@/lib/auth-client';
import { useAppColors, spacing } from '@/theme';

type Message = { kind: 'error' | 'success'; text: string } | null;

/** Password and other devices (web: /account). */
export default function AccountScreen() {
  const colors = useAppColors();
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  useEffect(() => {
    let cancelled = false;
    authClient
      .listAccounts()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setMessage({ kind: 'error', text: authErrorMessage(error) });
        else setHasPassword((data ?? []).some((account) => account.providerId === 'credential'));
      })
      .catch((error) => {
        if (!cancelled) setMessage({ kind: 'error', text: authErrorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(call: () => Promise<{ error: unknown }>, success: string) {
    setBusy(true);
    setMessage(null);
    let failure: unknown = null;
    try {
      failure = (await call()).error;
    } catch (error) {
      failure = error;
    }
    setMessage(failure ? { kind: 'error', text: authErrorMessage(failure) } : { kind: 'success', text: success });
    setBusy(false);
    return !failure;
  }

  async function changePassword() {
    const ok = await run(
      () => authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true }),
      'Password changed. Other devices were signed out.',
    );
    if (ok) {
      setCurrent('');
      setNext('');
    }
  }

  return (
    <Screen scroll bottomInset={spacing.xxxl}>
      <StackHeader title="Account" />
      {message ? <Notice kind={message.kind}>{message.text}</Notice> : null}

      <SectionTitle>Password</SectionTitle>
      <Card>
        {hasPassword === false ? (
          <Text variant="bodyMedium" style={{ color: colors.ink2 }}>
            You don&apos;t have a password yet. Sign out and use &quot;Forgot password?&quot; to email yourself a link to set one.
          </Text>
        ) : (
          <View style={{ gap: spacing.md }}>
            <Field
              label="Current password"
              value={current}
              onChangeText={setCurrent}
              secureTextEntry
              autoComplete="current-password"
            />
            <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" />
            <Text variant="labelSmall" style={{ color: colors.ink3 }}>
              At least 8 characters.
            </Text>
            <PrimaryButton onPress={() => void changePassword()} loading={busy} disabled={!current || next.length < 8}>
              Change password
            </PrimaryButton>
          </View>
        )}
      </Card>

      <SectionTitle>Other devices</SectionTitle>
      <Card>
        <SecondaryButton
          disabled={busy}
          onPress={() => void run(() => authClient.revokeOtherSessions(), 'Signed out everywhere else.')}
        >
          Sign out other sessions
        </SecondaryButton>
      </Card>
    </Screen>
  );
}
