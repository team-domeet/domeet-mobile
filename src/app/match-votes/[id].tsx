import { Link, Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SettingsButton as Button, SettingsHeader } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors } from '@/constants/theme';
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
      <SettingsHeader title="매칭 투표" />
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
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
          <ThemedText style={styles.title}>{vote.status === 'VOTING' && seconds === 0 ? '투표 마감' : labels[vote.status]}</ThemedText>
          {vote.status === 'VOTING' && <ThemedText style={styles.accent}>남은 시간 {Math.floor(seconds / 3600)}시간 {Math.floor(seconds / 60) % 60}분 {seconds % 60}초</ThemedText>}
          <ThemedText type="small" themeColor="textSecondary">내 선택 · {vote.myChoice === 'APPROVE' ? '찬성' : vote.myChoice === 'REJECT' ? '반대' : '기록 없음'}</ThemedText>
          {vote.groups.map((group) => (
            <ThemedView key={group.groupId} type="backgroundElement" style={styles.card}>
              <Link href={{ pathname: '/groups/[id]', params: { id: String(group.groupId) } }}>
                <ThemedText style={styles.name}>{group.groupName ?? '그룹 ' + group.groupId} ›</ThemedText>
              </Link>
              {!!group.groupDescription && <ThemedText type="small" numberOfLines={3}>{group.groupDescription}</ThemedText>}
              <ThemedText>찬성 {group.approveCount} / 유효 투표자 {group.eligibleVoterCount}명</ThemedText>
              <ThemedText type="small">필요 찬성 {Math.ceil(group.eligibleVoterCount / 2)}명</ThemedText>
              <PublicGroupProfiles token={token} groupId={group.groupId} refreshSession={refreshSession} />
            </ThemedView>
          ))}
          {canVote ? (
            <View style={styles.choices}>
              {(['APPROVE', 'REJECT'] as const).map(choice => {
                const selected = vote.myChoice === choice;
                return <Pressable key={choice} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                  disabled={busy || selected} onPress={() => run.current?.(choice)}
                  style={[styles.choice, selected && styles.selected]}>
                  <ThemedText style={selected && styles.accent}>{choice === 'APPROVE' ? '찬성' : '반대'}</ThemedText>
                </Pressable>;
              })}
            </View>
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
  content: { padding: 20, gap: 12 },
  title: { fontSize: 22, lineHeight: 30, fontWeight: '700' },
  accent: { color: SignupColors.accentText, fontWeight: '700' },
  name: { fontSize: 17, fontWeight: '700' },
  card: { padding: 16, borderRadius: 16, gap: 8 },
  choices: { flexDirection: 'row', gap: 10 },
  choice: { flex: 1, minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CBD1DA' },
  selected: { borderColor: SignupColors.accent, backgroundColor: '#FFF1ED' },
});
