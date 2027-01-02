import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { SignupPrimaryButton } from '@/features/auth/signup-primary-button';
import { GroupRequestError } from '@/features/groups/group-api';
import { previewInvitation } from '@/features/groups/group-invitation-api';
import { invitationErrors } from '@/features/groups/group-invitation-sheet';
import { getPendingInvitation, setPendingInvitation, subscribeInvitation } from '@/features/groups/invitation-link';

const icons: Record<string, number> = {
  GROUP_INVITATION_EXPIRED: require('@/assets/images/auth/invitation-expired.svg'),
  GROUP_INVITATION_ALREADY_USED: require('@/assets/images/auth/invitation-used.svg'),
  default: require('@/assets/images/auth/invitation-unavailable.svg'),
};

/** 로그인 상태에서 연 초대 링크를 확인하고 해당 그룹 상세로 보낸다. */
export default function InvitationScreen() {
  const { session, refreshStatus, refreshSession } = useMemberSession();
  const pending = useSyncExternalStore(subscribeInvitation, getPendingInvitation, () => null);
  const [result, setResult] = useState<{ revision: number; message: string; code?: string }>();
  const token = session?.type === 'authenticated' ? pending?.token : undefined;
  const revision = pending?.revision;

  useEffect(() => {
    if (token === undefined || revision === undefined) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    (async () => {
      try {
        if (!token) throw new GroupRequestError(404, 'GROUP_INVITATION_NOT_FOUND');
        const { groupId } = await previewInvitation(token, controller.signal);
        router.replace({ pathname: '/groups/[id]', params: { id: String(groupId), invited: '1' } });
      } catch (error) {
        if (controller.signal.aborted && !(error instanceof GroupRequestError)) {
          setResult({ revision, message: '초대를 확인하지 못했어요. 다시 시도해 주세요.' });
          return;
        }
        if (error instanceof GroupRequestError && error.status === 401) return void refreshSession();
        const reason = error instanceof GroupRequestError && error.code ? invitationErrors[error.code] : undefined;
        setResult({ revision, message: reason ?? '초대를 확인하지 못했어요. 다시 시도해 주세요.',
          code: error instanceof GroupRequestError ? error.code : undefined });
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [token, revision, refreshSession]);

  if (!session) {
    if (refreshStatus === 'pending') return <ActivityIndicator style={styles.screen} accessibilityLabel="로그인 상태 확인 중" />;
    return <Redirect href="/" />;
  }
  if (session.type !== 'authenticated' || !pending) return <Redirect href="/home" />;

  const current = result?.revision === pending.revision ? result : undefined;
  const message = current?.message ?? '';
  return (
    <SafeAreaView style={styles.screen}>
      {message ? <View style={styles.content}>
        <View style={styles.center}>
          <View style={styles.badge}>
            <Image accessible={false} source={icons[current?.code ?? ''] ?? icons.default} style={styles.icon} />
          </View>
          <Text accessibilityRole="header" style={styles.title}>초대를 열 수 없어요</Text>
          <Text accessibilityRole="alert" style={styles.detail}>{message}</Text>
        </View>
        <SignupPrimaryButton label="홈으로" onPress={() => { setPendingInvitation(null); router.replace('/home'); }} />
      </View> : <ActivityIndicator style={styles.loading} accessibilityLabel="초대 확인 중" />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SignupColors.background },
  loading: { flex: 1 },
  content: { flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 40 },
  badge: { width: 88, height: 88, borderRadius: 44, backgroundColor: '#FFF4F1', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  icon: { width: 48, height: 48 },
  title: { fontSize: 22, fontWeight: '700', color: SignupColors.text, letterSpacing: -0.7, textAlign: 'center' },
  detail: { fontSize: 15, lineHeight: 22, color: SignupColors.secondaryText, textAlign: 'center' },
});
