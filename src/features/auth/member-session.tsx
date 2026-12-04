import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';

import { refreshMemberTokens, type MemberTokens } from './member-token-api';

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
} | null>(null);

export function MemberSessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<MemberSession | null>(null);
  const [refreshStatus, setRefreshStatus] = useState<'pending' | 'failed' | 'idle'>(
    Platform.OS === 'web' ? 'idle' : 'pending',
  );
  const refreshRequest = useRef<Promise<void> | null>(null);
  const rotatedTokens = useRef<MemberTokens | null>(null);

  const startSession = useCallback(async ({ accessToken, refreshToken, expiresAt }: MemberTokens) => {
    if (expiresAt <= Date.now()) throw new Error('Access token expired');
    await SecureStore.setItemAsync(refreshTokenKey, refreshToken, storageOptions);
    setSession({ type: 'authenticated', accessToken, expiresAt });
  }, []);

  const refreshSession = useCallback(() => {
    if (refreshRequest.current) return refreshRequest.current;
    const request = Promise.resolve().then(async () => {
      setRefreshStatus('pending');
      setSession(null);
      try {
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
    if (session?.type !== 'authenticated') return;
    const timer = setTimeout(() => void refreshSession(), Math.max(0, session.expiresAt - Date.now()));
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && session.expiresAt <= Date.now()) void refreshSession();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [refreshSession, session]);

  function startPreviewSession() {
    setSession({ type: 'preview' });
  }

  return (
    <MemberSessionContext.Provider value={{ session, refreshStatus, refreshSession, startSession, startPreviewSession }}>
      {children}
    </MemberSessionContext.Provider>
  );
}

export function useMemberSession() {
  const member = useContext(MemberSessionContext);
  if (!member) throw new Error('Missing member session provider');
  return member;
}
