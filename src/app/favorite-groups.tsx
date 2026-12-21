import { Link, Redirect, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Button, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { GroupRequestError, listFavoriteGroups, setGroupFavorite, type FavoriteGroup } from '@/features/groups/group-api';
import { GroupPhoto } from '@/features/groups/group-photo';

export default function FavoriteGroupsRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ headerShown: true, title: '관심 그룹' }} />
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        {session?.type === 'authenticated' ? (
          <FavoriteGroups key={session.accessToken} token={session.accessToken} refreshSession={refreshSession} />
        ) : refreshStatus === 'failed' ? (
          <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
        ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
      </SafeAreaView>
    </ThemedView>
  );
}

type PageState = { groups: FavoriteGroup[]; cursor: string | null };
type Operation = 'refresh' | 'more' | 'remove';
type Controls = { load: (cursor: string | null) => void; remove: (id: number) => void };

function FavoriteGroups({ token, refreshSession }: { token: string; refreshSession: () => Promise<void> }) {
  const [page, setPage] = useState<PageState>();
  const [busy, setBusy] = useState<Operation>();
  const [error, setError] = useState<Operation>();
  const actions = useRef<Controls | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    let request: AbortController | null = null;
    let nextPage: string | null = null;
    async function run(operation: Operation, task: (signal: AbortSignal) => Promise<void>) {
      if (request) return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 12_000);
      setBusy(operation);
      setError(undefined);
      try {
        await task(controller.signal);
      } catch (cause) {
        if (!active) return;
        if (cause instanceof GroupRequestError && cause.status === 401) {
          setPage(undefined);
          void refreshSession();
        }
        setError(operation);
      } finally {
        clearTimeout(timeout);
        request = null;
        if (active) setBusy(undefined);
      }
    }

    const load = (cursor: string | null) => {
      if (cursor && cursor !== nextPage) return;
      void run(cursor ? 'more' : 'refresh', async (signal) => {
        const result = await listFavoriteGroups(token, cursor, signal);
        if (!active) return;
        const next = result.nextCursor === cursor ? null : result.nextCursor;
        nextPage = next;
        setPage((previous) => {
          const groups = new Map((cursor ? previous?.groups ?? [] : []).map((group) => [group.groupId, group]));
          for (const group of result.groups) groups.set(group.groupId, group);
          return { groups: [...groups.values()], cursor: next };
        });
      });
    };
    actions.current = {
      load,
      remove: (id) => void run('remove', async (signal) => {
        await setGroupFavorite(token, id, false, signal);
        if (active) setPage((previous) => previous && {
          ...previous, groups: previous.groups.filter((group) => group.groupId !== id),
        });
      }),
    };
    load(null);
    return () => {
      active = false;
      request?.abort();
      actions.current = null;
    };
  }, [token, refreshSession]));

  return (
    <FlatList
      data={page?.groups ?? []}
      keyExtractor={(group) => String(group.groupId)}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={busy === 'refresh'} onRefresh={() => actions.current?.load(null)} />}
      ListHeaderComponent={error ? (
        <View style={styles.info}>
          <ThemedText accessibilityRole="alert">{error === 'remove'
            ? '관심 해제 결과를 확인하지 못했어요. 목록을 새로고침해 주세요.'
            : '관심 그룹을 불러오지 못했어요.'}</ThemedText>
          <Button title="다시 시도" disabled={Boolean(busy)}
            onPress={() => actions.current?.load(error === 'more' ? page?.cursor ?? null : null)} />
        </View>
      ) : undefined}
      ListEmptyComponent={busy === 'refresh' || !page && !error
        ? <ActivityIndicator accessibilityLabel="관심 그룹 불러오는 중" />
        : page && !error && !page.cursor ? <ThemedText>관심 등록한 그룹이 없어요.</ThemedText> : undefined}
      ListFooterComponent={busy === 'more' ? <ActivityIndicator accessibilityLabel="관심 그룹 더 불러오는 중" />
        : page?.cursor ? <Button title="더 보기" disabled={Boolean(busy)}
          onPress={() => actions.current?.load(page.cursor)} /> : undefined}
      renderItem={({ item }) => (
        <ThemedView type="backgroundElement" style={styles.card}>
          <GroupPhoto groupId={item.groupId} photoKey={item.profileImageKey} name={item.name} token={token} style={styles.photo} />
          <Link href={{ pathname: '/groups/[id]', params: { id: String(item.groupId) } }} asChild>
            <Pressable style={styles.info} accessibilityRole="link">
              <ThemedText type="smallBold">{item.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{item.region.name} · {item.memberCount}명</ThemedText>
            </Pressable>
          </Link>
          <Button title="관심 해제" accessibilityLabel={item.name + ' 관심 해제'} disabled={Boolean(busy)}
            onPress={() => actions.current?.remove(item.groupId)} />
        </ThemedView>
      )}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, padding: Spacing.four, gap: Spacing.three },
  card: { flexDirection: 'row', alignItems: 'center', padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  photo: { width: 56, aspectRatio: 1 },
  info: { flex: 1, gap: Spacing.one },
});
