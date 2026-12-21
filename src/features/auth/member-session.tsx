import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';

import { revokeWithdrawnGoogleAccount } from './google-withdrawal';

import { logoutMember, LogoutRequestError, refreshMemberTokens, withdrawMember, WithdrawalRequestError, type LogoutScope, type MemberTokens } from './member-token-api';

type MemberSession =
  | { type: 'authenticated'; accessToken: string; expiresAt: number }
  | { type: 'preview' };

const refreshTokenKey = 'domeet.member.refreshToken';
const storageOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const MemberSessionContext = createContext<{
  session: MemberSession | null;
  refreshStatus: 'pending' | 'failed' | 'idle';
  refreshSession: () => Promise<void>;
  startSession: (login: MemberTokens) => Promise<void>;
  startPreviewSession: () => void;
  logout: (scope?: LogoutScope) => Promise<void>;
  loggingOut: boolean;
  withdraw: () => Promise<void>;
  withdrawing: boolean;
} | null>(null);

export function MemberSessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<MemberSession | null>(null);
  const [refreshStatus, setRefreshStatus] = useState<'pending' | 'failed' | 'idle'>(
    Platform.OS === 'web' ? 'idle' : 'pending',
  );
  const refreshRequest = useRef<Promise<void> | null>(null);
  const rotatedTokens = useRef<MemberTokens | null>(null);
  const logoutRequest = useRef<Promise<void> | null>(null);
  const withdrawalRequest = useRef<Promise<void> | null>(null);
  const localCleanupPending = useRef(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const startSession = useCallback(async ({ accessToken, refreshToken, expiresAt }: MemberTokens) => {
    if (expiresAt <= Date.now()) throw new Error('Access token expired');
    await SecureStore.setItemAsync(refreshTokenKey, refreshToken, storageOptions);
    setSession({ type: 'authenticated', accessToken, expiresAt });
  }, []);

  const clearStoredSession = useCallback(async () => {
    await SecureStore.deleteItemAsync(refreshTokenKey, storageOptions);
    localCleanupPending.current = false;
  }, []);

  async function finishSessionCleanup() {
    rotatedTokens.current = null;
    localCleanupPending.current = true;
    setRefreshStatus('pending');
    setSession(null);
    try {
      await clearStoredSession();
      setRefreshStatus('idle');
    } catch {
      setRefreshStatus('failed');
    }
  }

  const refreshSession = useCallback(() => {
    if (logoutRequest.current) return logoutRequest.current.catch(() => {});
    if (withdrawalRequest.current) return withdrawalRequest.current.catch(() => {});
    if (refreshRequest.current) return refreshRequest.current;
    const request = Promise.resolve().then(async () => {
      setRefreshStatus('pending');
      setSession(null);
      try {
        if (localCleanupPending.current) {
          await clearStoredSession();
          setRefreshStatus('idle');
          return;
        }
        // The server has already rotated the token if only the local write failed.
        const storedToken = rotatedTokens.current?.refreshToken ?? await SecureStore.getItemAsync(refreshTokenKey, storageOptions);
        if (!storedToken) {
          setRefreshStatus('idle');
          return;
        }
        const pending = rotatedTokens.current;
        const result = pending && pending.expiresAt > Date.now() ? pending : await refreshMemberTokens(storedToken);
        if (result === 'rejected') {
          await SecureStore.deleteItemAsync(refreshTokenKey, storageOptions);
        } else {
          rotatedTokens.current = result;
          await startSession(result);
        }
        rotatedTokens.current = null;
        setRefreshStatus('idle');
      } catch {
        setRefreshStatus('failed');
      } finally {
        refreshRequest.current = null;
      }
    });
    refreshRequest.current = request;
    return request;
  }, [clearStoredSession, startSession]);

  useEffect(() => {
    if (Platform.OS !== 'web') void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (session?.type !== 'authenticated' || loggingOut || withdrawing) return;
    const timer = setTimeout(() => void refreshSession(), Math.max(0, session.expiresAt - Date.now()));
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && session.expiresAt <= Date.now()) void refreshSession();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [loggingOut, refreshSession, session, withdrawing]);

  function logout(scope: LogoutScope = 'current') {
    if (logoutRequest.current) return logoutRequest.current;
    if (withdrawalRequest.current) return Promise.reject(new Error('Account withdrawal in progress'));
    if (refreshRequest.current) return Promise.reject(new Error('Session refresh in progress'));
    if (!session) return Promise.resolve();

    const request = Promise.resolve().then(async () => {
      setLoggingOut(true);
      try {
        if (session.type === 'authenticated') {
          try {
            await logoutMember(session.accessToken, scope);
          } catch (error) {
            if (!(error instanceof LogoutRequestError) || error.status !== 401) throw error;
            const pending = rotatedTokens.current;
            const storedToken = pending?.refreshToken ?? await SecureStore.getItemAsync(refreshTokenKey, storageOptions);
            const refreshed = pending && pending.expiresAt > Date.now() ? pending
              : storedToken ? await refreshMemberTokens(storedToken) : 'rejected';
            if (refreshed === 'rejected') {
              if (scope === 'all') throw error;
              // Both credentials are rejected. There is no usable current session to restore.
              await finishSessionCleanup();
              return;
            }
            rotatedTokens.current = refreshed;
            await startSession(refreshed);
            rotatedTokens.current = null;
            await logoutMember(refreshed.accessToken, scope);
          }
          await finishSessionCleanup();
          return;
        }
        rotatedTokens.current = null;
        setSession(null);
      } finally {
        logoutRequest.current = null;
        setLoggingOut(false);
      }
    });
    logoutRequest.current = request;
    return request;
  }

  function withdraw() {
    if (withdrawalRequest.current) return withdrawalRequest.current;
    if (session?.type !== 'authenticated' || refreshRequest.current || logoutRequest.current) {
      return Promise.reject(new Error('Cannot withdraw without an active member session'));
    }

    const request = Promise.resolve().then(async () => {
      setWithdrawing(true);
      let googleSubject: string | null;
      try {
        try {
          googleSubject = await withdrawMember(session.accessToken);
        } catch (error) {
          if (!(error instanceof WithdrawalRequestError) || error.status !== 401) throw error;
          const pending = rotatedTokens.current;
          const storedToken = pending?.refreshToken ?? await SecureStore.getItemAsync(refreshTokenKey, storageOptions);
          const refreshed = pending && pending.expiresAt > Date.now() ? pending
            : storedToken ? await refreshMemberTokens(storedToken) : 'rejected';
          if (refreshed === 'rejected') throw error;
          rotatedTokens.current = refreshed;
          await startSession(refreshed);
          rotatedTokens.current = null;
          googleSubject = await withdrawMember(refreshed.accessToken);
        }
        const revoked = googleSubject === null || await revokeWithdrawnGoogleAccount(googleSubject);
        await finishSessionCleanup();
        if (!revoked) {
          Alert.alert('회원 탈퇴 완료', 'Google 계정의 두밋 연결 해제는 Google 계정 관리에서 마무리해 주세요.', [
            { text: '닫기', style: 'cancel' },
            { text: 'Google 계정 관리', onPress: () => void Linking.openURL('https://myaccount.google.com/permissions').catch(() => {}) },
          ]);
        }
      } finally {
        withdrawalRequest.current = null;
        setWithdrawing(false);
      }
    });
    withdrawalRequest.current = request;
    return request;
  }

  function startPreviewSession() {
    setSession({ type: 'preview' });
  }

  return (
    <MemberSessionContext.Provider value={{
      session, refreshStatus, refreshSession, startSession, startPreviewSession, logout, loggingOut, withdraw, withdrawing,
    }}>
      {children}
    </MemberSessionContext.Provider>
  );
}

export function useMemberSession() {
  const member = useContext(MemberSessionContext);
  if (!member) throw new Error('Missing member session provider');
  return member;
}
