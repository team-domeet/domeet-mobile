import { SettingsButton as Button } from '@/components/settings-ui';
import { useContext } from 'react';
import { Linking } from 'react-native';

import { ThemedText } from '@/components/themed-text';

import { PushRegistrationContext } from './push-registration-context';

export function PushPermissionAction() {
  const push = useContext(PushRegistrationContext);
  if (!push) return null;

  if (push.failed) {
    return (
      <>
        <ThemedText accessibilityRole="alert">기기 알림 상태를 서버와 동기화하지 못했어요.</ThemedText>
        <Button title="다시 시도" onPress={push.retry} disabled={push.busy} />
      </>
    );
  }
  if (push.permission === 'granted' || push.permission === 'unknown') return null;

  return push.canAskAgain ? (
    <Button title="기기 알림 허용" onPress={push.requestPermission} disabled={push.busy} />
  ) : (
    <Button title="기기 알림 설정 열기" onPress={() => void Linking.openSettings()} disabled={push.busy} />
  );
}
