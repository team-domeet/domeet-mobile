import { useState } from 'react';
import { Button } from 'react-native';

import { ThemedText } from '@/components/themed-text';

import { useMemberSession } from './member-session';

export function CurrentSessionLogout() {
  const { logout, loggingOut } = useMemberSession();
  const [failed, setFailed] = useState(false);

  async function submit() {
    setFailed(false);
    try {
      await logout();
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <Button
        title={loggingOut ? '로그아웃 중…' : '현재 기기 로그아웃'}
        disabled={loggingOut}
        onPress={() => void submit()}
      />
      {failed && <ThemedText accessibilityRole="alert">로그아웃을 완료하지 못했어요. 다시 시도해 주세요.</ThemedText>}
    </>
  );
}
