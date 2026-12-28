import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { SignupColors } from '@/constants/theme';
import { profileVisibility, type ProfileVisibility } from './my-profile-api';

export function VisibilitySettings({ token, onExpired }: { token: string; onExpired: () => Promise<void> }) {
  const [settings, setSettings] = useState<ProfileVisibility>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);

  const sync = useCallback(async (changes?: ProfileVisibility) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    setBusy(true);
    setError('');
    if (!changes) setSettings(undefined);
    try {
      const result = await profileVisibility(token, controller.signal, changes);
      if (pending.current !== controller) return;
      if (result === 'expired') {
        await onExpired();
        throw new Error();
      }
      if (typeof result === 'string' || typeof result.agePublic !== 'boolean' || typeof result.genderPublic !== 'boolean') throw new Error();
      setSettings(result);
    } catch {
      if (pending.current === controller) {
        setSettings(undefined);
        setError(changes ? '저장 결과를 확인할 수 없어요. 설정을 다시 확인해 주세요.' : '공개 설정을 불러오지 못했어요.');
      }
    } finally {
      clearTimeout(timeout);
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [token, onExpired]);

  useFocusEffect(useCallback(() => {
    void sync();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [sync]));

  return <View>
    {settings && <>
      <VisibilityRow label="나이 공개" value={settings.agePublic} disabled={busy}
        onChange={agePublic => void sync({ ...settings, agePublic })} />
      <VisibilityRow label="성별 공개" value={settings.genderPublic} disabled={busy}
        onChange={genderPublic => void sync({ ...settings, genderPublic })} />
    </>}
    {busy && !settings && <ActivityIndicator accessibilityLabel="공개 설정 확인 중" />}
    <ThemedText themeColor="textSecondary" style={{ fontSize: 13, lineHeight: 20, marginVertical: 6 }}>변경하면 내가 속한 모든 그룹에 바로 적용돼요.</ThemedText>
    {!!error && <><ThemedText accessibilityRole="alert">{error}</ThemedText>
      <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => void sync()}>
        <ThemedText style={{ color: SignupColors.accent }}>설정 다시 확인</ThemedText>
      </Pressable></>}
  </View>;
}

function VisibilityRow({ label, value, disabled, onChange }: {
  label: string; value: boolean; disabled: boolean; onChange: (value: boolean) => void;
}) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 54 }}>
    <ThemedText>{label}</ThemedText>
    <Switch accessibilityLabel={label} value={value} disabled={disabled}
      trackColor={{ true: SignupColors.accent, false: '#CDD2DA' }} thumbColor="#FFFFFF" onValueChange={onChange} />
  </View>;
}
