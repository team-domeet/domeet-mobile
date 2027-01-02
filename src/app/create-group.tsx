import { SettingsButton as Button } from '@/components/settings-ui';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams, Redirect, Stack, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { InterestGrid, maxInterests } from '@/components/interest-grid';
import { SignupColors as colors } from '@/constants/theme';
import { SignupPrimaryButton } from '@/features/auth/signup-primary-button';
import { SignupRegionSheet } from '@/features/auth/signup-region-sheet';
import { useMemberSession } from '@/features/auth/member-session';
import { useProfileOptions } from '@/features/auth/signup-options';
import { coverRatio } from '@/features/groups/detail-view';
import { GroupPhoto, groupPhotoPosition } from '@/features/groups/group-photo';
import { useGroupResource } from '@/features/groups/use-group-resource';
import { getGroupDetail, getGroupManagement, updateGroup, type GroupDetail, createGroup, GroupRequestError, uploadGroupPhoto, type GroupDraft } from '@/features/groups/group-api';
import { prepareProfilePhoto } from '@/features/profile/profile-photo-selection';

export default function CreateGroupRoute() {
  const { editGroupId } = useLocalSearchParams<{ editGroupId?: string }>();
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return <View style={styles.screen}>
    <Stack.Screen options={{ title: '', headerShown: true, headerShadowVisible: false, headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background } }} />
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      {session?.type === 'authenticated' ? (editGroupId === undefined
          ? <CreateGroupForm token={session.accessToken} onExpired={refreshSession} />
          : <EditGroup token={session.accessToken} id={Number(editGroupId)} onExpired={refreshSession} />)
        : refreshStatus === 'failed' ? <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
          : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
    </SafeAreaView>
  </View>;
}

const errors: Record<string, string> = {
  GROUP_UPDATE_FORBIDDEN: '그룹장 권한이 변경됐어요. 그룹 상세에서 권한을 확인해 주세요.',
  GROUP_NOT_FOUND: '더 이상 수정할 수 없는 그룹이에요.',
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

type FormProps = { token: string; onExpired: () => Promise<void> };

function EditGroup({ token, id, onExpired }: FormProps & { id: number }) {
  const load = useCallback(async (signal: AbortSignal) => {
    if (!Number.isSafeInteger(id) || id < 1) throw new GroupRequestError(404);
    const rights = await getGroupManagement(token, id, signal);
    if (!rights.canManage) throw new GroupRequestError(403);
    return getGroupDetail(token, id, signal);
  }, [token, id]);
  const { state, reload } = useGroupResource(load, onExpired);
  if (state.status === 'loading') return <ActivityIndicator accessibilityLabel="그룹 정보 불러오는 중" />;
  if (state.status !== 'ready') return <View style={styles.content}>
    <Text style={styles.error}>{state.status === 'unavailable' ? '그룹을 수정할 권한이 없어요.' : '그룹 정보를 불러오지 못했어요.'}</Text>
    <Button title="다시 확인" onPress={reload} />
  </View>;
  return <CreateGroupForm key={id} initial={state.data} token={token} onExpired={onExpired} />;
}

function CreateGroupForm({ token, onExpired, initial }: FormProps & { initial?: GroupDetail }) {
  const [existingPhoto, setExistingPhoto] = useState(initial?.profileImageKey);
  const { options, loading, retry } = useProfileOptions(true);
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [regionCode, setRegionCode] = useState(initial?.region.code ?? '');
  const [choosingRegion, setChoosingRegion] = useState(false);
  const [interestIds, setInterestIds] = useState<number[]>(initial?.interests.map(item => item.id) ?? []);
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
  // 동네 목록을 받기 전에도 수정 중인 그룹의 기존 동네를 보여준다.
  const regionName = region?.label ?? (initial && regionCode === initial.region.code ? initial.region.name : undefined);
  const changed = initial
    ? name.trim() !== initial.name || description.trim() !== (initial.description ?? '').trim()
      || regionCode !== initial.region.code || !!photo || existingPhoto !== initial.profileImageKey
      || interestIds.length !== initial.interests.length || initial.interests.some((item) => !interestIds.includes(item.id))
    : !!(name.trim() || description.trim() || regionCode || interestIds.length || photo);
  const [leaving, setLeaving] = useState(false);
  // 수정 화면은 바뀐 내용이 있어야 저장할 수 있다.
  const blocked = (!valid && !uncertain) || (!!initial && !changed);
  usePreventRemove(createdId === undefined && (busy || (changed && !leaving)), ({ repeat }) => {
    if (busy) return;
    Alert.alert(initial ? '수정을 그만둘까요?' : '그룹 만들기를 그만둘까요?',
      initial ? '변경한 내용은 저장되지 않아요.' : '입력한 내용은 저장되지 않아요.', [
        { text: initial ? '계속 수정' : '계속 만들기', style: 'cancel' },
        { text: '나가기', style: 'destructive', onPress: () => { setLeaving(true); repeat(); } },
      ]);
  });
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
          name: name.trim(), description: description.trim() || null, profileImageKey: uploaded.current ?? existingPhoto ?? null,
          regionCode, interestIds: [...interestIds],
        }};
      }
      if (initial) {
        await updateGroup(token, initial.id, pending.current.draft, controller.signal);
        if (request.current === controller) setCreatedId(initial.id);
        return;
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
      if (initial && !definitive) {
        pending.current = null;
        setMessage('저장 결과를 확인할 수 없어요. 그룹 상세에서 변경 사항을 확인해 주세요.');
      } else if (creating && !definitive) {
        setUncertain(true);
        setMessage('생성 결과를 확인하지 못했어요. 같은 요청으로 다시 확인하거나 내 그룹 목록을 확인해 주세요.');
      } else {
        pending.current = null;
        setUncertain(false);
        if (cause instanceof GroupRequestError && cause.code === 'INVALID_GROUP_PHOTO') uploaded.current = undefined;
        const detail = cause instanceof GroupRequestError ? errors[cause.code ?? ''] : undefined;
        setMessage(detail ?? (initial ? '수정 권한과 입력 내용을 다시 확인해 주세요.' : creating ? '그룹을 만들지 못했어요. 입력 항목을 확인해 주세요.' : '사진을 업로드하지 못했어요. 다시 시도해 주세요.'));
      }
      if (cause instanceof GroupRequestError && cause.status === 401) void onExpired();
    } finally {
      clearTimeout(timer);
      if (request.current === controller) { request.current = null; setBusy(false); }
    }
  }

  useEffect(() => {
    if (initial && createdId !== undefined && !busy) {
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/groups/[id]', params: { id: String(createdId) } });
    }
  }, [initial, createdId, busy]);

  if (!initial && createdId !== undefined) return <Redirect href={{ pathname: '/groups/[id]', params: { id: String(createdId) } }} />;
  return <>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Text accessibilityRole="header" style={styles.title}>{initial ? '그룹 정보 수정' : '어떤 그룹을 만들까요?'}</Text>
      <View style={styles.photoSection}>
        <Pressable accessibilityRole="button" accessibilityLabel={photo || existingPhoto ? '그룹 사진 변경' : '그룹 사진 추가, 선택'}
          disabled={disabled} onPress={() => void choosePhoto()} style={styles.photoAction}>
          <View style={photo || existingPhoto ? styles.coverFrame : styles.photoButton}>
            {photo ? <Image source={photo.uri} contentFit="cover" contentPosition={groupPhotoPosition} style={styles.cover} /> :
              initial && existingPhoto ? <GroupPhoto groupId={initial.id} token={token} photoKey={existingPhoto}
                name={initial.name} style={styles.cover} /> :
              <Image source={require('@/assets/images/auth/group-create.svg')} style={styles.people} />}
            <View style={styles.badge}><Text style={styles.plus}>+</Text></View>
          </View>
          <Text style={styles.label}>{photo || existingPhoto ? '사진 변경' : '사진 추가'} <Text style={styles.hint}>(선택)</Text></Text>
          {(photo || existingPhoto) && <Text style={styles.hint}>그룹 상세에서는 이렇게 보여요.</Text>}
        </Pressable>
        {(photo || existingPhoto) && <Pressable accessibilityRole="button" disabled={disabled} hitSlop={8} onPress={() => {
          setExistingPhoto(null); setPhoto(undefined); uploaded.current = undefined; setPhotoError('');
        }}><Text style={styles.error}>사진 삭제</Text></Pressable>}
        {!!photoError && <Text accessibilityRole="alert" style={styles.error}>{photoError}</Text>}
      </View>
      <View style={styles.field}>
        <FieldLabel title="그룹 이름" count={nameLength + ' / 20'} />
        <TextInput accessibilityLabel="그룹 이름, 필수" placeholder="예) 주말엔 맛집 탐방" placeholderTextColor={colors.secondaryText}
          style={styles.input} value={name} editable={!disabled} onChangeText={(value) => setName([...value].slice(0, 20).join(''))} />
        {nameLength === 1 && <Text style={styles.error}>그룹 이름은 2~20자로 입력해 주세요.</Text>}
      </View>
      <View style={styles.field}>
        <FieldLabel title="한 줄 소개" optional count={[...description].length + ' / 200'} />
        <TextInput accessibilityLabel="한 줄 소개" value={description} multiline editable={!disabled} style={[styles.input, styles.bio]}
          placeholder="어떤 친구들이 모인 그룹인가요?" placeholderTextColor={colors.secondaryText}
          onChangeText={(value) => setDescription([...value].slice(0, 200).join(''))} />
      </View>
      <View style={styles.field}>
        <FieldLabel title="활동 동네" />
        <Pressable accessibilityRole="button" disabled={disabled || !regions.length} style={[styles.input, styles.region]}
          onPress={() => { Keyboard.dismiss(); setChoosingRegion(true); }}>
          <Text style={[styles.regionName, !regionName && styles.placeholder]}>{regionName ?? '동네 선택'}</Text>
          <View style={styles.arrow} />
        </Pressable>
      </View>
      <View style={styles.field}>
        <FieldLabel title="우리 그룹의 관심사" count={interestIds.length + ' / ' + maxInterests + '개 선택'} />
        <InterestGrid interests={interests} interestIds={interestIds} setInterestIds={setInterestIds} busy={disabled} />
        {!options && (loading ? <ActivityIndicator accessibilityLabel="지역 및 관심사 불러오는 중" />
          : <Button title="선택 목록 다시 시도" onPress={retry} disabled={busy} />)}
      </View>
    </ScrollView>
    <View style={styles.footer}>
      {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
      <SignupPrimaryButton label={busy ? '처리 중…' : initial ? '수정 내용 저장' : uncertain ? '생성 결과 다시 확인' : '그룹 만들기'}
        busy={busy} disabled={blocked} style={busy || blocked ? styles.disabled : undefined}
        onPress={() => void submit()} />
    </View>
    {choosingRegion && <SignupRegionSheet regions={regions} selected={regionCode}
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
  photoButton: { width: 92, height: 92, borderRadius: 46, backgroundColor: '#FFF2EF', alignItems: 'center', justifyContent: 'center' },
  coverFrame: { width: '100%', aspectRatio: coverRatio, borderRadius: 16, backgroundColor: '#FFF2EF' },
  cover: { width: '100%', height: '100%', aspectRatio: undefined, borderRadius: 16 },
  people: { width: 40, height: 40 },
  badge: { position: 'absolute', right: -2, bottom: -2, backgroundColor: colors.accent, borderRadius: 14,
    width: 28, height: 28, borderWidth: 2, borderColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  plus: { color: colors.background, fontSize: 21, lineHeight: 23, fontWeight: '600' },
  photoSection: { alignItems: 'center', gap: 12 },
  photoAction: { alignSelf: 'stretch', alignItems: 'center', gap: 10 },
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
