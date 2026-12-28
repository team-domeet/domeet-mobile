import { SettingsButton as Button, SettingsHeader } from '@/components/settings-ui';
import { Redirect } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { useMemberSession } from '@/features/auth/member-session';
import { NotificationInboxScreen } from '@/features/notifications/notification-inbox-screen';

export default function NotificationsRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (!session && refreshStatus === 'pending') return <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />;
  if (!session && refreshStatus === 'failed') {
    return (
      <SafeAreaView edges={['bottom', 'left', 'right']} style={{ padding: 22, gap: 16 }}>
        <SettingsHeader title="알림함" />
        <ThemedText accessibilityRole="alert">로그인 상태를 확인하지 못했어요.</ThemedText>
        <Button title="다시 시도" onPress={() => void refreshSession()} />
      </SafeAreaView>
    );
  }
  if (session?.type !== 'authenticated') return <Redirect href="/" />;
  return <NotificationInboxScreen key={session.accessToken} token={session.accessToken} onExpired={refreshSession} />;
}
