import { Redirect } from 'expo-router';
import { ActivityIndicator } from 'react-native';

import { useMemberSession } from '@/features/auth/member-session';
import { NotificationInboxScreen } from '@/features/notifications/notification-inbox-screen';

export default function NotificationsRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (!session && refreshStatus === 'pending') return <ActivityIndicator />;
  if (session?.type !== 'authenticated') return <Redirect href="/" />;
  return <NotificationInboxScreen token={session.accessToken} onExpired={refreshSession} />;
}
