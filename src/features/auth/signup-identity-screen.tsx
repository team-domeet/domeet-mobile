import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors } from '@/constants/theme';

import { IdentityVerificationWindow, supportsIdentityVerification } from './identity-verification-window';
import { LoginDestinationScreen } from './login-destination-screen';
import { signupRoutes } from './login-preview';
import { confirmIdentityVerification, startIdentityVerification, type IdentityAttempt } from './signup-identity-api';
import { SignupPrimaryButton } from './signup-primary-button';
import { useSignupSession } from './signup-session';

const messages = {
  configuration: '가입 서버 주소를 확인해 주세요.',
  expired: '인증 시도가 만료됐어요. 본인인증을 다시 시작해 주세요.',
  incomplete: '인증이 아직 확인되지 않았어요. 결과를 다시 확인해 주세요.',
  conflict: '현재 가입 상태를 확인할 수 없어요. 로그인 화면에서 다시 시작해 주세요.',
  birthDateInvalid: '본인인증에서 생년월일을 확인할 수 없어요. 본인인증을 다시 시작해 주세요.',
  ageNotEligible: '연 나이 19세 이상부터 가입할 수 있어요.',
  ciMissing: '중복 가입 여부를 확인할 수 없어요. 다른 인증 수단으로 다시 시도해 주세요.',
  duplicateIdentity: '이미 가입한 계정이 있어요. 기존 계정으로 로그인해 주세요.',
  unavailable: '지금은 본인인증을 처리할 수 없어요. 잠시 후 다시 시도해 주세요.',
  network: '서버에 연결할 수 없어요. 연결을 확인하고 다시 시도해 주세요.',
  cancelled: '본인인증을 취소했어요. 다시 시작할 수 있어요.',
  failed: '인증창에서 본인인증을 완료하지 못했어요. 다시 시작해 주세요.',
};

const verificationDetails = [
  { icon: require('@/assets/images/auth/identity-lock.svg'), text: '본인 명의의 휴대폰을 준비해 주세요.' },
  { icon: require('@/assets/images/auth/identity-shield.svg'), text: '인증 정보로 중복 가입 여부를 확인해요.' },
];

export function SignupIdentityScreen() {
  const { session, setSession } = useSignupSession();
  const [windowAttempt, setWindowAttempt] = useState<IdentityAttempt | null>(null);
  const [confirmationAttempt, setConfirmationAttempt] = useState<IdentityAttempt | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<keyof typeof messages | null>(null);
  const [duplicateMessage, setDuplicateMessage] = useState<string>();
  const request = useRef<AbortController | null>(null);
  const activeWindow = useRef<IdentityAttempt | null>(null);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
    activeWindow.current = null;
  }, [session]);

  if (!session) {
    return <LoginDestinationScreen title="소셜 로그인이 필요해요" description="가입을 계속하려면 같은 소셜 계정으로 다시 로그인해 주세요." />;
  }
  const canVerify = session.type !== 'preview' && supportsIdentityVerification;
  const signupBlocked = message === 'ageNotEligible' || message === 'duplicateIdentity';

  async function verify(attemptToConfirm?: IdentityAttempt) {
    if (!session || session.type === 'preview' || !canVerify || request.current || activeWindow.current) return;
    if (Date.now() >= session.expiresAt) {
      setSession(null);
      return;
    }
    if (attemptToConfirm && Date.now() >= attemptToConfirm.expiresAt) {
      setConfirmationAttempt(null);
      setMessage('expired');
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage(null);
    setDuplicateMessage(undefined);
    setConfirmationAttempt(attemptToConfirm ?? null);

    const result = attemptToConfirm
      ? await confirmIdentityVerification(session.token, attemptToConfirm.identityVerificationId, controller)
      : await startIdentityVerification(session.token, controller);

    if (request.current !== controller) return;
    request.current = null;
    setBusy(false);
    if (!result.ok) {
      if (result.error === 'invalidToken') {
        setSession(null);
      } else {
        switch (result.error) {
          case 'expired':
          case 'conflict':
          case 'birthDateInvalid':
          case 'ageNotEligible':
          case 'ciMissing':
          case 'duplicateIdentity':
            setConfirmationAttempt(null);
            break;
        }
        setMessage(result.error);
        if (result.error === 'duplicateIdentity') setDuplicateMessage(result.message);
      }
      return;
    }

    if ('identityVerificationId' in result.data) {
      if (Date.now() >= result.data.expiresAt) {
        setMessage('expired');
        return;
      }
      activeWindow.current = result.data;
      setWindowAttempt(result.data);
    } else {
      router.replace({ pathname: '/signup/[step]', params: { step: signupRoutes[result.data.nextStep] } });
    }
  }

  function finishWindow(attempt: IdentityAttempt, result: 'cancelled' | 'failed' | 'completed') {
    if (activeWindow.current !== attempt) return;
    activeWindow.current = null;
    setWindowAttempt(null);
    if (result === 'completed') void verify(attempt);
    else setMessage(result);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="로그인으로 돌아가기"
            style={styles.back}
            onPress={() => { setSession(null); router.dismissTo('/'); }}>
            <View style={styles.backIcon} />
          </Pressable>
          <Text accessibilityLabel="가입 4단계 중 2단계" style={styles.progress}>
            <Text style={styles.currentStep}>2</Text> / 4
          </Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>{'안전한 만남을 위해\n본인확인이 필요해요'}</Text>
        <Text style={styles.intro}>두밋은 연 나이 19세부터 이용할 수 있어요.</Text>
        <View style={styles.illustrationArea}>
          <Image
            accessible={false}
            source={require('@/assets/images/auth/identity-phone.svg')}
            contentFit="contain"
            style={styles.illustration}
          />
        </View>
        <View style={styles.details}>
          {verificationDetails.map(({ icon, text }) => (
            <View key={text} style={styles.detailRow}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.detailBadge}>
                <Image accessible={false} source={icon} contentFit="contain" style={styles.detailIcon} />
              </View>
              <Text style={styles.detailText}>{text}</Text>
            </View>
          ))}
        </View>
        {!canVerify && (
          <Text style={styles.description}>
            {session.type === 'preview' ? '미리보기에서는 화면을 확인할 수 있어요.' : '본인인증은 Android 또는 iOS 개발 빌드에서 진행해 주세요.'}
          </Text>
        )}
      </ScrollView>
      <View style={styles.footer}>
        {message && <Text accessibilityRole="alert" style={styles.notice}>{message === 'duplicateIdentity' ? duplicateMessage || messages[message] : messages[message]}</Text>}
        {signupBlocked && (
          <SignupPrimaryButton label="로그인으로 돌아가기"
            onPress={() => { setSession(null); router.dismissTo('/'); }} style={styles.primary} />
        )}
        {!signupBlocked && (
          <SignupPrimaryButton
            label={busy ? '확인 중…' : confirmationAttempt ? '인증 결과 다시 확인' : '휴대폰으로 인증하기'}
            disabled={!canVerify}
            busy={busy}
            onPress={() => void verify(confirmationAttempt ?? undefined)}
            style={styles.primary}
          />
        )}
        {confirmationAttempt && !busy && (
          <Pressable accessibilityRole="button" onPress={() => void verify()} style={styles.restart}>
            <Text style={styles.backLabel}>본인인증 다시 시작</Text>
          </Pressable>
        )}
      </View>
      {windowAttempt && (
        <IdentityVerificationWindow
          attempt={windowAttempt}
          onClose={() => finishWindow(windowAttempt, 'cancelled')}
          onFailure={() => finishWindow(windowAttempt, 'failed')}
          onComplete={() => finishWindow(windowAttempt, 'completed')}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SignupColors.background },
  content: { flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 40 },
  progress: { color: '#9298A3', fontSize: 16 },
  currentStep: { color: SignupColors.accent },
  title: { color: SignupColors.text, fontSize: 28, lineHeight: 37, fontWeight: '700', letterSpacing: -0.7 },
  intro: { color: SignupColors.secondaryText, fontSize: 16, lineHeight: 23, marginTop: 12 },
  description: { color: SignupColors.secondaryText, fontSize: 14, lineHeight: 21, marginTop: 12 },
  illustrationArea: { flexGrow: 1, minHeight: 96, justifyContent: 'center', alignItems: 'center' },
  illustration: { position: 'absolute', width: '100%', maxWidth: 180, height: '84%', maxHeight: 162 },
  details: { gap: 14 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  detailBadge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FDEEEB' },
  detailIcon: { width: 20, height: 20 },
  detailText: { flex: 1, color: '#343E4F', fontSize: 15, lineHeight: 22 },
  footer: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
  notice: { color: SignupColors.secondaryText, fontSize: 14, lineHeight: 21, marginBottom: 12 },
  primary: { minHeight: 52 },
  restart: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  back: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  backIcon: { width: 12, height: 12, marginLeft: 4, borderLeftWidth: 1.5, borderBottomWidth: 1.5, borderColor: '#151B28', transform: [{ rotate: '45deg' }] },
  backLabel: { color: '#304E74', fontWeight: '700' },
});
