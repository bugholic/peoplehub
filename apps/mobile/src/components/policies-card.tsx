import { Directory, File, Paths } from 'expo-file-system';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { useToast } from '@/components/toast';
import { Card, Divider } from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import { useLocalQuery } from '@/hooks/use-local-query';
import { absoluteUrl, errorMessage, OfflineError } from '@/lib/api';
import { syncEngine } from '@/lib/sync/engine';
import { spacing, useAppColors } from '@/theme';

/** GET /api/policies */
type Policy = {
  id: string;
  title: string;
  fileName: string;
  fileSize: number;
  pdfUrl: string;
  createdAt: string;
  updatedAt: string;
};

/** Sign-out: the last opened PDF must not outlive the session. */
export function clearPolicyFiles() {
  const folder = new Directory(Paths.cache, 'policies');
  if (folder.exists) folder.delete();
}

export const POLICIES_KEY = '/api/policies';

const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Downloads the PDF with the session cookie (the route is auth-checked, so a browser can't open it) and hands
 * the local file to the phone's PDF viewer. Only the last opened policy stays in the cache folder.
 */
async function openPdf(policy: Policy, headers: Record<string, string> | undefined) {
  if (syncEngine.getStatus().online === false) throw new OfflineError('You are offline. Opening a policy needs a connection.');
  const uri = absoluteUrl(policy.pdfUrl);
  if (!uri) throw new Error('This policy has no PDF.');

  const folder = new Directory(Paths.cache, 'policies');
  if (folder.exists) folder.delete();
  folder.create({ intermediates: true });
  const safeName = policy.fileName.replace(/[^\w.-]+/g, '_').replace(/\.pdf$/i, '') || 'policy';
  const file = await File.downloadFileAsync(uri, new File(folder, `${safeName}.pdf`), { headers });

  const options = { mimeType: 'application/pdf' };
  if (!(await File.canPreview(file, options))) throw new Error('No app here can open PDFs. Install a PDF viewer.');
  await File.preview(file, { ...options, title: policy.title });
}

/** Company policy PDFs. Publishing and replacing them stays on the web. */
export function PoliciesCard() {
  const colors = useAppColors();
  const toast = useToast();
  const { authHeaders } = useAuth();
  const { data, error, loading } = useLocalQuery<{ items: Policy[] }>(POLICIES_KEY);
  const [opening, setOpening] = useState<string | null>(null);
  const policies = data?.items ?? [];

  async function open(policy: Policy) {
    setOpening(policy.id);
    try {
      await openPdf(policy, authHeaders);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setOpening(null);
    }
  }

  if (policies.length === 0) {
    return (
      <Card>
        <Text variant="bodyMedium" style={{ color: colors.ink3 }}>
          {error ? errorMessage(error) : loading ? 'Loading…' : 'No company policies have been published yet.'}
        </Text>
      </Card>
    );
  }

  return (
    <Card padded={false}>
      {policies.map((policy, index) => (
        <View key={policy.id}>
          {index > 0 ? <Divider inset={spacing.lg} /> : null}
          <View style={styles.row}>
            <View style={styles.text}>
              <Text variant="titleSmall" style={{ color: colors.ink }}>
                {policy.title}
              </Text>
              <Text variant="bodySmall" numberOfLines={1} style={{ color: colors.ink3, marginTop: 2 }}>
                {policy.fileName} · {formatBytes(policy.fileSize)}
              </Text>
            </View>
            <Button
              compact
              mode="outlined"
              onPress={() => void open(policy)}
              loading={opening === policy.id}
              disabled={opening !== null}
              accessibilityLabel={`View ${policy.title} PDF`}
            >
              View PDF
            </Button>
          </View>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  text: { flex: 1, minWidth: 0 },
});
