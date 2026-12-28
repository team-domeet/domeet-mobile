import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { SignupColors } from '@/constants/theme';
import { getMyGroups } from '@/features/groups/group-api';
import { useGroupResource } from '@/features/groups/use-group-resource';

import { createMatchRequest, listActiveMatchVotes, MatchingRequestError } from './matching-api';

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

export function MatchRequestAction({ targetCount, token, groupId, refreshSession }: {
  targetCount: number;
  token: string;
  groupId: number;
  refreshSession: () => Promise<void>;
}) {
  const router = useRouter();
  const load = useCallback(async (signal: AbortSignal) => {
    const mine = await getMyGroups(token, signal);
    if (!mine.selectedGroupId || mine.selectedGroupId === groupId) return {...mine, vote: undefined};
    try {
      const {votes} = await listActiveMatchVotes(token, signal);
      const vote = votes.find(v =>
        (v.requesterGroupId === mine.selectedGroupId && v.targetGroupId === groupId) ||
        (v.targetGroupId === mine.selectedGroupId && v.requesterGroupId === groupId));
      return {...mine, vote};
    } catch (error) {
      if (!signal.aborted && error instanceof MatchingRequestError && error.status === 401) await refreshSession();
      throw error;
    }
  }, [token, groupId, refreshSession]);
  const { state, reload, update, saving, actionError } = useGroupResource(load, refreshSession);
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState('');
  const selected = state.status === 'ready'
    ? state.data.groups.find((group) => group.groupId === state.data.selectedGroupId) : undefined;

  if (state.status === 'loading') return <ActivityIndicator accessibilityLabel="선택 그룹 확인 중" />;
  if (state.status !== 'ready') return <MeetingButton label="신청 상태 다시 확인" onPress={reload} />;
  const vote = state.data.vote;
  if (vote) return <MeetingButton label={vote.hasVoted ? '투표 현황 보기' : '투표하기'}
    onPress={() => router.push({pathname:'/match-votes/[id]',params:{id:String(vote.matchRequestId)}})} />;
  if (!selected || selected.groupId === groupId) {
    return <MeetingButton label={selected ? '내 그룹 보기' : '내 그룹 선택하기'} onPress={() => router.push('/my-page')} />;
  }
  return <>
    {(feedback || actionError) && <Text accessibilityRole="alert">{feedback || '신청 결과를 알림함에서 확인해 주세요.'}</Text>}
    <MeetingButton onPress={() => {
      if (selected.memberCount < 2 || targetCount < 2) {
        Alert.alert('만남 신청', '양쪽 그룹 모두 2명 이상이어야 신청할 수 있어요.');
      } else setConfirming(true);
    }} />
    {confirming && <MeetingSheet name={selected.name} saving={saving} cancel={() => setConfirming(false)}
      confirm={() => void update(async (signal) => {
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
          }).finally(() => setConfirming(false))} />}
  </>;
}

export function MeetingButton({label='만남 신청', onPress, disabled}: {
  label?: string; onPress: () => void; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled} style={styles.button} onPress={onPress}>
    <Text style={{color:'white',fontSize:16,fontWeight:'700'}}>{label}</Text>
  </Pressable>;
}

export function MeetingSheet({name, saving, cancel, confirm}: {
  name: string; saving?: boolean; cancel: () => void; confirm: () => void;
}) {
  return <Modal transparent animationType="slide" onRequestClose={() => { if (!saving) cancel(); }}>
    <View style={{flex:1,backgroundColor:'#0006',justifyContent:'flex-end'}}>
      <Pressable style={{flex:1}} disabled={saving} onPress={cancel}/>
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <Text style={{color:'#171B25',fontWeight:'800',fontSize:21}}>이 그룹과 만나볼까요?</Text>
        <Text style={{color:'#4D596B',lineHeight:23}}>신청 그룹 · {name}{'\n'}신청하면 양쪽 그룹의 투표가 바로 시작돼요. 신청 후에는 취소할 수 없어요.</Text>
        <MeetingButton label={saving?'신청 중…':'투표 시작하기'} disabled={saving} onPress={confirm}/>
        <Pressable disabled={saving} style={{alignSelf:'center',padding:10}} onPress={cancel}><Text style={{color:'#525E71'}}>취소</Text></Pressable>
      </SafeAreaView>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  button:{backgroundColor:SignupColors.accent,minHeight:52,borderRadius:15,justifyContent:'center',alignItems:'center'},
  sheet:{backgroundColor:'white',padding:22,borderTopLeftRadius:24,borderTopRightRadius:24,gap:14},
});
