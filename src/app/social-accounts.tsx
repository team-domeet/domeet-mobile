import { Redirect, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, View, Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SettingsButton as Button, SettingsHeader } from '@/components/settings-ui';
import { useMemberSession } from '@/features/auth/member-session';
import { completeSocialLink, listLinkedProviders, reauthenticateSocialLink, SocialLinkRequestError,
  startSocialLink, type LinkedProvider, type LinkProvider } from '@/features/auth/social-link-api';
import { authenticateSocialLink } from '@/features/auth/social-link-credential';

const names = { GOOGLE: 'Google', KAKAO: '카카오', APPLE: 'Apple' };
const supported: LinkProvider[] = ['GOOGLE', 'KAKAO'];

export default function SocialAccountsRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return (
    <ThemedView style={styles.screen}>
      <SettingsHeader title="소셜 계정 연결" />
      <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
        {session?.type === 'authenticated' ? (
          <AccountLinks key={session.accessToken} token={session.accessToken} refreshSession={refreshSession} />
        ) : refreshStatus === 'failed' ? <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} /> :
          <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
      </SafeAreaView>
    </ThemedView>
  );
}

function AccountLinks({ token, refreshSession }: { token: string; refreshSession: () => Promise<void> }) {
  const [providers, setProviders] = useState<LinkedProvider[]>();
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef<AbortController | null>(null);
  usePreventRemove(busy);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 12_000);
    void listLinkedProviders(token, controller.signal).then((result) => {
      if (active) { setProviders(result); setFailed(false); }
    }).catch((error: unknown) => {
      if (!active) return;
      if (error instanceof SocialLinkRequestError && error.code === 'INVALID_ACCESS_TOKEN') void refreshSession();
      setFailed(true);
    }).finally(() => clearTimeout(timer));
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [token, refreshSession, revision]);

  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);

  async function link(existing: LinkProvider, target: LinkProvider) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage('기존 계정을 다시 인증해 주세요.');
    try {
      const existingAttempt = await startSocialLink(token, existing, controller.signal);
      const existingProof = await authenticateSocialLink(existing, existingAttempt);
      if (controller.signal.aborted) return;
      if (!existingProof) { setMessage('인증을 취소했어요.'); return; }
      const targetAttempt = await reauthenticateSocialLink(token, existingProof, target, controller.signal);
      if (controller.signal.aborted) return;
      setMessage('연결할 새 계정을 인증해 주세요.');
      const targetProof = await authenticateSocialLink(target, targetAttempt);
      if (controller.signal.aborted) return;
      if (!targetProof) { setMessage('인증을 취소했어요.'); return; }
      const linked = await completeSocialLink(token, targetProof, controller.signal);
      if (controller.signal.aborted) return;
      setProviders(linked);
      setMessage(`${names[target]} 계정이 연결됐어요.`);
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = error instanceof SocialLinkRequestError ? error.code : 'UNAVAILABLE';
      if (code === 'INVALID_ACCESS_TOKEN') void refreshSession();
      const messages: Record<string, string> = {
        SOCIAL_REAUTHENTICATION_MISMATCH: '이미 연결된 기존 소셜 계정으로 다시 인증해 주세요.',
        SOCIAL_ACCOUNT_LINK_CONFLICT: '이미 연결된 제공자이거나 다른 회원이 사용 중인 계정이에요.',
        INVALID_SOCIAL_TOKEN: '인증이 만료되었거나 일치하지 않아요. 처음부터 다시 시도해 주세요.',
        INVALID_ACCESS_TOKEN: '로그인 상태를 확인해 주세요.',
        CONFIGURATION: '소셜 로그인 설정을 확인해 주세요.',
        BUILD_REQUIRED: 'Android 개발 빌드에서 다시 시도해 주세요.',
        ACCOUNT_TEMPORARILY_RESTRICTED: '현재 계정 이용이 제한되어 있어요.',
        ACCOUNT_SUSPENDED: '현재 계정 이용이 정지되어 있어요.',
      };
      setMessage(messages[code] ?? '연결 결과를 확인하지 못했어요. 다시 시도해 주세요.');
      setRevision((value) => value + 1);
    } finally {
      if (request.current === controller) { request.current = null; setBusy(false); }
    }
  }

  const existing = supported.find((provider) => providers?.includes(provider));
  const target = supported.find((provider) => !providers?.includes(provider));
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <ThemedText themeColor="textSecondary" style={styles.heading}>로그인 계정</ThemedText>
      {failed && <>
        <ThemedText accessibilityRole="alert">연결 정보를 불러오지 못했어요.</ThemedText>
        <Button title="다시 시도" onPress={() => setRevision((value) => value + 1)} disabled={busy} />
      </>}
      {!providers && !failed && <ActivityIndicator accessibilityLabel="소셜 계정 목록 불러오는 중" />}
      {providers?.map((provider) => <View key={provider} style={styles.row}>
        <ProviderName provider={provider} />
        <ThemedText type="small" themeColor="textSecondary">연결됨</ThemedText>
      </View>)}
      {providers && !failed && target && existing && (Platform.OS === 'android' ? <>
        <View style={styles.row}>
          <ProviderName provider={target} />
          <Button compact title="연결" disabled={busy} onPress={() => void link(existing, target)} />
        </View>
        <ThemedText type="small" themeColor="textSecondary">{names[existing]} 계정을 먼저 인증하고 {names[target]} 계정을 연결해요.</ThemedText>
      </> : <ThemedText>Android에서 추가 계정을 연결할 수 있어요.</ThemedText>)}
      {busy && <ActivityIndicator accessibilityLabel="계정 연결 중" />}
      {!!message && <ThemedText accessibilityLiveRegion="polite">{message}</ThemedText>}
    </ScrollView>
  );
}

const logos = {
  GOOGLE: require('@/assets/images/auth/google.png'),
  KAKAO: require('@/assets/images/auth/kakao.png'),
  APPLE: require('@/assets/images/auth/apple.png'),
};

function ProviderName({ provider }: { provider: LinkedProvider }) {
  return <>
    <View style={[styles.logo, { backgroundColor: provider === 'KAKAO' ? '#FEE500' : provider === 'APPLE' ? '#000' : '#F5F6F8' }]}>
      <Image source={logos[provider]} style={{ width: 19, height: 19 }} resizeMode="contain" />
    </View>
    <ThemedText style={{ flex: 1 }}>{names[provider]}</ThemedText>
  </>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 22, gap: 10 },
  heading: { fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 12 },
  logo: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
