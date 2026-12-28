import { useState } from 'react';
import { Button, Modal, Pressable, StyleSheet, View } from 'react-native';

import { SignupColors } from '@/constants/theme';
import { ThemedView } from '@/components/themed-view';
import { ThemedText } from '@/components/themed-text';

import { useMemberSession } from './member-session';
import type { LogoutScope } from './member-token-api';

export function CurrentSessionLogout({ settings = false }: { settings?: boolean }) {
  const { session, logout, loggingOut } = useMemberSession();
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [failed, setFailed] = useState<LogoutScope | null>(null);

  async function submit(scope: LogoutScope) {
    setFailed(null);
    try {
      await logout(scope);
      setConfirmingAll(false);
    } catch {
      setConfirmingAll(false);
      setFailed(scope);
    }
  }

  function cancel() {
    setConfirmingAll(false);
    setFailed(null);
  }

  function action(title: string, onPress: () => void, disabled = loggingOut) {
    if (!settings) return <Button title={title} disabled={disabled} onPress={onPress} />;
    return (
      <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
        style={({ pressed }) => [styles.row, (pressed || disabled) && styles.dim]}>
        <ThemedText>{title}</ThemedText>
      </Pressable>
    );
  }

  return (
    <>
      {action(loggingOut && !confirmingAll ? '로그아웃 중…' : '로그아웃',
        () => void submit('current'), loggingOut || confirmingAll)}
      {session?.type === 'authenticated' && (settings || !confirmingAll) && action('모든 기기 로그아웃', () => {
        setFailed(null);
        setConfirmingAll(true);
      })}
      {session?.type === 'authenticated' && confirmingAll && (
        settings ? (
          <Modal transparent animationType="fade" onRequestClose={() => { if (!loggingOut) cancel(); }}>
            <View style={styles.overlay}>
              <Pressable accessible={false} disabled={loggingOut} style={StyleSheet.absoluteFill} onPress={cancel} />
              <ThemedView style={styles.confirm} accessibilityViewIsModal>
                <ThemedText accessibilityRole="header" style={styles.title}>모든 기기 로그아웃</ThemedText>
                <ThemedText themeColor="textSecondary" style={styles.description}>
                  이 기기를 포함해 모든 기기에서{'\n'}로그아웃할까요?
                </ThemedText>
                <View style={styles.actions}>
                  <Pressable accessibilityRole="button" disabled={loggingOut} style={styles.choice} onPress={cancel}>
                    <ThemedText themeColor="textSecondary" type="smallBold">취소</ThemedText>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={loggingOut} style={styles.choice} onPress={() => void submit('all')}>
                    <ThemedText type="smallBold" style={styles.accent}>{loggingOut ? '로그아웃 중…' : '로그아웃'}</ThemedText>
                  </Pressable>
                </View>
              </ThemedView>
            </View>
          </Modal>
        ) : (
          <>
            <ThemedText>현재 기기를 포함한 모든 기기에서 로그아웃할까요?</ThemedText>
            {action('모든 기기에서 로그아웃', () => void submit('all'))}
            {action('취소', cancel)}
          </>
        )
      )}
      {failed && (
        <ThemedText accessibilityRole="alert">
          {failed === 'all' ? '모든 기기 로그아웃을 완료하지 못했어요. 다시 시도해 주세요.'
            : '로그아웃을 완료하지 못했어요. 다시 시도해 주세요.'}
        </ThemedText>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 54, justifyContent: 'center' },
  dim: { opacity: 0.5 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 28 },
  confirm: { width: '100%', maxWidth: 350, padding: 24, paddingBottom: 12, borderRadius: 22 },
  title: { fontSize: 19, fontWeight: '700' },
  description: { fontSize: 15, lineHeight: 23, marginVertical: 10 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16, flexWrap: 'wrap', marginTop: 8 },
  choice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  accent: { color: SignupColors.accentText },
});
