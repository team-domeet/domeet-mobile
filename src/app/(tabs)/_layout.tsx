import { Redirect } from 'expo-router';
import { ActivityIndicator, Button, Text, View } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { useMemberSession } from '@/features/auth/member-session';
import { useRestriction } from '@/features/sanctions/use-restriction';

export default function MemberTabsLayout() {
  const { session, refreshStatus, refreshSession } = useMemberSession();
  const { status, retry } = useRestriction(session?.type === 'authenticated' ? session.accessToken : null, refreshSession);
  if (session?.type === 'preview') return <AppTabs />;
  if (!session && refreshStatus !== 'pending') return <Redirect href="/" />;
  if (status.kind === 'formal' || status.kind === 'temporary') return <Redirect href="/account-restriction" />;
  if (session && status.kind === 'none') return <AppTabs />;

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      {status.kind === 'error' && session ? (
        <>
          <Text accessibilityRole="alert">이용 상태를 확인하지 못했어요.</Text>
          <Button title="다시 시도" onPress={retry} />
        </>
      ) : <ActivityIndicator accessibilityLabel="이용 상태 확인 중" />}
    </View>
  );
}
