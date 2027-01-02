import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { SignupColors } from '@/constants/theme';
import { getMyGroups } from '@/features/groups/group-api';
import { GroupPhoto } from '@/features/groups/group-photo';
import { useGroupResource } from '@/features/groups/use-group-resource';

import { withParticle } from './particle';
import { createMatchRequest, getMatchPairStatus, listActiveMatchVotes, MatchingRequestError } from './matching-api';
import { openMatchChat } from './open-match-chat';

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

export type SheetGroup = { groupId: number; name: string; memberCount: number; profileImageKey: string | null };

export function MatchRequestAction({ target, token, refreshSession }: {
  target: SheetGroup;
  token: string;
  refreshSession: () => Promise<void>;
}) {
  const router = useRouter();
  const groupId = target.groupId;
  const load = useCallback(async (signal: AbortSignal) => {
    const mine = await getMyGroups(token, signal);
    if (!mine.selectedGroupId || mine.selectedGroupId === groupId) return {...mine, pair: undefined, hasVoted: false};
    try {
      const pair = await getMatchPairStatus(token, groupId, signal);
      let hasVoted = false;
      if (pair.status === 'VOTING') {
        const {votes} = await listActiveMatchVotes(token, signal);
        hasVoted = votes.some(v => v.matchRequestId === pair.matchRequestId && v.hasVoted);
      }
      return {...mine, pair, hasVoted};
    } catch (error) {
      if (!signal.aborted && error instanceof MatchingRequestError && error.status === 401) await refreshSession();
      throw error;
    }
  }, [token, groupId, refreshSession]);
  const { state, reload, update, saving, actionError } = useGroupResource(load, refreshSession);
  const [confirming, setConfirming] = useState(false);
  const [created, setCreated] = useState<{ id: number; mine: string }>();
  const [feedback, setFeedback] = useState('');
  const selected = state.status === 'ready'
    ? state.data.groups.find((group) => group.groupId === state.data.selectedGroupId) : undefined;
  const openVote = (id: number) => router.push({ pathname: '/match-votes/[id]', params: { id: String(id) } });

  // 신청 직후 목록을 다시 불러오는 동안에도 완료 시트가 닫히지 않도록 본문과 분리한다.
  let body: ReactNode;
  if (state.status === 'loading') body = <ActivityIndicator accessibilityLabel="선택 그룹 확인 중" />;
  else if (state.status !== 'ready') body = <MeetingButton label="신청 상태 다시 확인" onPress={reload} />;
  else if (state.data.pair?.matchRequestId && state.data.pair.status === 'VOTING') {
    const id = state.data.pair.matchRequestId;
    body = <MeetingButton label={state.data.hasVoted ? '투표 현황 보기' : '투표하기'} onPress={() => openVote(id)} />;
  } else if (state.data.pair?.matchRequestId && state.data.pair.status === 'MATCHED') {
    const id = state.data.pair.matchRequestId;
    body = <MeetingButton label="채팅방 보기" onPress={() => void openMatchChat(token, id)} />;
  } else if (state.data.pair?.status === 'COOLDOWN' && state.data.pair.reapplyAvailableAt) {
    body = <MeetingButton muted disabled label={formatReapply(state.data.pair.reapplyAvailableAt) + '부터 재신청 가능'} onPress={() => {}} />;
  } else if (!selected || selected.groupId === groupId) {
    body = <MeetingButton label={selected ? '내 그룹 보기' : '내 그룹 선택하기'} onPress={() => router.push('/my-page')} />;
  } else body = <>
    {(feedback || actionError) && <Text accessibilityRole="alert">{feedback || '신청 결과를 알림함에서 확인해 주세요.'}</Text>}
    <MeetingButton onPress={() => {
      if (selected.memberCount < 2 || target.memberCount < 2) {
        Alert.alert('만남 신청', '양쪽 그룹 모두 2명 이상이어야 신청할 수 있어요.');
      } else setConfirming(true);
    }} />
    {confirming && <MeetingSheet token={token} mine={selected} target={target} saving={saving} cancel={() => setConfirming(false)}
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
              const result = await createMatchRequest(token, groupId, signal);
              if (!signal.aborted) {
                setConfirming(false);
                setCreated({ id: result.matchRequestId, mine: selected.name });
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

  return <>
    {body}
    {created && <Sheet onClose={() => setCreated(undefined)}>
      <View style={styles.doneBadge}>
        <Image accessible={false} source={require('@/assets/images/matching/check.svg')} tintColor={SignupColors.accent} style={styles.doneIcon} />
      </View>
      <Text style={[styles.title, styles.center]}>참여 신청이 완료됐어요!</Text>
      <Text style={[styles.body, styles.center]}>{withParticle(created.mine, '과', '와')} {target.name}의{'\n'}매칭 투표가 시작됐어요.</Text>
      <View style={styles.buttons}>
        <MeetingButton label="투표 현황 보기" onPress={() => { const id = created.id; setCreated(undefined); openVote(id); }} />
        <SecondaryButton label="닫기" onPress={() => setCreated(undefined)} />
      </View>
    </Sheet>}
  </>;
}

export function MeetingButton({label='만남 신청', onPress, disabled, muted}: {
  label?: string; onPress: () => void; disabled?: boolean; muted?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={({pressed}) => [styles.button, muted && styles.muted, !muted && (disabled || pressed) && {opacity:0.7}]}>
    <Text numberOfLines={1} style={{color:muted ? '#687587' : 'white',fontSize:muted ? 15 : 16,fontWeight:'700'}}>{label}</Text>
  </Pressable>;
}

// 시각 없이 날짜만 보여 주므로 자정이 아니면 다음 날로 올려 안내보다 늦게 열리지 않게 한다.
function formatReapply(value: string) {
  const date = new Date(value);
  if (date.getHours() || date.getMinutes() || date.getSeconds() || date.getMilliseconds()) date.setDate(date.getDate() + 1);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

function SecondaryButton({label, onPress, disabled}: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} style={({pressed}) => [styles.secondary, pressed && {opacity:0.7}]} onPress={onPress}>
    <Text style={{color:'#262E3B',fontSize:16,fontWeight:'600'}}>{label}</Text>
  </Pressable>;
}

function Sheet({children, onClose, locked}: { children: ReactNode; onClose: () => void; locked?: boolean }) {
  return <Modal transparent animationType="slide" statusBarTranslucent onRequestClose={() => { if (!locked) onClose(); }}>
    <View style={styles.backdrop}>
      <Pressable accessibilityLabel="닫기" style={{flex:1}} disabled={locked} onPress={onClose}/>
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.handle} />
        {children}
      </SafeAreaView>
    </View>
  </Modal>;
}

/** token이 없으면(미리보기) 사진 대신 기본 아이콘을 보여 준다. */
export function MeetingSheet({token, mine, target, saving, cancel, confirm}: {
  token?: string; mine: SheetGroup; target: SheetGroup; saving?: boolean; cancel: () => void; confirm: () => void;
}) {
  return <Sheet locked={saving} onClose={cancel}>
    <Text style={[styles.title, styles.center]}>참여 신청할까요?</Text>
    <Text style={[styles.body, styles.center]}>현재 활동 그룹으로 {target.name}에게{'\n'}참여 신청해요.</Text>
    <View style={styles.groups}>
      <GroupRow label="내 그룹" group={mine} token={token} />
      <View style={styles.divider} />
      <GroupRow label="상대 그룹" group={target} token={token} />
    </View>
    <View style={styles.notice}>
      <Image accessible={false} source={require('@/assets/images/matching/info.svg')} tintColor="#8A94A6" style={styles.noticeIcon} />
      <View style={{flex:1,gap:4}}>
        <Text style={styles.noticeText}>신청하면 양쪽 그룹의 찬반 투표가 24시간 동안 진행돼요.</Text>
        <Text style={styles.noticeText}>양쪽 그룹 모두 절반 이상 찬성하면 매칭이 성사돼요.</Text>
        <Text style={styles.noticeText}>신청 후에는 취소할 수 없어요.</Text>
      </View>
    </View>
    <View style={styles.buttons}>
      <MeetingButton label={saving ? '신청 중…' : '참여 신청하기'} disabled={saving} onPress={confirm}/>
      <SecondaryButton label="취소" disabled={saving} onPress={cancel} />
    </View>
  </Sheet>;
}

function GroupRow({label, group, token}: { label: string; group: SheetGroup; token?: string }) {
  return <View style={styles.row}>
    <Text style={styles.rowLabel}>{label}</Text>
    <GroupPhoto groupId={group.groupId} photoKey={token ? group.profileImageKey : null} name={group.name} token={token ?? ''} style={styles.avatar} />
    <Text style={styles.rowName} numberOfLines={1}>{group.name}</Text>
    <Text style={styles.rowCount}>{group.memberCount}명</Text>
  </View>;
}

const styles = StyleSheet.create({
  button:{backgroundColor:SignupColors.accent,minHeight:54,borderRadius:15,justifyContent:'center',alignItems:'center'},
  muted:{backgroundColor:'#F2F3F7',paddingHorizontal:12},
  secondary:{backgroundColor:'#F2F3F7',minHeight:54,borderRadius:15,justifyContent:'center',alignItems:'center'},
  backdrop:{flex:1,backgroundColor:'#0006',justifyContent:'flex-end'},
  sheet:{backgroundColor:'white',paddingHorizontal:20,paddingTop:10,paddingBottom:12,borderTopLeftRadius:24,borderTopRightRadius:24,gap:14},
  handle:{alignSelf:'center',width:40,height:4,borderRadius:2,backgroundColor:'#D9DDE4',marginBottom:10},
  title:{color:'#171B25',fontWeight:'800',fontSize:21},
  body:{color:'#687587',fontSize:15,lineHeight:22},
  center:{textAlign:'center'},
  groups:{backgroundColor:'#F6F7F9',borderRadius:16,paddingHorizontal:16,paddingVertical:6,marginTop:6},
  row:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:10},
  rowLabel:{width:64,color:'#687587',fontSize:14},
  avatar:{width:44,height:44,aspectRatio:1,borderRadius:22},
  rowName:{flex:1,color:'#171B25',fontSize:16,fontWeight:'700'},
  rowCount:{color:'#687587',fontSize:14},
  divider:{height:StyleSheet.hairlineWidth,backgroundColor:'#DDE1E7',marginLeft:76},
  notice:{flexDirection:'row',gap:10,backgroundColor:'#F6F7F9',borderRadius:14,padding:14},
  noticeIcon:{width:18,height:18,marginTop:1},
  noticeText:{color:'#687587',fontSize:13,lineHeight:19},
  buttons:{gap:10,marginTop:6},
  doneBadge:{alignSelf:'center',width:84,height:84,borderRadius:42,backgroundColor:'#FFF1ED',alignItems:'center',justifyContent:'center',marginTop:8},
  doneIcon:{width:40,height:40},
});
