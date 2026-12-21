import * as ImagePicker from 'expo-image-picker';
import { usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Button, Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useProfileOptions } from '@/features/auth/signup-options';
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
  const [regionQuery, setRegionQuery] = useState('');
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
  const query = regionQuery.trim();
  const regionMatches = query ? regions.filter(({ label }) => label.includes(query)).slice(0, 12) : [];
  const interests = new Map(profile.interests.map(({ id, name }) => [id, name]));
  for (const { value, label } of activeInterests) interests.set(value, label);

  const nameLength = [...nickname.trim()].length;
  const nicknameError = nameLength < 2 || nameLength > 12 ? '닉네임은 2~12자로 입력해 주세요.'
    : nicknameRejected ? '사용할 수 없는 닉네임이에요. 다른 닉네임을 입력해 주세요.' : '';
  const regionError = regions.length > 0 && !regions.some(({ value }) => value === regionCode);
  const interestError = !interestIds.length || interestIds.length > 5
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

  if (confirming) {
    return (
      <View style={styles.content}>
        <ThemedText>저장하지 않고 나가시겠어요?</ThemedText>
        <Button title="변경 취소" onPress={onCancel} />
        <Button title="계속 수정" onPress={() => setConfirming(false)} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ThemedText type="subtitle">프로필 수정</ThemedText>
      <ThemedText type="smallBold">출생 연도</ThemedText>
      <View style={inputStyle} accessible accessibilityLabel={'출생 연도 ' + (initial.birthYear ?? '정보 없음') + ', 수정 불가'}>
        <ThemedText themeColor="textSecondary">🔒 {initial.birthYear ? initial.birthYear + '년' : '정보 없음'}</ThemedText>
      </View>
      {photo ? <Image source={{ uri: photo.uri }} accessibilityLabel="선택한 프로필 사진" style={styles.photo} /> :
        <ProfilePhoto key={profile.profileImageKey} uri={myProfilePhotoEndpoint()} token={token} label="현재 프로필 사진" size={88} />}
      <Button title="사진 교체" disabled={busy} onPress={() => void pickPhoto()} />
      {photo && <Button title="선택한 사진 취소" disabled={busy} onPress={() => {
        uploadedPhotoId.current = undefined;
        setPhoto(undefined);
        setPhotoError('');
      }} />}
      {!!photoError && <ThemedText accessibilityRole="alert" style={styles.error}>{photoError}</ThemedText>}
      <ThemedText type="smallBold">닉네임</ThemedText>
      <TextInput accessibilityLabel="닉네임" value={nickname} onChangeText={(value) => {
        setNickname(value);
        setNicknameRejected(false);
      }} editable={!busy} style={inputStyle} />
      {!!nicknameError && <ThemedText accessibilityRole="alert" style={styles.error}>{nicknameError}</ThemedText>}
      <ThemedText type="smallBold">성별</ThemedText>
      <View style={styles.choices}>
        <Choice label="남성" selected={gender === 'MALE'} disabled={busy} onPress={() => setGender('MALE')} />
        <Choice label="여성" selected={gender === 'FEMALE'} disabled={busy} onPress={() => setGender('FEMALE')} />
      </View>
      {(!regions.length || !activeInterests.length) && (
        loadingOptions ? <ActivityIndicator accessibilityLabel="지역 및 관심사 불러오는 중" /> : (
          <>
            <ThemedText accessibilityRole="alert">지역 또는 관심사 목록을 사용할 수 없어요.</ThemedText>
            <Button title="목록 다시 시도" onPress={retryOptions} disabled={busy} />
          </>
        )
      )}

      <ThemedText type="smallBold">동네 · {selectedRegion}</ThemedText>
      {regionError && <ThemedText accessibilityRole="alert" style={styles.error}>현재 사용할 수 있는 동네를 다시 선택해 주세요.</ThemedText>}
      {regions.length > 0 && (
        <TextInput accessibilityLabel="동네 검색" placeholder="동네 이름 검색" placeholderTextColor={theme.textSecondary}
          value={regionQuery} onChangeText={setRegionQuery} editable={!busy} style={inputStyle} />
      )}
      {query && regionMatches.length === 0 && <ThemedText>검색 결과가 없어요.</ThemedText>}
      {regionMatches.map(({ value, label }) => (
        <Choice key={value} label={label} selected={value === regionCode} disabled={busy} onPress={() => {
          setRegionCode(value);
          setRegionQuery('');
        }} />
      ))}
      <ThemedText type="smallBold">관심사 · {interestIds.length}/5</ThemedText>
      {interestError && <ThemedText accessibilityRole="alert" style={styles.error}>현재 선택할 수 있는 관심사를 1~5개 선택해 주세요.</ThemedText>}
      <View style={styles.choices}>
        {[...interests].map(([id, label]) => (
          <Choice key={id} label={label} selected={interestIds.includes(id)}
            disabled={busy || (!interestIds.includes(id) && (interestIds.length >= 5 || !activeInterests.some(({ value }) => value === id)))}
            onPress={() => setInterestIds((ids) => ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id])} />
        ))}
      </View>
      <ThemedText type="smallBold">소개</ThemedText>
      <TextInput accessibilityLabel="소개" value={bio} onChangeText={setBio} editable={!busy} multiline maxLength={150} style={inputStyle} />
      {bioError && <ThemedText accessibilityRole="alert" style={styles.error}>소개는 150자 이내로 입력해 주세요.</ThemedText>}
      {!!message && <ThemedText accessibilityRole="alert" style={styles.error}>{message}</ThemedText>}
      <Button title={busy ? '처리 중…' : '저장'} disabled={busy || !canSave} onPress={() => void save()} />
      <Button title="취소" disabled={busy} onPress={() => dirty ? setConfirming(true) : onCancel()} />
    </ScrollView>
  );
}

function Choice({ label, selected, disabled, onPress }: {
  label: string; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} onPress={onPress} disabled={disabled}
      style={[styles.input, { backgroundColor: selected ? theme.backgroundSelected : theme.backgroundElement }]}>
      <ThemedText type={selected ? 'smallBold' : 'small'}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.two },
  input: { minHeight: 44, justifyContent: 'center', padding: Spacing.two, borderRadius: Spacing.two },
  photo: { width: 88, height: 88, borderRadius: 44 },
  error: { color: '#D9462F' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
