import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';

import { logoutMember, refreshMemberTokens, withdrawMember, type LogoutScope, type MemberTokens } from './member-token-api';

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
  const withdrawalCleanupPending = useRef(false);
  const confirmedAllDeviceLogout = useRef<MemberSession | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const startSession = useCallback(async ({ accessToken, refreshToken, expiresAt }: MemberTokens) => {
    if (expiresAt <= Date.now()) throw new Error('Access token expired');
    await SecureStore.setItemAsync(refreshTokenKey, refreshToken, storageOptions);
    setSession({ type: 'authenticated', accessToken, expiresAt });
  }, []);

  const refreshSession = useCallback(() => {
    if (logoutRequest.current) return logoutRequest.current.catch(() => {});
    if (withdrawalRequest.current) return withdrawalRequest.current.catch(() => {});
    if (refreshRequest.current) return refreshRequest.current;
    const request = Promise.resolve().then(async () => {
      setRefreshStatus('pending');
      setSession(null);
      try {
        if (withdrawalCleanupPending.current) {
          await SecureStore.deleteItemAsync(refreshTokenKey, storageOptions);
          withdrawalCleanupPending.current = false;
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
  }, [startSession]);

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
          // If SecureStore failed after the server returned 204, only retry the local cleanup.
          if (confirmedAllDeviceLogout.current !== session) {
            await logoutMember(session.accessToken, scope);
            if (scope === 'all') confirmedAllDeviceLogout.current = session;
          }
          await SecureStore.deleteItemAsync(refreshTokenKey, storageOptions);
          confirmedAllDeviceLogout.current = null;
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
      try {
        await withdrawMember(session.accessToken);
        // The server has ended every session. A failed device cleanup must never resend DELETE.
        rotatedTokens.current = null;
        confirmedAllDeviceLogout.current = null;
        withdrawalCleanupPending.current = true;
        setRefreshStatus('pending');
        setSession(null);
        try {
          await SecureStore.deleteItemAsync(refreshTokenKey, storageOptions);
          withdrawalCleanupPending.current = false;
          setRefreshStatus('idle');
        } catch {
          setRefreshStatus('failed');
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
