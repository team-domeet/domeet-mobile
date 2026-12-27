import { StyleSheet, Text, View } from 'react-native';

export function DomeetWordmark({ size = 60, color = '#080808' }: { size?: number; color?: string }) {
  const scale = size / 60;
  const accent = { width: 21 * scale, height: 7 * scale, borderRadius: 4 * scale };
  return (
    <View style={{ alignSelf: 'center', paddingTop: 14 * scale }}>
      <Text accessibilityRole="header" style={{ fontSize: size, color, fontWeight: '900', letterSpacing: -3 * scale }}>두밋</Text>
      <View style={[styles.up, accent, { right: -12 * scale, top: 11 * scale }]} />
      <View style={[styles.right, accent, { right: -34 * scale, top: 24 * scale }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  up: { position: 'absolute', backgroundColor: '#FF6100', transform: [{ rotate: '-72deg' }] },
  right: { position: 'absolute', backgroundColor: '#FF6100', transform: [{ rotate: '-26deg' }] },
});
