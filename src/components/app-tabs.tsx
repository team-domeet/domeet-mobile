import { Image } from 'expo-image';
import { Tabs, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { useMemberSession } from '@/features/auth/member-session';
import { listChatRooms } from '@/features/chat/chat-api';
import { myProfilePhotoEndpoint } from '@/features/profile/profile-photo';
import { useTheme } from '@/hooks/use-theme';

export default function AppTabs() {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { session } = useMemberSession();
  const token = session?.type === 'authenticated' ? session.accessToken : undefined;
  const path = usePathname();
  const [unread, setUnread] = useState(0);
  const uri = myProfilePhotoEndpoint();

  useEffect(() => {
    const controller = new AbortController();
    if (token) {
      void listChatRooms(token, controller.signal).then(rooms => {
        if (!controller.signal.aborted) setUnread(rooms.reduce((sum, room) => sum + room.unreadCount, 0));
      }).catch(() => { if (!controller.signal.aborted) setUnread(0); });
    }
    return () => controller.abort();
  }, [path, token]);

  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarHideOnKeyboard: true,
      tabBarActiveTintColor: theme.text,
      tabBarInactiveTintColor: theme.textSecondary,
      tabBarActiveBackgroundColor: theme.backgroundElement,
      tabBarItemStyle: { borderRadius: 26, marginHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
      tabBarLabelPosition: 'below-icon',
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      tabBarStyle: {
        position: 'absolute', height: 64, marginHorizontal: 18, bottom: Math.max(bottom, 10), paddingTop: 5,
        paddingBottom: 5, backgroundColor: theme.background + 'F7', borderRadius: 32,
        borderColor: theme.backgroundElement, borderWidth: 1, borderTopWidth: 1,
        elevation: 2, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 2 },
      },
    }}>
      <Tabs.Screen name="home" options={{ title: '홈', tabBarIcon: ({ focused }) => <DiscoveryIcon name="home" color={focused ? theme.text : theme.textSecondary} /> }} />
      <Tabs.Screen name="explore" options={{ href: null }} />
      <Tabs.Screen name="chat" options={{
        title: '채팅', tabBarBadge: !token ? undefined : unread > 99 ? '99+' : unread || undefined,
        tabBarIcon: ({ focused }) => <DiscoveryIcon name="chat" color={focused ? theme.text : theme.textSecondary} />,
      }} />
      <Tabs.Screen name="my-page" options={{
        title: '마이페이지',
        tabBarIcon: ({ focused }) => (
          <View>
            <DiscoveryIcon name="user" size={24} color={focused ? theme.text : theme.textSecondary} />
            {token && uri && <Image key={token} cachePolicy="none" source={{ uri, headers: { Authorization: 'Bearer ' + token } }}
              style={{ position: 'absolute', width: 24, height: 24, borderRadius: 12 }} />}
          </View>
        ),
      }} />
    </Tabs>
  );
}
