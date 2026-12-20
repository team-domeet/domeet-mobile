import { Redirect, Stack, usePreventRemove } from 'expo-router';
import { useState } from 'react';
import { Button, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { WithdrawalRequestError } from '@/features/auth/member-token-api';

export default function AccountWithdrawalRoute() {
  const { session, withdraw, withdrawing } = useMemberSession();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const signedIn = session?.type === 'authenticated';
  usePreventRemove(signedIn && withdrawing);

  if (!signedIn) return <Redirect href="/" />;

  async function submit() {
    setError('');
    try {
      await withdraw();
    } catch (cause) {
      if (cause instanceof WithdrawalRequestError && cause.status === 401) {
        setError('로그인 상태를 확인한 뒤 다시 시도해 주세요.');
      } else if (cause instanceof WithdrawalRequestError && cause.status === 409) {
        setError('그룹 상태가 변경됐어요. 잠시 후 다시 시도해 주세요.');
      } else {
        setError('탈퇴 완료를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
    }
  }

  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ headerShown: true, title: '회원 탈퇴' }} />
      <SafeAreaView edges={['bottom']} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText>탈퇴하면 계정과 프로필을 복구할 수 없어요.</ThemedText>
          <ThemedText>즉시 다시 가입할 수 있지만 기존 그룹과 활동은 복구되지 않아요.</ThemedText>
          <ThemedText>모든 기기에서 로그아웃되고 소속 그룹과 채팅방에서 나가요.</ThemedText>
          <ThemedText>공동 채팅에 남는 메시지는 ‘탈퇴한 사용자’로 표시돼요. 신고 기록과 증거는 보관 정책에 따라 유지될 수 있어요.</ThemedText>
          {confirming ? (
            <>
              <ThemedText type="smallBold">정말 회원 탈퇴할까요?</ThemedText>
              <Button title={withdrawing ? '탈퇴 처리 중…' : '탈퇴 확정'} disabled={withdrawing} onPress={() => void submit()} />
              <Button title="취소" disabled={withdrawing} onPress={() => {
                setConfirming(false);
                setError('');
              }} />
            </>
          ) : <Button title="탈퇴 계속하기" onPress={() => setConfirming(true)} />}
          {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
});
