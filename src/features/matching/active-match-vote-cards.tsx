import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { SettingsButton as Button } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

import { listActiveMatchVotes, MatchingRequestError, type ActiveMatchVote } from './matching-api';

export function ActiveMatchVoteCards({ token, refreshSession, onCount }: {
  onCount: (count: number | undefined) => void;
  token: string;
  refreshSession: () => Promise<void>;
}) {
  const [votes, setVotes] = useState<ActiveMatchVote[]>();
  const [error, setError] = useState(false);
  const [width, setWidth] = useState(0);
  const [position, setPosition] = useState(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const reload = useRef<(() => void) | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    let request: AbortController | null = null;
    let previousOrder = '';

    reload.current = () => {
      if (request) return;
      const controller = new AbortController();
      request = controller;
      setError(false);
      const timeout = setTimeout(() => controller.abort(), 12_000);
      void listActiveMatchVotes(token, controller.signal).then(({ votes: current }) => {
        if (!active) return;
        const order = current.map((vote) => vote.matchRequestId).join(',');
        if (order !== previousOrder) {
          previousOrder = order;
          setPosition(0);
          scroll.current?.scrollTo({ x: 0, animated: false });
        }
        setVotes(current);
        onCount(current.length);
      }).catch((cause: unknown) => {
        if (!active) return;
        setVotes(undefined);
        onCount(undefined);
        setError(true);
        if (cause instanceof MatchingRequestError && cause.status === 401) void refreshSession();
      }).finally(() => {
        clearTimeout(timeout);
        request = null;
      });
    };
    reload.current();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') reload.current?.();
    }, 15_000);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') reload.current?.();
    });
    return () => {
      active = false;
      request?.abort();
      reload.current = null;
      clearInterval(timer);
      appState.remove();
    };
  }, [refreshSession, token, onCount]));

  if (error) {
    return (
      <>
        <ThemedText accessibilityRole="alert">진행 중 투표를 불러오지 못했어요.</ThemedText>
        <Button title="투표 목록 다시 시도" onPress={() => reload.current?.()} />
      </>
    );
  }
  if (!votes) return <ActivityIndicator accessibilityLabel="진행 중 투표 불러오는 중" />;
  if (!votes.length) return null;
  const current = Math.min(position, votes.length - 1);

  return (
    <View style={styles.section} onLayout={({ nativeEvent }) => {
      const next = nativeEvent.layout.width;
      if (next !== width) {
        setWidth(next);
        setPosition(0);
        scroll.current?.scrollTo({ x: 0, animated: false });
      }
    }}>
      <ThemedText style={{ fontSize: 18, fontWeight: '700' }} accessibilityRole="header">진행 중 투표</ThemedText>
      {width > 0 && (
        <ScrollView ref={scroll} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
          onScroll={({ nativeEvent }) => setPosition(Math.max(0, Math.round(nativeEvent.contentOffset.x / width)))}
          scrollEventThrottle={32}>
          {votes.map((vote) => (
            <Link key={vote.matchRequestId} href={{ pathname: '/match-votes/[id]', params: { id: String(vote.matchRequestId) } }} asChild>
              <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.page, { width }])}>
                <ThemedView type="backgroundElement" style={styles.card}>
                  <ThemedText type="smallBold" themeColor={vote.hasVoted ? 'textSecondary' : 'text'}>{vote.hasVoted ? '투표 완료' : '투표하기 ›'}</ThemedText>
                  <ThemedText>{vote.requesterGroupName} · {vote.targetGroupName}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">마감 {new Date(vote.expiresAt).toLocaleString('ko-KR')}</ThemedText>
                </ThemedView>
              </Pressable>
            </Link>
          ))}
        </ScrollView>
      )}
      {votes.length > 1 && (
        <View style={styles.indicators}>
          {votes.map((vote, index) => (
            <ThemedText key={vote.matchRequestId} type="small" themeColor={index === current ? 'text' : 'textSecondary'}
              accessibilityElementsHidden importantForAccessibility="no">{index === current ? '●' : '○'}</ThemedText>
          ))}
          <ThemedText type="small" accessibilityLabel={`${votes.length}개 중 ${current + 1}번째`}>{current + 1}/{votes.length}</ThemedText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  page: { paddingHorizontal: Spacing.one },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  indicators: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
});
