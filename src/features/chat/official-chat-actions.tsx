import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Button, Modal, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

import { ChatRequestError, leaveOfficialChat, listReinviteCandidates, previewOfficialChatLeave,
  reinviteChatMember } from './chat-api';

type Props = {
  token: string;
  roomId: number;
  disabled: boolean;
  onAccessFailure: (error: unknown) => void;
};

export function OfficialChatActions({ token, roomId, disabled, onAccessFailure }: Props) {
  const [panel, setPanel] = useState<'leave' | 'invite' | null>(null);
  const [candidates, setCandidates] = useState<Awaited<ReturnType<typeof listReinviteCandidates>> | null>(null);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [closesRoom, setClosesRoom] = useState<boolean | null>(null);
  const request = useRef(false);

  async function run(action: () => Promise<void>, failure: string) {
    if (request.current) return;
    request.current = true;
    setBusy(true);
    setFeedback('');
    try {
      await action();
    } catch (error) {
      if (error instanceof ChatRequestError && error.code === 'CHAT_REINVITE_FORBIDDEN') {
        setCandidates(null);
        setFeedback('재초대할 수 없어요. 대상 목록을 다시 확인해 주세요.');
      } else if (error instanceof ChatRequestError && error.code === 'CHAT_ROOM_LEAVE_STATE_CHANGED') {
        setClosesRoom(null);
        setFeedback('채팅 참여 상태가 바뀌었어요. 퇴장 결과를 다시 확인해 주세요.');
      } else {
        onAccessFailure(error);
        setFeedback(failure);
      }
    } finally {
      request.current = false;
      setBusy(false);
    }
  }

  function loadCandidates() {
    return run(async () => {
      setCandidates(await listReinviteCandidates(token, roomId));
    }, '재초대 대상을 확인하지 못했어요.');
  }

  function loadLeavePreview() {
    return run(async () => {
      const preview = await previewOfficialChatLeave(token, roomId);
      if (typeof preview.closesRoom !== 'boolean') throw new Error('Invalid leave preview');
      setClosesRoom(preview.closesRoom);
    }, '퇴장 결과를 확인하지 못했어요.');
  }

  function submitLeave() {
    if (closesRoom === null) return;
    return run(async () => {
      await leaveOfficialChat(token, roomId, closesRoom);
      setPanel(null);
      router.dismissTo('/chat');
    }, '채팅방에서 나가지 못했어요. 다시 시도해 주세요.');
  }

  function close() {
    if (!request.current) setPanel(null);
  }

  return (
    <>
      <Button title="채팅방 나가기" disabled={disabled} onPress={() => {
        setClosesRoom(null);
        setPanel('leave');
        void loadLeavePreview();
      }} />
      <Button title="멤버 재초대" disabled={disabled} onPress={() => {
        setCandidates(null);
        setPanel('invite');
        void loadCandidates();
      }} />
      {panel && (
        <Modal animationType="slide" onRequestClose={close}>
          <ThemedView style={styles.screen}>
            <SafeAreaView style={styles.screen}>
              <ScrollView contentContainerStyle={styles.content}>
                <Button title="닫기" disabled={busy} onPress={close} />
                {panel === 'leave' ? (
                  <>
                    <ThemedText type="subtitle">채팅방에서 나갈까요?</ThemedText>
                    <ThemedText>그룹 소속은 유지돼요.</ThemedText>
                    {closesRoom === true && (
                      <ThemedText accessibilityRole="alert">나가면 채팅방이 종료되고 일반 대화 기록이 삭제돼요.</ThemedText>
                    )}
                    {closesRoom === null ? (
                      <Button title={busy ? '퇴장 결과 확인 중…' : '퇴장 결과 다시 확인'}
                        disabled={busy} onPress={() => void loadLeavePreview()} />
                    ) : (
                      <Button title={busy ? '나가는 중…' : closesRoom ? '나가고 채팅방 종료' : '채팅방 나가기'}
                        disabled={busy} onPress={() => void submitLeave()} />
                    )}
                  </>
                ) : (
                  <>
                    <ThemedText type="subtitle">멤버 재초대</ThemedText>
                    {candidates?.length === 0 && <ThemedText>재초대할 멤버가 없어요.</ThemedText>}
                    {candidates?.map(({ userId, nickname }) => (
                      <ThemedView type="backgroundElement" style={styles.candidate} key={userId}>
                        <ThemedText>{nickname ?? '그룹 멤버'}</ThemedText>
                        <Button title="재초대" disabled={busy} onPress={() => void run(async () => {
                          await reinviteChatMember(token, roomId, userId);
                          setCandidates((current) => current?.filter((candidate) => candidate.userId !== userId) ?? null);
                          setFeedback('재초대했어요.');
                        }, '재초대하지 못했어요. 다시 시도해 주세요.')} />
                      </ThemedView>
                    ))}
                    <Button title={busy ? '처리 중…' : '대상 다시 확인'} disabled={busy} onPress={() => void loadCandidates()} />
                  </>
                )}
                {!!feedback && <ThemedText accessibilityLiveRegion="polite">{feedback}</ThemedText>}
              </ScrollView>
            </SafeAreaView>
          </ThemedView>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  candidate: { padding: Spacing.three, gap: Spacing.two, borderRadius: Spacing.two },
});
