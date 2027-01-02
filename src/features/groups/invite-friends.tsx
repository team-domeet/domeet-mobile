import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { Modal, Pressable, ScrollView, Share, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors as colors } from '@/constants/theme';
import { SignupPrimaryButton } from '@/features/auth/signup-primary-button';

import { GroupRequestError } from './group-api';
import { issueInvitation } from './group-invitation-api';

type Props = {
  groupId: number; token: string; full: boolean; refreshSession: () => Promise<void>; style?: StyleProp<ViewStyle>;
  /** 기본 버튼 대신 쓸 초대 시작 요소 */
  Trigger?: ComponentType<{ onPress: () => void; busy: boolean; full: boolean }>;
};

export function InviteFriends({ groupId, token, full, refreshSession, style, Trigger }: Props) {
  const [invitation, setInvitation] = useState<Awaited<ReturnType<typeof issueInvitation>>>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const sharing = useRef(false);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function issue() {
    if (request.current || full) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setBusy(true);
    setNotice('');
    try {
      const result = await issueInvitation(groupId, token, controller.signal);
      if (request.current === controller) setInvitation(result);
    } catch (error) {
      if (request.current !== controller) return;
      if (error instanceof GroupRequestError && error.status === 401) return void refreshSession();
      setNotice(error instanceof GroupRequestError && error.code === 'GROUP_INVITATION_ISSUE_FORBIDDEN'
        ? '그룹장만 초대 링크를 만들 수 있어요.' : '초대 링크를 만들지 못했어요. 다시 시도해 주세요.');
    } finally {
      clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function close() {
    setInvitation(undefined);
    setNotice('');
  }

  async function send(copy: boolean) {
    if (!invitation || sharing.current) return;
    if (invitation.expiresAt <= Date.now()) {
      close();
      setNotice('초대가 만료됐어요. 새 링크를 만들어 주세요.');
      return;
    }
    sharing.current = true;
    setNotice('');
    try {
      if (copy) {
        const copied = await Clipboard.setStringAsync(invitation.link, {
          android: { isSensitive: true }, ios: { localOnly: true, expiresAt: new Date(invitation.expiresAt) },
        });
        if (!copied) throw new Error('Copy failed');
        setNotice('초대 링크를 복사했어요.');
      } else {
        await Share.share({ message: invitation.link });
      }
    } catch {
      setNotice(copy ? '복사하지 못했어요. 공유하기를 이용해 주세요.' : '공유하지 못했어요. 링크를 복사해 주세요.');
    } finally {
      sharing.current = false;
    }
  }

  return <>
    {Trigger ? <Trigger onPress={() => void issue()} busy={busy} full={full} />
      : <SignupPrimaryButton label={full ? '정원이 가득 찼어요' : busy ? '링크 만드는 중…' : '친구 초대하기'}
        busy={busy} disabled={full} onPress={issue} style={style} />}
    {!invitation && !!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
    {invitation && <Modal transparent animationType="slide" onRequestClose={close}>
      <Pressable accessible={false} onPress={close} style={styles.overlay} />
      <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={styles.title}>친구에게 초대 링크를 보내세요</Text>
          <Text style={styles.detail}>7일 동안 한 명만 참여할 수 있어요. 다른 친구를 초대하려면 새 링크를 만들어 주세요.</Text>
          <Text style={styles.detail}>링크가 열리지 않으면 그룹 참여하기에 붙여넣어 주세요.</Text>
          {!!notice && <Text accessibilityLiveRegion="polite" style={styles.detail}>{notice}</Text>}
          <SignupPrimaryButton label="공유하기" onPress={() => send(false)} />
          <Pressable accessibilityRole="button" style={styles.copy} onPress={() => send(true)}>
            <Text style={styles.copyText}>링크 복사</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.close} onPress={close}><Text style={styles.detail}>닫기</Text></Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </>;
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,23,42,0.36)' },
  sheet: { marginTop: 'auto', maxHeight: '90%', backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 20, gap: 12 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, letterSpacing: -0.7 },
  detail: { fontSize: 15, lineHeight: 22, color: colors.secondaryText },
  error: { color: colors.accentText },
  copy: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.fieldBackground, borderRadius: 10 },
  copyText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  close: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
