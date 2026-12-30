import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar as PaperAvatar, TouchableRipple, useTheme } from 'react-native-paper';

import { useAuth } from '@/hooks/use-auth';
import { absoluteUrl } from '@/lib/api';

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function Avatar({
  name,
  photoUrl,
  size = 44,
  onPress,
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const { authHeaders } = useAuth();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const uri = absoluteUrl(photoUrl);
  // Keyed by session too: a photo refused with an old cookie is tried again with the new one.
  const attempt = `${uri}|${authHeaders?.Cookie ?? ''}`;
  const failed = Boolean(uri) && failedUri === attempt;

  const content =
    uri && !failed ? (
      <Image
        source={{ uri, headers: authHeaders }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.colors.surfaceVariant }}
        contentFit="cover"
        transition={140}
        cachePolicy="memory-disk"
        onError={() => setFailedUri(attempt)}
      />
    ) : (
      <PaperAvatar.Text
        size={size}
        label={initials(name) || '?'}
        style={{ backgroundColor: theme.colors.primaryContainer }}
        labelStyle={{
          color: theme.colors.onPrimaryContainer,
          fontFamily: 'GoogleSans_600SemiBold',
          fontSize: size * 0.36,
        }}
      />
    );

  if (!onPress) return <View style={styles.wrap}>{content}</View>;

  return (
    <TouchableRipple onPress={onPress} borderless style={{ borderRadius: size / 2 }}>
      {content}
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start' },
});
