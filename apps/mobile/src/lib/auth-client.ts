import { expoClient } from '@better-auth/expo/client';
import { organizationClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';

import { API_URL } from '@/lib/api';

const SCHEME = 'peoplehub';

/**
 * Better Auth client for the web app's /api/auth. The session cookie and the last session live in SecureStore,
 * so the app opens signed in without a network; a failed refresh keeps the cached session, only the server
 * saying "no session" signs the user out.
 */
export const authClient = createAuthClient({
  baseURL: API_URL,
  plugins: [organizationClient(), expoClient({ scheme: SCHEME, storagePrefix: SCHEME, storage: SecureStore })],
  // React Native's Android fetch never times out by itself, which would hold the splash screen open.
  fetchOptions: { timeout: 15_000 },
});

/** Where Google's consent page returns to (src/app/sso-callback.tsx). Trusted by the server as peoplehub://. */
export const oauthCallbackUrl = () => Linking.createURL('sso-callback', { scheme: SCHEME });

/** User-facing message of a Better Auth client error (returned as `{ error }` or thrown). */
export function authErrorMessage(error: unknown): string {
  const e = error as { message?: string; statusText?: string; status?: number; name?: string } | null | undefined;
  if (e?.name === 'AbortError' || e?.name === 'TimeoutError' || e?.message?.startsWith('fetch failed') || e?.status === 0) {
    return "Couldn't reach PeoplesHub. Check your connection.";
  }
  return e?.message || e?.statusText || 'Something went wrong';
}

/** Ends the session. The phone is signed out even when the server can't be reached. */
export async function signOut(): Promise<void> {
  try {
    await authClient.signOut();
  } catch {
    // The cookie and cached session are cleared before the request is sent.
  }
}
