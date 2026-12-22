import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors } from '@/constants/theme';
import { prepareProfilePhoto } from '@/features/profile/profile-photo-selection';

import { LoginDestinationScreen } from './login-destination-screen';
import { signupRoutes } from './login-preview';
import { useMemberSession } from './member-session';
import { completeSignup, saveSignupProfile, SignupRequestError, uploadSignupPhoto, type ProfileDraft } from './signup-completion-api';
import { signupInterests, signupRegions, useProfileOptions } from './signup-options';
import { SignupRegionSheet } from './signup-region-sheet';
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
    if (error.code === 'SIGNUP_COMPLETION_UNAVAILABLE') return '가입을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.';
    if (error.code === 'NICKNAME_NOT_ALLOWED') return '사용할 수 없는 닉네임이에요. 다른 닉네임을 입력해 주세요.';
    if (error.status === 413) return '사진은 10MB 이하로 선택해 주세요.';
    if (error.status === 400) return '선택한 사진과 입력 항목을 확인해 주세요.';
    if (error.status === 409) return '가입 단계가 변경됐어요. 같은 소셜 계정으로 다시 로그인해 주세요.';
    if (error.status === 0) return '가입 서버 주소를 확인해 주세요.';
  }
  return '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

function RequiredLabel({ children }: { children: string }) {
  return (
    <Text style={styles.label} accessibilityLabel={children + ', 필수'}>
      {children}<Text style={styles.required}> *</Text>
    </Text>
  );
}

export function SignupCompletionScreen({ step }: { step: 'profile' | 'interests' }) {
  const { width, fontScale } = useWindowDimensions();
  const gridWidth = (Math.min(width, 480) - 40) / fontScale;
  const chipSize = gridWidth >= 330 ? styles.fourColumns : gridWidth >= 246 ? styles.threeColumns : styles.twoColumns;
  const { session, setSession } = useSignupSession();
  const { startSession, startPreviewSession } = useMemberSession();
  const { options, loading: loadingOptions, retry: retryOptions } = useProfileOptions(Boolean(session && session.type !== 'preview'));
  const regions = session?.type === 'preview' ? signupRegions : options?.regions ?? [];
  const interests = session?.type === 'preview'
    ? (signupInterests.length >= maxInterests ? signupInterests : previewInterests)
    : options?.interests ?? [];
  const [photo, setPhoto] = useState<Awaited<ReturnType<typeof prepareProfilePhoto>>>();
  const [photoId, setPhotoId] = useState<string>();
  const [nickname, setNickname] = useState('');
  const [gender, setGender] = useState<ProfileDraft['gender']>();
  const [regionCode, setRegionCode] = useState('');
  const [choosingRegion, setChoosingRegion] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [nicknameError, setNicknameError] = useState('');
  const [nicknameBlurred, setNicknameBlurred] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const bioInput = useRef<ComponentRef<typeof TextInput>>(null);
  const nicknameInput = useRef<ComponentRef<typeof TextInput>>(null);
  const nicknameY = useRef(0);
  const [bio, setBio] = useState('');
  const [interestIds, setInterestIds] = useState<number[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const request = useRef<AbortController | null>(null);
  const picking = useRef(false);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, [session, step]);

  if (needsLogin) return <LoginDestinationScreen title="가입이 완료됐어요" description="자동 로그인하지 못했어요. 가입한 소셜 계정으로 다시 로그인해 주세요." />;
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
      setPhotoError('');
      setPhotoId(undefined);
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : '사진을 읽을 수 없어요.');
    } finally {
      picking.current = false;
      setBusy(false);
    }
  }

  const name = nickname.trim();
  const nameLength = [...name].length;
  const validName = nameLength >= 2 && nameLength <= 12;
  const selectedRegion = regions.find(({ value }) => value === regionCode)?.label;
  const profileReady = Boolean(photo && !photoError && validName && !nicknameError && gender && selectedRegion);
  const interestsReady = interestIds.length > 0 && interestIds.every((id) => interests.some(({ value }) => value === id));
  const nameHint = nicknameError || (nicknameBlurred && !validName ? '닉네임은 2~12자로 입력해 주세요.' : '');

  async function submit() {
    if (!session || request.current || picking.current) return;
    if (step === 'profile' && !profileReady) return;
    if (step === 'interests' && !interestsReady) {
      setMessage(`관심사를 1~${maxInterests}개 선택해 주세요.`);
      return;
    }
    if (session.type === 'preview') {
      if (step === 'profile') router.push({ pathname: '/signup/[step]', params: { step: 'interests' } });
      else {
        startPreviewSession();
        router.replace('/group-start');
        setSession(null);
      }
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
        const tokens = await completeSignup(token, interestIds, controller.signal);
        if (request.current !== controller) return;
        if (!tokens) {
          setNeedsLogin(true);
          setSession(null);
          return;
        }
        try {
          await startSession(tokens);
        } catch {
          if (request.current === controller) {
            setNeedsLogin(true);
            setSession(null);
          }
          return;
        }
        if (request.current !== controller) return;
        router.replace('/group-start');
        setSession(null);
      }
    } catch (error) {
      if (request.current !== controller) return;
      if (error instanceof SignupRequestError && error.status === 401) setSession(null);
      else if (step === 'profile' && error instanceof SignupRequestError && (error.code === 'NICKNAME_NOT_ALLOWED' || error.status === 413)) {
        if (error.status === 413) setPhotoError(errorMessage(error));
        else setNicknameError(errorMessage(error));
        scroll.current?.scrollTo({ y: error.status === 413 ? 0 : nicknameY.current });
      } else setMessage(errorMessage(error));
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  const hasOptions = step === 'profile' ? regions.length > 0 : interests.length > 0;
  const isProfile = step === 'profile';
  const canContinue = isProfile ? profileReady : interestsReady;
  const stepNumber = isProfile ? 3 : 4;

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.screen} behavior={isProfile && Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={[styles.content, isProfile ? styles.profileContent : styles.interestsContent]}
          keyboardShouldPersistTaps="handled" onLayout={() => {
            if (bioInput.current?.isFocused()) scroll.current?.scrollToEnd({ animated: false });
            if (nicknameInput.current?.isFocused()) scroll.current?.scrollTo({ y: nicknameY.current, animated: false });
          }}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" accessibilityLabel="뒤로 가기" disabled={busy} style={styles.back}
              onPress={() => router.canGoBack() ? router.back() : router.dismissTo('/')}>
              <View style={[styles.chevron, styles.backIcon]} />
            </Pressable>
            <Text accessibilityLabel={`가입 4단계 중 ${stepNumber}단계`} style={styles.progress}>
              <Text style={styles.currentStep}>{stepNumber}</Text> / 4
            </Text>
          </View>
          {step === 'profile' ? (
            <>
              <View style={styles.intro}>
                <Text accessibilityRole="header" style={[styles.profileTitle, width < 350 && styles.compactTitle]}>프로필을 완성해 주세요</Text>
                <Text style={styles.subtitle}>새로운 만남을 위한 첫걸음이에요.</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={photo ? '프로필 사진 변경, 필수' : '프로필 사진 추가, 필수'}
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
                <RequiredLabel>프로필 사진</RequiredLabel>
              </Pressable>
              {!!photoError && <Text accessibilityRole="alert" style={styles.error}>{photoError}</Text>}
              <View style={styles.field} onLayout={({ nativeEvent }) => { nicknameY.current = nativeEvent.layout.y; }}>
                <View style={styles.fieldHeader}>
                  <RequiredLabel>닉네임</RequiredLabel>
                  <Text style={styles.caption}>{[...nickname].length}/12</Text>
                </View>
                <TextInput accessibilityLabel="닉네임" placeholder="닉네임 입력 (2~12자)" placeholderTextColor="#687587" style={styles.input}
                  ref={nicknameInput} editable={!busy} value={nickname} onBlur={() => setNicknameBlurred(true)}
                  onChangeText={(value) => {
                    setNickname([...value].slice(0, 12).join(''));
                    setNicknameError('');
                  }} />
                {!!nameHint && <Text accessibilityRole="alert" style={styles.error}>{nameHint}</Text>}
              </View>
              <View style={styles.field}>
                <RequiredLabel>성별</RequiredLabel>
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
                <RequiredLabel>거주 지역</RequiredLabel>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: choosingRegion, disabled: busy || !hasOptions }}
                  disabled={busy || !hasOptions} onPress={() => { Keyboard.dismiss(); setChoosingRegion(true); }} style={[styles.input, styles.regionButton]}>
                  <View style={styles.pin}><View style={styles.pinDot} /></View>
                  <Text style={[styles.regionLabel, !selectedRegion && styles.placeholder]}>{selectedRegion ?? '동네를 선택해 주세요.'}</Text>
                  <View style={styles.chevron} />
                </Pressable>
              </View>
              <View style={styles.field}>
                <View style={styles.fieldHeader}>
                  <Text style={styles.label}>자기소개 <Text style={styles.caption}>(선택)</Text></Text>
                  <Text style={styles.caption}>{bio.length}/150</Text>
                </View>
                <TextInput accessibilityLabel="자기소개" ref={bioInput} placeholder="취미나 좋아하는 걸 알려주세요"
                  placeholderTextColor="#687587" style={[styles.input, styles.bio]} editable={!busy} value={bio} onChangeText={setBio}
                  multiline textAlignVertical="top" maxLength={150} onFocus={() => scroll.current?.scrollToEnd()} />
              </View>
            </>
          ) : (
            <>
              <View style={styles.intro}>
                <Text accessibilityRole="header" style={[styles.profileTitle, width < 350 && styles.compactTitle]}>{'어떤 취미를\n가지고 있나요?'}</Text>
                <Text style={styles.subtitle}>{gridWidth < 310
                  ? '관심사를 선택하면 취향이 비슷한\n그룹을 찾는 데 도움이 돼요.'
                  : '관심사를 선택하면 취향이 비슷한 그룹을\n찾는 데 도움이 돼요.'}</Text>
              </View>
              <View style={styles.interestSection}>
                <View style={styles.fieldHeader}>
                  <RequiredLabel>관심사</RequiredLabel>
                  <Text style={styles.muted}>최대 {maxInterests}개 선택</Text>
                </View>
                <View style={styles.interestOptions}>
                  {interests.map(({ value, label }) => {
                    const selected = interestIds.includes(value);
                    const disabled = busy || (!selected && interestIds.length >= maxInterests);
                    const icon = interestIcons.get(label);
                    const longLabel = label.length >= 4;
                    return (
                      <Pressable key={value} accessibilityRole="checkbox" accessibilityLabel={label}
                        accessibilityState={{ checked: selected, disabled }} disabled={disabled}
                        onPress={() => {
                          setMessage('');
                          setInterestIds((current) => current.includes(value)
                            ? current.filter((id) => id !== value)
                            : current.length < maxInterests ? [...current, value] : current);
                        }}
                        style={[styles.interestChip, chipSize, longLabel && styles.tightChip, selected && styles.selectedChip]}>
                        {icon && <Text style={styles.interestIcon}>{icon}</Text>}
                        <Text style={[styles.interestLabel, longLabel && styles.longLabel, selected && styles.accent]}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text accessibilityLiveRegion="polite" style={styles.interestCount}>
                  <Text style={styles.selectedCount}>{interestIds.length}</Text> / {maxInterests}개 선택했어요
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
        </ScrollView>
        <View style={styles.footer}>
          {isProfile && !photo && validName && gender && selectedRegion && (
            <Text accessibilityLiveRegion="polite" style={styles.photoHint}>프로필 사진을 추가하면 다음으로 넘어갈 수 있어요.</Text>
          )}
          <SignupPrimaryButton label={busy ? '처리 중…' : isProfile ? '다음' : '완료하고 계속하기'} busy={busy}
            disabled={!canContinue} onPress={() => void submit()} style={[styles.next, !canContinue && styles.disabled]} />
        </View>
      </KeyboardAvoidingView>
      {choosingRegion && (
        <SignupRegionSheet regions={regions} selected={regionCode} allowLocation={session.type !== 'preview'}
          onClose={() => setChoosingRegion(false)}
          onSelect={(value) => { setRegionCode(value); setChoosingRegion(false); }} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SignupColors.background },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 24, paddingHorizontal: 18, paddingTop: 6, gap: 20 },
  profileContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 16, gap: 16 },
  progress: { color: '#9298A3', fontSize: 16 },
  currentStep: { color: SignupColors.accent },
  photoHint: { color: SignupColors.secondaryText, fontSize: 14, textAlign: 'center', marginBottom: 10 },
  profileTitle: { color: SignupColors.text, fontSize: 28, lineHeight: 37, fontWeight: '700', letterSpacing: -0.7 },
  compactTitle: { fontSize: 25, lineHeight: 33 },
  subtitle: { color: SignupColors.secondaryText, fontSize: 16, lineHeight: 23 },
  error: { color: '#B63824', fontSize: 14, lineHeight: 20 },
  footer: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16 },
  next: { minHeight: 52 },
  disabled: { backgroundColor: '#D5D6D9' },
  interestsContent: { paddingHorizontal: 20, paddingTop: 4, gap: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  back: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  intro: { gap: 10 },
  muted: { color: SignupColors.secondaryText, fontSize: 14 },
  caption: { color: SignupColors.secondaryText, fontSize: 12, fontWeight: '400' },
  accent: { color: SignupColors.accentText },
  photoButton: { alignSelf: 'center', alignItems: 'center', gap: 8, marginTop: 4 },
  required: { color: SignupColors.accent, fontSize: 14 },
  avatar: { width: 100, height: 100, borderRadius: 50, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: SignupColors.fieldBackground },
  avatarIcon: { width: 52, height: 52, tintColor: '#AEB7C5' },
  photo: { width: 100, height: 100 },
  cameraBadge: { position: 'absolute', right: 0, bottom: 0, width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#FFF', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FF6247' },
  camera: { width: 17, height: 13, borderWidth: 1.5, borderColor: '#FFF', borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  lens: { width: 6, height: 6, borderWidth: 1, borderColor: '#FFF', borderRadius: 3 },
  field: { gap: 7 },
  fieldHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: '#151B28', fontSize: 15, fontWeight: '700' },
  input: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10, backgroundColor: SignupColors.fieldBackground, color: SignupColors.text, fontSize: 16 },
  bio: { minHeight: 69 },
  regionButton: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  regionLabel: { flex: 1, color: SignupColors.text, fontSize: 16 },
  placeholder: { color: SignupColors.secondaryText },
  pin: { width: 15, height: 15, borderWidth: 1.5, borderColor: '#687587', borderRadius: 8, borderBottomRightRadius: 2, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }] },
  pinDot: { width: 5, height: 5, borderRadius: 3, borderWidth: 1, borderColor: '#687587' },
  chevron: { width: 8, height: 8, borderTopWidth: 1.5, borderRightWidth: 1.5, borderColor: '#687587', transform: [{ rotate: '45deg' }] },
  backIcon: { width: 12, height: 12, marginLeft: 5, borderColor: '#151B28', transform: [{ rotate: '-135deg' }] },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  genderOption: { flex: 1, borderWidth: 1, borderColor: 'transparent', minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: SignupColors.fieldBackground },
  selectedOption: { borderColor: SignupColors.accent, backgroundColor: '#FFF1ED' },
  interestSection: { gap: 14, marginTop: 28 },
  interestOptions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: '2%', rowGap: 13 },
  fourColumns: { flexBasis: '23.5%' },
  threeColumns: { flexBasis: '32%' },
  twoColumns: { flexBasis: '49%' },
  interestChip: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 2, paddingVertical: 6, borderRadius: 24, borderWidth: 1, borderColor: 'transparent', backgroundColor: '#F5F6F8' },
  selectedChip: { borderColor: SignupColors.accent, backgroundColor: '#FFF1ED' },
  tightChip: { gap: 2, paddingHorizontal: 0 },
  longLabel: { fontSize: 12 },
  interestIcon: { fontSize: 18 },
  interestLabel: { flexShrink: 1, color: SignupColors.text, fontSize: 13, letterSpacing: -0.45, textAlign: 'center' },
  interestCount: { color: SignupColors.secondaryText, fontSize: 14, marginTop: 12 },
  selectedCount: { color: SignupColors.accent, fontSize: 16, fontWeight: '700' },
});
