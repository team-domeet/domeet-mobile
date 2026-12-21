import { Link, Redirect, Stack } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Button, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { deleteRecentGroup, listRecentGroups } from '@/features/groups/group-api';
import { GroupPhoto } from '@/features/groups/group-photo';
import { useGroupResource } from '@/features/groups/use-group-resource';
import { useTheme } from '@/hooks/use-theme';

export default function RecentGroupsRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;

  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ headerShown: true, title: '최근 본 그룹' }} />
      <SafeAreaView style={styles.screen} edges={['bottom']}>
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
      <TextInput
        accessibilityLabel="최근 본 그룹 검색"
        placeholder="그룹명 검색"
        autoCapitalize="none"
        placeholderTextColor={theme.textSecondary}
        style={[styles.search, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        value={search}
        onChangeText={setSearch}
      />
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
            <ThemedText>{allGroups.length === 0 ? '최근 본 그룹이 없어요.' : '검색 결과가 없어요.'}</ThemedText>
          )}
          {visibleGroups.map((group) => (
            <ThemedView key={group.groupId} type="backgroundElement" style={styles.card}>
              <GroupPhoto groupId={group.groupId} photoKey={group.profileImageKey} name={group.name} token={token} style={styles.photo} />
              <View style={styles.info}>
                <Link href={{ pathname: '/groups/[id]', params: { id: String(group.groupId) } }}>
                  <ThemedText type="smallBold">{group.name}</ThemedText>
                </Link>
                <ThemedText type="small" themeColor="textSecondary">{group.region.name} · {group.memberCount}명</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">{new Date(group.viewedAt).toLocaleDateString()}</ThemedText>
              </View>
              <Button title="삭제" accessibilityLabel={`${group.name} 최근 기록 삭제`} disabled={saving}
                onPress={() => void update((signal) => deleteRecentGroup(token, group.groupId, signal))} />
            </ThemedView>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, padding: Spacing.four, gap: Spacing.three },
  search: { paddingHorizontal: Spacing.three, minHeight: 44, borderRadius: Spacing.two },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: Spacing.three },
  photo: { width: 56, aspectRatio: 1 },
  info: { flex: 1, gap: Spacing.one },
});
