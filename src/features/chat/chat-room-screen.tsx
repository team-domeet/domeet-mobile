import { randomUUID } from 'expo-crypto';
import { Link } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Button, FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput,
  useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';

import { canRetrySend, ChatRequestError, isUnavailableRoom, listChatMessages, markChatRead, sendChatTextWithRetry,
  syncChatMessages, type ChatMessage, type OutgoingMessage } from './chat-api';

type Props = { roomId: number; title?: string; token: string; onExpired: () => void };

export function ChatRoomScreen({ roomId, title, token, onExpired }: Props) {
  const colors = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [closed, setClosed] = useState(false);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<OutgoingMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [syncFailed, setSyncFailed] = useState(false);
  const [hasMoreNew, setHasMoreNew] = useState(false);
  const loadingRequest = useRef(false);
  const sendingRequest = useRef(false);
  const syncedThrough = useRef<number | null>(null);

  const handleAccessFailure = useCallback((error: unknown) => {
    if (error instanceof ChatRequestError && error.status === 401) {
      onExpired();
    }
    if (isUnavailableRoom(error)) {
      setMessages([]);
      setClosed(true);
    }
  }, [onExpired]);

  const load = useCallback(async (before?: string) => {
    if (loadingRequest.current) return;
    loadingRequest.current = true;
    setLoading(true);
    setLoadFailed(false);
    try {
      const page = await listChatMessages(token, roomId, before);
      setMessages((previous) => {
        if (!before) return page.messages;
        const known = new Set(previous.map((message) => message.id));
        return [...previous, ...page.messages.filter((message) => !known.has(message.id))];
      });
      setCursor(page.nextCursor);
      setLoaded(true);
      if (!before && page.messages[0]) {
        syncedThrough.current = page.messages[0].id;
        try {
          await markChatRead(token, roomId, page.messages[0].id);
        } catch (error) {
          handleAccessFailure(error);
        }
      }
    } catch (error) {
      handleAccessFailure(error);
      setLoadFailed(true);
    } finally {
      loadingRequest.current = false;
      setLoading(false);
    }
  }, [handleAccessFailure, roomId, token]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => { active = false; };
  }, [load]);

  async function sync() {
    if (loadingRequest.current) return;
    setSyncFailed(false);
    const after = syncedThrough.current;
    if (after === null) {
      await load();
      return;
    }
    loadingRequest.current = true;
    setLoading(true);
    try {
      const page = await syncChatMessages(token, roomId, after);
      const newest = page.messages.at(-1);
      if (newest) {
        await markChatRead(token, roomId, newest.id);
        syncedThrough.current = newest.id;
        setMessages((previous) => {
          const refreshed = new Set(page.messages.map((message) => message.id));
          return [...page.messages, ...previous.filter((item) => !refreshed.has(item.id))]
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id);
        });
      }
      setHasMoreNew(page.nextAfterMessageId !== null);
    } catch (error) {
      handleAccessFailure(error);
      setSyncFailed(true);
    } finally {
      loadingRequest.current = false;
      setLoading(false);
    }
  }

  async function send(outgoing: OutgoingMessage) {
    if (sendingRequest.current) return;
    sendingRequest.current = true;
    setPending(outgoing);
    setSending(true);
    setSendFailed(false);
    try {
      const message = await sendChatTextWithRetry(token, roomId, outgoing);
      setMessages((previous) => [{ ...message, imageCount: 0 },
        ...previous.filter((item) => item.id !== message.id)]);
      setPending(null);
      setDraft('');
    } catch (error) {
      handleAccessFailure(error);
      if (!canRetrySend(error)) setPending(null);
      setSendFailed(true);
    } finally {
      sendingRequest.current = false;
      setSending(false);
    }
  }

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ThemedView style={styles.header}>
            <Link href="/chat" dismissTo><ThemedText type="link">채팅 목록</ThemedText></Link>
            <ThemedText type="subtitle" numberOfLines={1}>{title || '채팅방'}</ThemedText>
            {loaded && !closed && <Button title={hasMoreNew ? '새 메시지 더 보기' : '새 메시지 확인'}
              disabled={loading || sending} onPress={() => void sync()} />}
            {syncFailed && !closed && <ThemedText accessibilityRole="alert">새 메시지를 확인하지 못했어요.</ThemedText>}
          </ThemedView>
          {closed ? <ThemedText style={styles.section}>이 채팅방에 더 이상 들어갈 수 없어요.</ThemedText> :
            !loaded ? (
              <ThemedView style={styles.section}>
                {loading ? <ActivityIndicator /> : (
                  <>
                    <ThemedText accessibilityRole="alert">메시지를 불러오지 못했어요.</ThemedText>
                    <Button title="다시 시도" onPress={() => void load()} />
                  </>
                )}
              </ThemedView>
            ) : (
              <>
                <FlatList
                  style={styles.screen}
                  data={messages}
                  inverted
                  keyExtractor={(message) => String(message.id)}
                  contentContainerStyle={styles.section}
                  ListEmptyComponent={<ThemedText>아직 메시지가 없어요.</ThemedText>}
                  ListFooterComponent={cursor ? (
                    <Button title={loadFailed ? '이전 메시지 다시 불러오기' : '이전 메시지 보기'}
                      disabled={loading} onPress={() => void load(cursor)} />
                  ) : undefined}
                  renderItem={({ item }) => (
                    <ThemedView type="backgroundElement" style={styles.bubble}>
                      <ThemedText>{item.imageCount > 0 && !item.content ? `사진 ${item.imageCount}장` : item.content}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {new Date(item.createdAt).toLocaleString()}
                        {!!item.unreadParticipantCount && ` · 미읽음 ${item.unreadParticipantCount}`}
                      </ThemedText>
                    </ThemedView>
                  )}
                />
                <ThemedView style={styles.section}>
                  {sendFailed && <ThemedText accessibilityRole="alert">메시지를 보내지 못했어요.</ThemedText>}
                  <TextInput
                    accessibilityLabel="메시지"
                    placeholder="메시지 입력"
                    placeholderTextColor={colors.textSecondary}
                    value={draft}
                    onChangeText={setDraft}
                    editable={!pending}
                    multiline
                    style={[styles.input, { color: colors.text, backgroundColor: colors.backgroundElement }]}
                  />
                  <Button title={sending ? '전송 중…' : pending ? '다시 보내기' : '보내기'}
                    disabled={loading || sending || !draft.trim() || draft.includes('\0')}
                    onPress={() => void send(pending ?? { clientMessageId: randomUUID(), content: draft })} />
                </ThemedView>
              </>
            )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { padding: Spacing.four, gap: Spacing.two },
  section: { padding: Spacing.four, gap: Spacing.two },
  input: { borderRadius: Spacing.two, minHeight: 44, maxHeight: 120, padding: Spacing.three },
  bubble: { borderRadius: Spacing.three, alignSelf: 'flex-start', padding: Spacing.three, gap: Spacing.one },
});
