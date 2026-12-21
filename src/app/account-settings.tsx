import { Link, Redirect, Stack } from 'expo-router';
import { ActivityIndicator, Button, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { CurrentSessionLogout } from '@/features/auth/current-session-logout';
import { useMemberSession } from '@/features/auth/member-session';

export default function AccountSettingsRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ headerShown: true, title: '계정 설정' }} />
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        {session?.type === 'authenticated' ? (
          <ScrollView contentContainerStyle={styles.content}>
            <Link href="/social-accounts" asChild>
              <Pressable accessibilityRole="link" style={styles.row}>
                <ThemedText>소셜 계정 연결</ThemedText>
              </Pressable>
            </Link>
            <Link href="/notifications" asChild>
              <Pressable accessibilityRole="link" style={styles.row}>
                <ThemedText>알림함 및 알림 설정</ThemedText>
              </Pressable>
            </Link>
            <Link href="/sanction-notices" asChild>
              <Pressable accessibilityRole="link" style={styles.row}>
                <ThemedText>제재 알림</ThemedText>
              </Pressable>
            </Link>
            <CurrentSessionLogout />
            <Link href="/account-withdrawal" asChild>
              <Pressable accessibilityRole="link" style={styles.row}>
                <ThemedText style={styles.withdraw}>회원 탈퇴</ThemedText>
              </Pressable>
            </Link>
          </ScrollView>
        ) : refreshStatus === 'failed' ? (
          <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
        ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  row: { minHeight: 48, justifyContent: 'center' },
  withdraw: { color: '#D9462F' },
});
