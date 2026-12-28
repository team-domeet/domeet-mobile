import { Link, Redirect, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Button, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { getMatchVoteStatus, MatchingRequestError, submitMatchVote, type MatchVoteStatus, type VoteChoice } from '@/features/matching/matching-api';
import { PublicGroupProfiles } from '@/features/profile/public-group-profiles';

const labels: Record<MatchVoteStatus['status'], string> = {
  VOTING: '투표 진행 중',
  MATCHED: '매칭 성사',
  FAILED: '매칭 실패',
  ENDED: '매칭 종료',
};

type Snapshot = { vote: MatchVoteStatus; receivedAt: number };

export default function MatchVoteRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, refreshSession, refreshStatus } = useMemberSession();
  const matchId = typeof id === 'string' && /^[1-9][0-9]*$/.test(id) ? Number(id) : NaN;
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ headerShown: true, title: '매칭 투표' }} />
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        {!Number.isSafeInteger(matchId) ? <ThemedText>올바르지 않은 투표예요.</ThemedText> :
          session?.type === 'authenticated' ? (
            <MatchVote key={`${session.accessToken}:${matchId}`} token={session.accessToken}
              matchId={matchId} refreshSession={refreshSession} />
          ) : refreshStatus === 'failed' ? (
            <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
          ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
      </SafeAreaView>
    </ThemedView>
  );
}

function MatchVote({ token, matchId, refreshSession }: {
  token: string;
  matchId: number;
  refreshSession: () => Promise<void>;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useRef<((choice?: VoteChoice) => void) | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    let request: AbortController | null = null;

    run.current = (choice) => {
      if (request) return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 12_000);
      setBusy(true);
      setError('');
      void (async () => {
        let submissionError = '';
        if (choice) {
          try {
            await submitMatchVote(token, matchId, choice, controller.signal);
          } catch (cause) {
            if (cause instanceof MatchingRequestError && cause.status === 401) throw cause;
            submissionError = cause instanceof MatchingRequestError && cause.status === 403
              ? '현재 이 투표에 참여할 수 없어요.'
              : '투표 변경 결과를 확인하지 못했어요. 최신 상태를 확인해 주세요.';
          }
        }
        const vote = await getMatchVoteStatus(token, matchId, controller.signal);
        if (active) {
          const receivedAt = Date.now();
          setSnapshot({ vote, receivedAt });
          setNow(receivedAt);
          setError(submissionError);
        }
      })().catch((cause: unknown) => {
        if (!active) return;
        setSnapshot(undefined);
        if (cause instanceof MatchingRequestError && cause.status === 401) {
          void refreshSession();
        }
        setError(cause instanceof MatchingRequestError && (cause.status === 403 || cause.status === 404)
          ? '이 투표를 볼 수 없어요.' : '투표 현황을 불러오지 못했어요. 다시 시도해 주세요.');
      }).finally(() => {
        clearTimeout(timeout);
        request = null;
        if (active) setBusy(false);
      });
    };
    run.current();
    const refresh = setInterval(() => {
      if (AppState.currentState === 'active') run.current?.();
    }, 10_000);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') run.current?.();
    });
    const tick = setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      active = false;
      clearInterval(refresh);
      clearInterval(tick);
      appState.remove();
      request?.abort();
      run.current = null;
    };
  }, [matchId, refreshSession, token]));

  const vote = snapshot?.vote;
  const seconds = snapshot ? Math.max(0, snapshot.vote.remainingSeconds -
    Math.floor(Math.max(0, now - snapshot.receivedAt) / 1000)) : 0;
  const canVote = vote?.status === 'VOTING' && vote.canVote === true && seconds > 0;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      {!vote && !error && <ActivityIndicator accessibilityLabel="투표 현황 불러오는 중" />}
      {vote && (
        <>
          <ThemedText type="subtitle">{vote.status === 'VOTING' && seconds === 0 ? '투표 마감' : labels[vote.status]}</ThemedText>
          {vote.status === 'VOTING' && <ThemedText>남은 시간 {Math.floor(seconds / 3600)}시간 {Math.floor(seconds / 60) % 60}분 {seconds % 60}초</ThemedText>}
          <ThemedText>내 선택 · {vote.myChoice === 'APPROVE' ? '찬성' : vote.myChoice === 'REJECT' ? '반대' : '기록 없음'}</ThemedText>
          {vote.groups.map((group) => (
            <ThemedView key={group.groupId} type="backgroundElement" style={styles.card}>
              <Link href={{ pathname: '/groups/[id]', params: { id: String(group.groupId) } }}>
                <ThemedText type="smallBold">{group.groupName ?? '그룹 ' + group.groupId} ›</ThemedText>
              </Link>
              {!!group.groupDescription && <ThemedText type="small" numberOfLines={3}>{group.groupDescription}</ThemedText>}
              <ThemedText>찬성 {group.approveCount} / 유효 투표자 {group.eligibleVoterCount}명</ThemedText>
              <ThemedText type="small">필요 찬성 {Math.ceil(group.eligibleVoterCount / 2)}명</ThemedText>
              <PublicGroupProfiles token={token} groupId={group.groupId} refreshSession={refreshSession} />
            </ThemedView>
          ))}
          {canVote ? (
            <>
              <Button title={vote.myChoice === 'APPROVE' ? '찬성 선택됨' : '찬성'} disabled={busy || vote.myChoice === 'APPROVE'}
                onPress={() => run.current?.('APPROVE')} />
              <Button title={vote.myChoice === 'REJECT' ? '반대 선택됨' : '반대'} disabled={busy || vote.myChoice === 'REJECT'}
                onPress={() => run.current?.('REJECT')} />
            </>
          ) : vote.status === 'VOTING' && seconds > 0 ? <ThemedText>현재 투표는 현황만 확인할 수 있어요.</ThemedText> : null}
          {vote.status === 'MATCHED' && <Link href="/chat"><ThemedText type="linkPrimary">채팅 목록 열기</ThemedText></Link>}
        </>
      )}
      <Button title="투표 현황 새로고침" disabled={busy} onPress={() => run.current?.()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
});
