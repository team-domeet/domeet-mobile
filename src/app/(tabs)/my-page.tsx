import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Button, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { getMyGroups, selectMyGroup } from '@/features/groups/group-api';
import { GroupPhoto } from '@/features/groups/group-photo';
import { useGroupResource } from '@/features/groups/use-group-resource';
import { ActiveMatchVoteCards } from '@/features/matching/active-match-vote-cards';
import { getMyProfile, type MyProfile } from '@/features/profile/my-profile-api';
import { myProfilePhotoEndpoint, ProfilePhoto } from '@/features/profile/profile-photo';

export default function MyPage() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle" accessibilityRole="header">마이페이지</ThemedText>
          {session?.type === 'authenticated' ? (
            <>
              <ProfileSummary key={session.accessToken} token={session.accessToken} refreshSession={refreshSession} />
              <View style={styles.menuRow}>
                <Link href="/favorite-groups"><ThemedText type="linkPrimary">관심 그룹</ThemedText></Link>
                <Link href="/recent-groups"><ThemedText type="linkPrimary">최근 본 그룹</ThemedText></Link>
                <Link href="/account-settings"><ThemedText type="linkPrimary">계정 설정</ThemedText></Link>
              </View>
              <MyGroups key={session.accessToken} token={session.accessToken} refreshSession={refreshSession} />
              <ActiveMatchVoteCards key={`votes:${session.accessToken}`} token={session.accessToken} refreshSession={refreshSession} />
            </>
          ) : (
            refreshStatus === 'failed' ? <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} /> :
              <ThemedText>{refreshStatus === 'pending' ? '로그인 상태를 확인하고 있어요.' : '마이페이지를 보려면 로그인해 주세요.'}</ThemedText>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function ProfileSummary({ token, refreshSession }: { token: string; refreshSession: () => Promise<void> }) {
  const [profile, setProfile] = useState<MyProfile>();
  const [result, setResult] = useState<{ attempt: number; failed: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const failed = result?.attempt === attempt && result.failed;

  useFocusEffect(useCallback(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    setResult({ attempt, failed: false });
    void getMyProfile(token, controller.signal).then((result) => {
      if (!active) return;
      if (result === 'expired' || result === 'unavailable') {
        setProfile(undefined);
        setResult({ attempt, failed: true });
        if (result === 'expired') void refreshSession();
      } else setProfile(result);
    }).catch(() => {
      if (active) setResult({ attempt, failed: true });
    }).finally(() => clearTimeout(timeout));
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [token, refreshSession, attempt]));

  return (
    <ThemedView type="backgroundElement" style={styles.profileCard}>
      {profile ? (
        <View style={styles.profileRow}>
          <ProfilePhoto key={profile.profileImageKey} uri={myProfilePhotoEndpoint()} token={token} label="내 프로필 사진" size={64} />
          <Link href="/my-profile" asChild>
            <Pressable accessibilityRole="link" style={styles.profileInfo}>
              <ThemedText type="smallBold">{profile.nickname}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{profile.region.name}</ThemedText>
              <ThemedText type="linkPrimary">내 프로필 보기</ThemedText>
            </Pressable>
          </Link>
        </View>
      ) : !failed ? <ActivityIndicator accessibilityLabel="프로필 불러오는 중" /> : null}
      {failed && <>
        <ThemedText accessibilityRole="alert">프로필을 불러오지 못했어요.</ThemedText>
        <Button title="다시 시도" onPress={() => setAttempt((value) => value + 1)} />
      </>}
    </ThemedView>
  );
}

function MyGroups({ token, refreshSession }: { token: string; refreshSession: () => Promise<void> }) {
  const load = useCallback((signal: AbortSignal) => getMyGroups(token, signal), [token]);
  const { state, reload, update, saving, actionError } = useGroupResource(load, refreshSession);

  return (
    <>
      <View style={styles.groupHeader}>
        <ThemedText type="smallBold" accessibilityRole="header">내 그룹</ThemedText>
        <Link href="/create-group"><ThemedText type="linkPrimary">그룹 만들기</ThemedText></Link>
      </View>
      {state.status === 'loading' && <ActivityIndicator accessibilityLabel="내 그룹 불러오는 중" />}
      {(state.status === 'failed' || state.status === 'unavailable') && (
        <>
          <ThemedText accessibilityRole="alert">내 그룹을 불러오지 못했어요.</ThemedText>
          <Button title="다시 시도" onPress={reload} />
        </>
      )}
      {actionError && <ThemedText accessibilityRole="alert">그룹을 전환하지 못했어요. 현재 선택을 확인해 주세요.</ThemedText>}
      {state.status === 'ready' && state.data.groups.length === 0 && <ThemedText>소속된 그룹이 없어요. 그룹을 만들거나 초대받아 참여해 주세요.</ThemedText>}
      {state.status === 'ready' && state.data.groups.map((group) => {
        const selected = state.data.selectedGroupId === group.groupId;
        return (
          <ThemedView key={group.groupId} type={selected ? 'backgroundSelected' : 'backgroundElement'} style={styles.card}>
            <GroupPhoto groupId={group.groupId} photoKey={group.profileImageKey} name={group.name} token={token} style={styles.groupPhoto} />
            <Link href={{ pathname: '/groups/[id]', params: { id: String(group.groupId) } }}>
              <ThemedText type="linkPrimary">{group.name}</ThemedText>
            </Link>
            <ThemedText type="small" themeColor="textSecondary">{group.memberCount}명</ThemedText>
            {selected ? <ThemedText type="small">현재 선택된 그룹</ThemedText> : (
              <Button title="이 그룹 선택" accessibilityLabel={`${group.name} 선택`} disabled={saving}
                onPress={() => void update((signal) => selectMyGroup(token, group.groupId, signal))} />
            )}
          </ThemedView>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, padding: Spacing.four, paddingBottom: BottomTabInset + Spacing.four, gap: Spacing.three },
  profileCard: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  profileInfo: { flex: 1, gap: Spacing.one },
  menuRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.three },
  groupHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupPhoto: { width: 72, aspectRatio: 1 },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one, alignItems: 'flex-start' },
});
