import * as SecureStore from 'expo-secure-store';
import { Link, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Button, FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { DomeetWordmark, wordmarkRow } from '@/components/domeet-wordmark';
import { GroupPhoto } from '@/features/groups/group-photo';
import { useTheme } from '@/hooks/use-theme';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, SignupColors, Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';

import { ChatRequestError, listChatRooms, type ChatRoom } from './chat-api';

export function ChatListScreen() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  const token = session?.type === 'authenticated' ? session.accessToken : null;

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        {token ? <ChatRooms key={token} token={token} onExpired={refreshSession} /> :
          refreshStatus === 'pending' ? <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" /> :
            refreshStatus === 'failed' ? (
              <ThemedView style={styles.status}>
                <ThemedText accessibilityRole="alert">로그인 상태를 확인하지 못했어요.</ThemedText>
                <Button title="다시 시도" onPress={() => void refreshSession()} />
              </ThemedView>
            ) : <ThemedText style={styles.heading}>로그인하면 채팅을 이용할 수 있어요.</ThemedText>}
      </SafeAreaView>
    </ThemedView>
  );
}

function ChatRooms({ token, onExpired }: { token: string; onExpired: () => Promise<void> }) {
  const theme = useTheme();
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const [width, setWidth] = useState(0);
  const [tab, setTab] = useState(0);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const chosen = useRef(false);
  const { tab: requested, at } = useLocalSearchParams<{ tab?: string; at?: string }>();
  const [handled, setHandled] = useState<string>();

  // 매칭 성사 화면처럼 특정 탭으로 보낸 경우 저장된 탭보다 우선한다. at은 같은 탭으로 다시 보낼 때를 구분한다.
  if (requested === 'OFFICIAL' && at && handled !== at) {
    setHandled(at);
    setTab(1);
  }

  useEffect(() => {
    let active = true;
    const read = Platform.OS === 'web' ? Promise.resolve().then(() => localStorage.getItem(tabKey))
      : SecureStore.getItemAsync(tabKey);
    void read.then(value => {
      if (active && !chosen.current && value === 'OFFICIAL') setTab(1);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (width) pager.current?.scrollTo({ x: width * tab, animated: chosen.current });
  }, [width, tab]);

  function select(index: number) {
    chosen.current = true;
    setTab(index);
    setQuery('');
    setSearching(false);
    const value = tabs[index].type;
    const save = Platform.OS === 'web' ? Promise.resolve().then(() => localStorage.setItem(tabKey, value))
      : SecureStore.setItemAsync(tabKey, value);
    void save.catch(() => {});
  }

  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const reload = useRef<(() => void) | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    let running = false;
    const controller = new AbortController();
    reload.current = () => {
      if (running) return;
      running = true;
      setLoading(true);
      setFailed(false);
      listChatRooms(token, controller.signal).then((results) => {
        if (!active) return;
        setRooms(results);
        setLoaded(true);
      }).catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ChatRequestError && (error.status === 401 || error.status === 403)) {
          setRooms([]);
          setLoaded(false);
          if (error.status === 401) {
            setFailed(true);
            void onExpired();
            return;
          }
        }
        setFailed(true);
      }).finally(() => {
        running = false;
        if (active) setLoading(false);
      });
    };
    reload.current();
    return () => {
      active = false;
      controller.abort();
      reload.current = null;
      // 다른 화면에서 차단이 바뀌면 재조회가 끝나기 전까지 이전 본문을 노출하지 않는다.
      setRooms([]);
      setLoaded(false);
    };
  }, [token, onExpired]));

  const pages = tabs.map(({type}) => rooms.filter(room => room.roomType === type));
  const term = query.trim().toLowerCase();
  return (
    <>
      <View style={[wordmarkRow.centered, styles.brand]}>
        <DomeetWordmark size={30} color={theme.text} />
        {!!pages[tab].length && <Pressable accessibilityRole="button" accessibilityLabel={searching ? '검색 닫기' : '채팅방 검색'}
          style={styles.search} onPress={() => { setSearching(!searching); setQuery(''); }}>
          {searching ? <Text style={{ color: theme.text, fontSize: 24 }}>×</Text> :
            <DiscoveryIcon name="search" size={23} color={theme.text} />}
        </Pressable>}
      </View>
      <View style={styles.tabs}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: 2, bottom: 2, borderRadius: 22, backgroundColor: theme.backgroundElement }]} />
        {tabs.map(({label, type, icon}, i) => {
          const selected = i === tab;
          const color = selected ? SignupColors.accent : theme.textSecondary;
          const unread = pages[i].reduce((sum, room) => sum + room.unreadCount, 0);
          return <Pressable key={type} hitSlop={{ top: 4, bottom: 4 }} accessibilityRole="tab" accessibilityState={{ selected }}
            style={[styles.tab, selected && styles.active, selected && { backgroundColor: theme.background }]}
            onPress={() => select(i)}>
            <DiscoveryIcon name={icon} size={17} color={color} />
            <Text style={{ color, fontWeight: selected ? '700' : '500', fontSize: 14 }}>{label}</Text>
            {!selected && unread > 0 && <Badge count={unread} />}
          </Pressable>;
        })}
      </View>
      {searching && <TextInput autoFocus value={query} onChangeText={setQuery} placeholder="그룹명 또는 멤버 이름 검색"
        accessibilityLabel="채팅방 검색" placeholderTextColor={theme.textSecondary}
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]} />}
      {failed && (
        <ThemedView style={styles.status}>
          <ThemedText accessibilityRole="alert">채팅 목록을 불러오지 못했어요.</ThemedText>
          <Button title="다시 시도" onPress={() => reload.current?.()} />
        </ThemedView>
      )}
      <View style={styles.screen} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 && <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          onMomentumScrollEnd={event => {
            const index = Math.round(event.nativeEvent.contentOffset.x / width);
            if (index !== tab && tabs[index]) select(index);
          }}>
          {pages.map((page, i) => (
            <View key={tabs[i].type} style={{ width }} accessibilityElementsHidden={i !== tab}
              importantForAccessibility={i === tab ? 'auto' : 'no-hide-descendants'}>
              <FlatList
                data={i === tab && term ? page.filter(room => [room.groupName, ...room.participants.map(p => p.nickname)]
                  .some(name => name?.toLowerCase().includes(term))) : page}
                keyExtractor={room => String(room.roomId)}
                contentContainerStyle={styles.list}
                refreshing={loaded && loading}
                onRefresh={() => reload.current?.()}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={failed ? undefined : !loaded ? <ActivityIndicator style={styles.screen} accessibilityLabel="채팅 목록 불러오는 중" />
                  : term && i === tab ? <View style={styles.empty}><ThemedText>검색 결과가 없어요.</ThemedText></View>
                  : <EmptyRooms official={i === 1} />}
                renderItem={({item}) => <RoomRow room={item} token={token} />}
              />
            </View>
          ))}
        </ScrollView>}
      </View>
    </>
  );
}

const tabKey = 'chat.last-room-type';
const tabs = [
  { type: 'GROUP', label: '우리 그룹', icon: 'people' },
  { type: 'OFFICIAL', label: '매칭 그룹', icon: 'heart' },
] as const;

function EmptyRooms({ official }: { official: boolean }) {
  return <View style={styles.empty}>
    <View style={styles.symbol}>
      <DiscoveryIcon name={official ? 'heart' : 'chat'} color={SignupColors.accent} size={38} />
    </View>
    <ThemedText style={styles.emptyTitle}>{official ? '아직 매칭된 그룹이 없어요' : '아직 그룹 채팅이 없어요'}</ThemedText>
    <ThemedText themeColor="textSecondary" style={styles.hint}>
      {official ? '마음에 드는 그룹을 찾아보세요!' : '친구들과 그룹을 만들어보세요!'}
    </ThemedText>
    <Link href={official ? '/home' : '/create-group'} asChild>
      <Pressable accessibilityRole="link" style={styles.action}>
        <Text style={styles.actionText}>{official ? '그룹 탐색하기' : '그룹 만들기'}</Text>
      </Pressable>
    </Link>
  </View>;
}

function Badge({ count }: { count: number }) {
  return <View style={styles.badge}><Text style={styles.count}>{count > 99 ? '99+' : count}</Text></View>;
}

function roomTime(value: string) {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
}

function RoomRow({ room, token }: { room: ChatRoom; token: string }) {
  const theme = useTheme();
  const names = room.participants.map(member => member.nickname).filter(Boolean).join(', ');
  return <Link href={{ pathname: '/chat-rooms/[id]', params: {
    id: room.roomId, title: room.groupName, roomType: room.roomType,
  } }} asChild>
    <Pressable accessibilityRole="link" style={styles.room}>
      {room.groupId && room.profileImageKey ? <GroupPhoto token={token} name={room.groupName}
        groupId={room.groupId} photoKey={room.profileImageKey} style={styles.avatar} /> :
        <View style={[styles.avatar, { backgroundColor: theme.backgroundElement }]}>
          <DiscoveryIcon name={room.roomType === 'GROUP' ? 'people' : 'heart'} size={25} color={theme.textSecondary} />
        </View>}
      <View style={[styles.summary, { borderColor: theme.backgroundElement }]}>
        <View style={styles.screen}>
          <ThemedText numberOfLines={1} style={styles.title}>{room.groupName}</ThemedText>
          <ThemedText numberOfLines={1} themeColor="textSecondary" style={styles.people}>
            {room.participantCount}명{names ? ' · ' + names : ''}
          </ThemedText>
          <ThemedText numberOfLines={1} themeColor="textSecondary" style={styles.preview}>
            {room.lastMessagePreview ?? '아직 메시지가 없어요.'}
          </ThemedText>
        </View>
        <View style={{alignItems:'flex-end', gap:6}}>
          {!!room.lastMessageAt && <Text style={{color:theme.textSecondary,fontSize:12}}>{roomTime(room.lastMessageAt)}</Text>}
          {room.unreadCount > 0 && <Badge count={room.unreadCount} />}
        </View>
      </View>
    </Pressable>
  </Link>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  heading: { padding: Spacing.four },
  status: { paddingHorizontal: Spacing.four, gap: Spacing.two },
  brand: { marginTop: 4, marginBottom: 8 },
  search: { position: 'absolute', right: 8, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: { marginHorizontal: 16, marginBottom: 8, borderRadius: 14, padding: 12 },
  tabs: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 8, paddingVertical: 4, paddingHorizontal: 2 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 36, borderRadius: 18 },
  active: { shadowColor: '#EC633F', shadowOffset: {width:0,height:2}, shadowOpacity: 0.15, shadowRadius: 6, elevation: 3 },
  list: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: BottomTabInset + 28 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 28 },
  symbol: { width: 84, height: 84, borderRadius: 42, backgroundColor: '#FFF0EB', alignItems: 'center', justifyContent: 'center', marginBottom: 21 },
  emptyTitle: { fontSize: 19, fontWeight: '700', letterSpacing: -0.6 },
  hint: { fontSize: 14, marginTop: 6 },
  action: { marginTop: 22, backgroundColor: SignupColors.accent, borderRadius: 15, paddingHorizontal: 25, minHeight: 46, justifyContent: 'center' },
  actionText: { color: 'white', fontSize: 15, fontWeight: '700' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: SignupColors.accent },
  count: { fontSize: 11, color: 'white', fontWeight: '700' },
  room: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  avatar: { width: 54, aspectRatio: 1, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  summary: { flex: 1, flexDirection: 'row', gap: 8, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 16, fontWeight: '700', lineHeight: 23 },
  people: { fontSize: 12, lineHeight: 17 },
  preview: { fontSize: 14, lineHeight: 21 },
});
