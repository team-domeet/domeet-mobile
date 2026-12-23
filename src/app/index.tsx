import { Redirect } from 'expo-router';
import { ActivityIndicator, Button, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LoginScreen } from '@/features/auth/login-screen';
import { useMemberSession } from '@/features/auth/member-session';
import { getPendingInvitation } from '@/features/groups/invitation-link';

export default function IndexScreen() {
  const { session, refreshStatus, refreshSession } = useMemberSession();
  if (refreshStatus === 'pending') {
    return (
      <SafeAreaView style={styles.screen}>
        <ActivityIndicator />
        <Text accessibilityRole="alert">로그인 상태를 확인하고 있어요.</Text>
      </SafeAreaView>
    );
  }
  if (refreshStatus === 'failed') {
    return (
      <SafeAreaView style={styles.screen}>
        <Text accessibilityRole="alert">로그인 상태를 확인하지 못했어요.</Text>
        <Button title="다시 시도" onPress={() => void refreshSession()} />
      </SafeAreaView>
    );
  }
  if (session?.type === 'authenticated') return <Redirect href={getPendingInvitation() ? '/group-start' : '/home'} />;
  return <LoginScreen />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16, backgroundColor: '#FFFFFF' },
});
