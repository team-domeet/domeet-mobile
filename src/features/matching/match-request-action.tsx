import { Link, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Button } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { getMyGroups } from '@/features/groups/group-api';
import { useGroupResource } from '@/features/groups/use-group-resource';

import { createMatchRequest, MatchingRequestError } from './matching-api';

const failureMessages: Record<string, string> = {
  MATCH_REQUEST_GROUP_NOT_AVAILABLE: '참여 신청할 수 있는 내 그룹이 없어요.',
  MATCH_REQUEST_SELF_CONFLICT: '내 그룹에는 참여 신청할 수 없어요.',
  MATCH_VOTERS_TOO_FEW: '양쪽 그룹에 투표할 수 있는 사람이 각각 2명 이상 필요해요.',
  MATCH_GROUP_ACTIVE_LIMIT_EXCEEDED: '그룹당 진행 중인 매칭은 최대 5개예요.',
  MATCH_PAIR_ALREADY_IN_PROGRESS: '이미 진행 중인 신청 또는 활성 매칭이 있어요.',
  MATCH_REAPPLICATION_COOLDOWN: '이전 실패 후 7일이 지나야 다시 신청할 수 있어요.',
  MATCH_REQUEST_FORBIDDEN: '현재 이 그룹에서 신청할 수 없어요.',
  MATCH_TARGET_NOT_FOUND: '신청할 그룹을 찾을 수 없어요.',
};

export function MatchRequestAction({ token, groupId, refreshSession }: {
  token: string;
  groupId: number;
  refreshSession: () => Promise<void>;
}) {
  const router = useRouter();
  const load = useCallback((signal: AbortSignal) => getMyGroups(token, signal), [token]);
  const { state, reload, update, saving, actionError } = useGroupResource(load, refreshSession);
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState('');
  const selected = state.status === 'ready'
    ? state.data.groups.find((group) => group.groupId === state.data.selectedGroupId) : undefined;

  if (state.status === 'loading') return <ActivityIndicator accessibilityLabel="선택 그룹 확인 중" />;
  if (state.status !== 'ready') return <Button title="신청 그룹 다시 확인" onPress={reload} />;
  if (!selected || selected.groupId === groupId) {
    return (
      <>
        <ThemedText>{selected ? '현재 선택한 내 그룹이에요.' : '참여 신청하려면 먼저 내 그룹을 선택해 주세요.'}</ThemedText>
        <Link href="/my-page"><ThemedText type="linkPrimary">내 그룹 확인</ThemedText></Link>
      </>
    );
  }

  return (
    <>
      <ThemedText>신청 그룹 · {selected.name}</ThemedText>
      {selected.memberCount < 2 && <ThemedText>그룹원이 2명 이상이어야 신청할 수 있어요.</ThemedText>}
      {feedback ? <ThemedText accessibilityRole="alert">{feedback}</ThemedText> :
        actionError && <ThemedText accessibilityRole="alert">참여 신청 결과를 확인하지 못했어요. 알림함에서 확인해 주세요.</ThemedText>}
      {confirming ? (
        <>
          <ThemedText>신청하면 양쪽 그룹 투표가 즉시 시작되고 취소할 수 없어요.</ThemedText>
          <Button title="신청 확인" disabled={saving || !(selected.memberCount >= 2)} onPress={() => void update(async (signal) => {
            setFeedback('');
            const latest = await getMyGroups(token, signal);
            if (latest.selectedGroupId !== selected.groupId) {
              setFeedback('선택한 그룹이 바뀌었어요. 신청 그룹을 다시 확인해 주세요.');
              setConfirming(false);
              return;
            }
            if ((latest.groups.find((group) => group.groupId === selected.groupId)?.memberCount ?? 0) < 2) {
              setFeedback('그룹원이 2명 이상이어야 신청할 수 있어요.');
              setConfirming(false);
              return;
            }
            try {
              const created = await createMatchRequest(token, groupId, signal);
              if (!signal.aborted) {
                setConfirming(false);
                router.push({ pathname: '/match-votes/[id]', params: { id: String(created.matchRequestId) } });
              }
            } catch (error) {
              if (signal.aborted) throw error;
              if (error instanceof MatchingRequestError) {
                if (error.status === 401) await refreshSession();
                setFeedback(failureMessages[error.code ?? ''] ?? '참여 신청을 처리하지 못했어요. 알림함에서 결과를 확인해 주세요.');
              }
              setConfirming(false);
              throw error;
            }
          })} />
          <Button title="취소" disabled={saving} onPress={() => setConfirming(false)} />
        </>
      ) : <Button title="참여 신청" disabled={saving || !(selected.memberCount >= 2)} onPress={() => setConfirming(true)} />}
    </>
  );
}
