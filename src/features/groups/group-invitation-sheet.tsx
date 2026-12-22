import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors } from '@/constants/theme';
import { SignupPrimaryButton } from '@/features/auth/signup-primary-button';

import { GroupRequestError } from './group-api';
import { acceptInvitation, type InvitationPreview, previewInvitation, readInvitationToken } from './group-invitation-api';

const errors: Record<string, string> = {
  GROUP_INVITATION_NOT_FOUND: '유효하지 않은 초대예요. 링크를 확인해 주세요.',
  GROUP_NOT_FOUND: '더 이상 참여할 수 없는 그룹이에요.',
  GROUP_INVITATION_EXPIRED: '초대가 만료됐어요. 새 링크를 요청해 주세요.',
  GROUP_INVITATION_ALREADY_USED: '이미 사용한 초대예요. 새 링크를 요청해 주세요.',
  GROUP_INVITATION_REISSUE_REQUIRED: '그룹장에게 새 초대 링크를 요청해 주세요.',
  GROUP_ALREADY_MEMBER: '이미 참여한 그룹이에요.',
  GROUP_FULL: '그룹 정원이 가득 찼어요.',
  GROUP_MEMBERSHIP_LIMIT_EXCEEDED: '그룹은 최대 5개까지 참여할 수 있어요.',
  GROUP_JOIN_FORBIDDEN: '현재 이 그룹에 참여할 수 없어요.',
  GROUP_INTEGRATION_UNAVAILABLE: '지금은 그룹에 참여할 수 없어요. 잠시 후 다시 시도해 주세요.',
};

type Props = {
  accessToken: string;
  onClose: () => void;
  onExpired: () => Promise<void>;
  onJoined: (groupId: number) => void;
};

export function GroupInvitationSheet({ accessToken, onClose, onExpired, onJoined }: Props) {
  const [input, setInput] = useState('');
  const [preview, setPreview] = useState<InvitationPreview>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function submit() {
    if (request.current) return;
    const token = readInvitationToken(input);
    if (!token) {
      setMessage('초대 링크 또는 초대 코드를 확인해 주세요.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setBusy(true);
    setMessage('');
    try {
      if (preview) {
        const id = await acceptInvitation(token, accessToken, controller.signal);
        if (id !== preview.groupId) throw new GroupRequestError(502);
        if (request.current === controller) onJoined(id);
      } else {
        const group = await previewInvitation(token, controller.signal);
        if (request.current === controller) setPreview(group);
      }
    } catch (error) {
      if (request.current !== controller) return;
      if (error instanceof GroupRequestError && error.status === 401) {
        await onExpired();
        return;
      }
      const reason = error instanceof GroupRequestError && error.code ? errors[error.code] : undefined;
      if (reason) setPreview(undefined);
      setMessage(reason ?? (preview ? '참여 결과를 확인하지 못했어요. 내 그룹을 확인해 주세요.' : '초대를 확인하지 못했어요. 다시 시도해 주세요.'));
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessible={false} disabled={busy} style={StyleSheet.absoluteFill} onPress={onClose} />
        <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>기존 그룹 참여하기</Text>
              <Pressable accessibilityRole="button" style={styles.close} disabled={busy} onPress={onClose}>
                <Text style={styles.detail}>닫기</Text>
              </Pressable>
            </View>
            {preview ? (
              <View>
                <Text style={styles.title}>{preview.groupName}</Text>
                <Text style={styles.detail}>현재 {preview.memberCount}명 · 이 그룹에 참여할까요?</Text>
              </View>
            ) : (
              <TextInput accessibilityLabel="초대 링크 또는 코드" placeholder="초대 링크 또는 코드 붙여넣기"
                placeholderTextColor={SignupColors.secondaryText} autoCapitalize="none" autoCorrect={false}
                editable={!busy} value={input} onChangeText={(value) => { setInput(value); setMessage(''); }}
                style={styles.input} />
            )}
            {!!message && <Text accessibilityRole="alert" style={styles.detail}>{message}</Text>}
            <SignupPrimaryButton busy={busy} disabled={!input.trim()} onPress={submit}
              label={busy ? '확인 중…' : preview ? '참여하기' : '초대 확인하기'} />
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.36)' },
  sheet: { backgroundColor: SignupColors.background, maxHeight: '90%', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  content: { padding: 20, gap: 18, width: '100%', maxWidth: 480, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700', color: SignupColors.text, flexShrink: 1 },
  detail: { fontSize: 15, lineHeight: 23, color: SignupColors.secondaryText },
  input: { backgroundColor: SignupColors.fieldBackground, minHeight: 50, paddingHorizontal: 14, borderRadius: 12, fontSize: 16, color: SignupColors.text },
});
