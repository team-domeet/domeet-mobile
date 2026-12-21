import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Button, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { getGroupDetail, GroupRequestError, setGroupFavorite } from '@/features/groups/group-api';
import { useGroupResource } from '@/features/groups/use-group-resource';
import { MatchRequestAction } from '@/features/matching/match-request-action';
import { PublicGroupProfiles } from '@/features/profile/public-group-profiles';
import { GroupReportAction } from '@/features/reports/group-report-action';

export default function GroupDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, refreshSession, refreshStatus } = useMemberSession();
  const groupId = typeof id === 'string' && /^[1-9][0-9]*$/.test(id) ? Number(id) : NaN;

  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;

  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ headerShown: true, title: '그룹 상세' }} />
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          {!Number.isSafeInteger(groupId) ? <ThemedText>올바르지 않은 그룹이에요.</ThemedText> :
            session?.type === 'authenticated' ? (
              <GroupDetails key={`${session.accessToken}:${groupId}`} token={session.accessToken} groupId={groupId}
                refreshSession={refreshSession} />
            ) : refreshStatus === 'failed' ? (
              <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
            ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function GroupDetails({ token, groupId, refreshSession }: {
  token: string;
  groupId: number;
  refreshSession: () => Promise<void>;
}) {
  const load = useCallback((signal: AbortSignal) => getGroupDetail(token, groupId, signal), [groupId, token]);
  const { state, reload, update, saving, actionError } = useGroupResource(load, refreshSession);

  const [favoriteError, setFavoriteError] = useState('');
  if (state.status === 'loading') return <ActivityIndicator accessibilityLabel="그룹 불러오는 중" />;
  if (state.status !== 'ready') {
    return (
      <>
        <ThemedText accessibilityRole="alert">
          {state.status === 'unavailable' ? '볼 수 없는 그룹이에요.' : '그룹을 불러오지 못했어요.'}
        </ThemedText>
        <Button title="다시 시도" onPress={reload} />
      </>
    );
  }
  const group = state.data;

  return (
    <>
      <ThemedView type="backgroundSelected" style={styles.cover}><ThemedText type="subtitle">{group.name.slice(0, 1)}</ThemedText></ThemedView>
      <ThemedText type="subtitle" accessibilityRole="header">{group.name}</ThemedText>
      <ThemedText>{group.region.name} · 멤버 {group.memberCount}명</ThemedText>
      {group.description ? <ThemedText>{group.description}</ThemedText> : null}
      {group.interests.length > 0 && (
        <>
          <ThemedText type="smallBold">관심사</ThemedText>
          <View style={styles.tags}>{group.interests.map(({ id, name }) => <ThemedView key={id} type="backgroundElement" style={styles.tag}><ThemedText type="small">{name}</ThemedText></ThemedView>)}</View>
        </>
      )}
      <PublicGroupProfiles token={token} groupId={groupId} refreshSession={refreshSession} />
      <Button title={group.isFavorite ? '관심 해제' : '관심 등록'} disabled={saving}
        onPress={() => {
          setFavoriteError('');
          void update(async (signal) => {
            try { await setGroupFavorite(token, groupId, !group.isFavorite, signal); }
            catch (cause) {
              if (cause instanceof GroupRequestError && cause.code === 'FAVORITE_GROUP_LIMIT_EXCEEDED') setFavoriteError('관심 그룹은 최대 100개까지 등록할 수 있어요.');
              throw cause;
            }
          });
        }} />
      {actionError && <ThemedText accessibilityRole="alert">{favoriteError || '관심 상태를 변경하지 못했어요.'}</ThemedText>}
      <MatchRequestAction token={token} groupId={groupId} refreshSession={refreshSession} />
      <GroupReportAction token={token} groupId={groupId} refreshSession={refreshSession} />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  cover: { aspectRatio: 2, borderRadius: Spacing.three, justifyContent: 'center', alignItems: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tag: { borderRadius: 20, padding: Spacing.two },
  content: { flexGrow: 1, padding: Spacing.four, gap: Spacing.three },
});
