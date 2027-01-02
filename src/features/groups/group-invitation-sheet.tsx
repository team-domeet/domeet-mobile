import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors } from '@/constants/theme';
import { SignupPrimaryButton } from '@/features/auth/signup-primary-button';

import { GroupRequestError } from './group-api';
import { acceptInvitation, type InvitationPreview, previewInvitation, readInvitationToken } from './group-invitation-api';

export const invitationErrors: Record<string, string> = {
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
  initialToken?: string;
  accessToken: string;
  onClose: () => void;
  onExpired: () => Promise<void>;
  onJoined: (groupId: number) => void;
};

export function GroupInvitationSheet({ initialToken, accessToken, onClose, onExpired, onJoined }: Props) {
  const [input, setInput] = useState(initialToken ?? '');
  const [preview, setPreview] = useState<InvitationPreview>();
  const [message, setMessage] = useState(initialToken === '' ? '올바른 초대 링크를 입력해 주세요.' : '');
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const fromLink = !!initialToken && input === initialToken;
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
      const reason = error instanceof GroupRequestError && error.code ? invitationErrors[error.code] : undefined;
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
      <KeyboardAvoidingView style={styles.overlay} behavior="padding">
        <Pressable accessible={false} disabled={busy} style={StyleSheet.absoluteFill} onPress={onClose} />
        <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>
                {preview ? '이 그룹에 참여할까요?' : fromLink ? '그룹 초대가 도착했어요' : '초대 링크를 입력해 주세요'}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel="닫기" style={styles.close} disabled={busy} onPress={onClose}>
                <View style={styles.cross}><View style={styles.crossBar} /></View>
              </Pressable>
            </View>
            <View style={styles.body}>
              {preview ? (
                <View style={styles.group}>
                  <View style={styles.badge}>
                    <Image accessible={false} source={require('@/assets/images/auth/group-create.svg')} style={styles.icon} />
                  </View>
                  <View style={styles.summary} accessibilityLiveRegion="polite">
                    <Text style={styles.name}>{preview.groupName}</Text>
                    <Text style={styles.detail}>멤버 {preview.memberCount}명</Text>
                  </View>
                </View>
              ) : fromLink ? (
                <Text style={styles.detail}>그룹을 확인한 후 참여할 수 있어요.</Text>
              ) : (
                <TextInput accessibilityLabel="초대 링크 또는 코드" placeholder="초대 링크 또는 코드 붙여넣기"
                  placeholderTextColor={SignupColors.secondaryText} autoCapitalize="none" autoCorrect={false}
                  onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                  editable={!busy} value={input} onChangeText={(value) => { setInput(value); setMessage(''); }}
                  style={[styles.input, focused && styles.focused, !!message && styles.invalid]} />
              )}
              {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
            </View>
            <View>
              <SignupPrimaryButton busy={busy} disabled={!input.trim()} onPress={submit}
                style={!input.trim() ? styles.disabled : undefined}
                label={busy ? (preview ? '참여 중…' : '확인 중…') : preview ? '참여하기' : '초대 확인하기'} />
              {(preview || fromLink) && (
                <Pressable accessibilityRole="button" disabled={busy} style={styles.change}
                  onPress={() => { setPreview(undefined); setInput(''); setFocused(false); setMessage(''); }}>
                  <Text style={styles.detail}>다른 초대 링크 입력하기</Text>
                </Pressable>
              )}
            </View>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.36)' },
  sheet: { backgroundColor: SignupColors.background, maxHeight: '90%', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  content: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 20, gap: 22, width: '100%', maxWidth: 480, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  close: { width: 44, height: 44, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  cross: { width: 20, height: 2, borderRadius: 1, backgroundColor: SignupColors.secondaryText, transform: [{ rotate: '45deg' }] },
  crossBar: { width: 20, height: 2, borderRadius: 1, backgroundColor: SignupColors.secondaryText, transform: [{ rotate: '90deg' }] },
  title: { fontSize: 22, lineHeight: 31, letterSpacing: -0.7, fontWeight: '700', color: SignupColors.text, flexShrink: 1 },
  body: { gap: 8 },
  input: { backgroundColor: SignupColors.fieldBackground, minHeight: 52, paddingHorizontal: 14, borderRadius: 12,
    fontSize: 16, color: SignupColors.text, borderWidth: 1, borderColor: 'transparent' },
  focused: { borderColor: SignupColors.accent, backgroundColor: SignupColors.background },
  invalid: { borderColor: SignupColors.accentText },
  error: { fontSize: 14, lineHeight: 21, color: SignupColors.accentText },
  disabled: { backgroundColor: '#D5D6D9' },
  group: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderWidth: 1, borderColor: '#E8EBF0', borderRadius: 14 },
  badge: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#FFF4F1', alignItems: 'center', justifyContent: 'center' },
  icon: { width: 30, height: 30 },
  summary: { flex: 1, gap: 4 },
  name: { fontSize: 17, fontWeight: '700', color: SignupColors.text },
  detail: { fontSize: 15, lineHeight: 22, color: SignupColors.secondaryText },
  change: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
});
