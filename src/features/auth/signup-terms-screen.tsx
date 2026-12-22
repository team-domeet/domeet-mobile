import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors } from '@/constants/theme';

import { LoginDestinationScreen } from './login-destination-screen';
import { SignupPrimaryButton } from './signup-primary-button';
import { useSignupSession } from './signup-session';
import { signupTerms, type SignupTerm } from './signup-terms';
import { fetchSignupTerms, submitSignupTerms, type SignupTermsCatalog, type SignupTermsResult } from './signup-terms-api';

type TermId = SignupTerm['id'];

const submissionMessages = {
  configuration: '가입 서버 주소를 확인해 주세요.',
  invalidConsents: '약관 목록 또는 버전이 서버와 일치하지 않아요.',
  conflict: '현재 가입 상태에서는 약관을 제출할 수 없어요. 로그인 화면에서 다시 시작해 주세요.',
  unavailable: '지금은 약관 동의를 저장할 수 없어요. 잠시 후 다시 시도해 주세요.',
  network: '서버에 연결할 수 없어요. 연결을 확인하고 다시 시도해 주세요.',
} satisfies Record<Exclude<SignupTermsResult, 'accepted' | 'profile' | 'interests' | 'invalidToken'>, string>;

function ConsentCheck({ checked }: { checked: boolean }) {
  return (
    <View style={[styles.checkbox, checked && styles.checked]}>
      <View style={[styles.checkmark, checked && styles.checkedMark]} />
    </View>
  );
}

export function SignupTermsScreen() {
  const { session, setSession } = useSignupSession();
  const [accepted, setAccepted] = useState<Partial<Record<TermId, boolean>>>({});
  const [document, setDocument] = useState<SignupTerm | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState<keyof typeof submissionMessages | null>(null);
  const request = useRef<AbortController | null>(null);
  const [catalog, setCatalog] = useState<{ token: string; value: SignupTermsCatalog } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const token = session?.type === 'preview' ? null : session?.token;
  const currentCatalog = catalog?.token === token ? catalog?.value : null;
  const terms = session?.type === 'preview' ? signupTerms : currentCatalog?.terms ?? [];
  const isDraft = session?.type === 'preview' || currentCatalog?.draft === true;
  const allRequiredAccepted = terms.length > 0 && terms.every(({ id }) => accepted[id] === true);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    let active = true;
    fetchSignupTerms(controller).then((value) => {
      if (active) {
        setAccepted({});
        setDocument(null);
        setLoadFailed(false);
        setCatalog({ token, value });
      }
    }).catch(() => {
      if (active) setLoadFailed(true);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [token, revision]);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, [session]);

  if (!session) {
    return (
      <LoginDestinationScreen
        title="소셜 로그인이 필요해요"
        description="가입을 시작하거나 계속하려면 같은 소셜 계정으로 다시 로그인해 주세요."
      />
    );
  }

  function toggleTerm(id: TermId) {
    setAccepted((current) => ({ ...current, [id]: !current[id] }));
  }

  async function continueSignup() {
    if (!allRequiredAccepted || !session || request.current) return;
    if (session.type === 'preview') {
      router.push({ pathname: '/signup/[step]', params: { step: 'identity' } });
      return;
    }
    if (Date.now() >= session.expiresAt) {
      setSession(null);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setSubmitting(true);
    setSubmissionError(null);

    const consents = terms.map(({ id, version }) => ({ id, version }));
    const result = await submitSignupTerms(session.token, consents, controller);
    if (request.current !== controller) return;

    request.current = null;
    setSubmitting(false);
    if (result === 'accepted' || result === 'profile' || result === 'interests') {
      router.replace({ pathname: '/signup/[step]', params: { step: result === 'accepted' ? 'identity' : result } });
    } else if (result === 'invalidToken') {
      setSession(null);
    } else {
      setSubmissionError(result);
      if (result === 'invalidConsents') {
        setCatalog(null);
        setAccepted({});
        setRevision((current) => current + 1);
      }
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, styles.signupContent]}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="로그인으로 돌아가기" disabled={submitting} onPress={() => { setSession(null); router.dismissTo('/'); }} style={styles.close}>
            <Text style={styles.closeIcon}>×</Text>
          </Pressable>
          <Text accessibilityLabel="가입 4단계 중 1단계" style={styles.progress}>
            <Text style={styles.currentStep}>1</Text> / 4
          </Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>{'서비스 이용을 위해\n약관에 동의해 주세요'}</Text>
        <Text style={styles.description}>{'안전하고 즐거운 만남을 위해\n아래 약관에 동의해 주세요.'}</Text>

        {terms.length === 0 && (
          loadFailed ? <Pressable accessibilityRole="button" onPress={() => { setLoadFailed(false); setRevision((current) => current + 1); }}>
            <Text accessibilityRole="alert" style={styles.link}>약관을 불러오지 못했어요. 다시 시도</Text>
          </Pressable> : <Text style={styles.secondary}>약관 불러오는 중…</Text>
        )}
        <View style={styles.terms}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: allRequiredAccepted, disabled: submitting || terms.length === 0 }}
            disabled={submitting || terms.length === 0}
            onPress={() => setAccepted(allRequiredAccepted ? {} : Object.fromEntries(terms.map(({ id }) => [id, true])))}
            style={[styles.term, styles.allTerms]}>
            <ConsentCheck checked={allRequiredAccepted} />
            <Text style={[styles.label, styles.allTermsLabel]}>약관 전체 동의</Text>
          </Pressable>
          {terms.map((term, index) => (
            <View key={term.id} style={styles.row}>
              {index > 0 && <View style={styles.divider} />}
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: accepted[term.id] === true, disabled: submitting || terms.length === 0 }}
                disabled={submitting}
                onPress={() => toggleTerm(term.id)}
                style={styles.term}>
                <ConsentCheck checked={accepted[term.id] === true} />
                <Text style={styles.label}>[필수] {term.title}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={term.title + ' 본문 보기'}
                onPress={() => setDocument(term)}
                style={styles.details}>
                <View style={styles.chevron} />
              </Pressable>
            </View>
          ))}
        </View>
        {submissionError && (
          <Text accessibilityRole="alert" style={styles.secondary}>{submissionMessages[submissionError]}</Text>
        )}
        <SignupPrimaryButton
          label={submitting ? '저장 중…' : '다음'}
          disabled={!allRequiredAccepted}
          busy={submitting}
          onPress={continueSignup}
          style={[styles.next, (!allRequiredAccepted || submitting) && styles.disabledNext]}
        />
      </ScrollView>

      <Modal visible={document !== null} animationType="slide" onRequestClose={() => setDocument(null)}>
        <SafeAreaView style={styles.screen} accessibilityViewIsModal>
          <View style={styles.documentHeader}>
            {isDraft && <Text style={styles.badge}>검토용 초안</Text>}
            <Pressable accessibilityRole="button" onPress={() => setDocument(null)} style={styles.back}>
              <Text style={styles.link}>닫기</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            <Text accessibilityRole="header" style={styles.documentTitle}>{document?.title}</Text>
            {document?.paragraphs.flatMap((paragraph) => paragraph.split(/\r?\n\s*\r?\n/)).map((paragraph, index) => (
              <Text key={index} style={styles.body}>{paragraph}</Text>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SignupColors.background },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 24, gap: 16 },
  signupContent: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 },
  close: { width: 44, height: 44, justifyContent: 'center' },
  closeIcon: { color: '#151B28', fontSize: 30, fontWeight: '300' },
  progress: { color: '#9298A3', fontSize: 16 },
  currentStep: { color: SignupColors.accent },
  documentHeader: { width: '100%', maxWidth: 480, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 4 },
  badge: { backgroundColor: SignupColors.fieldBackground, color: '#525D6D', fontSize: 13, fontWeight: '600', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  back: { marginLeft: 'auto', minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  documentTitle: { color: SignupColors.text, fontSize: 23, fontWeight: '700', marginBottom: 8 },
  title: { color: SignupColors.text, fontSize: 28, lineHeight: 37, fontWeight: '700', letterSpacing: -0.7 },
  description: { color: SignupColors.secondaryText, fontSize: 16, lineHeight: 23 },
  secondary: { color: '#525D6D', fontSize: 15, lineHeight: 23 },
  body: { color: '#343E4F', fontSize: 16, lineHeight: 27 },
  terms: { marginTop: 10, marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center' },
  divider: { position: 'absolute', top: 0, left: 48, right: 8, height: StyleSheet.hairlineWidth, backgroundColor: '#E4E8EE' },
  term: { flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 8, paddingLeft: 6 },
  allTerms: { flex: 0, minHeight: 66, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#E4E8EE', marginBottom: 4 },
  allTermsLabel: { fontSize: 17, fontWeight: '700' },
  checkbox: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#E4E8EE', alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: SignupColors.accent },
  checkmark: { width: 7, height: 13, marginBottom: 3, borderRightWidth: 2, borderBottomWidth: 2, borderColor: '#798596', transform: [{ rotate: '45deg' }] },
  checkedMark: { borderColor: '#FFFFFF' },
  label: { flexShrink: 1, color: '#202632', fontSize: 15 },
  details: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end', paddingRight: 8 },
  chevron: { width: 9, height: 9, borderTopWidth: 1.5, borderRightWidth: 1.5, borderColor: '#9CA3AF', transform: [{ rotate: '45deg' }] },
  link: { color: '#304E74', fontWeight: '700' },
  next: { marginTop: 'auto', minHeight: 52 },
  disabledNext: { backgroundColor: '#D5D6D9' },
});
