import { Image } from 'expo-image';
import { Redirect, router, useIsFocused } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { GroupInvitationSheet } from '@/features/groups/group-invitation-sheet';
import { getPendingInvitation, setPendingInvitation, subscribeInvitation } from '@/features/groups/invitation-link';

const choices = [
  {
    title: '그룹 만들기',
    description: '친구들을 초대해 함께 시작해요',
    icon: require('@/assets/images/auth/group-create.svg'),
    action: 'create',
  },
  {
    title: '그룹 참여하기',
    description: '초대 링크로 참여해요',
    icon: require('@/assets/images/auth/group-join.svg'),
    action: 'join',
  },
] as const;

export default function GroupStartScreen() {
  const { session, refreshStatus, refreshSession } = useMemberSession();
  const { width } = useWindowDimensions();
  const [joining, setJoining] = useState(false);
  const focused = useIsFocused();
  const pending = useSyncExternalStore(subscribeInvitation, getPendingInvitation, () => null);
  function closeInvitation() {
    setPendingInvitation(null);
    setJoining(false);
  }
  const [previewNotice, setPreviewNotice] = useState(false);
  const compact = width < 360;

  if (!session) {
    if (refreshStatus === 'pending') return <ActivityIndicator style={styles.screen} accessibilityLabel="로그인 상태 확인 중" />;
    return <Redirect href="/" />;
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, compact && styles.compactTitle]}>
          {'친구들과 함께\n시작해 볼까요?'}
        </Text>
        <View style={styles.art}>
          <Image accessible={false} source={require('@/assets/images/auth/group-start.svg')}
            contentFit="contain" style={styles.illustration} />
        </View>
        {choices.map(({ title, description, icon, action }) => (
          <Pressable key={action} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={description}
            style={({ pressed }) => [styles.card, compact && styles.compactCard, pressed && styles.pressed]}
            onPress={() => {
              if (session.type === 'preview') setPreviewNotice(true);
              else if (action === 'create') router.push('/create-group');
              else setJoining(true);
            }}>
            <View style={[styles.badge, compact && styles.compactBadge]}>
              <Image source={icon} accessible={false} style={styles.icon} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.choice}>{title}</Text>
              <Text style={[styles.detail, compact && styles.compactDetail]}>
                {description}
              </Text>
            </View>
            <View style={styles.arrow} />
          </Pressable>
        ))}
        {previewNotice && <Text accessibilityRole="alert" style={styles.detail}>그룹 생성과 참여는 실제 로그인 후 이용할 수 있어요.</Text>}
        <Pressable accessibilityRole="button" onPress={() => router.replace('/home')} style={styles.skip}>
          <Text style={styles.skipText}>나중에 할게요</Text>
        </Pressable>
      </ScrollView>
      {focused && (joining || pending) && session.type === 'authenticated' && (
        <GroupInvitationSheet key={pending?.revision} initialToken={pending?.token}
          accessToken={session.accessToken} onClose={closeInvitation}
          onExpired={refreshSession} onJoined={(id) => {
            closeInvitation();
            router.replace({ pathname: '/groups/[id]', params: { id: String(id) } });
          }} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SignupColors.background },
  content: { flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 60, paddingBottom: 16 },
  title: { fontSize: 30, fontWeight: '700', color: SignupColors.text, lineHeight: 40, letterSpacing: -0.9 },
  compactTitle: { fontSize: 26, lineHeight: 35 },
  art: { flexGrow: 1, maxHeight: 320, minHeight: 156, marginTop: 'auto', alignItems: 'center', justifyContent: 'center' },
  illustration: { position: 'absolute', width: '94%', height: '96%', maxHeight: 240 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 15, minHeight: 84, borderRadius: 14,
    borderWidth: 1, borderColor: '#E8EBF0', marginTop: 12 },
  compactCard: { padding: 12, gap: 10 },
  pressed: { backgroundColor: '#FFF5F2' },
  badge: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#FFF4F1', alignItems: 'center', justifyContent: 'center' },
  compactBadge: { width: 44, height: 44 },
  icon: { width: 32, height: 32 },
  copy: { flex: 1, gap: 4 },
  choice: { fontSize: 17, fontWeight: '700', color: SignupColors.text },
  detail: { fontSize: 14, lineHeight: 20, color: SignupColors.secondaryText, letterSpacing: -0.3 },
  compactDetail: { fontSize: 13, letterSpacing: -0.5 },
  arrow: { width: 9, height: 9, borderTopWidth: 1.8, borderRightWidth: 1.8, borderColor: '#8792A3', transform: [{ rotate: '45deg' }] },
  skip: { marginTop: 'auto', paddingTop: 16, paddingBottom: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  skipText: { color: SignupColors.secondaryText, fontSize: 16 },
});
