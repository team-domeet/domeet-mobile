import * as ImagePicker from 'expo-image-picker';
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SettingsEmpty, SettingsHeader, SettingsButton } from '@/components/settings-ui';
import { ThemedText as Text } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { CurrentSessionLogout } from '@/features/auth/current-session-logout';
import { IdentityVerificationWindow, supportsIdentityVerification } from '@/features/auth/identity-verification-window';
import { useMemberSession } from '@/features/auth/member-session';
import { SignupPrimaryButton } from '@/features/auth/signup-primary-button';
import type { IdentityAttempt } from '@/features/auth/signup-identity-api';
import { appealError, markNoticeRead, readAppeal, readNotices, SanctionsApiError, startAppealIdentity, submitAppeal,
  type Appeal, type Notice } from './sanctions-api';
import { useRestriction } from './use-restriction';

function Screen({ title, children, standalone }: PropsWithChildren<{ title: string; standalone?: boolean }>) {
  const theme = useTheme();
  return (
    <SafeAreaView edges={standalone ? undefined : ['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
      {!standalone && <SettingsHeader title={title} />}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {standalone && <Text accessibilityRole="header" style={styles.title}>{title}</Text>}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function date(value: string) {
  return new Date(value).toLocaleString('ko-KR');
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return <SettingsButton title={label} onPress={onPress} />;
}

export function AccountRestrictionScreen() {
  const { session, refreshStatus, refreshSession } = useMemberSession();
  const { status, retry } = useRestriction(session?.type === 'authenticated' ? session.accessToken : null, refreshSession);
  if (!session && refreshStatus === 'pending') return <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />;
  if (session?.type !== 'authenticated') return <Redirect href="/" />;
  if (status.kind === 'none') return <Redirect href="/home" />;

  return (
    <Screen standalone title="서비스 이용 제한">
      {status.kind === 'loading' && <ActivityIndicator accessibilityLabel="이용 제한 확인 중" />}
      {status.kind === 'error' && <Text accessibilityRole="alert" style={styles.body}>이용 상태를 확인하지 못했어요.</Text>}
      {status.kind === 'temporary' && (
        <>
          <Text style={styles.body}>안전 관련 사항을 확인하고 있어요.</Text>
          <Text style={styles.body}>시작 {date(status.startsAt)}</Text>
          <Text style={styles.body}>종료 예정 {date(status.endsAt)}</Text>
        </>
      )}
      {status.kind === 'formal' && (
        <>
          <Text style={styles.subtitle}>{status.sanction.type === 'PERMANENT' ? '영구 정지'
            : status.sanction.type === 'SUSPEND_7D' ? '7일 정지' : '30일 정지'}</Text>
          <Text style={styles.body}>{status.sanction.reason}</Text>
          {status.sanction.endsAt && <Text style={styles.body}>종료 예정 {date(status.sanction.endsAt)}</Text>}
          <SignupPrimaryButton label="이의제기 또는 진행 상태 확인"
            onPress={() => router.push({ pathname: '/sanction-appeal/[id]', params: { id: String(status.sanction.id) } })} />
        </>
      )}
      <Action label="이용 상태 다시 확인" onPress={retry} />
      <Action label="제재 알림" onPress={() => router.push('/sanction-notices')} />
      <CurrentSessionLogout />
    </Screen>
  );
}

const appealStatuses = { RECEIVED: '접수 완료', REVIEWING: '검토 중', DELAYED: '검토 지연', COMPLETED: '처리 완료' };
const results = { UPHELD: '제재 유지', REDUCED: '제재 감경', RELEASED: '제재 해제' };

export function SanctionAppealScreen({ id }: { id: number }) {
  const theme = useTheme();
  const { session, refreshStatus, refreshSession } = useMemberSession();
  const token = session?.type === 'authenticated' ? session.accessToken : null;
  const [appeal, setAppeal] = useState<Appeal | null>(null);
  const [formReady, setFormReady] = useState(false);
  const [reason, setReason] = useState('');
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [attempt, setAttempt] = useState<IdentityAttempt | null>(null);
  const [verified, setVerified] = useState<IdentityAttempt | null>(null);

  const run = useCallback(async (action: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setNotice('');
    try {
      await action();
    } catch (error) {
      if (error instanceof SanctionsApiError && error.status === 401) void refreshSession();
      setNotice(appealError(error));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [refreshSession]);

  const load = useCallback(() => {
    if (!token) return;
    void run(async () => {
      setAppeal(await readAppeal(token, id));
      setFormReady(true);
    });
  }, [id, run, token]);

  useEffect(() => {
    if (!token) return;
    let current = true;
    void readAppeal(token, id).then(value => {
      if (!current) return;
      setAppeal(value);
      setFormReady(true);
    }).catch(error => {
      if (current) setNotice(appealError(error));
    });
    return () => { current = false; };
  }, [id, token]);

  if (!session && refreshStatus === 'pending') return <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />;
  if (!token) return <Redirect href="/" />;

  function pickPhoto() {
    void run(async () => {
      const selected = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (selected.canceled) return;
      const image = selected.assets[0];
      if (!image || (image.fileSize ?? 0) > 10 * 1024 * 1024) {
        setNotice('10MB 이하의 사진을 선택해 주세요.');
        return;
      }
      setPhoto(image);
    });
  }

  function send() {
    if (!token || !verified) return;
    if (verified.expiresAt <= Date.now()) {
      setVerified(null);
      setNotice('인증 유효 시간이 지났어요. 다시 본인확인해 주세요.');
      return;
    }
    void run(async () => {
      try {
        await submitAppeal(token, id, verified.identityVerificationId, reason.trim(), photo);
      } catch (error) {
        if (error instanceof SanctionsApiError && error.code === 'SANCTION_APPEAL_ALREADY_SUBMITTED') {
          setAppeal(await readAppeal(token, id));
          return;
        }
        if (error instanceof SanctionsApiError && (
          error.code === 'IDENTITY_VERIFICATION_ATTEMPT_NOT_FOUND' || error.code === 'SANCTION_APPEAL_IDENTITY_MISMATCH'
        )) setVerified(null);
        throw error;
      }
      setAppeal(await readAppeal(token, id));
      setPhoto(null);
      setVerified(null);
    });
  }

  return (
    <Screen title="제재 이의제기">
      {(busy || (!formReady && !notice)) && <ActivityIndicator accessibilityLabel="요청 처리 중" />}
      {notice !== '' && <Text accessibilityRole="alert" style={styles.body}>{notice}</Text>}
      {appeal && (
        <View style={[styles.card, { borderColor: theme.backgroundElement }]}>
          <Text style={styles.subtitle}>{appealStatuses[appeal.status]}</Text>
          {appeal.status !== 'COMPLETED' && <Text style={styles.body}>처리 기한 {date(appeal.dueAt)}</Text>}
          {appeal.result && <Text style={styles.subtitle}>{results[appeal.result]}</Text>}
          {appeal.decisionReason && <Text style={styles.body}>{appeal.decisionReason}</Text>}
        </View>
      )}
      {formReady && !appeal && (
        <>
          <Text style={styles.body}>제재당 한 번만 제출할 수 있어요. 접수 후에는 철회할 수 없어요.</Text>
          <TextInput accessibilityLabel="이의제기 사유" placeholder="이의제기 사유" multiline maxLength={1000}
            placeholderTextColor={theme.textSecondary}
            style={[styles.field, { color: theme.text, backgroundColor: theme.backgroundElement }]} value={reason} onChangeText={setReason} />
          <Text type="small" themeColor="textSecondary" style={{ textAlign: 'right' }}>{reason.length} / 1,000</Text>
          <Action label={photo ? '첨부 사진 삭제' : '증빙 사진 첨부 (선택)'}
            onPress={photo ? () => setPhoto(null) : pickPhoto} />
          {photo && <Text style={styles.body}>{photo.fileName ?? '사진 1장 첨부됨'}</Text>}
          {!supportsIdentityVerification && <Text style={styles.body}>이 기기에서는 본인확인을 열 수 없어요.</Text>}
          {verified ? (
            <SignupPrimaryButton label="이의제기 제출" busy={busy} disabled={!reason.trim()} onPress={send} />
          ) : (
            <SignupPrimaryButton label="본인확인" busy={busy} disabled={!supportsIdentityVerification || !reason.trim()}
              onPress={() => void run(async () => setAttempt(await startAppealIdentity(token, id)))} />
          )}
        </>
      )}
      {(!formReady || appeal) && <Action label="상태 다시 확인" onPress={load} />}
      {attempt && (
        <IdentityVerificationWindow attempt={attempt}
          onClose={() => setAttempt(null)}
          onFailure={() => { setAttempt(null); setNotice('본인확인을 완료하지 못했어요. 다시 시도해 주세요.'); }}
          onComplete={() => { setVerified(attempt); setAttempt(null); }} />
      )}
    </Screen>
  );
}

export function SanctionNoticesScreen() {
  const theme = useTheme();
  const { session, refreshStatus, refreshSession } = useMemberSession();
  const token = session?.type === 'authenticated' ? session.accessToken : null;
  const [items, setItems] = useState<Notice[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const active = useRef(false);
  const load = useCallback(async (before?: number) => {
    if (!token || active.current) return;
    active.current = true;
    setBusy(true);
    setNotice('');
    try {
      const page = await readNotices(token, before);
      const sanctions = page.notifications.filter(item => item.sanctionId && item.type.startsWith('SANCTION_'));
      setItems(previous => before ? [...previous, ...sanctions] : sanctions);
      setCursor(page.nextBeforeId);
      setLoaded(true);
    } catch (error) {
      if (error instanceof SanctionsApiError && error.status === 401) void refreshSession();
      setNotice(appealError(error));
    } finally {
      active.current = false;
      setBusy(false);
    }
  }, [refreshSession, token]);

  useEffect(() => {
    if (!token) return;
    let current = true;
    void readNotices(token).then(page => {
      if (!current) return;
      setItems(page.notifications.filter(item => item.sanctionId && item.type.startsWith('SANCTION_')));
      setCursor(page.nextBeforeId);
      setLoaded(true);
    }).catch(error => {
      if (current) setNotice(appealError(error));
    });
    return () => { current = false; };
  }, [token]);

  if (!session && refreshStatus === 'pending') return <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />;
  if (!token) return <Redirect href="/" />;

  async function openNotice(item: Notice) {
    if (!token || active.current) return;
    active.current = true;
    setBusy(true);
    try {
      if (!item.readAt) {
        await markNoticeRead(token, item.id);
        setItems(previous => previous.map(row => row.id === item.id ? { ...row, readAt: new Date().toISOString() } : row));
      }
      if (item.sanctionId) router.push({ pathname: '/sanction-appeal/[id]', params: { id: String(item.sanctionId) } });
    } catch (error) {
      if (error instanceof SanctionsApiError && error.status === 401) void refreshSession();
      setNotice(appealError(error));
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return (
    <Screen title="제재 알림">
      {notice && <Text accessibilityRole="alert" style={styles.body}>{notice}</Text>}
      {(busy || (!loaded && !notice)) && <ActivityIndicator accessibilityLabel="제재 알림 확인 중" />}
      {loaded && !items.length && !cursor && <SettingsEmpty>받은 제재 알림이 없어요</SettingsEmpty>}
      {items.map(item => (
        <Pressable key={item.id} accessibilityRole="button" style={[styles.card, { borderColor: theme.backgroundElement }]} disabled={busy} onPress={() => void openNotice(item)}>
          <Text style={styles.subtitle}>{item.title}{item.readAt ? '' : ' · 미확인'}</Text>
          <Text style={styles.body}>{item.body}</Text>
        </Pressable>
      ))}
      {cursor !== null && <SignupPrimaryButton label="더 보기" busy={busy} onPress={() => void load(cursor)} />}
      {notice !== '' && <Action label="다시 시도" onPress={() => void load()} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 22, paddingBottom: 42, gap: 12 },
  title: { fontSize: 24, lineHeight: 32, fontWeight: '700' },
  subtitle: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 23, fontWeight: '400' },
  field: { minHeight: 156, padding: 16, textAlignVertical: 'top', borderRadius: 14, fontSize: 16 },
  card: { paddingVertical: 14, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth },
});
