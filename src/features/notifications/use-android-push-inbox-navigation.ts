import { usePathname, useRootNavigationState, useRouter } from 'expo-router';
import type { NotificationResponse } from 'expo-notifications';
import { useEffect, useRef, useState } from 'react';

import { useMemberSession } from '@/features/auth/member-session';

export function useAndroidPushInboxNavigation(enabled: boolean) {
  const router = useRouter();
  const navigationKey = useRootNavigationState()?.key;
  const pathname = usePathname();
  const { session } = useMemberSession();
  const [pending, setPending] = useState<NotificationResponse | null>(null);
  const lastHandled = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let subscription: { remove: () => void } | undefined;
    void import('expo-notifications').then((sdk) => {
      if (!active) return;
      function consume(response: NotificationResponse) {
        const request = response.notification.request;
        if (response.actionIdentifier === sdk.DEFAULT_ACTION_IDENTIFIER &&
          request.content.data?.destination === 'notification_inbox' && request.identifier !== lastHandled.current) {
          setPending(response);
        }
      }
      subscription = sdk.addNotificationResponseReceivedListener(consume);
      const previous = sdk.getLastNotificationResponse();
      if (previous) consume(previous);
    }).catch(() => {});
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [enabled]);

  useEffect(() => {
    if (!pending || session?.type !== 'authenticated' || !navigationKey || pathname === '/') return;
    const id = pending.notification.request.identifier;
    if (id === lastHandled.current) return;
    lastHandled.current = id;
    router.navigate('/notifications');
    void import('expo-notifications').then((sdk) => {
      if (sdk.getLastNotificationResponse()?.notification.request.identifier === id) {
        sdk.clearLastNotificationResponse();
      }
    }).catch(() => {});
  }, [navigationKey, pathname, pending, router, session]);
}
