import { Image } from 'expo-image';
import { Tabs, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { useMemberSession } from '@/features/auth/member-session';
import { listChatRooms } from '@/features/chat/chat-api';
import { myProfilePhotoEndpoint } from '@/features/profile/profile-photo';
import { useTheme } from '@/hooks/use-theme';

function TabHighlight({ index }: { index: number }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const position = useSharedValue(index);
  useEffect(() => {
    position.value = withTiming(index, { duration: 230, easing: Easing.out(Easing.cubic) });
  }, [index, position]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * width / 3 }] }));
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <Animated.View style={[styles.slot, slide]}>
      <View style={[styles.highlight, { backgroundColor: theme.background === '#ffffff' ? '#EDEEF1' : theme.backgroundSelected }]} />
    </Animated.View>
  </View>;
}

export default function AppTabs() {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { session } = useMemberSession();
  const token = session?.type === 'authenticated' ? session.accessToken : undefined;
  const path = usePathname();
  const [unread, setUnread] = useState(0);
  const inactive = theme.background === '#ffffff' ? '#748096' : theme.textSecondary;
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
      tabBarInactiveTintColor: inactive,
      tabBarBackground: () => <TabHighlight index={path === '/my-page' ? 2 : path === '/chat' ? 1 : 0} />,
      tabBarItemStyle: { paddingVertical: 2 },
      tabBarIconStyle: { height: 28, width: 30 },
      tabBarLabelPosition: 'below-icon',
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      tabBarStyle: {
        position: 'absolute', height: 66, marginHorizontal: 15, bottom: Math.max(bottom, 10), paddingTop: 5,
        paddingBottom: 5, backgroundColor: theme.background + 'FA', borderRadius: 33,
        borderColor: theme.backgroundElement, borderWidth: 1, borderTopWidth: 1,
        elevation: 5, shadowOpacity: 0.13, shadowRadius: 10, shadowOffset: { width: 0, height: 2 },
      },
    }}>
      <Tabs.Screen name="home" options={{ title: '홈', tabBarIcon: ({ focused }) => <DiscoveryIcon name={focused ? 'home' : 'homeOutline'} size={25} color={focused ? theme.text : inactive} /> }} />
      <Tabs.Screen name="explore" options={{ href: null }} />
      <Tabs.Screen name="chat" options={{
        title: '채팅', tabBarBadge: !token ? undefined : unread > 99 ? '99+' : unread || undefined,
        tabBarIcon: ({ focused }) => <DiscoveryIcon name={focused ? 'chatActive' : 'chat'} size={23} color={focused ? theme.text : inactive} />,
      }} />
      <Tabs.Screen name="my-page" options={{
        title: '마이페이지',
        tabBarIcon: ({ focused }) => (
          <View style={[styles.ring, { borderColor: focused ? theme.text : 'transparent' }]}>
            <View style={[styles.avatar, { backgroundColor: theme.backgroundElement }]}>
              <DiscoveryIcon name="user" size={18} color={focused ? theme.text : inactive} />
              {token && uri && <Image key={token} cachePolicy="none" contentFit="cover"
                source={{ uri, headers: { Authorization: 'Bearer ' + token } }} style={StyleSheet.absoluteFill} />}
            </View>
          </View>
        ),
      }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  slot: { width: '33.333333%', flex: 1, alignItems: 'center', paddingVertical: 5 },
  highlight: { width: '76%', maxWidth: 128, flex: 1, borderRadius: 20,
    boxShadow: '0 2px 5px rgba(25, 34, 52, 0.08)' },
  ring: { width: 29, height: 29, borderRadius: 15, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 24, height: 24, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
