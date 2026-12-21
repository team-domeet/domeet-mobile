import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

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
  { icon: require('@/assets/images/auth/identity-age.svg'), title: '성인 여부 확인', description: '안전한 서비스 이용을 위해 연령을 확인해요.' },
  { icon: require('@/assets/images/auth/identity-lock.svg'), title: '안전한 인증', description: '휴대폰 본인확인을 통해 인증해요.' },
  { icon: require('@/assets/images/auth/identity-shield.svg'), title: '개인정보 보호', description: '가입에 필요한 본인확인 정보를 확인해요.' },
];

export function SignupIdentityScreen() {
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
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
  const availableHeight = height - top - bottom;
  const compact = availableHeight < 720;
  const illustrationHeight = Math.min(194, Math.max(88, availableHeight - (canVerify ? 500 : 550)));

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
        <Text style={[styles.description, styles.intro]}>{'두밋은 성인만 이용할 수 있어요.\n휴대폰 본인확인을 통해 나이를 확인해 주세요.'}</Text>
        <View style={[styles.illustrationArea, compact && styles.compactIllustrationArea]}>
          <Image
            accessible={false}
            source={require('@/assets/images/auth/identity-phone.svg')}
            contentFit="contain"
            style={[styles.illustration, { height: illustrationHeight }]}
          />
        </View>
        <View style={[styles.details, compact && styles.compactDetails]}>
          {verificationDetails.map(({ icon, title, description }) => (
            <View key={title} style={styles.detailRow}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.detailBadge}>
                <Image accessible={false} source={icon} contentFit="contain" style={styles.detailIcon} />
              </View>
              <View style={styles.detailText}>
                <Text style={styles.detailTitle}>{title}</Text>
                <Text style={styles.detailDescription}>{description}</Text>
              </View>
            </View>
          ))}
        </View>
        {!canVerify && (
          <Text style={styles.description}>
            {session.type === 'preview' ? '미리보기에서는 화면을 확인할 수 있어요.' : '본인인증은 Android 또는 iOS 개발 빌드에서 진행해 주세요.'}
          </Text>
        )}
        {message && <Text accessibilityRole="alert" style={styles.description}>{message === 'duplicateIdentity' ? duplicateMessage || messages[message] : messages[message]}</Text>}
        {signupBlocked && (
          <SignupPrimaryButton label="로그인으로 돌아가기"
            onPress={() => { setSession(null); router.dismissTo('/'); }} style={styles.primary} />
        )}
        {!signupBlocked && (
          <SignupPrimaryButton
            label={busy ? '확인 중…' : confirmationAttempt ? '인증 결과 다시 확인' : '본인확인 시작하기'}
            disabled={!canVerify}
            busy={busy}
            onPress={() => void verify(confirmationAttempt ?? undefined)}
            style={[styles.primary, compact && styles.compactPrimary]}
          />
        )}
        {confirmationAttempt && !busy && (
          <Pressable accessibilityRole="button" onPress={() => void verify()} style={styles.back}>
            <Text style={styles.backLabel}>본인인증 다시 시작</Text>
          </Pressable>
        )}
      </ScrollView>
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
  content: { flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 6, paddingBottom: 24 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 13 },
  progress: { color: '#687587', fontSize: 15 },
  currentStep: { color: SignupColors.accentText },
  title: { color: '#151B28', fontSize: 27, lineHeight: 35, fontWeight: '700' },
  description: { color: '#687181', fontSize: 14, lineHeight: 21, marginTop: 12 },
  intro: { marginTop: 14 },
  illustrationArea: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 16 },
  compactIllustrationArea: { paddingVertical: 10 },
  illustration: { width: '100%', maxWidth: 216 },
  details: { padding: 15, gap: 24, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: '#E4E8EE', backgroundColor: '#FAFAFB' },
  compactDetails: { paddingVertical: 12, gap: 12 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  detailBadge: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FDEEEB' },
  detailIcon: { width: 23, height: 23 },
  detailText: { flex: 1, gap: 2 },
  detailTitle: { color: '#151B28', fontSize: 15, fontWeight: '700' },
  detailDescription: { color: '#525D6D', fontSize: 13, lineHeight: 19 },
  primary: { marginTop: 22 },
  compactPrimary: { marginTop: 14 },
  back: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  backIcon: { width: 12, height: 12, marginLeft: 4, borderLeftWidth: 1.5, borderBottomWidth: 1.5, borderColor: '#151B28', transform: [{ rotate: '45deg' }] },
  backLabel: { color: '#304E74', fontWeight: '700' },
});
