import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SettingsButton, SettingsEmpty, SettingsHeader } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { listMatchHistory, MatchingRequestError, type CompletedMatchVote } from '@/features/matching/matching-api';
import { useTheme } from '@/hooks/use-theme';

const results = { MATCHED: '매칭 성공', FAILED: '매칭 불발', ENDED: '매칭 종료' };

export default function MatchHistoryRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return (
    <ThemedView style={styles.screen}>
      <SettingsHeader title="매칭 내역" />
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.screen}>
        {session?.type === 'authenticated' ? (
          <History key={session.accessToken} token={session.accessToken} refreshSession={refreshSession} />
        ) : refreshStatus === 'failed' ? (
          <SettingsButton title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
        ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
      </SafeAreaView>
    </ThemedView>
  );
}

function History({ token, refreshSession }: { token: string; refreshSession: () => Promise<void> }) {
  const theme = useTheme();
  const [items, setItems] = useState<CompletedMatchVote[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [failure, setFailure] = useState<{ cursor?: string }>();
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(async (cursor?: string) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setFailure(undefined);
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const page = await listMatchHistory(token, controller.signal, cursor);
      if (pending.current !== controller) return;
      setItems(previous => cursor ? [...previous, ...page.votes] : page.votes);
      setNext(page.nextCursor);
    } catch (error) {
      if (pending.current !== controller) return;
      if (error instanceof MatchingRequestError && error.status === 401) {
        setItems([]);
        setNext(null);
        void refreshSession();
      }
      setFailure({ cursor });
    } finally {
      clearTimeout(timeout);
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [token, refreshSession]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [load]));

  return (
    <FlatList
      data={items}
      contentContainerStyle={styles.content}
      keyExtractor={item => String(item.matchRequestId)}
      ListHeaderComponent={<ThemedText themeColor="textSecondary" type="small">
        내가 투표한 매칭 결과를 최신순으로 보여드려요.
      </ThemedText>}
      ListEmptyComponent={!busy && !failure ? <SettingsEmpty>아직 종료된 투표가 없어요</SettingsEmpty> : undefined}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" accessibilityHint="투표 결과를 열어요"
          onPress={() => router.push({ pathname: '/match-votes/[id]', params: { id: String(item.matchRequestId) } })}
          style={({ pressed }) => [styles.item, { borderColor: theme.backgroundElement }, pressed && styles.pressed]}>
          <View style={styles.row}>
            <ThemedText style={styles.name}>{item.targetGroupName}</ThemedText>
            <ThemedText type="smallBold" themeColor="textSecondary" style={item.status === 'MATCHED' && styles.success}>
              {results[item.status]}
            </ThemedText>
          </View>
          <ThemedText themeColor="textSecondary" type="small">내 그룹 · {item.myGroupName}</ThemedText>
          <ThemedText themeColor="textSecondary" type="small">
            {new Date(item.voteEndedAt).toLocaleDateString('ko-KR')} · 내 투표 {item.myChoice === 'APPROVE' ? '찬성' : '반대'}
          </ThemedText>
        </Pressable>
      )}
      ListFooterComponentStyle={styles.footer}
      ListFooterComponent={busy ? <ActivityIndicator accessibilityLabel="매칭 내역 불러오는 중" /> : failure ? (
        <>
          <ThemedText accessibilityRole="alert">매칭 내역을 불러오지 못했어요.</ThemedText>
          <SettingsButton title="다시 시도" onPress={() => void load(failure.cursor)} />
        </>
      ) : next ? <SettingsButton title="이전 내역 보기" onPress={() => void load(next)} /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 22 },
  item: { paddingVertical: 20, gap: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { flex: 1, fontWeight: '700', fontSize: 17 },
  success: { color: SignupColors.accentText },
  pressed: { opacity: 0.6 },
  footer: { marginTop: 16, gap: 12 },
});
