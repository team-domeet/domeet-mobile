import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Button, FlatList, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';

import { GroupRequestError, listGroups, type GroupCard } from './group-api';

type DiscoveryState = {
  groups: GroupCard[];
  cursor: string | null;
  phase: 'initial' | 'ready' | 'loading-more' | 'failed' | 'unavailable' | 'more-failed';
};

const initialState: DiscoveryState = { groups: [], cursor: null, phase: 'initial' };

export function GroupDiscoveryList({ token, name, onExpired }: {
  token: string;
  name: string;
  onExpired: () => Promise<void>;
}) {
  const [state, setState] = useState<DiscoveryState>(initialState);
  const load = useRef<((cursor: string | null) => void) | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    let request: AbortController | null = null;
    let nextPage: string | null = null;

    load.current = (cursor) => {
      if (request || (cursor && cursor !== nextPage)) return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 12_000);
      setState((previous) => cursor ? { ...previous, phase: 'loading-more' } : initialState);

      void listGroups(token, name, cursor, controller.signal).then(({ groups, nextCursor }) => {
        if (!active) return;
        const next = nextCursor && nextCursor !== cursor ? nextCursor : null;
        nextPage = next;
        setState((previous) => {
          const combined = new Map((cursor ? previous.groups : []).map((group) => [group.id, group]));
          groups.forEach((group) => combined.set(group.id, group));
          return {
            groups: [...combined.values()],
            cursor: next,
            phase: 'ready',
          };
        });
      }).catch((error: unknown) => {
        if (!active) return;
        if (error instanceof GroupRequestError && error.status === 401) {
          setState({ ...initialState, phase: 'failed' });
          void onExpired();
        } else if (cursor) {
          setState((previous) => ({ ...previous, phase: 'more-failed' }));
        } else {
          setState({ ...initialState, phase: error instanceof GroupRequestError && error.status === 503
            ? 'unavailable' : 'failed' });
        }
      }).finally(() => {
        clearTimeout(timeout);
        request = null;
      });
    };

    const search = setTimeout(() => load.current?.(null), name ? 300 : 0);
    return () => {
      active = false;
      clearTimeout(search);
      load.current = null;
      request?.abort();
    };
  }, [name, onExpired, token]));

  return (
    <FlatList
      data={state.groups}
      keyExtractor={(group) => String(group.id)}
      numColumns={2}
      columnWrapperStyle={styles.row}
      contentContainerStyle={styles.content}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (state.phase === 'ready' && state.cursor) load.current?.(state.cursor);
      }}
      ListEmptyComponent={
        state.phase === 'initial' ? <GroupCardSkeleton /> :
          state.phase === 'ready' ? (
            <ThemedText>조건에 맞는 그룹이 없어요. 다른 그룹명으로 검색해 보세요.</ThemedText>
          ) : (
            <>
              <ThemedText accessibilityRole="alert">
                {state.phase === 'unavailable' ? '지금은 그룹 탐색을 이용할 수 없어요.' : '그룹 목록을 불러오지 못했어요.'}
              </ThemedText>
              <Button title="다시 시도" onPress={() => load.current?.(null)} />
            </>
          )
      }
      ListFooterComponent={
        state.phase === 'loading-more' ? <ActivityIndicator accessibilityLabel="그룹을 더 불러오는 중" /> :
          state.phase === 'more-failed' ? (
            <>
              <ThemedText accessibilityRole="alert">그룹을 더 불러오지 못했어요.</ThemedText>
              <Button title="다시 시도" onPress={() => load.current?.(state.cursor)} />
            </>
          ) : undefined
      }
      renderItem={({ item }) => (
        <Link href={{ pathname: '/groups/[id]', params: { id: String(item.id) } }} asChild>
          <Pressable style={styles.column} accessibilityRole="link">
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold" numberOfLines={2}>{item.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{item.region.name} · {item.memberCount}명</ThemedText>
              {item.interests.length > 0 && (
                <ThemedText type="small" numberOfLines={2}>{item.interests.map(({ name }) => name).join(' · ')}</ThemedText>
              )}
            </ThemedView>
          </Pressable>
        </Link>
      )}
    />
  );
}

function GroupCardSkeleton() {
  return (
    <ThemedView accessible accessibilityLabel="그룹 목록 불러오는 중" style={styles.row}>
      <ThemedView type="backgroundElement" style={[styles.column, styles.skeleton]} />
      <ThemedView type="backgroundElement" style={[styles.column, styles.skeleton]} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: Spacing.three, padding: Spacing.four, paddingBottom: BottomTabInset + Spacing.four },
  row: { gap: Spacing.two },
  column: { flex: 1, maxWidth: '50%' },
  card: { flex: 1, padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  skeleton: { height: 110, borderRadius: Spacing.three },
});
