import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

export const wordmarkRow = StyleSheet.create({
  centered: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
});

export function DomeetWordmark({ size = 60, color = '#080808' }: { size?: number; color?: string }) {
  // Center the lettering independently of the two rays extending to the right.
  const scale = size / 128;
  const bounds = { width: 330 * scale, height: 192 * scale };
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="두밋"
      style={{ alignSelf: 'center', width: 246 * scale, height: bounds.height }}>
      <Image accessible={false} source={require('@/assets/images/domeet-lettering.svg')} tintColor={color} style={bounds} />
      <Image accessible={false} source={require('@/assets/images/domeet-accents.svg')} style={[styles.rays, bounds]} />
    </View>
  );
}

const styles = StyleSheet.create({
  rays: { position: 'absolute', top: 0, left: 0 },
});
