import { useState } from 'react';
import { Button } from 'react-native';

import { ThemedText } from '@/components/themed-text';

import { useMemberSession } from './member-session';
import type { LogoutScope } from './member-token-api';

export function CurrentSessionLogout() {
  const { session, logout, loggingOut } = useMemberSession();
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [failed, setFailed] = useState<LogoutScope | null>(null);

  async function submit(scope: LogoutScope) {
    setFailed(null);
    try {
      await logout(scope);
      setConfirmingAll(false);
    } catch {
      setFailed(scope);
    }
  }

  return (
    <>
      <Button
        title={loggingOut ? '로그아웃 중…' : '현재 기기 로그아웃'}
        disabled={loggingOut || confirmingAll}
        onPress={() => void submit('current')}
      />
      {session?.type === 'authenticated' && (confirmingAll ? (
        <>
          <ThemedText>현재 기기를 포함한 모든 기기에서 로그아웃할까요?</ThemedText>
          <Button title="모든 기기에서 로그아웃" disabled={loggingOut} onPress={() => void submit('all')} />
          <Button title="취소" disabled={loggingOut} onPress={() => {
            setConfirmingAll(false);
            setFailed(null);
          }} />
        </>
      ) : (
        <Button title="모든 기기 로그아웃" disabled={loggingOut} onPress={() => {
          setFailed(null);
          setConfirmingAll(true);
        }} />
      ))}
      {failed && (
        <ThemedText accessibilityRole="alert">
          {failed === 'all' ? '모든 기기 로그아웃을 완료하지 못했어요. 다시 시도해 주세요.'
            : '로그아웃을 완료하지 못했어요. 다시 시도해 주세요.'}
        </ThemedText>
      )}
    </>
  );
}
