import { router } from 'expo-router';
import { useCallback, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors as colors } from '@/constants/theme';

import { DetailView } from './detail-view';
import { decideDelegation, delegateLeader, getGroupManagement, getPendingDelegations,
  GroupRequestError, leaveGroup } from './group-api';
import { InviteFriends } from './invite-friends';
import { useGroupResource } from './use-group-resource';

type Props = Pick<ComponentProps<typeof DetailView>, 'group' | 'age' | 'cover'> & {
  token: string;
  groupId: number;
  refreshSession: () => Promise<void>;
  onChanged: () => void;
  hasPhoto: boolean;
  children: ReactNode;
};

type Candidate = { userId: number; nickname: string | null };

const errors: Record<string, string> = {
  GROUP_LEADERSHIP_LIMIT_EXCEEDED: '그룹장은 최대 세 그룹까지 맡을 수 있어요.',
  GROUP_DELEGATION_EXPIRED: '요청 기한이 지났어요. 그룹장이 다시 요청할 수 있어요.',
  GROUP_DELEGATION_NOT_FOUND: '이미 처리되었거나 만료된 요청이에요.',
  GROUP_DELEGATION_CONFLICT: '위임 상태가 바뀌었어요. 다시 확인해 주세요.',
  GROUP_LEADER_DELEGATION_REQUIRED: '다른 멤버가 있어요. 그룹장을 위임한 뒤 탈퇴해 주세요.',
  GROUP_NOT_FOUND: '그룹이 해체됐거나 더 이상 소속되어 있지 않아요.',
};

/** 내가 속한 그룹의 상세 화면. 본문은 일반 그룹 상세와 같고 하단·••• 메뉴만 관리 동작으로 바뀐다. */
export function MyGroupDetail({ token, groupId, refreshSession, onChanged, hasPhoto, children, cover, ...view }: Props) {
  const load = useCallback((signal: AbortSignal) => getGroupManagement(token, groupId, signal), [token, groupId]);
  const pending = useCallback((signal: AbortSignal) => getPendingDelegations(token, groupId, signal), [token, groupId]);
  const management = useGroupResource(load, refreshSession);
  const requests = useGroupResource(pending, refreshSession);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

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

  const info = management.state.status === 'ready' ? management.state.data : undefined;
  const last = info?.memberCount === 1;
  const leave = () => confirm(last ? '그룹을 해체할까요?' : '그룹을 탈퇴할까요?',
    last ? '마지막 멤버가 나가면 그룹이 해체되고 진행 중인 투표가 종료돼요. 되돌릴 수 없어요.'
      : '관련 채팅방에서 나가고 진행 중인 투표에서 내 표와 투표권이 제외돼요.',
    signal => leaveGroup(token, groupId, signal), '', true);
  const delegate = (name: string, userId: number) => confirm(name + '에게 위임할까요?',
    '24시간 안에 상대가 수락하면 즉시 탈퇴해요. 이전 요청은 취소되며, 거절하거나 만료되면 그룹장으로 남아요.',
    signal => delegateLeader(token, groupId, userId, signal), '위임을 요청했어요. 수락 전까지 그룹장으로 유지돼요.');

  const footer = management.state.status === 'loading' ? <ActivityIndicator accessibilityLabel="관리 권한 확인 중" style={{ flex: 1, minHeight: 52 }} />
    : !info ? <Pressable accessibilityRole="button" style={[styles.secondary, { flex: 1 }]} onPress={onChanged}>
      <Text style={styles.secondaryText}>그룹 권한 다시 확인</Text>
    </Pressable>
    : info.canManage ? <>
      <Pressable accessibilityRole="button" disabled={busy} style={[styles.secondary, { flex: 1 }]}
        onPress={() => router.push({ pathname: '/create-group', params: { editGroupId: String(groupId) } })}>
        <Text style={styles.secondaryText}>그룹 정보 수정</Text>
      </Pressable>
      <View style={{ flex: 1.4, justifyContent: 'center', gap: 4 }}>
        <InviteFriends groupId={groupId} token={token} full={info.memberCount >= 6} refreshSession={refreshSession} style={styles.primary} />
      </View>
    </> : null;

  const edit = () => router.push({ pathname: '/create-group', params: { editGroupId: String(groupId) } });
  const manage = !!info?.canManage;

  return <DetailView {...view} footer={footer}
    cover={<View>
      {cover}
      {manage && !hasPhoto && <Pressable accessibilityRole="button" onPress={edit} style={styles.addPhoto}>
        <Text style={styles.addPhotoText}>＋ 대표 사진 추가</Text>
      </Pressable>}
    </View>}
    emptyDescription={manage ? <Pressable accessibilityRole="button" onPress={edit} style={[styles.hintCard, { marginTop: 15 }]}>
      <Text style={styles.hintTitle}>그룹 소개를 써 보세요 ›</Text>
      <Text style={styles.hintDetail}>어떤 친구들인지 알려 주면 다른 그룹이 만남을 신청하기 쉬워요.</Text>
    </Pressable> : undefined}
    more={info ? <MyGroupMenu busy={busy} leader={info.isLeader && !last} last={last} candidates={info.candidates}
      onLeave={leave} onDelegate={delegate} /> : null}>
    {!!notice && <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>}
    {requests.state.status === 'ready' ? requests.state.data.map(item => (
      <View key={item.delegationId} style={styles.request}>
        <Text style={styles.requestTitle}>그룹장 위임 요청이 왔어요</Text>
        <Text style={styles.requestDetail}>
          수락하면 기존 그룹장은 탈퇴하고 내가 그룹장이 돼요. {new Date(item.expiresAt).toLocaleString('ko-KR')}까지 응답할 수 있어요.
        </Text>
        <View style={styles.requestActions}>
          <Pressable accessibilityRole="button" disabled={busy} style={[styles.secondary, styles.requestButton]}
            onPress={() => confirm('위임을 거절할까요?', '기존 그룹장이 유지돼요.',
              signal => decideDelegation(token, groupId, item.delegationId, 'reject', signal), '위임을 거절했어요.')}>
            <Text style={styles.secondaryText}>거절</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} style={[styles.primary, styles.requestButton]}
            onPress={() => confirm('그룹장을 맡을까요?', '수락하면 기존 그룹장은 즉시 탈퇴하고 내가 그룹장이 돼요.',
              signal => decideDelegation(token, groupId, item.delegationId, 'accept', signal), '그룹장이 됐어요.')}>
            <Text style={styles.primaryText}>수락</Text>
          </Pressable>
        </View>
      </View>
    )) : requests.state.status === 'failed' && (
      <Pressable accessibilityRole="button" onPress={requests.reload} style={styles.retry}>
        <Text style={styles.notice}>위임 요청을 불러오지 못했어요. 다시 시도</Text>
      </Pressable>
    )}
    {children}
    {manage && info.memberCount === 1 && <InviteFriends groupId={groupId} token={token} full={false} refreshSession={refreshSession}
      Trigger={InviteHint} />}
  </DetailView>;
}

function InviteHint({ onPress, busy }: { onPress: () => void; busy: boolean }) {
  return <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={[styles.hintCard, { marginTop: 14 }]}>
    <Text style={styles.hintTitle}>{busy ? '초대 링크 만드는 중…' : '친구를 초대해 보세요 ›'}</Text>
    <Text style={styles.hintDetail}>2명 이상이어야 다른 그룹에 만남을 신청할 수 있어요.</Text>
  </Pressable>;
}

function MyGroupMenu({ busy, leader, last, candidates, onLeave, onDelegate }: {
  busy: boolean; leader: boolean; last: boolean; candidates: Candidate[];
  onLeave: () => void; onDelegate: (name: string, userId: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const close = () => { setOpen(false); setChoosing(false); };
  const run = (action: () => void) => { close(); action(); };

  return <>
    <Pressable accessibilityLabel="내 그룹 메뉴" accessibilityRole="button" disabled={busy} onPress={() => setOpen(true)} style={styles.more}>
      <Text style={{ color: 'white', fontSize: 17 }}>•••</Text>
    </Pressable>
    {open && <Modal transparent animationType="slide" onRequestClose={close}>
      <Pressable accessible={false} onPress={close} style={styles.overlay} />
      <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={styles.content}>
          {choosing ? <>
            <Text accessibilityRole="header" style={styles.sheetTitle}>누구에게 그룹장을 맡길까요?</Text>
            <Text style={styles.sheetDetail}>상대가 24시간 안에 수락하면 그룹장이 바뀌고 나는 그룹에서 나가요.</Text>
            {candidates.map((person, index) => {
              const duplicate = candidates.some(other => other.userId !== person.userId && other.nickname === person.nickname);
              const name = person.nickname && !duplicate ? person.nickname : (person.nickname || '멤버') + ' · ' + (index + 1);
              return <Pressable key={person.userId} accessibilityRole="button" style={styles.item}
                onPress={() => run(() => onDelegate(name, person.userId))}>
                <Text style={styles.itemText}>{name}</Text>
              </Pressable>;
            })}
            {!candidates.length && <Text style={styles.sheetDetail}>위임할 수 있는 멤버가 없어요.</Text>}
          </> : <>
            <Text accessibilityRole="header" style={styles.sheetTitle}>내 그룹</Text>
            {leader ? <Pressable accessibilityRole="button" style={styles.item} onPress={() => setChoosing(true)}>
              <Text style={styles.itemText}>그룹장 위임 후 탈퇴</Text>
            </Pressable> : <Pressable accessibilityRole="button" style={styles.item} onPress={() => run(onLeave)}>
              <Text style={[styles.itemText, { color: colors.accentText }]}>{last ? '탈퇴하고 그룹 해체' : '그룹 탈퇴'}</Text>
            </Pressable>}
          </>}
          <Pressable accessibilityRole="button" style={styles.close} onPress={choosing ? () => setChoosing(false) : close}>
            <Text style={styles.sheetDetail}>{choosing ? '이전' : '닫기'}</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </>;
}

const styles = StyleSheet.create({
  more: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#0006', alignItems: 'center', justifyContent: 'center' },
  primary: { minHeight: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  primaryText: { color: colors.background, fontSize: 15, fontWeight: '700' },
  secondary: { minHeight: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F6F8' },
  secondaryText: { color: '#242833', fontSize: 15, fontWeight: '600' },
  notice: { color: colors.accentText, fontSize: 14, lineHeight: 20, marginTop: 12 },
  retry: { alignSelf: 'flex-start' },
  request: { marginTop: 16, padding: 16, gap: 6, borderRadius: 16, backgroundColor: '#FFF1ED' },
  requestTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  requestDetail: { fontSize: 13, lineHeight: 19, color: colors.secondaryText },
  requestActions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  requestButton: { flex: 1, minHeight: 44, borderRadius: 12 },
  addPhoto: { position: 'absolute', right: 16, bottom: 32, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: '#fffd' },
  addPhotoText: { fontSize: 13, fontWeight: '600', color: colors.accentText },
  hintCard: { padding: 14, gap: 4, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#FFC2B5', backgroundColor: '#FFF8F6' },
  hintTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  hintDetail: { fontSize: 13, lineHeight: 19, color: colors.secondaryText },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,23,42,0.36)' },
  sheet: { marginTop: 'auto', maxHeight: '80%', backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 20, gap: 8 },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: colors.text, letterSpacing: -0.6, marginBottom: 4 },
  sheetDetail: { fontSize: 14, lineHeight: 21, color: colors.secondaryText },
  item: { minHeight: 52, justifyContent: 'center', paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#E6E9EE' },
  itemText: { fontSize: 16, color: colors.text, fontWeight: '600' },
  close: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
});
