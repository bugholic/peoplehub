import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AuthMessage, AuthScaffold } from '@/components/auth-scaffold';
import { Field, PrimaryButton } from '@/components/ui';
import { authClient, authErrorMessage } from '@/lib/auth-client';
import { useAppColors } from '@/theme';

/** Emails a link to the web app's /reset-password page, where the new password is chosen. */
export default function ForgotPasswordScreen() {
  const colors = useAppColors();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  async function send() {
    if (!email.trim()) {
      setMessage({ kind: 'error', text: 'Enter your work email.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: '/reset-password' });
      setMessage(
        error
          ? { kind: 'error', text: authErrorMessage(error) }
          : { kind: 'success', text: "If an account uses that email, we've sent a link to set a password." },
      );
    } catch (err) {
      setMessage({ kind: 'error', text: authErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScaffold title="Reset or create your password" subtitle="Enter your work email and we'll send you a link.">
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoComplete="email"
        autoCorrect={false}
        onSubmitEditing={send}
      />
      <PrimaryButton onPress={send} loading={busy}>
        {busy ? 'Sending…' : 'Send link'}
      </PrimaryButton>
      {message ? <AuthMessage kind={message.kind}>{message.text}</AuthMessage> : null}
      <Link href="/sign-in" replace style={[styles.link, { color: colors.ink2 }]}>
        Back to sign in
      </Link>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  link: { fontFamily: 'GoogleSans_500Medium', fontSize: 13, textDecorationLine: 'underline' },
});
