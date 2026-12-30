import { Redirect, useLocalSearchParams } from 'expo-router';

/**
 * Target of Better Auth's OAuth redirect (peoplehub://sso-callback). The browser auth session consumes the
 * URL, but Android also delivers it to the app as a deep link; this route keeps that from landing on
 * "Unmatched route" and sends the user to the app root, where the Stack.Protected guards pick
 * sign-in / select-org / (app). A refused sign-in carries `error`, which the sign-in screen explains.
 */
export default function SsoCallback() {
  const { error } = useLocalSearchParams<{ error?: string }>();
  if (error) return <Redirect href={{ pathname: '/sign-in', params: { error } }} />;
  return <Redirect href="/" />;
}
