import { SettingsButton as Button, SettingsHeader, SettingsEmpty } from '@/components/settings-ui';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { ChatRequestError, listChatRooms } from '@/features/chat/chat-api';

import { listNotifications, markNotificationRead, NotificationRequestError, type InboxNotification } from './notification-api';
import { PushPermissionAction } from './push-permission-action';
import { PushPreferenceAction } from './push-preference-action';

type Props = { token: string; onExpired: () => void };

export function NotificationInboxScreen({ token, onExpired }: Props) {
  const theme = useTheme();
  const router = useRouter();
  const [items, setItems] = useState<InboxNotification[]>([]);
  const [beforeId, setBeforeId] = useState<number | null>(null);
  const [selected, setSelected] = useState<InboxNotification | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);

  const run = useCallback(async (action: (signal: AbortSignal) => Promise<void>, failure: string) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      await action(controller.signal);
    } catch (cause) {
      if (controller.signal.aborted) return;
      if ((cause instanceof NotificationRequestError || cause instanceof ChatRequestError) && cause.status === 401) {
        onExpired();
      } else {
        setError(failure);
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }, [onExpired]);

  const load = useCallback((cursor?: number) => run(async (signal) => {
    const page = await listNotifications(token, cursor, signal);
    if (signal.aborted) return;
    setItems((previous) => {
      if (cursor === undefined) return page.notifications;
      const known = new Set(previous.map((item) => item.id));
      return [...previous, ...page.notifications.filter((item) => !known.has(item.id))];
    });
    setBeforeId(page.nextBeforeId);
    setLoaded(true);
  }, '알림을 불러오지 못했어요. 다시 시도해 주세요.'), [run, token]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      request.current?.abort();
      request.current = null;
      setSelected(null);
    };
  }, [load]));

  // 서버는 진행 중인 투표에만 matchRequestId를, 성사 알림에는 chatRoomId를 준다.
  // 투표 알림은 투표 화면, 성사 알림은 공식 채팅방으로 바로 열고 나머지는 상세를 보여 준다.
  async function show(item: InboxNotification, signal: AbortSignal) {
    if (item.matchRequestId) {
      router.push({ pathname: '/match-votes/[id]', params: { id: String(item.matchRequestId) } });
      return;
    }
    if (item.type === 'MATCH_SUCCEEDED' && item.chatRoomId) {
      const rooms = await listChatRooms(token, signal);
      if (signal.aborted) return;
      const room = rooms.find((candidate) => candidate.roomId === item.chatRoomId);
      if (room) {
        router.push({ pathname: '/chat-rooms/[id]', params: { id: String(room.roomId), roomType: room.roomType, title: room.groupName } });
        return;
      }
      setSelected({ ...item, chatRoomId: null });
      return;
    }
    setSelected(item);
  }

  function open(item: InboxNotification) {
    void run(async (signal) => {
      if (!item.readAt) {
        try {
          await markNotificationRead(token, item.id, signal);
        } catch (cause) {
          if (signal.aborted) return;
          if (!(cause instanceof NotificationRequestError) || cause.status !== 404) throw cause;
          setItems((previous) => previous.filter((entry) => entry.id !== item.id));
          setError('이 알림은 더 이상 볼 수 없어요.');
          return;
        }
        if (signal.aborted) return;
        const readItem = { ...item, readAt: new Date().toISOString() };
        setItems((previous) => previous.map((entry) => entry.id === item.id ? readItem : entry));
        await show(readItem, signal);
      } else {
        await show(item, signal);
      }
    }, '알림을 열지 못했어요. 다시 시도해 주세요.');
  }

  function openChatRoom(roomId: number) {
    void run(async (signal) => {
      const rooms = await listChatRooms(token, signal);
      if (signal.aborted) return;
      const room = rooms.find((candidate) => candidate.roomId === roomId);
      if (!room) {
        setSelected((item) => item ? { ...item, chatRoomId: null } : item);
        setError('이 알림에 연결된 채팅방에 들어갈 수 없어요.');
        return;
      }
      router.push({ pathname: '/chat-rooms/[id]', params: { id: String(room.roomId), roomType: room.roomType, title: room.groupName } });
    }, '채팅방을 확인하지 못했어요. 다시 시도해 주세요.');
  }

  return (
    <ThemedView style={styles.screen}>
      <SettingsHeader title={selected ? '알림 상세' : '알림함'} />
      <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
        <ThemedView style={styles.section}>
          {!selected && <>
            <PushPreferenceAction token={token} onExpired={onExpired} />
            <PushPermissionAction />
            <ThemedText themeColor="textSecondary" style={[styles.heading, { borderColor: theme.backgroundElement }]}>받은 알림</ThemedText>
          </>}
          {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
          {!!error && !selected && <Button title="목록 다시 불러오기" onPress={() => void load()} />}
        </ThemedView>
        {selected ? (
          <ScrollView contentContainerStyle={styles.section}>
            <ThemedText style={styles.title}>{selected.title}</ThemedText>
            <ThemedText>{selected.body}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{new Date(selected.createdAt).toLocaleString()}</ThemedText>
            {selected.sanctionId && selected.type.startsWith('SANCTION_') && (
              <Link href={{ pathname: '/sanction-appeal/[id]', params: { id: String(selected.sanctionId) } }}>
                <ThemedText type="link">이의제기 및 처리 상태 확인</ThemedText>
              </Link>
            )}
            {selected.chatRoomId ? (
              <Button title="채팅방 열기" disabled={busy} onPress={() => openChatRoom(selected.chatRoomId!)} />
            ) : (selected.type === 'CHAT_ROOM_CLOSED' || selected.type === 'CHAT_REINVITED' ||
              selected.type === 'CHAT_NEW_MESSAGE' || selected.type === 'MATCH_SUCCEEDED') && (
              <>
                <ThemedText>이 알림에 연결된 채팅방에 들어갈 수 없어요.</ThemedText>
                <Link href="/chat" dismissTo><ThemedText type="link">채팅 목록</ThemedText></Link>
              </>
            )}
            {(selected.type === 'MATCH_VOTING_STARTED' || selected.type === 'MATCH_VOTING_REMINDER' || selected.type === 'MATCH_GROUP_UPDATED') && (
                <ThemedText>이 알림에 연결된 투표를 열 수 없어요.</ThemedText>
              )}
            <Button title="알림 목록" onPress={() => setSelected(null)} />
          </ScrollView>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.list}
            refreshing={busy}
            onRefresh={() => void load()}
            ListEmptyComponent={busy && !loaded ? <ActivityIndicator accessibilityLabel="알림 불러오는 중" /> : loaded && !error ? (
              <SettingsEmpty>아직 받은 알림이 없어요</SettingsEmpty>
            ) : undefined}
            ListFooterComponent={beforeId !== null ? (
              <Button title="이전 알림 보기" disabled={busy} onPress={() => void load(beforeId)} />
            ) : undefined}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => open(item)}>
                <ThemedView style={[styles.item, { borderColor: theme.backgroundElement }]}>
                  <ThemedText style={{ fontWeight: item.readAt ? '500' : '700' }}>
                    {!item.readAt && <ThemedText accessibilityLabel="미확인" style={{ color: '#FF6247', fontSize: 11 }}>●  </ThemedText>}
                    {item.title}
                  </ThemedText>
                  <ThemedText themeColor="textSecondary" numberOfLines={2} style={{ fontSize: 15 }}>{item.body}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{new Date(item.createdAt).toLocaleString()}</ThemedText>
                </ThemedView>
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  section: { paddingHorizontal: 22, paddingTop: 8, gap: 12 },
  list: { paddingHorizontal: 22, paddingBottom: 28 },
  title: { fontSize: 20, lineHeight: 28, fontWeight: '700' },
  heading: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 18, marginTop: 6, fontSize: 13, fontWeight: '600' },
  item: { paddingVertical: 16, gap: 5, borderBottomWidth: StyleSheet.hairlineWidth },
});
