import { isRunningInExpoGo } from 'expo';
import type { DevicePushToken, NotificationPermissionsStatus } from 'expo-notifications';
import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

import { useMemberSession } from '@/features/auth/member-session';

import { syncAndroidPushToken } from './push-registration-api';
import { PushRegistrationContext } from './push-registration-context';
import { useAndroidPushInboxNavigation } from './use-android-push-inbox-navigation';

type Reconcile = { prompt?: boolean; rotatedToken?: DevicePushToken };
const enabled = process.env.EXPO_PUBLIC_ANDROID_PUSH_ENABLED === 'true' && !isRunningInExpoGo();

export function PushRegistrationProvider({ children }: PropsWithChildren) {
  useAndroidPushInboxNavigation(enabled);
  const { session } = useMemberSession();
  const accessToken = session?.type === 'authenticated' ? session.accessToken : null;
  const [permission, setPermission] = useState<NotificationPermissionsStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const synchronize = useRef<((change?: Reconcile) => void) | null>(null);

  useEffect(() => {
    if (!enabled || !accessToken) return;
    const controller = new AbortController();
    const notificationSdk = import('expo-notifications');
    let sentToken: string | null | undefined;
    const queue: Reconcile[] = [];
    let running = false;

    async function reconcile({ prompt, rotatedToken }: Reconcile, token: string) {
      const sdk = await notificationSdk;
      if (controller.signal.aborted) return;
      await sdk.setNotificationChannelAsync('chat-messages', {
        name: '채팅 메시지',
        importance: sdk.AndroidImportance.DEFAULT,
      });
      if (controller.signal.aborted) return;

      let current = await sdk.getPermissionsAsync();
      if (controller.signal.aborted) return;
      if (prompt && !current.granted && current.canAskAgain) {
        current = await sdk.requestPermissionsAsync();
      }
      if (controller.signal.aborted) return;
      setPermission(current);

      let deviceToken: string | null = null;
      if (current.granted) {
        const device = rotatedToken ?? await sdk.getDevicePushTokenAsync();
        if (device.type !== 'android' || typeof device.data !== 'string' || !device.data) {
          throw new Error('Missing Android device token');
        }
        deviceToken = device.data;
      }
      if (controller.signal.aborted || deviceToken === sentToken) return;
      await syncAndroidPushToken(token, deviceToken, controller.signal);
      sentToken = deviceToken;
    }

    const enqueue = (change: Reconcile = {}) => {
      queue.push(change);
      if (running) return;
      running = true;
      setBusy(true);
      void (async () => {
        for (let next = queue.shift(); next && !controller.signal.aborted; next = queue.shift()) {
          setFailed(false);
          try {
            await reconcile(next, accessToken);
          } catch {
            if (!controller.signal.aborted) setFailed(true);
          }
        }
        running = false;
        if (!controller.signal.aborted) setBusy(false);
      })();
    };

    synchronize.current = enqueue;
    enqueue();
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') enqueue();
    });
    let rotation: { remove: () => void } | undefined;
    void notificationSdk.then((sdk) => {
      if (!controller.signal.aborted) {
        rotation = sdk.addPushTokenListener((rotatedToken) => enqueue({ rotatedToken }));
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      synchronize.current = null;
      controller.abort();
      foreground.remove();
      rotation?.remove();
    };
  }, [accessToken]);

  return (
    <PushRegistrationContext.Provider value={enabled && accessToken ? {
      permission: permission?.status ?? 'unknown',
      canAskAgain: permission?.canAskAgain ?? false,
      busy,
      failed,
      requestPermission: () => synchronize.current?.({ prompt: true }),
      retry: () => synchronize.current?.(),
    } : null}>
      {children}
    </PushRegistrationContext.Provider>
  );
}
