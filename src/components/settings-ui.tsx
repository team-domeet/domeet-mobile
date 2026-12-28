import { router, Stack } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { SignupColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function SettingsHeader({ title }: { title: string }) {
  const theme = useTheme();
  return <Stack.Screen options={{ headerShown: true, title, headerTitleAlign: 'center', headerShadowVisible: false,
    headerTitleStyle: { fontSize: 18, fontWeight: '700' }, headerTintColor: theme.text,
    headerStyle: { backgroundColor: theme.background }, headerBackButtonDisplayMode: 'minimal',
    headerLeft: router.canGoBack() ? undefined : () => (
      <Pressable accessibilityRole="button" hitSlop={10} onPress={() => router.replace('/home')}>
        <ThemedText>홈</ThemedText>
      </Pressable>
    ),
  }} />;
}

export function SettingsButton({ title, onPress, disabled, danger, compact }: {
  title: string; onPress: () => void; disabled?: boolean; danger?: boolean; compact?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" disabled={disabled} hitSlop={compact ? 6 : 0}
      onPress={onPress} style={({ pressed }) => [styles.button, compact && styles.compact,
        { backgroundColor: danger ? '#D73737' : theme.backgroundElement, opacity: disabled || pressed ? 0.55 : 1 }]}>
      <ThemedText style={[styles.label, danger && { color: '#fff' }, compact && { color: SignupColors.accentText, fontSize: 14 }]}>{title}</ThemedText>
    </Pressable>
  );
}

export function SettingsEmpty({ children }: { children: string }) {
  return <ThemedText themeColor="textSecondary" style={styles.empty}>{children}</ThemedText>;
}

const styles = StyleSheet.create({
  button: { minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  compact: { minHeight: 34, borderRadius: 10, paddingHorizontal: 13 },
  label: { fontSize: 16, fontWeight: '600' },
  empty: { paddingVertical: 100, textAlign: 'center', fontSize: 15 },
});
