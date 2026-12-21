import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, Stack, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Button, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors, Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { useProfileOptions } from '@/features/auth/signup-options';
import { createGroup, GroupRequestError, uploadGroupPhoto, type GroupDraft } from '@/features/groups/group-api';
import { prepareProfilePhoto } from '@/features/profile/profile-photo-selection';
import { useTheme } from '@/hooks/use-theme';

export default function CreateGroupRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return <ThemedView style={styles.screen}>
    <Stack.Screen options={{ title: '그룹 만들기', headerShown: true }} />
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      {session?.type === 'authenticated' ? <CreateGroupForm token={session.accessToken} onExpired={refreshSession} />
        : refreshStatus === 'failed' ? <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
          : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
    </SafeAreaView>
  </ThemedView>;
}

const errors: Record<string, string> = {
  GROUP_MEMBERSHIP_LIMIT_EXCEEDED: '소속 그룹은 최대 5개까지 가능해요.',
  GROUP_LEADERSHIP_LIMIT_EXCEEDED: '그룹장인 그룹은 최대 3개까지 가능해요.',
  GROUP_CREATION_FORBIDDEN: '회원 프로필을 먼저 완료해 주세요.',
  ACCOUNT_TEMPORARILY_RESTRICTED: '현재 계정 이용이 제한되어 있어요.',
  ACCOUNT_SUSPENDED: '현재 계정 이용이 정지되어 있어요.',
  INVALID_GROUP_REGION: '사용 가능한 동네를 다시 선택해 주세요.',
  INVALID_GROUP_INTERESTS: '관심사를 다시 선택해 주세요.',
  INVALID_GROUP_PHOTO: '그룹 사진을 다시 선택해 주세요.',
  GROUP_PHOTO_UNAVAILABLE: '그룹 사진을 저장할 수 없어요. 다시 시도해 주세요.',
  GROUP_CREATION_REQUEST_CONFLICT: '생성 요청이 충돌했어요. 내 그룹 목록을 먼저 확인해 주세요.',
};

function CreateGroupForm({ token, onExpired }: { token: string; onExpired: () => Promise<void> }) {
  const { options, loading, retry } = useProfileOptions(true);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [regionCode, setRegionCode] = useState('');
  const [query, setQuery] = useState('');
  const [interestIds, setInterestIds] = useState<number[]>([]);
  const [photo, setPhoto] = useState<Awaited<ReturnType<typeof prepareProfilePhoto>>>();
  const uploaded = useRef<string | undefined>(undefined);
  const pending = useRef<{ key: string; draft: GroupDraft } | null>(null);
  const request = useRef<AbortController | null>(null);
  const picking = useRef(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [createdId, setCreatedId] = useState<number>();
  const theme = useTheme();
  const disabled = busy || uncertain;
  const regions = options?.regions ?? [];
  const interests = options?.interests ?? [];
  const nameLength = [...name.trim()].length;
  const valid = nameLength >= 2 && nameLength <= 20 && [...description].length <= 200
    && regions.some((region) => region.value === regionCode) && interestIds.length > 0 && interestIds.length <= 5
    && interestIds.every((id) => interests.some((interest) => interest.value === id));
  const input = [styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }];
  usePreventRemove(busy && createdId === undefined);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);

  async function choosePhoto() {
    if (disabled || picking.current || request.current) return;
    picking.current = true;
    setBusy(true);
    setPhotoError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (result.canceled) return;
      setPhoto(await prepareProfilePhoto(result.assets[0]));
      uploaded.current = undefined;
    } catch (cause) {
      setPhotoError(cause instanceof Error ? cause.message : '사진을 읽지 못했어요.');
    } finally {
      picking.current = false;
      setBusy(false);
    }
  }

  async function submit() {
    if (request.current || picking.current || (!valid && !pending.current)) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 30_000);
    let creating = false;
    setBusy(true);
    setMessage('');
    setPhotoError('');
    try {
      if (!pending.current) {
        if (photo && !uploaded.current) {
          const form = new FormData();
          form.append('photo', photo.file);
          const result = await uploadGroupPhoto(token, form, controller.signal);
          if (request.current !== controller) return;
          uploaded.current = result.profileImageKey;
        }
        pending.current = { key: randomUUID(), draft: {
          name: name.trim(), description: description.trim() || null, profileImageKey: uploaded.current ?? null,
          regionCode, interestIds: [...interestIds],
        }};
      }
      creating = true;
      const saved = await createGroup(token, pending.current.key, pending.current.draft, controller.signal);
      if (request.current !== controller) return;
      pending.current = null;
      setUncertain(false);
      setCreatedId(saved.id);
    } catch (cause) {
      if (request.current !== controller) return;
      const definitive = cause instanceof GroupRequestError && cause.status >= 400 && cause.status < 500 && cause.status !== 401;
      if (creating && !definitive) {
        setUncertain(true);
        setMessage('생성 결과를 확인하지 못했어요. 같은 요청으로 다시 확인하거나 내 그룹 목록을 확인해 주세요.');
      } else {
        pending.current = null;
        setUncertain(false);
        if (cause instanceof GroupRequestError && cause.code === 'INVALID_GROUP_PHOTO') uploaded.current = undefined;
        const detail = cause instanceof GroupRequestError ? errors[cause.code ?? ''] : undefined;
        setMessage(detail ?? (creating ? '그룹을 만들지 못했어요. 입력 항목을 확인해 주세요.' : '사진을 업로드하지 못했어요. 다시 시도해 주세요.'));
      }
      if (cause instanceof GroupRequestError && cause.status === 401) void onExpired();
    } finally {
      clearTimeout(timer);
      if (request.current === controller) { request.current = null; setBusy(false); }
    }
  }

  if (createdId !== undefined) return <Redirect href={{ pathname: '/groups/[id]', params: { id: String(createdId) } }} />;
  return <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <ThemedText type="smallBold">그룹 사진 (선택)</ThemedText>
    <Pressable accessibilityRole="button" accessibilityLabel="그룹 사진 선택" disabled={disabled} onPress={() => void choosePhoto()}>
      {photo ? <Image source={photo.uri} contentFit="cover" style={styles.preview} />
        : <ThemedView type="backgroundElement" style={styles.preview}><ThemedText>사진 추가</ThemedText></ThemedView>}
    </Pressable>
    {photo && <Button title="선택한 사진 삭제" disabled={disabled} onPress={() => {
      setPhoto(undefined); uploaded.current = undefined; setPhotoError('');
    }} />}
    {!!photoError && <ThemedText accessibilityRole="alert" style={styles.error}>{photoError}</ThemedText>}
    <ThemedText type="smallBold">그룹명 · {nameLength}/20</ThemedText>
    <TextInput accessibilityLabel="그룹명" placeholder="그룹명을 입력해 주세요." placeholderTextColor={theme.textSecondary}
      style={input} value={name} editable={!disabled} onChangeText={(value) => setName([...value].slice(0, 20).join(''))} />
    {nameLength === 1 && <ThemedText style={styles.error}>그룹명은 2~20자로 입력해 주세요.</ThemedText>}
    <ThemedText type="smallBold">소개 (선택) · {[...description].length}/200</ThemedText>
    <TextInput accessibilityLabel="그룹 소개" value={description} multiline editable={!disabled} style={[input, styles.bio]}
      onChangeText={(value) => setDescription([...value].slice(0, 200).join(''))} />
    <ThemedText type="smallBold">활동 지역</ThemedText>
    {regions.some((region) => region.value === regionCode) && <ThemedText>{regions.find((region) => region.value === regionCode)?.label}</ThemedText>}
    <TextInput accessibilityLabel="동네 검색" value={query} onChangeText={setQuery} editable={!disabled} style={input}
      placeholder="동네 이름 검색" placeholderTextColor={theme.textSecondary} />
    {!!query.trim() && regions.filter(({ label }) => label.includes(query.trim())).slice(0, 20).map((region) => (
      <Pressable key={region.value} accessibilityRole="button" disabled={disabled} style={input}
        onPress={() => { setRegionCode(region.value); setQuery(''); }}><ThemedText>{region.label}</ThemedText></Pressable>
    ))}
    {!!query.trim() && !regions.some(({ label }) => label.includes(query.trim())) && <ThemedText>검색 결과가 없어요.</ThemedText>}
    <ThemedText type="smallBold">관심사 · {interestIds.length}/5</ThemedText>
    <View style={styles.choices}>
      {interests.map(({ value, label }) => {
        const selected = interestIds.includes(value);
        return <Pressable key={value} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}
          disabled={disabled || (!selected && interestIds.length >= 5)}
          style={[styles.choice, { backgroundColor: selected ? '#FFF1ED' : theme.backgroundElement }]}
          onPress={() => setInterestIds((ids) => ids.includes(value) ? ids.filter((id) => id !== value) : [...ids, value])}>
          <ThemedText style={selected ? styles.error : undefined}>{label}</ThemedText>
        </Pressable>;
      })}
    </View>
    {!options && (loading ? <ActivityIndicator accessibilityLabel="지역 및 관심사 불러오는 중" />
      : <Button title="선택 목록 다시 시도" onPress={retry} disabled={busy} />)}
    {!!message && <ThemedText accessibilityRole="alert" style={styles.error}>{message}</ThemedText>}
    <Button title={busy ? '처리 중…' : uncertain ? '생성 결과 다시 확인' : '그룹 만들기'}
      disabled={busy || (!valid && !uncertain)} onPress={() => void submit()} />
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  preview: { width: '100%', aspectRatio: 2, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  input: { padding: Spacing.three, borderRadius: 10, minHeight: 44 },
  bio: { minHeight: 96, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  choice: { padding: Spacing.two, borderRadius: 20 },
  error: { color: SignupColors.accentText },
});
