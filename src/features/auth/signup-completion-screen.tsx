import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Button, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LoginDestinationScreen } from './login-destination-screen';
import { signupDestinations, signupRoutes } from './login-preview';
import { completeSignup, saveSignupProfile, SignupRequestError, uploadSignupPhoto, type ProfileDraft } from './signup-completion-api';
import { signupInterests, signupRegions } from './signup-options';
import { useSignupSession } from './signup-session';

const maxPhotoBytes = 10 * 1024 * 1024;

function errorMessage(error: unknown) {
  if (error instanceof SignupRequestError) {
    if (error.status === 413) return '사진은 10MB 이하로 선택해 주세요.';
    if (error.status === 400) return '선택한 사진과 입력 항목을 확인해 주세요.';
    if (error.status === 409) return '가입 단계가 변경됐어요. 같은 Google 계정으로 다시 로그인해 주세요.';
    if (error.status === 0) return '가입 서버 주소를 확인해 주세요.';
  }
  return '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export function SignupCompletionScreen({ step }: { step: 'profile' | 'interests' }) {
  const { session, setSession } = useSignupSession();
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset>();
  const [photoId, setPhotoId] = useState<string>();
  const [nickname, setNickname] = useState('');
  const [gender, setGender] = useState<ProfileDraft['gender']>();
  const [regionCode, setRegionCode] = useState('');
  const [regionQuery, setRegionQuery] = useState('');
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
  if (!session) return <LoginDestinationScreen title="Google 로그인이 필요해요" description="가입을 계속하려면 같은 Google 계정으로 다시 로그인해 주세요." />;
  if (session.type === 'preview') return <LoginDestinationScreen {...signupDestinations[step]} />;
  const { token, expiresAt } = session;

  async function choosePhoto() {
    if (picking.current || request.current) return;
    picking.current = true;
    setBusy(true);
    setMessage('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (result.canceled) return;
      const asset = result.assets[0];
      if ((asset.fileSize ?? asset.file?.size ?? 0) > maxPhotoBytes) {
        setMessage('사진은 10MB 이하로 선택해 주세요.');
        return;
      }
      setPhoto(asset);
      setPhotoId(undefined);
    } catch {
      setMessage('사진을 열 수 없어요. 다시 선택해 주세요.');
    } finally {
      picking.current = false;
      setBusy(false);
    }
  }

  async function submit() {
    if (request.current || picking.current) return;
    if (Date.now() >= expiresAt) {
      setSession(null);
      return;
    }
    const name = nickname.trim();
    if (step === 'profile' && (!photo || !gender || !regionCode || [...name].length < 2 || [...name].length > 12)) {
      setMessage('사진, 닉네임(2~12자), 성별, 지역을 확인해 주세요.');
      return;
    }
    if (step === 'interests' && !interestIds.length) {
      setMessage('관심사를 1~5개 선택해 주세요.');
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
          form.append('photo', photo.file ?? new File(photo.uri));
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

  const hasOptions = step === 'profile' ? signupRegions.length > 0 : signupInterests.length > 0;
  const query = regionQuery.trim();
  const matchingRegions = query ? signupRegions.filter(({ label }) => label.includes(query)) : [];

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>{signupDestinations[step].title}</Text>
        {step === 'profile' ? (
          <>
            {photo && <Image source={{ uri: photo.uri }} style={styles.photo} accessibilityLabel="선택한 프로필 사진" />}
            <Button title={photo ? '사진 변경' : '프로필 사진 선택'} disabled={busy} onPress={() => void choosePhoto()} />
            <TextInput accessibilityLabel="닉네임" placeholder="닉네임 (2~12자)" style={styles.input}
              editable={!busy} value={nickname} onChangeText={setNickname} maxLength={24} />
            <Text>성별</Text>
            <View style={styles.options}>
              <Button title={gender === 'MALE' ? '✓ 남성' : '남성'} disabled={busy} onPress={() => setGender('MALE')} />
              <Button title={gender === 'FEMALE' ? '✓ 여성' : '여성'} disabled={busy} onPress={() => setGender('FEMALE')} />
            </View>
            <TextInput accessibilityLabel="지역 검색" placeholder="동 이름 검색" style={styles.input}
              editable={!busy && hasOptions} value={regionQuery} onChangeText={setRegionQuery} />
            {!!regionCode && <Text>선택한 지역 · {signupRegions.find(({ value }) => value === regionCode)?.label}</Text>}
            {query && !matchingRegions.length && <Text>검색 결과가 없어요.</Text>}
            {matchingRegions.slice(0, 20).map(({ value, label }) => (
              <Button key={value} title={label} disabled={busy} onPress={() => { setRegionCode(value); setRegionQuery(''); }} />
            ))}
            <TextInput accessibilityLabel="소개" placeholder="소개 (선택, 최대 150자)" style={styles.input}
              editable={!busy} value={bio} onChangeText={setBio} multiline maxLength={150} />
          </>
        ) : (
          <>
            <Text>관심사를 1~5개 선택해 주세요. ({interestIds.length}/5)</Text>
            <View style={styles.options}>
              {signupInterests.map(({ value, label }) => {
                const selected = interestIds.includes(value);
                return <Button key={value} title={selected ? `✓ ${label}` : label}
                  disabled={busy || (!selected && interestIds.length >= 5)}
                  onPress={() => setInterestIds((current) => current.includes(value)
                    ? current.filter((id) => id !== value)
                    : current.length < 5 ? [...current, value] : current)} />;
              })}
            </View>
          </>
        )}
        {!hasOptions && <Text accessibilityRole="alert">{step === 'profile' ? '지역' : '관심사'} 목록을 사용할 수 없어요.</Text>}
        {!!message && <Text accessibilityRole="alert">{message}</Text>}
        <Button title={busy ? '처리 중…' : step === 'profile' ? '다음' : '가입 완료'}
          disabled={busy || !hasOptions} onPress={() => void submit()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 24, gap: 16 },
  title: { color: '#151B28', fontSize: 26, fontWeight: '700' },
  input: { minHeight: 48, padding: 12, borderWidth: 1, borderColor: '#A3ACB8', borderRadius: 10, color: '#151B28' },
  photo: { width: 120, height: 120, alignSelf: 'center', borderRadius: 12 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
