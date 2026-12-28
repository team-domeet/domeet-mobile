import { SettingsButton as Button } from '@/components/settings-ui';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { SignupColors, Spacing } from '@/constants/theme';
import { getPushPreference, NotificationRequestError, setPushPreference } from './notification-api';

type Props = { token: string; roomId?: number; onExpired: () => void };

export function PushPreferenceAction({ token, roomId, onExpired }: Props) {
  const [value, setValue] = useState<boolean | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const label = roomId === undefined ? '전체 푸시 알림 수신' : '이 채팅방 푸시 음소거';

  const run = useCallback(async (next?: boolean) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      if (next !== undefined) await setPushPreference(token, roomId, next, controller.signal);
      const current = await getPushPreference(token, roomId, controller.signal);
      if (!controller.signal.aborted) setValue(current);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setValue(undefined);
      if (cause instanceof NotificationRequestError && cause.status === 401) onExpired();
      else setError('알림 설정을 확인하지 못했어요.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }, [onExpired, roomId, token]);

  useFocusEffect(useCallback(() => {
    setValue(undefined);
    void run();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [run]));

  return (
    <View>
      <View style={styles.row}>
        <ThemedText>{label}</ThemedText>
        <Switch trackColor={{ false: "#CDD2DA", true: SignupColors.accent }} thumbColor="#FFFFFF" accessibilityLabel={label} value={value ?? false} disabled={busy || value === undefined}
          onValueChange={(next) => void run(next)} />
      </View>
      {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      {value === undefined && !busy && <Button title="알림 설정 다시 불러오기" onPress={() => void run()} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, justifyContent: 'space-between' },
});
