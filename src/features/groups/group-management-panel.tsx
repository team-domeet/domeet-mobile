import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';

import { SettingsButton as Button } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';

import { decideDelegation, delegateLeader, getGroupManagement, getPendingDelegations,
  GroupRequestError, leaveGroup } from './group-api';
import { InviteFriends } from './invite-friends';
import { useGroupResource } from './use-group-resource';

type Props = {
  token: string;
  groupId: number;
  refreshSession: () => Promise<void>;
  onChanged: () => void;
};

const errors: Record<string, string> = {
  GROUP_LEADERSHIP_LIMIT_EXCEEDED: '그룹장은 최대 세 그룹까지 맡을 수 있어요.',
  GROUP_DELEGATION_EXPIRED: '요청 기한이 지났어요. 그룹장이 다시 요청할 수 있어요.',
  GROUP_DELEGATION_NOT_FOUND: '이미 처리되었거나 만료된 요청이에요.',
  GROUP_DELEGATION_CONFLICT: '위임 상태가 바뀌었어요. 다시 확인해 주세요.',
  GROUP_LEADER_DELEGATION_REQUIRED: '다른 멤버가 있어요. 그룹장을 위임한 뒤 탈퇴해 주세요.',
  GROUP_NOT_FOUND: '그룹이 해체됐거나 더 이상 소속되어 있지 않아요.',
};

export function GroupManagementPanel({ token, groupId, refreshSession, onChanged }: Props) {
  const load = useCallback((signal: AbortSignal) => getGroupManagement(token, groupId, signal), [token, groupId]);
  const pending = useCallback((signal: AbortSignal) => getPendingDelegations(token, groupId, signal), [token, groupId]);
  const management = useGroupResource(load, refreshSession);
  const requests = useGroupResource(pending, refreshSession);
  const [notice, setNotice] = useState('');
  const [choosing, setChoosing] = useState(false);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);

  function confirm(title: string, message: string, action: (signal: AbortSignal) => Promise<void>, success: string, exit = false) {
    if (locked.current) return;
    Alert.alert(title, message, [
      { text: '취소', style: 'cancel' },
      { text: '확인', style: exit ? 'destructive' : 'default', onPress: async () => {
        if (locked.current) return;
        locked.current = true;
        setBusy(true);
        setNotice('');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          await action(controller.signal);
          if (exit) {
            router.replace('/my-page');
            return;
          }
          setNotice(success);
          setChoosing(false);
          management.reload();
          requests.reload();
        } catch (error) {
          if (error instanceof GroupRequestError && error.status === 401) {
            await refreshSession();
          }
          const detail = error instanceof GroupRequestError && errors[error.code ?? ''];
          setNotice(detail || '처리 결과를 확인할 수 없어요. 내 그룹과 위임 상태를 다시 확인해 주세요.');
          management.reload();
          requests.reload();
        } finally {
          clearTimeout(timer);
          locked.current = false;
          setBusy(false);
        }
      } },
    ]);
  }

  if (management.state.status === 'loading') return <ActivityIndicator accessibilityLabel="관리 권한 확인 중" />;
  if (management.state.status !== 'ready') return <View>
    {!!notice && <ThemedText accessibilityRole="alert">{notice}</ThemedText>}
    <Button title="그룹 권한 다시 확인" onPress={onChanged} />
  </View>;
  const { isLeader, memberCount, canManage, candidates } = management.state.data;
  const last = memberCount === 1;
  return <View style={{ gap: 12, paddingVertical: 16 }}>
    <ThemedText style={{ fontSize: 18, fontWeight: '700' }}>내 그룹 관리</ThemedText>
    {!!notice && <ThemedText accessibilityRole="alert">{notice}</ThemedText>}
    {canManage && <>
      <InviteFriends groupId={groupId} token={token} full={memberCount >= 6} refreshSession={refreshSession} />
      <Button title="그룹 정보 수정" disabled={busy} onPress={() => router.push({
        pathname: '/create-group', params: { editGroupId: String(groupId) },
      })} />
    </>}
    {requests.state.status === 'ready' ? requests.state.data.map(item => (
      <View key={item.delegationId} style={{gap: 8}}>
        <ThemedText>그룹장 위임 요청 · {new Date(item.expiresAt).toLocaleString('ko-KR')}까지</ThemedText>
        <Button title="위임 수락" disabled={busy} onPress={() => confirm('그룹장을 맡을까요?',
          '수락하면 기존 그룹장은 즉시 탈퇴하고 내가 그룹장이 돼요.',
          signal => decideDelegation(token, groupId, item.delegationId, 'accept', signal), '그룹장이 됐어요.')} />
        <Button title="거절" disabled={busy} onPress={() => confirm('위임을 거절할까요?', '기존 그룹장이 유지돼요.',
          signal => decideDelegation(token, groupId, item.delegationId, 'reject', signal), '위임을 거절했어요.')} />
      </View>
    )) : requests.state.status === 'failed' && <Button title="위임 요청 다시 확인" onPress={requests.reload} />}
    {isLeader && !last ? <>
      <Button title={choosing ? '위임 후보 닫기' : '그룹장 위임 후 탈퇴'} disabled={busy} onPress={() => setChoosing(!choosing)} />
      {choosing && candidates.map((person, index) => {
        const duplicate = candidates.some(other => other.userId !== person.userId && other.nickname === person.nickname);
        const name = person.nickname && !duplicate ? person.nickname : (person.nickname || '멤버') + ' · ' + (index + 1);
        return <Button key={person.userId} title={name + '에게 위임 요청'} disabled={busy}
          onPress={() => confirm(name + '에게 위임할까요?',
            '24시간 안에 상대가 수락하면 즉시 탈퇴해요. 이전 요청은 취소되며, 거절하거나 만료되면 그룹장으로 남아요.',
            signal => delegateLeader(token, groupId, person.userId, signal), '위임을 요청했어요. 수락 전까지 그룹장으로 유지돼요.')} />;
      })}
    </> : <Button danger disabled={busy} title={last ? '탈퇴하고 그룹 해체' : '그룹 탈퇴'}
      onPress={() => confirm(last ? '그룹을 해체할까요?' : '그룹을 탈퇴할까요?',
        last ? '마지막 멤버가 나가면 그룹이 해체되고 진행 중인 투표가 종료돼요. 되돌릴 수 없어요.'
          : '관련 채팅방에서 나가고 진행 중인 투표에서 내 표와 투표권이 제외돼요.',
        signal => leaveGroup(token, groupId, signal), '', true)} />}
  </View>;
}
