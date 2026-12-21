import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Button, FlatList, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';

import { GroupRequestError, listGroups, type GroupCard, type DiscoveryFilter } from './group-api';

type DiscoveryState = {
  groups: GroupCard[];
  cursor: string | null;
  phase: 'initial' | 'ready' | 'loading-more' | 'failed' | 'unavailable' | 'more-failed';
};

const initialState: DiscoveryState = { groups: [], cursor: null, phase: 'initial' };

export function GroupDiscoveryList({ token, name, filter, onExpired, onChangeFilter }: {
  token: string;
  name: string;
  filter: DiscoveryFilter;
  onChangeFilter: () => void;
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

      void listGroups(token, name, filter, cursor, controller.signal).then(({ groups, nextCursor }) => {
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
  }, [name, filter, onExpired, token]));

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
            <>
              <ThemedText>조건에 맞는 그룹이 없어요.</ThemedText>
              <Button title="필터 변경" onPress={onChangeFilter} />
            </>
          ) : (
            <>
              <ThemedText accessibilityRole="alert">
                {state.phase === 'unavailable' ? '지역 또는 그룹 이용 상태를 확인할 수 없어요.' : '그룹 목록을 불러오지 못했어요.'}
              </ThemedText>
              <Button title="다시 시도" onPress={() => load.current?.(null)} />
              <Button title="필터 변경" onPress={onChangeFilter} />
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
              <ThemedView type="backgroundSelected" style={styles.cover}><ThemedText type="subtitle">{item.name.slice(0, 1)}</ThemedText></ThemedView>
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
  cover: { aspectRatio: 1.4, borderRadius: Spacing.two, alignItems: 'center', justifyContent: 'center' },
  skeleton: { height: 110, borderRadius: Spacing.three },
});
