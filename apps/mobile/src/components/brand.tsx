import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

const brandLogo = require('../../assets/images/brand-logo.png');
const bugholicLogo = require('../../assets/images/bugholic.png');

/** Main PeoplesHub logo. White artwork on transparent, so place it on a black/very dark surface. */
export function BrandLogo({ width = 260 }: { width?: number }) {
  return (
    <Image
      source={brandLogo}
      style={{ width, aspectRatio: 960 / 582 }}
      contentFit="contain"
      accessibilityLabel="PeoplesHub"
    />
  );
}

/** "HRMS by Bugholic" identity mark on its own light chip so it reads in both themes. */
export function BugholicBadge({ width = 96, style }: { width?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.chip, style]}>
      <Image
        source={bugholicLogo}
        style={{ width, aspectRatio: 600 / 572 }}
        contentFit="contain"
        accessibilityLabel="HRMS by Bugholic"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
});
