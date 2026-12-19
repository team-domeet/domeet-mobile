import { Link } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, Button, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { getMyGroups, selectMyGroup } from '@/features/groups/group-api';
import { useGroupResource } from '@/features/groups/use-group-resource';
import { ActiveMatchVoteCards } from '@/features/matching/active-match-vote-cards';

export default function MyPage() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle" accessibilityRole="header">마이페이지</ThemedText>
          {session?.type === 'authenticated' ? (
            <>
              <Link href="/my-profile"><ThemedText type="linkPrimary">내 프로필</ThemedText></Link>
              <Link href="/recent-groups"><ThemedText type="linkPrimary">최근 본 그룹</ThemedText></Link>
              <MyGroups key={session.accessToken} token={session.accessToken} refreshSession={refreshSession} />
              <ActiveMatchVoteCards key={`votes:${session.accessToken}`} token={session.accessToken} refreshSession={refreshSession} />
            </>
          ) : (
            <ThemedText>{refreshStatus === 'pending' ? '로그인 상태를 확인하고 있어요.' : '내 그룹을 보려면 로그인해 주세요.'}</ThemedText>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function MyGroups({ token, refreshSession }: { token: string; refreshSession: () => Promise<void> }) {
  const load = useCallback((signal: AbortSignal) => getMyGroups(token, signal), [token]);
  const { state, reload, update, saving, actionError } = useGroupResource(load, refreshSession);

  return (
    <>
      <ThemedText type="smallBold" accessibilityRole="header">내 그룹</ThemedText>
      {state.status === 'loading' && <ActivityIndicator accessibilityLabel="내 그룹 불러오는 중" />}
      {(state.status === 'failed' || state.status === 'unavailable') && (
        <>
          <ThemedText accessibilityRole="alert">내 그룹을 불러오지 못했어요.</ThemedText>
          <Button title="다시 시도" onPress={reload} />
        </>
      )}
      {actionError && <ThemedText accessibilityRole="alert">그룹을 전환하지 못했어요. 현재 선택을 확인해 주세요.</ThemedText>}
      {state.status === 'ready' && state.data.groups.length === 0 && <ThemedText>소속된 그룹이 없어요.</ThemedText>}
      {state.status === 'ready' && state.data.groups.map((group) => {
        const selected = state.data.selectedGroupId === group.groupId;
        return (
          <ThemedView key={group.groupId} type={selected ? 'backgroundSelected' : 'backgroundElement'} style={styles.card}>
            <Link href={{ pathname: '/groups/[id]', params: { id: String(group.groupId) } }}>
              <ThemedText type="linkPrimary">{group.name}</ThemedText>
            </Link>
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
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one, alignItems: 'flex-start' },
});
