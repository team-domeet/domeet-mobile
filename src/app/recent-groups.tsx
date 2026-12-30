import { Redirect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SettingsButton as Button, SettingsEmpty, SettingsHeader } from '@/components/settings-ui';
import { useMemberSession } from '@/features/auth/member-session';
import { deleteRecentGroup, listRecentGroups } from '@/features/groups/group-api';
import { GroupListRow } from '@/features/groups/group-list-row';
import { useGroupResource } from '@/features/groups/use-group-resource';
import { useTheme } from '@/hooks/use-theme';

export default function RecentGroupsRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;

  return (
    <ThemedView style={styles.screen}>
      <SettingsHeader title="최근 본 그룹" />
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
        {session?.type === 'authenticated' ? (
          <RecentGroups key={session.accessToken} token={session.accessToken} refreshSession={refreshSession} />
        ) : refreshStatus === 'failed' ? (
          <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
        ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
      </SafeAreaView>
    </ThemedView>
  );
}

function RecentGroups({ token, refreshSession }: { token: string; refreshSession: () => Promise<void> }) {
  const [search, setSearch] = useState('');
  const theme = useTheme();
  const load = useCallback((signal: AbortSignal) => listRecentGroups(token, signal), [token]);
  const { state, reload, update, saving, actionError } = useGroupResource(load, refreshSession);
  const keyword = search.trim().toLocaleLowerCase();
  const allGroups = state.status === 'ready' ? state.data.groups : [];
  const visibleGroups = allGroups.filter((group) => group.name.toLocaleLowerCase().includes(keyword));

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <View style={[styles.search, { backgroundColor: theme.backgroundElement }]}>
        <DiscoveryIcon name="search" size={18} color={theme.textSecondary} />
        <TextInput
          accessibilityLabel="최근 본 그룹 검색"
          placeholder="그룹명 검색"
          autoCapitalize="none"
          placeholderTextColor={theme.textSecondary}
          style={[styles.input, { color: theme.text }]}
          value={search}
          onChangeText={setSearch}
        />
        {!!search && <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" onPress={() => setSearch('')} hitSlop={10}>
          <ThemedText themeColor="textSecondary" style={{ fontSize: 22 }}>×</ThemedText>
        </Pressable>}
      </View>
      {state.status === 'loading' && <ActivityIndicator accessibilityLabel="최근 본 그룹 불러오는 중" />}
      {(state.status === 'failed' || state.status === 'unavailable') && (
        <>
          <ThemedText accessibilityRole="alert">최근 본 그룹을 불러오지 못했어요.</ThemedText>
          <Button title="다시 시도" onPress={reload} />
        </>
      )}
      {actionError && <ThemedText accessibilityRole="alert">기록을 삭제하지 못했어요. 다시 시도해 주세요.</ThemedText>}
      {state.status === 'ready' && (
        <>
          {visibleGroups.length === 0 && (
            <SettingsEmpty>{allGroups.length === 0 ? '아직 최근 본 그룹이 없어요' : '검색 결과가 없어요'}</SettingsEmpty>
          )}
          {visibleGroups.map((group) => (
            <GroupListRow key={group.groupId} group={group} token={token} disabled={saving}
              onRemove={() => void update(signal => deleteRecentGroup(token, group.groupId, signal))} />
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 24 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 13, paddingHorizontal: 14, marginBottom: 8 },
  input: { flex: 1, minHeight: 44, fontSize: 15 },
});
