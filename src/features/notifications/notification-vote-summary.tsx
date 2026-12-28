import { SettingsButton as Button } from '@/components/settings-ui';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

import { getNotificationVoteStatus, NotificationRequestError, type NotificationVoteStatus } from './notification-api';

type Props = { token: string; matchRequestId: number; onExpired: () => void };
type Result = { attempt: number; vote: NotificationVoteStatus } | { attempt: number; error: string };

const statuses: Record<NotificationVoteStatus['status'], string> = {
  VOTING: '투표 진행 중',
  MATCHED: '매칭 성사',
  FAILED: '매칭 실패',
  ENDED: '매칭 종료',
};

export function NotificationVoteSummary({ token, matchRequestId, onExpired }: Props) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const current = result?.attempt === attempt ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    void getNotificationVoteStatus(token, matchRequestId, controller.signal).then((vote) => {
      if (!controller.signal.aborted) setResult({ attempt, vote });
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      if (cause instanceof NotificationRequestError && cause.status === 401) {
        onExpired();
        return;
      }
      const unavailable = cause instanceof NotificationRequestError && (cause.status === 403 || cause.status === 404);
      setResult({ attempt, error: unavailable
        ? '이 투표를 볼 수 없어요.'
        : '투표 현황을 불러오지 못했어요.' });
    });
    return () => controller.abort();
  }, [attempt, matchRequestId, onExpired, token]);

  return (
    <ThemedView type="backgroundElement" style={styles.summary}>
      <ThemedText type="smallBold">매칭 투표 현황</ThemedText>
      {!current ? <ActivityIndicator accessibilityLabel="투표 현황 불러오는 중" /> : 'error' in current ? (
        <ThemedText accessibilityRole="alert">{current.error}</ThemedText>
      ) : (
        <>
          <ThemedText>{current.vote.status === 'VOTING' && current.vote.remainingSeconds === 0
            ? '투표 마감' : statuses[current.vote.status]}</ThemedText>
          {current.vote.status === 'VOTING' && current.vote.remainingSeconds > 0 && (
            <ThemedText>조회 시 남은 시간 {Math.floor(current.vote.remainingSeconds / 60)}분 {current.vote.remainingSeconds % 60}초</ThemedText>
          )}
          <ThemedText>내 선택 {current.vote.myChoice === 'APPROVE' ? '찬성'
            : current.vote.myChoice === 'REJECT' ? '반대' : '기록 없음'}</ThemedText>
          {current.vote.groups.map((group) => (
            <ThemedView key={group.groupId} style={styles.group}>
              <ThemedText type="smallBold">그룹 {group.groupId} · 유효 투표자 {group.eligibleVoterCount}명</ThemedText>
              <ThemedText type="small">찬성 {group.approveCount} · 반대 {group.rejectCount} · 미투표 {group.pendingCount}</ThemedText>
            </ThemedView>
          ))}
        </>
      )}
      <Button title="투표 현황 새로고침" disabled={!current} onPress={() => setAttempt((value) => value + 1)} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  summary: { padding: Spacing.three, gap: Spacing.two, borderRadius: Spacing.three },
  group: { gap: Spacing.one, padding: Spacing.two, borderRadius: Spacing.two },
});
