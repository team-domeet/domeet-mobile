import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Button, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { interestIcons } from '@/components/interest-grid';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors, Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { getGroupDetail, getMyGroups, GroupRequestError, setGroupFavorite } from '@/features/groups/group-api';
import { InviteFriends } from '@/features/groups/invite-friends';
import { GroupPhoto } from '@/features/groups/group-photo';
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
      <Stack.Screen options={{ headerShown: true, title: '그룹 상세', headerShadowVisible: false }} />
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          {!Number.isSafeInteger(groupId) ? <ThemedText>올바르지 않은 그룹이에요.</ThemedText> :
            session?.type === 'authenticated' ? (
              <GroupDetails key={groupId} token={session.accessToken} groupId={groupId}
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
  const loadMine = useCallback((signal: AbortSignal) => getMyGroups(token, signal), [token]);
  const mine = useGroupResource(loadMine, refreshSession);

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
  const membership = mine.state.status === 'ready' ? mine.state.data.groups.find((item) => item.groupId === groupId) : undefined;

  return (
    <>
      <View style={styles.header}>
        <GroupPhoto groupId={group.id} photoKey={group.profileImageKey} name={group.name} token={token} style={styles.cover} />
        <View style={styles.summary}>
          <ThemedText type="subtitle" style={styles.name} accessibilityRole="header">{group.name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{group.region.name} · 멤버 {group.memberCount}명</ThemedText>
        </View>
      </View>
      {group.description ? <ThemedText>{group.description}</ThemedText> : null}
      {membership && <InviteFriends groupId={groupId} token={token} full={membership.memberCount >= 6} refreshSession={refreshSession} />}
      {mine.state.status === 'failed' && <Button title="내 그룹 다시 확인" onPress={mine.reload} />}
      {group.interests.length > 0 && (
        <>
          <ThemedText type="smallBold">관심사</ThemedText>
          <View style={styles.tags}>{group.interests.map(({ id, name }) => (
            <ThemedView key={id} type="backgroundElement" style={styles.tag}>
              <ThemedText type="small">{interestIcons.get(name) ?? '✨'} {name}</ThemedText>
            </ThemedView>
          ))}</View>
        </>
      )}
      <PublicGroupProfiles token={token} groupId={groupId} refreshSession={refreshSession} />
      <Pressable accessibilityRole="button" accessibilityState={{ selected: group.isFavorite, disabled: saving }}
        style={styles.favorite} disabled={saving}
        onPress={() => {
          setFavoriteError('');
          void update(async (signal) => {
            try { await setGroupFavorite(token, groupId, !group.isFavorite, signal); }
            catch (cause) {
              if (cause instanceof GroupRequestError && cause.code === 'FAVORITE_GROUP_LIMIT_EXCEEDED') setFavoriteError('관심 그룹은 최대 100개까지 등록할 수 있어요.');
              throw cause;
            }
          });
        }}>
        <DiscoveryIcon name={group.isFavorite ? 'saved' : 'heart'} color={group.isFavorite ? SignupColors.accent : '#242833'} />
        <ThemedText style={{ color: '#242833', fontWeight: '600' }}>{group.isFavorite ? '관심 해제' : '관심 등록'}</ThemedText>
      </Pressable>
      {actionError && <ThemedText accessibilityRole="alert">{favoriteError || '관심 상태를 변경하지 못했어요.'}</ThemedText>}
      <MatchRequestAction token={token} groupId={groupId} refreshSession={refreshSession} />
      <GroupReportAction token={token} groupId={groupId} refreshSession={refreshSession} />
    </>
  );
}

const styles = StyleSheet.create({
  favorite: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#F5F6F8', borderRadius: 14 },
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  cover: { width: 80, aspectRatio: 1, borderRadius: 40 },
  summary: { flex: 1, gap: 4 },
  name: { fontSize: 24, lineHeight: 32, fontWeight: '700', letterSpacing: -0.7 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tag: { borderRadius: 20, paddingVertical: 8, paddingHorizontal: 12 },
  content: { flexGrow: 1, padding: Spacing.four, gap: Spacing.three },
});
