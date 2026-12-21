import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors } from '@/constants/theme';
import { prepareProfilePhoto } from '@/features/profile/profile-photo-selection';

import { LoginDestinationScreen } from './login-destination-screen';
import { signupRoutes } from './login-preview';
import { completeSignup, saveSignupProfile, SignupRequestError, uploadSignupPhoto, type ProfileDraft } from './signup-completion-api';
import { signupInterests, signupRegions, useProfileOptions } from './signup-options';
import { matchSignupRegion } from './signup-region-match';
import { SignupPrimaryButton } from './signup-primary-button';
import { useSignupSession } from './signup-session';

const maxInterests = 5;
const interestIcons = new Map([
  ['맛집', '🍔'], ['카페', '☕'], ['영화', '🎬'], ['여행', '✈️'],
  ['운동', '🏃'], ['게임', '🎮'], ['음악', '🎵'], ['술자리', '🍻'],
  ['전시', '🎨'], ['독서', '📚'], ['캠핑', '🏕️'], ['스포츠', '⚽'],
  ['요리', '🍳'], ['사진', '📷'], ['반려동물', '🐶'], ['노래방', '🎤'],
]);
const previewInterests = [...interestIcons.keys()].map((label, index) => ({ label, value: index + 1 }));

function errorMessage(error: unknown) {
  if (error instanceof SignupRequestError) {
    if (error.code === 'NICKNAME_NOT_ALLOWED') return '사용할 수 없는 닉네임이에요. 다른 닉네임을 입력해 주세요.';
    if (error.status === 413) return '사진은 10MB 이하로 선택해 주세요.';
    if (error.status === 400) return '선택한 사진과 입력 항목을 확인해 주세요.';
    if (error.status === 409) return '가입 단계가 변경됐어요. 같은 소셜 계정으로 다시 로그인해 주세요.';
    if (error.status === 0) return '가입 서버 주소를 확인해 주세요.';
  }
  return '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export function SignupCompletionScreen({ step }: { step: 'profile' | 'interests' }) {
  const { session, setSession } = useSignupSession();
  const { options, loading: loadingOptions, retry: retryOptions } = useProfileOptions(Boolean(session && session.type !== 'preview'));
  const regions = session?.type === 'preview' ? signupRegions : options?.regions ?? [];
  const interests = session?.type === 'preview' ? (signupInterests.length ? signupInterests : previewInterests) : options?.interests ?? [];
  const [photo, setPhoto] = useState<Awaited<ReturnType<typeof prepareProfilePhoto>>>();
  const [photoId, setPhotoId] = useState<string>();
  const [nickname, setNickname] = useState('');
  const [gender, setGender] = useState<ProfileDraft['gender']>();
  const [regionCode, setRegionCode] = useState('');
  const [regionQuery, setRegionQuery] = useState('');
  const [choosingRegion, setChoosingRegion] = useState(false);
  const [suggestedRegion, setSuggestedRegion] = useState<(typeof regions)[number]>();
  const [regionMessage, setRegionMessage] = useState('');
  const [bio, setBio] = useState('');
  const [interestIds, setInterestIds] = useState<number[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(false);
  const request = useRef<AbortController | null>(null);
  const picking = useRef(false);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, [session, step]);

  if (completed) return <LoginDestinationScreen title="가입 완료" description="필수 프로필과 관심사 등록을 완료했어요." />;
  if (!session) return <LoginDestinationScreen title="소셜 로그인이 필요해요" description="가입을 계속하려면 같은 소셜 계정으로 다시 로그인해 주세요." />;

  async function choosePhoto() {
    if (picking.current || request.current) return;
    picking.current = true;
    setBusy(true);
    setMessage('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (result.canceled) return;
      setPhoto(await prepareProfilePhoto(result.assets[0]));
      setPhotoId(undefined);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '사진을 읽을 수 없어요.');
    } finally {
      picking.current = false;
      setBusy(false);
    }
  }

  async function recommendRegion() {
    if (picking.current || request.current) return;
    picking.current = true;
    setBusy(true);
    setSuggestedRegion(undefined);
    setRegionMessage('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setRegionMessage('위치 권한이 없어요. 지역을 직접 선택해 주세요.');
        return;
      }
      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const addresses = await Location.reverseGeocodeAsync(location.coords);
      const suggestion = matchSignupRegion(regions, addresses);
      setSuggestedRegion(suggestion);
      if (!suggestion) setRegionMessage('현재 위치에 해당하는 지역을 찾지 못했어요. 직접 선택해 주세요.');
    } catch {
      setRegionMessage('현재 위치를 확인할 수 없어요. 지역을 직접 선택해 주세요.');
    } finally {
      setChoosingRegion(true);
      picking.current = false;
      setBusy(false);
    }
  }

  function selectRegion(value: string) {
    setRegionCode(value);
    setRegionQuery('');
    setChoosingRegion(false);
    setSuggestedRegion(undefined);
    setRegionMessage('');
  }

  async function submit() {
    if (!session || request.current || picking.current) return;
    const name = nickname.trim();
    if (step === 'profile') {
      const nameLength = [...name].length;
      const validationMessages = [];
      if (!photo) validationMessages.push('프로필 사진을 추가해 주세요.');
      if (!name) validationMessages.push('닉네임을 입력해 주세요.');
      else if (nameLength < 2 || nameLength > 12) validationMessages.push('닉네임은 2~12자로 입력해 주세요.');
      if (!gender) validationMessages.push('성별을 선택해 주세요.');
      if (!regions.some(({ value }) => value === regionCode)) validationMessages.push('거주 지역을 선택해 주세요.');
      if (validationMessages.length) {
        setMessage(validationMessages.join('\n'));
        return;
      }
    }
    if (step === 'interests' && (!interestIds.length || interestIds.some((id) => !interests.some(({ value }) => value === id)))) {
      setMessage(`관심사를 1~${maxInterests}개 선택해 주세요.`);
      return;
    }
    if (session.type === 'preview') {
      if (step === 'profile') router.push({ pathname: '/signup/[step]', params: { step: 'interests' } });
      else setCompleted(true);
      return;
    }
    const { token, expiresAt } = session;
    if (Date.now() >= expiresAt) {
      setSession(null);
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30_000);
    setBusy(true);
    setMessage('');
    try {
      if (step === 'profile' && photo && gender) {
        let uploadedId = photoId;
        if (!uploadedId) {
          const form = new FormData();
          form.append('photo', photo.file);
          uploadedId = await uploadSignupPhoto(token, form, controller.signal);
          if (request.current !== controller) return;
          setPhotoId(uploadedId);
        }
        const nextStep = await saveSignupProfile(token, {
          photoId: uploadedId, nickname: name, gender, regionCode, bio: bio.trim() || null,
        }, controller.signal);
        if (request.current === controller) {
          router.replace({ pathname: '/signup/[step]', params: { step: signupRoutes[nextStep] } });
        }
      } else {
        await completeSignup(token, interestIds, controller.signal);
        if (request.current === controller) {
          setCompleted(true);
          setSession(null);
        }
      }
    } catch (error) {
      if (request.current !== controller) return;
      if (error instanceof SignupRequestError && error.status === 401) setSession(null);
      else setMessage(errorMessage(error));
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  const hasOptions = step === 'profile' ? regions.length > 0 : interests.length > 0;
  const submitDisabled = busy || (!hasOptions && session.type !== 'preview');
  const stepNumber = step === 'profile' ? 3 : 4;
  const query = regionQuery.trim();
  const matchingRegions = query ? regions.filter(({ label }) => label.includes(query)) : [];
  const selectedRegion = regions.find(({ value }) => value === regionCode)?.label;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, step === 'interests' && styles.interestsContent]} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="뒤로 가기" disabled={busy} style={styles.back}
            onPress={() => router.canGoBack() ? router.back() : router.dismissTo('/')}>
            <View style={[styles.chevron, styles.backIcon]} />
          </Pressable>
          <Text accessibilityLabel={`가입 4단계 중 ${stepNumber}단계`} style={styles.muted}>
            <Text style={styles.accent}>{stepNumber}</Text> / 4
          </Text>
        </View>
        {step === 'profile' ? (
          <>
            <View style={styles.intro}>
              <Text accessibilityRole="header" style={styles.title}>{'프로필을\n설정해 주세요'}</Text>
              <Text style={styles.muted}>다른 그룹에게 보여질 내 정보를 입력해 주세요.</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={photo ? '프로필 사진 변경' : '프로필 사진 추가'}
              disabled={busy} onPress={() => void choosePhoto()} style={styles.photoButton}>
              <View>
                <View style={styles.avatar}>
                  {photo ? <Image source={photo.uri} style={styles.photo} contentFit="cover" accessible={false} />
                    : <Image source={require('@/assets/images/auth/identity-age.svg')} style={styles.avatarIcon} accessible={false} />}
                </View>
                <View style={styles.cameraBadge}>
                  <View style={styles.camera}><View style={styles.lens} /></View>
                </View>
              </View>
              <Text style={styles.accent}>{photo ? '프로필 사진 변경' : '프로필 사진을 추가해 주세요.'}</Text>
              {!photo && <Text style={styles.caption}>사진은 필수 항목이에요.</Text>}
            </Pressable>
            <View style={styles.field}>
              <View style={styles.fieldHeader}>
                <Text style={styles.label}>닉네임 <Text style={styles.accent}>•</Text></Text>
                <Text style={styles.caption}>{[...nickname].length}/12</Text>
              </View>
              <TextInput accessibilityLabel="닉네임" placeholder="사용할 닉네임을 입력해 주세요." placeholderTextColor="#687587" style={styles.input}
                editable={!busy} value={nickname} onChangeText={(value) => setNickname([...value].slice(0, 12).join(''))} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>성별 <Text style={styles.accent}>•</Text></Text>
              <View style={styles.options}>
                {(['MALE', 'FEMALE'] as const).map((value) => (
                  <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: gender === value, disabled: busy }}
                    disabled={busy} onPress={() => setGender(value)} style={[styles.genderOption, gender === value && styles.selectedOption]}>
                    <Text style={[styles.label, gender === value && styles.accent]}>{value === 'MALE' ? '남성' : '여성'}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>거주 지역 <Text style={styles.accent}>•</Text></Text>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: choosingRegion, disabled: busy || !hasOptions }}
                disabled={busy || !hasOptions} onPress={() => setChoosingRegion(!choosingRegion)} style={[styles.input, styles.regionButton]}>
                <View style={styles.pin}><View style={styles.pinDot} /></View>
                <Text style={[styles.regionLabel, !selectedRegion && styles.muted]}>{selectedRegion ?? '동네를 선택해 주세요.'}</Text>
                <View style={styles.chevron} />
              </Pressable>
              {Platform.OS !== 'web' && session.type !== 'preview' && (
                <Pressable accessibilityRole="button" disabled={busy || !hasOptions} style={styles.input}
                  onPress={() => void recommendRegion()}>
                  <Text style={styles.accent}>현재 위치로 지역 추천</Text>
                </Pressable>
              )}
              {!!regionMessage && <Text accessibilityRole="alert" style={styles.caption}>{regionMessage}</Text>}
              {suggestedRegion && (
                <Pressable accessibilityRole="button" disabled={busy} style={styles.input}
                  onPress={() => selectRegion(suggestedRegion.value)}>
                  <Text style={styles.label}>추천 지역: {suggestedRegion.label}</Text>
                  <Text style={styles.caption}>선택하려면 눌러 주세요.</Text>
                </Pressable>
              )}
              {choosingRegion && (
                <>
                  <TextInput accessibilityLabel="지역 검색" placeholder="동 이름 검색" placeholderTextColor="#687587" style={styles.input}
                    editable={!busy} value={regionQuery} onChangeText={setRegionQuery} />
                  {!!query && !matchingRegions.length && <Text style={styles.caption}>검색 결과가 없어요.</Text>}
                  {matchingRegions.slice(0, 20).map(({ value, label }) => (
                    <Pressable key={value} accessibilityRole="button" disabled={busy} style={styles.input}
                      onPress={() => selectRegion(value)}>
                      <Text style={styles.label}>{label}</Text>
                    </Pressable>
                  ))}
                </>
              )}
            </View>
            <View style={styles.field}>
              <View style={styles.fieldHeader}>
                <Text style={styles.label}>자기소개 <Text style={styles.caption}>(선택)</Text></Text>
                <Text style={styles.caption}>{bio.length}/150</Text>
              </View>
              <TextInput accessibilityLabel="자기소개" placeholder={'나를 소개해 주세요.\n취향, 하고 싶은 활동 등 자유롭게 작성해 주세요.'}
                placeholderTextColor="#687587" style={[styles.input, styles.bio]} editable={!busy} value={bio} onChangeText={setBio}
                multiline textAlignVertical="top" maxLength={150} />
            </View>
          </>
        ) : (
          <>
            <View style={styles.intro}>
              <Text accessibilityRole="header" style={styles.title}>어떤 취미를 가지고 있나요?</Text>
              <Text style={styles.muted}>{'관심사를 선택하면 취향이 비슷한 그룹을\n찾는 데 도움이 돼요.'}</Text>
            </View>
            <View style={styles.interestSection}>
              <View style={styles.fieldHeader}>
                <Text accessibilityRole="header" style={styles.label}>관심사</Text>
                <Text style={styles.caption}>최대 {maxInterests}개 선택</Text>
              </View>
              <View style={styles.interestOptions}>
                {interests.map(({ value, label }) => {
                  const selected = interestIds.includes(value);
                  const disabled = busy || (!selected && interestIds.length >= maxInterests);
                  const icon = interestIcons.get(label);
                  return (
                    <Pressable key={value} accessibilityRole="checkbox" accessibilityLabel={label}
                      accessibilityState={{ checked: selected, disabled }} disabled={disabled}
                      onPress={() => {
                        setMessage('');
                        setInterestIds((current) => current.includes(value)
                          ? current.filter((id) => id !== value)
                          : current.length < maxInterests ? [...current, value] : current);
                      }}
                      style={[styles.interestChip, selected && styles.selectedChip]}>
                      {icon && <Text style={styles.interestIcon}>{icon}</Text>}
                      <Text style={[styles.interestLabel, selected && styles.accent]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text accessibilityLiveRegion="polite" style={styles.interestCount}>
                <Text style={styles.accent}>{interestIds.length}</Text> / {maxInterests}개 선택했어요
              </Text>
            </View>
          </>
        )}
        {!hasOptions && (loadingOptions ? <Text>선택 목록을 불러오는 중이에요.</Text> : (
          <Pressable accessibilityRole="button" onPress={retryOptions} disabled={session.type === 'preview'}>
            <Text accessibilityRole="alert">{step === 'profile' ? '지역' : '관심사'} 목록을 사용할 수 없어요. 다시 시도</Text>
          </Pressable>
        ))}
        {!!message && <Text accessibilityRole="alert">{message}</Text>}
        <SignupPrimaryButton
          label={busy ? '처리 중…' : step === 'profile' ? '다음' : '완료하고 계속하기'}
          busy={busy}
          disabled={submitDisabled}
          onPress={() => void submit()}
          style={step === 'interests' && styles.interestsPrimary}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SignupColors.background },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 24, paddingHorizontal: 18, paddingTop: 6, gap: 20 },
  title: { color: '#151B28', fontSize: 26, fontWeight: '700' },
  interestsContent: { flexGrow: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  back: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  intro: { gap: 10 },
  muted: { color: SignupColors.secondaryText, fontSize: 14 },
  caption: { color: SignupColors.secondaryText, fontSize: 12, fontWeight: '400' },
  accent: { color: SignupColors.accentText },
  photoButton: { alignItems: 'center', gap: 4 },
  avatar: { width: 114, height: 114, borderRadius: 57, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FDE9E6', marginBottom: 4 },
  avatarIcon: { width: 56, height: 56, opacity: 0.48 },
  photo: { width: 114, height: 114 },
  cameraBadge: { position: 'absolute', right: -1, bottom: 8, width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: '#FFF', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FF6247' },
  camera: { width: 17, height: 13, borderWidth: 1.5, borderColor: '#FFF', borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  lens: { width: 6, height: 6, borderWidth: 1, borderColor: '#FFF', borderRadius: 3 },
  field: { gap: 7 },
  fieldHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: '#151B28', fontSize: 15, fontWeight: '700' },
  input: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10, backgroundColor: SignupColors.fieldBackground, color: SignupColors.text, fontSize: 14 },
  bio: { minHeight: 69 },
  regionButton: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  regionLabel: { flex: 1, color: '#151B28', fontSize: 14 },
  pin: { width: 15, height: 15, borderWidth: 1.5, borderColor: '#687587', borderRadius: 8, borderBottomRightRadius: 2, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }] },
  pinDot: { width: 5, height: 5, borderRadius: 3, borderWidth: 1, borderColor: '#687587' },
  chevron: { width: 8, height: 8, borderTopWidth: 1.5, borderRightWidth: 1.5, borderColor: '#687587', transform: [{ rotate: '45deg' }] },
  backIcon: { width: 12, height: 12, marginLeft: 5, borderColor: '#151B28', transform: [{ rotate: '-135deg' }] },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  genderOption: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: SignupColors.fieldBackground },
  selectedOption: { backgroundColor: '#FDE9E6' },
  interestSection: { gap: 12, marginTop: 28 },
  interestOptions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 10 },
  interestChip: { flexBasis: '23.5%', minWidth: 72, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, padding: 4, borderRadius: 24, borderWidth: 1, borderColor: 'transparent', backgroundColor: '#F3F4F6' },
  selectedChip: { borderColor: SignupColors.accent, backgroundColor: '#FFF1ED' },
  interestIcon: { fontSize: 16 },
  interestLabel: { flexShrink: 1, color: '#151B28', fontSize: 13 },
  interestCount: { color: '#687587', fontSize: 14, marginTop: 10 },
  interestsPrimary: { marginTop: 'auto' },
});
