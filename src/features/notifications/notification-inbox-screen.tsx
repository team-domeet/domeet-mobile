import { SettingsButton as Button, SettingsHeader, SettingsEmpty } from '@/components/settings-ui';
import { useFocusEffect, usePreventRemove, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors } from '@/constants/theme';
import { ChatRequestError, listChatRooms } from '@/features/chat/chat-api';

import { formatNotificationAge, formatNotificationDate } from './notification-time';
import { listNotifications, markNotificationRead, NotificationRequestError, type InboxNotification } from './notification-api';
import { PushPermissionAction } from './push-permission-action';
import { PushPreferenceAction } from './push-preference-action';

type Props = { token: string; onExpired: () => void };

export function NotificationInboxScreen({ token, onExpired }: Props) {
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

  // 상세는 같은 화면의 상태라서 헤더·하드웨어 뒤로 가기를 목록 복귀로 바꾼다.
  usePreventRemove(selected !== null, () => setSelected(null));

  return (
    <ThemedView style={styles.screen}>
      <SettingsHeader title={selected ? '알림 상세' : '알림함'} />
      <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
        {!selected && (
          <ThemedView style={styles.section}>
            <PushPreferenceAction token={token} onExpired={onExpired} />
            <PushPermissionAction />
          </ThemedView>
        )}
        {!!error && (
          <ThemedView style={styles.section}>
            <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText>
            {!selected && <Button title="목록 다시 불러오기" onPress={() => void load()} />}
          </ThemedView>
        )}
        {selected ? (
          <ScrollView contentContainerStyle={styles.detail}>
            <ThemedText style={styles.title}>{selected.title}</ThemedText>
            <ThemedText style={styles.date}>{formatNotificationDate(selected.createdAt)}</ThemedText>
            <ThemedText style={styles.body}>{selected.body}</ThemedText>
            {selected.sanctionId && selected.type.startsWith('SANCTION_') && (
              <Action label="이의제기 및 처리 상태 확인"
                onPress={() => router.push({ pathname: '/sanction-appeal/[id]', params: { id: String(selected.sanctionId) } })} />
            )}
            {selected.chatRoomId ? (
              <Action label="채팅방 열기" disabled={busy} onPress={() => openChatRoom(selected.chatRoomId!)} />
            ) : (selected.type === 'CHAT_ROOM_CLOSED' || selected.type === 'CHAT_REINVITED' ||
              selected.type === 'CHAT_NEW_MESSAGE' || selected.type === 'MATCH_SUCCEEDED') && (
              <Notice text="이 알림에 연결된 채팅방에 들어갈 수 없어요." action="채팅 목록 보기" onPress={() => router.dismissTo('/chat')} />
            )}
            {(selected.type === 'MATCH_VOTING_STARTED' || selected.type === 'MATCH_VOTING_REMINDER' ||
              selected.type === 'MATCH_GROUP_UPDATED' || selected.type === 'MATCH_EXPIRED') && (
              <Notice text="이미 끝났거나 볼 수 없는 투표예요. 내가 투표한 결과는 매칭 내역에서 볼 수 있어요."
                action="매칭 내역 보기" onPress={() => router.push('/match-history')} />
            )}
          </ScrollView>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.list}
            refreshing={busy}
            onRefresh={() => void load()}
            ListHeaderComponent={<ThemedText style={styles.heading}>받은 알림</ThemedText>}
            ListEmptyComponent={busy && !loaded ? <ActivityIndicator accessibilityLabel="알림 불러오는 중" /> : loaded && !error ? (
              <SettingsEmpty>아직 받은 알림이 없어요</SettingsEmpty>
            ) : undefined}
            ListFooterComponent={beforeId !== null ? (
              <Button title="이전 알림 보기" disabled={busy} onPress={() => void load(beforeId)} />
            ) : undefined}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" accessibilityLabel={`${item.readAt ? '' : '미확인 '}${item.title}`}
                disabled={busy} onPress={() => open(item)}
                style={({ pressed }) => [styles.item, !item.readAt && styles.unread, pressed && styles.pressed]}>
                <View style={[styles.dot, !item.readAt && styles.dotOn]} />
                <View style={styles.itemText}>
                  <View style={styles.itemTop}>
                    <ThemedText numberOfLines={1} style={[styles.itemTitle, !item.readAt && styles.itemTitleUnread]}>{item.title}</ThemedText>
                    <ThemedText style={styles.age}>{formatNotificationAge(item.createdAt)}</ThemedText>
                  </View>
                  <ThemedText numberOfLines={2} style={styles.itemBody}>{item.body}</ThemedText>
                </View>
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, (pressed || disabled) && styles.pressed]}>
      <ThemedText style={styles.actionLabel}>{label}</ThemedText>
    </Pressable>
  );
}

function Notice({ text, action, onPress }: { text: string; action: string; onPress: () => void }) {
  return (
    <View style={styles.notice}>
      <ThemedText style={styles.noticeText}>{text}</ThemedText>
      <Pressable accessibilityRole="link" hitSlop={8} onPress={onPress}>
        <ThemedText style={styles.noticeLink}>{action} ›</ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  section: { paddingHorizontal: 22, paddingTop: 8, gap: 12 },
  error: { color: SignupColors.accentText, fontSize: 14 },
  list: { paddingBottom: 28 },
  heading: { paddingHorizontal: 22, paddingTop: 22, paddingBottom: 8, fontSize: 13, fontWeight: '600', color: SignupColors.secondaryText },
  item: { flexDirection: 'row', gap: 10, paddingHorizontal: 22, paddingVertical: 16 },
  unread: { backgroundColor: '#FFF6F4' },
  pressed: { opacity: 0.6 },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 8 },
  dotOn: { backgroundColor: SignupColors.accent },
  itemText: { flex: 1, gap: 4 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemTitle: { flex: 1, fontSize: 16, fontWeight: '500', color: SignupColors.text },
  itemTitleUnread: { fontWeight: '700' },
  age: { fontSize: 13, color: SignupColors.secondaryText },
  itemBody: { fontSize: 14, lineHeight: 20, color: SignupColors.secondaryText },
  detail: { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 32, gap: 8 },
  title: { fontSize: 22, lineHeight: 30, fontWeight: '700', color: SignupColors.text },
  date: { fontSize: 13, color: SignupColors.secondaryText },
  body: { marginTop: 12, fontSize: 16, lineHeight: 24, color: SignupColors.text },
  action: { marginTop: 24, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: SignupColors.accent },
  actionLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  notice: { marginTop: 24, padding: 18, gap: 10, borderRadius: 16, backgroundColor: SignupColors.fieldBackground },
  noticeText: { fontSize: 14, lineHeight: 21, color: SignupColors.secondaryText },
  noticeLink: { fontSize: 14, fontWeight: '700', color: SignupColors.accentText },
});
