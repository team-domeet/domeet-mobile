import { Image } from 'expo-image';
import { Tabs, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { SignupColors } from '@/constants/theme';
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
      tabBarActiveTintColor: SignupColors.accentText,
      tabBarInactiveTintColor: theme.textSecondary,
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      tabBarStyle: {
        position: 'absolute', height: 64, marginHorizontal: 14, marginBottom: Math.max(bottom, 8), paddingVertical: 6,
        paddingBottom: 6, backgroundColor: theme.background, borderRadius: 32,
        borderColor: theme.backgroundElement, borderWidth: 1, borderTopWidth: 1,
        elevation: 5, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 2 },
      },
    }}>
      <Tabs.Screen name="home" options={{ title: '홈', tabBarIcon: ({ focused }) => <DiscoveryIcon name="home" color={focused ? SignupColors.accentText : theme.textSecondary} /> }} />
      <Tabs.Screen name="explore" options={{ href: null }} />
      <Tabs.Screen name="chat" options={{
        title: '채팅', tabBarBadge: !token ? undefined : unread > 99 ? '99+' : unread || undefined,
        tabBarIcon: ({ focused }) => <DiscoveryIcon name="chat" color={focused ? SignupColors.accentText : theme.textSecondary} />,
      }} />
      <Tabs.Screen name="my-page" options={{
        title: '마이페이지',
        tabBarIcon: ({ focused }) => (
          <View>
            <DiscoveryIcon name="user" color={focused ? SignupColors.accentText : theme.textSecondary} />
            {token && uri && <Image key={token} cachePolicy="none" source={{ uri, headers: { Authorization: 'Bearer ' + token } }}
              style={{ position: 'absolute', width: 22, height: 22, borderRadius: 11 }} />}
          </View>
        ),
      }} />
    </Tabs>
  );
}
