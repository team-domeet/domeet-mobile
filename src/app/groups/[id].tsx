import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { coverRatio, DetailBackButton, DetailView } from '@/features/groups/detail-view';
import { PreviewDetail } from '@/features/groups/discovery-preview';
import { SettingsButton as Button } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useMemberSession } from '@/features/auth/member-session';
import { getGroupDetail, getMyGroups, GroupRequestError, setGroupFavorite } from '@/features/groups/group-api';
import { GroupPhoto } from '@/features/groups/group-photo';
import { MyGroupDetail } from '@/features/groups/my-group-detail';
import { useGroupResource } from '@/features/groups/use-group-resource';
import { MatchRequestAction } from '@/features/matching/match-request-action';
import { PublicGroupProfiles } from '@/features/profile/public-group-profiles';
import { GroupReportAction } from '@/features/reports/group-report-action';

export default function GroupDetailRoute() {
  const { id, age } = useLocalSearchParams<{ id: string; age?: string }>();
  const { session, refreshSession, refreshStatus } = useMemberSession();
  const groupId = typeof id === 'string' && /^[1-9][0-9]*$/.test(id) ? Number(id) : NaN;

  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;

  if (session?.type === 'authenticated') {
    if (__DEV__ && typeof id === 'string' && /^preview-[1-8]$/.test(id)) {
      return <PreviewDetail key={id} index={Number(id.slice(8))-1} />;
    }
    if (Number.isSafeInteger(groupId)) return <GroupDetails key={groupId} token={session.accessToken}
      age={typeof age === 'string' && /^[1-9]\d$/.test(age) ? Number(age) : undefined}
      groupId={groupId} refreshSession={refreshSession} />;
  }
  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ headerShown: true, title: '그룹 상세', headerShadowVisible: false }} />
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        {!Number.isSafeInteger(groupId) ? <ThemedText>올바르지 않은 그룹이에요.</ThemedText> : refreshStatus === 'failed' ? (
              <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
            ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}

      </SafeAreaView>
    </ThemedView>
  );
}

function GroupDetails({ age, token, groupId, refreshSession }: {
  age?: number;
  token: string;
  groupId: number;
  refreshSession: () => Promise<void>;
}) {
  const load = useCallback((signal: AbortSignal) => getGroupDetail(token, groupId, signal), [groupId, token]);
  const { state, reload, update, saving, actionError } = useGroupResource(load, refreshSession);
  const loadMine = useCallback((signal: AbortSignal) => getMyGroups(token, signal), [token]);
  const mine = useGroupResource(loadMine, refreshSession);

  const [favoriteError, setFavoriteError] = useState('');
  const header = <Stack.Screen options={{ headerShown: true, title: '그룹 상세' }} />;
  if (state.status === 'loading') return (
    <SafeAreaView style={{ flex: 1, paddingHorizontal: 16, paddingTop: 6 }}>
      <DetailBackButton />
      <ActivityIndicator accessibilityLabel="그룹 불러오는 중" style={{ flex: 1 }} />
    </SafeAreaView>
  );
  if (state.status !== 'ready') {
    return (
      <>
        {header}<ThemedText accessibilityRole="alert">
          {state.status === 'unavailable' ? '볼 수 없는 그룹이에요.' : '그룹을 불러오지 못했어요.'}
        </ThemedText>
        <Button title="다시 시도" onPress={reload} />
      </>
    );
  }
  const group = state.data;
  const membership = mine.state.status === 'ready' ? mine.state.data.groups.find((item) => item.groupId === groupId) : undefined;

  const cover = <GroupPhoto groupId={group.id} photoKey={group.profileImageKey} name={group.name} token={token}
    style={{width:'100%',aspectRatio:coverRatio,borderRadius:0}} expandable />;
  const profiles = <PublicGroupProfiles count={group.memberCount} token={token} groupId={groupId} refreshSession={refreshSession} />;

  if (membership) return (
    <>
      <Stack.Screen options={{headerShown:false}} />
      <MyGroupDetail group={group} age={age} cover={cover} hasPhoto={!!group.profileImageKey} token={token} groupId={groupId} refreshSession={refreshSession}
        onChanged={() => { mine.reload(); reload(); }}>
        {profiles}
      </MyGroupDetail>
    </>
  );

  return (
    <>
      <Stack.Screen options={{headerShown:false}} />
      <DetailView group={group} age={age} liked={group.isFavorite} saving={saving} cover={cover}
        more={mine.state.status === 'loading' ? null : <GroupReportAction token={token} groupId={groupId} refreshSession={refreshSession} />}
        actions={<MatchRequestAction targetCount={group.memberCount} token={token} groupId={groupId} refreshSession={refreshSession} />}
        footer={mine.state.status === 'loading' ? <ActivityIndicator accessibilityLabel="내 그룹 확인 중" style={{flex:1,minHeight:52}} /> : undefined}
        error={actionError ? favoriteError || '좋아요를 변경하지 못했어요.' : undefined}
        onLike={() => {
          setFavoriteError('');
          void update(async (signal) => {
            try { await setGroupFavorite(token, groupId, !group.isFavorite, signal); }
            catch (cause) {
              if (cause instanceof GroupRequestError && cause.code === 'FAVORITE_GROUP_LIMIT_EXCEEDED') setFavoriteError('관심 그룹은 최대 100개까지 등록할 수 있어요.');
              throw cause;
            }
          });
        }}>
        {profiles}
        {mine.state.status === 'failed' && <Button title="내 그룹 다시 확인" onPress={mine.reload} />}
      </DetailView>
    </>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
