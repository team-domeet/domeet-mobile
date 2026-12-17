import { createContext } from 'react';

export const PushRegistrationContext = createContext<{
  permission: 'unknown' | 'granted' | 'undetermined' | 'denied';
  canAskAgain: boolean;
  busy: boolean;
  failed: boolean;
  requestPermission: () => void;
  retry: () => void;
} | null>(null);
