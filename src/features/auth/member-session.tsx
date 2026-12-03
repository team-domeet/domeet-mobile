import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

import type { GoogleLoginSuccess } from './google-login-api';

type MemberSession =
  | { type: 'authenticated'; accessToken: string; expiresAt: number }
  | { type: 'preview' };

type MemberLogin = Extract<GoogleLoginSuccess, { result: 'LOGGED_IN' }>;

const refreshTokenKey = 'domeet.member.refreshToken';
const MemberSessionContext = createContext<{
  session: MemberSession | null;
  startSession: (login: MemberLogin) => Promise<void>;
  startPreviewSession: () => void;
} | null>(null);

export function MemberSessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<MemberSession | null>(null);

  useEffect(() => {
    if (session?.type !== 'authenticated') return;
    function expireSession() {
      setSession((current) => current === session ? null : current);
    }
    const timer = setTimeout(expireSession, Math.max(0, session.expiresAt - Date.now()));
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && session.expiresAt <= Date.now()) expireSession();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [session]);

  async function startSession({ accessToken, refreshToken, expiresAt }: MemberLogin) {
    if (expiresAt <= Date.now()) throw new Error('Access token expired');
    await SecureStore.setItemAsync(refreshTokenKey, refreshToken, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    setSession({ type: 'authenticated', accessToken, expiresAt });
  }

  function startPreviewSession() {
    setSession({ type: 'preview' });
  }

  return (
    <MemberSessionContext.Provider value={{ session, startSession, startPreviewSession }}>
      {children}
    </MemberSessionContext.Provider>
  );
}

export function useMemberSession() {
  const member = useContext(MemberSessionContext);
  if (!member) throw new Error('Missing member session provider');
  return member;
}
