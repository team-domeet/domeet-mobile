import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, Stack, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Button, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { InterestGrid, maxInterests } from '@/components/interest-grid';
import { SignupColors as colors } from '@/constants/theme';
import { SignupPrimaryButton } from '@/features/auth/signup-primary-button';
import { SignupRegionSheet } from '@/features/auth/signup-region-sheet';
import { useMemberSession } from '@/features/auth/member-session';
import { useProfileOptions } from '@/features/auth/signup-options';
import { createGroup, GroupRequestError, uploadGroupPhoto, type GroupDraft } from '@/features/groups/group-api';
import { prepareProfilePhoto } from '@/features/profile/profile-photo-selection';

export default function CreateGroupRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return <View style={styles.screen}>
    <Stack.Screen options={{ title: '', headerShown: true, headerShadowVisible: false, headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background } }} />
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      {session?.type === 'authenticated' ? <CreateGroupForm token={session.accessToken} onExpired={refreshSession} />
        : refreshStatus === 'failed' ? <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
          : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
    </SafeAreaView>
  </View>;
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
  const [choosingRegion, setChoosingRegion] = useState(false);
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
  const disabled = busy || uncertain;
  const regions = options?.regions ?? [];
  const interests = options?.interests ?? [];
  const nameLength = [...name.trim()].length;
  const valid = nameLength >= 2 && nameLength <= 20 && [...description].length <= 200
    && regions.some((region) => region.value === regionCode) && interestIds.length > 0 && interestIds.length <= maxInterests
    && interestIds.every((id) => interests.some((interest) => interest.value === id));
  const region = regions.find((item) => item.value === regionCode);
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
  return <>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Text accessibilityRole="header" style={styles.title}>우리 그룹을 소개해 주세요</Text>
      <View>
        <View style={styles.row}>
          <Pressable accessibilityRole="button" accessibilityLabel={photo ? '그룹 사진 변경' : '그룹 사진 추가'}
            disabled={disabled} onPress={() => void choosePhoto()} style={styles.photoButton}>
            {photo ? <Image source={photo.uri} contentFit="cover" style={styles.preview} /> :
              <Image source={require('@/assets/images/auth/group-create.svg')} style={styles.people} />}
            <View style={styles.badge}><Text style={styles.plus}>+</Text></View>
          </Pressable>
          <View style={styles.photoCopy}>
            <Text style={styles.label}>그룹 사진 <Text style={styles.hint}>(선택)</Text></Text>
            {photo ? <Pressable accessibilityRole="button" disabled={disabled} hitSlop={8} onPress={() => {
              setPhoto(undefined); uploaded.current = undefined; setPhotoError('');
            }}><Text style={styles.error}>사진 삭제</Text></Pressable>
              : <Text style={styles.hint}>그룹을 대표하는 사진을 올려 보세요</Text>}
          </View>
        </View>
        {!!photoError && <Text accessibilityRole="alert" style={styles.error}>{photoError}</Text>}
      </View>
      <View style={styles.field}>
        <FieldLabel title="그룹명" count={nameLength + ' / 20'} />
        <TextInput accessibilityLabel="그룹명, 필수" placeholder="그룹 이름을 입력해 주세요" placeholderTextColor={colors.secondaryText}
          style={styles.input} value={name} editable={!disabled} onChangeText={(value) => setName([...value].slice(0, 20).join(''))} />
        {nameLength === 1 && <Text style={styles.error}>그룹명은 2~20자로 입력해 주세요.</Text>}
      </View>
      <View style={styles.field}>
        <FieldLabel title="그룹 소개" optional count={[...description].length + ' / 200'} />
        <TextInput accessibilityLabel="그룹 소개" value={description} multiline editable={!disabled} style={[styles.input, styles.bio]}
          placeholder="주로 함께 하는 활동을 알려 주세요" placeholderTextColor={colors.secondaryText}
          onChangeText={(value) => setDescription([...value].slice(0, 200).join(''))} />
      </View>
      <View style={styles.field}>
        <FieldLabel title="활동 지역" />
        <Pressable accessibilityRole="button" disabled={disabled || !regions.length} style={[styles.input, styles.region]}
          onPress={() => { Keyboard.dismiss(); setChoosingRegion(true); }}>
          <Text style={[styles.regionName, !region && styles.placeholder]}>{region?.label ?? '주로 만나는 동네를 선택해 주세요'}</Text>
          <View style={styles.arrow} />
        </Pressable>
      </View>
      <View style={styles.field}>
        <FieldLabel title="관심사" count={interestIds.length + ' / ' + maxInterests + '개 선택'} />
        <InterestGrid interests={interests} interestIds={interestIds} setInterestIds={setInterestIds} busy={disabled} />
        {!options && (loading ? <ActivityIndicator accessibilityLabel="지역 및 관심사 불러오는 중" />
          : <Button title="선택 목록 다시 시도" onPress={retry} disabled={busy} />)}
      </View>
    </ScrollView>
    <View style={styles.footer}>
      {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
      <SignupPrimaryButton label={busy ? '처리 중…' : uncertain ? '생성 결과 다시 확인' : '그룹 만들기'}
        busy={busy} disabled={!valid && !uncertain} style={busy || (!valid && !uncertain) ? styles.disabled : undefined}
        onPress={() => void submit()} />
    </View>
    {choosingRegion && <SignupRegionSheet regions={regions} selected={regionCode} allowLocation={false}
      onSelect={(code) => { setRegionCode(code); setChoosingRegion(false); }} onClose={() => setChoosingRegion(false)} />}
  </>;
}

function FieldLabel({ title, optional, count }: { title: string; optional?: boolean; count?: string }) {
  return <View style={styles.row}>
    <Text style={styles.label}>{title} {optional ? <Text style={styles.hint}>(선택)</Text> : <Text style={styles.error}>*</Text>}</Text>
    {count && <Text style={styles.count}>{count}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 20, gap: 24 },
  title: { color: colors.text, fontSize: 26, lineHeight: 36, fontWeight: '700', letterSpacing: -0.9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  photoButton: { width: 76, height: 76, borderRadius: 38, backgroundColor: '#FFF2EF', alignItems: 'center', justifyContent: 'center' },
  preview: { width: 76, height: 76, borderRadius: 38 },
  people: { width: 40, height: 40 },
  badge: { position: 'absolute', right: -2, bottom: -2, backgroundColor: colors.accent, borderRadius: 14,
    width: 28, height: 28, borderWidth: 2, borderColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  plus: { color: colors.background, fontSize: 21, lineHeight: 23, fontWeight: '600' },
  photoCopy: { flex: 1, gap: 5 },
  field: { gap: 10 },
  label: { color: colors.text, fontWeight: '700', fontSize: 16 },
  hint: { color: colors.secondaryText, fontSize: 14, fontWeight: '400', letterSpacing: -0.35 },
  count: { marginLeft: 'auto', color: colors.secondaryText, fontSize: 13 },
  input: { backgroundColor: colors.fieldBackground, color: colors.text, paddingHorizontal: 14, paddingVertical: 11,
    borderRadius: 10, minHeight: 48, fontSize: 16 },
  bio: { minHeight: 88, textAlignVertical: 'top' },
  region: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  regionName: { flex: 1, color: colors.text, fontSize: 16 },
  placeholder: { color: colors.secondaryText },
  arrow: { width: 9, height: 9, borderColor: colors.secondaryText, borderBottomWidth: 1.5, borderRightWidth: 1.5,
    transform: [{ rotate: '45deg' }], marginRight: 4, marginBottom: 4 },
  footer: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16, gap: 8 },
  disabled: { backgroundColor: '#D5D6D9' },
  error: { color: colors.accentText },
});
