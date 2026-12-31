import * as ImagePicker from 'expo-image-picker';
import { usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { NeighborhoodField } from '@/components/neighborhood-field';
import { SignupColors } from '@/constants/theme';
import { InterestGrid, maxInterests } from '@/components/interest-grid';
import { DiscoveryIcon } from '@/components/discovery-icon';
import { SettingsButton as Button } from '@/components/settings-ui';
import { SignupRegionSheet } from '@/features/auth/signup-region-sheet';
import { SignupPrimaryButton } from '@/features/auth/signup-primary-button';
import { useProfileOptions } from '@/features/auth/signup-options';
import { resolveRegionCode } from '@/features/groups/group-api';
import { useTheme } from '@/hooks/use-theme';

import { getMyProfileEdit, ProfileNicknameError, updateMyProfile, uploadMyProfilePhoto, type MyProfile, type MyProfileEdit } from './my-profile-api';
import { myProfilePhotoEndpoint, ProfilePhoto } from './profile-photo';
import { prepareProfilePhoto } from './profile-photo-selection';

type Props = {
  token: string;
  onExpired: () => Promise<void>;
  onCancel: () => void;
  onSaved: (profile: MyProfile) => void;
};

export function MyProfileEditor(props: Props) {
  const { token, onExpired, onCancel } = props;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; data: MyProfileEdit | 'unavailable' | 'failed' }>();
  const data = result?.attempt === attempt ? result.data : undefined;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 12_000);
    void getMyProfileEdit(token, controller.signal).then((value) => {
      if (!active) return;
      if (value === 'expired') {
        setResult({ attempt, data: 'unavailable' });
        return onExpired();
      }
      setResult({ attempt, data: value === 'invalid' ? 'failed' : value });
    }).catch(() => {
      if (active) setResult({ attempt, data: 'failed' });
    }).finally(() => clearTimeout(timer));
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [attempt, onExpired, token]);

  if (data && typeof data === 'object') return <ProfileForm {...props} initial={data} />;
  return (
    <View style={styles.content}>
      {data ? <ThemedText accessibilityRole="alert">{data === 'unavailable'
        ? '프로필을 수정할 수 없어요.' : '프로필 정보를 불러오지 못했어요.'}</ThemedText>
        : <ActivityIndicator accessibilityLabel="프로필 수정 정보 불러오는 중" />}
      {data === 'failed' && <Button title="다시 시도" onPress={() => setAttempt((value) => value + 1)} />}
      <Button title="돌아가기" onPress={onCancel} />
    </View>
  );
}

function ProfileForm({ initial, token, onExpired, onCancel, onSaved }: Props & { initial: MyProfileEdit }) {
  const { profile } = initial;
  const { options, loading: loadingOptions, retry: retryOptions } = useProfileOptions(true);
  const regions = options?.regions ?? [];
  const activeInterests = options?.interests ?? [];
  const [nickname, setNickname] = useState(profile.nickname);
  const [gender, setGender] = useState(initial.gender);
  const [bio, setBio] = useState(profile.bio ?? '');
  const [regionCode, setRegionCode] = useState(profile.region.code);
  const [choosingRegion, setChoosingRegion] = useState(false);
  const [interestIds, setInterestIds] = useState(() => profile.interests.map(({ id }) => id));
  const [photo, setPhoto] = useState<Awaited<ReturnType<typeof prepareProfilePhoto>>>();
  const uploadedPhotoId = useRef<string | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const picking = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [nicknameRejected, setNicknameRejected] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const theme = useTheme();
  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }];
  const dirty = nickname !== profile.nickname || gender !== initial.gender || bio !== (profile.bio ?? '') ||
    regionCode !== profile.region.code || Boolean(photo) || interestIds.length !== profile.interests.length ||
    profile.interests.some(({ id }) => !interestIds.includes(id));

  usePreventRemove(dirty || busy, () => {
    if (!busy) setConfirming(true);
  });
  useEffect(() => () => request.current?.abort(), []);

  const selectedRegion = regions.find(({ value }) => value === regionCode)?.label ?? profile.region.name;
  const interests = [...activeInterests];
  for (const { id, name } of profile.interests) {
    if (interestIds.includes(id) && !activeInterests.some(option => option.value === id)) {
      interests.push({ value: id, label: name });
    }
  }

  const nameLength = [...nickname.trim()].length;
  const nicknameError = nameLength < 2 || nameLength > 12 ? '닉네임은 2~12자로 입력해 주세요.'
    : nicknameRejected ? '사용할 수 없는 닉네임이에요. 다른 닉네임을 입력해 주세요.' : '';
  const regionError = regions.length > 0 && !regions.some(({ value }) => value === regionCode);
  const interestError = !interestIds.length || interestIds.length > maxInterests
    || (activeInterests.length > 0 && interestIds.some((id) => !activeInterests.some(({ value }) => value === id)));
  const bioError = bio.length > 150;
  const validOptions = regions.length > 0 && activeInterests.length > 0 && !regionError && !interestError;
  const canSave = dirty && validOptions && !nicknameError && !bioError && Boolean(photo || profile.profileImageKey);

  async function pickPhoto() {
    if (picking.current || request.current) return;
    picking.current = true;
    setBusy(true);
    setPhotoError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (result.canceled) return;
      const selected = await prepareProfilePhoto(result.assets[0]);
      uploadedPhotoId.current = undefined;
      setPhoto(selected);
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : '사진을 읽을 수 없어요.');
    } finally {
      picking.current = false;
      setBusy(false);
    }
  }

  async function save() {
    if (request.current || picking.current || busy || !canSave) return;
    const name = nickname.trim();
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 30_000);
    setBusy(true);
    setMessage('');
    setPhotoError('');
    try {
      if (photo && !uploadedPhotoId.current) {
        const form = new FormData();
        form.append('photo', photo.file);
        const uploaded = await uploadMyProfilePhoto(token, form, controller.signal);
        if (uploaded === 'expired') return await onExpired();
        if (typeof uploaded !== 'object' || !uploaded.photoId) {
          setPhotoError('사진을 업로드하지 못했어요. 다시 확인해 주세요.');
          return;
        }
        uploadedPhotoId.current = uploaded.photoId;
      }
      const saved = await updateMyProfile(token, {
        nickname: name, gender, bio: bio.trim() || null, regionCode, interestIds, photoId: uploadedPhotoId.current,
      }, controller.signal);
      if (saved === 'expired') return await onExpired();
      if (saved === 'invalid') {
        uploadedPhotoId.current = undefined;
        setMessage('입력한 정보와 사진을 확인해 주세요.');
      } else if (saved === 'unavailable') {
        setMessage('프로필을 수정할 수 없어요.');
      } else {
        onSaved(saved.profile);
      }
    } catch (error) {
      if (error instanceof ProfileNicknameError) setNicknameRejected(true);
      else setMessage('프로필을 저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      request.current = null;
      clearTimeout(timer);
      setBusy(false);
    }
  }

  return (
    <>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        <Pressable accessibilityRole="button" accessibilityLabel="프로필 사진 변경" disabled={busy}
          style={styles.avatar} onPress={() => void pickPhoto()}>
          {photo ? <Image source={{ uri: photo.uri }} style={styles.photo} /> :
            <ProfilePhoto key={profile.profileImageKey} uri={myProfilePhotoEndpoint()} token={token}
              label="현재 프로필 사진" size={96} />}
          <View style={styles.cameraBadge}>
            <View style={styles.camera}><View style={styles.lens} /></View>
          </View>
        </Pressable>
        {photo && <Pressable accessibilityRole="button" disabled={busy} style={styles.undo} onPress={() => {
          uploadedPhotoId.current = undefined;
          setPhoto(undefined);
          setPhotoError('');
        }}>
          <ThemedText type="small" themeColor="textSecondary">사진 변경 취소</ThemedText>
        </Pressable>}
        {!!photoError && <ThemedText accessibilityRole="alert" style={styles.error}>{photoError}</ThemedText>}

        <View style={styles.field}>
          <FieldTitle title="닉네임" hint={nameLength + '/12'} />
          <TextInput accessibilityLabel="닉네임" value={nickname} onChangeText={value => {
            setNickname(value);
            setNicknameRejected(false);
          }} editable={!busy} style={inputStyle} />
          {!!nicknameError && <ThemedText accessibilityRole="alert" style={styles.error}>{nicknameError}</ThemedText>}
        </View>
        <View style={styles.field}>
          <FieldTitle title="출생 연도" />
          <View accessible accessibilityState={{ disabled: true }}
            accessibilityLabel={'출생 연도 ' + (initial.birthYear ? initial.birthYear + '년' : '정보 없음') + ', 수정 불가'}
            style={[styles.input, styles.row, { backgroundColor: theme.backgroundSelected }]}>
            <ThemedText themeColor="textSecondary" style={{ flex: 1 }}>
              {initial.birthYear ? initial.birthYear + '년' : '정보 없음'}
            </ThemedText>
            <DiscoveryIcon name="lock" size={19} color={theme.textSecondary} />
          </View>
        </View>
        <View style={styles.field}>
          <FieldTitle title="성별" />
          <View style={styles.row}>
            {(['MALE', 'FEMALE'] as const).map(value => {
              const selected = gender === value;
              return (
                <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                  disabled={busy} onPress={() => setGender(value)}
                  style={[styles.gender, { backgroundColor: theme.backgroundElement }, selected && styles.selected]}>
                  <ThemedText style={selected && styles.accent}>{value === 'MALE' ? '남성' : '여성'}</ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>
        {(!regions.length || !activeInterests.length) && (
          loadingOptions ? <ActivityIndicator accessibilityLabel="지역 및 관심사 불러오는 중" /> : (
            <>
              <ThemedText accessibilityRole="alert">지역 또는 관심사 목록을 사용할 수 없어요.</ThemedText>
              <Button title="목록 다시 시도" onPress={retryOptions} disabled={busy} />
            </>
          )
        )}
        <View style={styles.field}>
          <FieldTitle title="동네" />
          <NeighborhoodField value={selectedRegion} disabled={busy || !regions.length}
            expanded={choosingRegion} onOpen={() => setChoosingRegion(true)} />
          {regionError && <ThemedText accessibilityRole="alert" style={styles.error}>현재 사용할 수 있는 동네를 다시 선택해 주세요.</ThemedText>}
        </View>
        <View style={styles.field}>
          <FieldTitle title="관심사" hint={interestIds.length + '/' + maxInterests} />
          <InterestGrid interests={interests} interestIds={interestIds} setInterestIds={setInterestIds} busy={busy} />
          {interestError && <ThemedText accessibilityRole="alert" style={styles.error}>현재 선택할 수 있는 관심사를 1~5개 선택해 주세요.</ThemedText>}
        </View>
        <View style={styles.field}>
          <FieldTitle title="소개" hint={bio.length + '/150'} />
          <TextInput accessibilityLabel="소개" value={bio} onChangeText={setBio} editable={!busy}
            placeholder="나를 간단히 소개해 주세요" placeholderTextColor={theme.textSecondary}
            multiline maxLength={150} style={[inputStyle, styles.bio]} />
          {bioError && <ThemedText accessibilityRole="alert" style={styles.error}>소개는 150자 이내로 입력해 주세요.</ThemedText>}
        </View>
        {!!message && <ThemedText accessibilityRole="alert" style={styles.error}>{message}</ThemedText>}
      </ScrollView>
      <View style={[styles.footer, { borderColor: theme.backgroundElement }]}>
        <Button title="취소" disabled={busy} onPress={() => dirty ? setConfirming(true) : onCancel()} />
        <SignupPrimaryButton style={{ flex: 1 }} label={busy ? '처리 중…' : '저장'} disabled={busy || !canSave}
          onPress={() => void save()} />
      </View>
      {confirming && (
        <Modal transparent animationType="fade" onRequestClose={() => setConfirming(false)}>
          <View style={styles.overlay}>
            <View style={[styles.dialog, { backgroundColor: theme.background }]}>
              <ThemedText accessibilityRole="header" style={styles.question}>저장하지 않고 나가시겠어요?</ThemedText>
              <SignupPrimaryButton label="계속 수정" onPress={() => setConfirming(false)} />
              <Button title="변경 취소" onPress={onCancel} />
            </View>
          </View>
        </Modal>
      )}
      {choosingRegion && <SignupRegionSheet regions={regions} selected={regionCode}
        resolveLocation={(longitude, latitude, signal) => resolveRegionCode(token, longitude, latitude, signal)}
        onClose={() => setChoosingRegion(false)}
        onSelect={value => { setRegionCode(value); setChoosingRegion(false); }} />}
    </>
  );
}

function FieldTitle({ title, hint }: { title: string; hint?: string }) {
  return <View style={styles.row}>
    <ThemedText style={styles.label}>{title}</ThemedText>
    {!!hint && <ThemedText type="small" themeColor="textSecondary">{hint}</ThemedText>}
  </View>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28, gap: 20, width: '100%', maxWidth: 480, alignSelf: 'center' },
  field: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flex: 1, fontSize: 15, fontWeight: '700' },
  input: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10, fontSize: 16 },
  bio: { minHeight: 96, textAlignVertical: 'top' },
  avatar: { alignSelf: 'center' },
  photo: { width: 96, height: 96, borderRadius: 48 },
  cameraBadge: { position: 'absolute', right: 0, bottom: 0, width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#FFF', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FF6247' },
  camera: { width: 17, height: 13, borderWidth: 1.5, borderColor: '#FFF', borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  lens: { width: 6, height: 6, borderWidth: 1, borderColor: '#FFF', borderRadius: 3 },
  undo: { alignSelf: 'center', padding: 8, marginVertical: -10 },
  gender: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', borderRadius: 10 },
  selected: { backgroundColor: '#FFF1ED', borderColor: SignupColors.accent },
  accent: { color: SignupColors.accentText, fontWeight: '700' },
  error: { color: SignupColors.accentText, fontSize: 14 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: 'rgba(0,0,0,0.4)' },
  dialog: { width: '100%', maxWidth: 350, padding: 22, gap: 10, borderRadius: 22 },
  question: { textAlign: 'center', fontSize: 18, fontWeight: '700', marginVertical: 10 },
  footer: { flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 12, gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
});
