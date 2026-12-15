import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Link } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Button, FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput,
  useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';

import { canRetrySend, ChatRequestError, isUnavailableRoom, listChatMessages, markChatRead, sendChatMessageWithRetry,
  syncChatMessages, type ChatMessage, type OutgoingMessage, type OutgoingPhotos } from './chat-api';
import { ChatMessagePhotos } from './chat-message-photos';
import { ChatPhotoSelectionError, maxChatPhotos, prepareChatPhotos } from './chat-photo-selection';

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
  const [pending, setPending] = useState<OutgoingMessage | OutgoingPhotos | null>(null);
  const [photos, setPhotos] = useState<ReturnType<typeof prepareChatPhotos>>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [syncFailed, setSyncFailed] = useState(false);
  const [hasMoreNew, setHasMoreNew] = useState(false);
  const loadingRequest = useRef(false);
  const sendingRequest = useRef(false);
  const pickingRequest = useRef(false);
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

  async function pickPhotos() {
    if (pickingRequest.current || sendingRequest.current) return;
    pickingRequest.current = true;
    setPicking(true);
    setPhotoError(null);
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: maxChatPhotos,
      });
      if (!selection.canceled) setPhotos(prepareChatPhotos(selection.assets));
    } catch (error) {
      setPhotoError(error instanceof ChatPhotoSelectionError ? error.message : '사진을 열 수 없어요. 다시 시도해 주세요.');
    } finally {
      pickingRequest.current = false;
      setPicking(false);
    }
  }

  async function send(outgoing: OutgoingMessage | OutgoingPhotos) {
    if (sendingRequest.current || pickingRequest.current) return;
    sendingRequest.current = true;
    setPending(outgoing);
    setSending(true);
    setSendFailed(false);
    try {
      const message = await sendChatMessageWithRetry(token, roomId, outgoing);
      setMessages((previous) => [message,
        ...previous.filter((item) => item.id !== message.id)]);
      setPending(null);
      if ('photos' in outgoing) setPhotos([]);
      else setDraft('');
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
                      {item.content ? <ThemedText>{item.content}</ThemedText> : null}
                      {item.imageCount > 0 && <ChatMessagePhotos token={token} roomId={roomId}
                        messageId={item.id} count={item.imageCount} />}
                      <ThemedText type="small" themeColor="textSecondary">
                        {new Date(item.createdAt).toLocaleString()}
                        {!!item.unreadParticipantCount && ` · 미읽음 ${item.unreadParticipantCount}`}
                      </ThemedText>
                    </ThemedView>
                  )}
                />
                <ThemedView style={styles.section}>
                  {sendFailed && <ThemedText accessibilityRole="alert">메시지를 보내지 못했어요.</ThemedText>}
                  {photoError && <ThemedText accessibilityRole="alert">{photoError}</ThemedText>}
                  {photos.length > 0 && (
                    <View style={styles.photoPreviews}>
                      {photos.map((photo, index) => (
                        <Image key={`${photo.uri}-${index}`} source={photo.uri} cachePolicy="none"
                          accessibilityLabel={`선택한 사진 ${index + 1}`} style={styles.preview} />
                      ))}
                    </View>
                  )}
                  <View style={styles.composerActions}>
                    <Button title={picking ? '사진 선택 중…' : '사진 선택'}
                      disabled={loading || picking || sending || !!pending} onPress={() => void pickPhotos()} />
                    {photos.length > 0 && !pending && <Button title="사진 선택 취소"
                      disabled={picking || sending} onPress={() => { setPhotos([]); setPhotoError(null); }} />}
                  </View>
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
                  <Button title={sending ? '전송 중…' : pending ? '다시 보내기'
                    : photos.length ? `사진 ${photos.length}장 보내기` : '보내기'}
                    disabled={loading || picking || sending ||
                      (!pending && !photos.length && (!draft.trim() || draft.includes('\0')))}
                    onPress={() => void send(pending ?? (photos.length
                      ? { clientMessageId: randomUUID(), photos: photos.map(({ file }) => file) }
                      : { clientMessageId: randomUUID(), content: draft }))} />
                  {pending && !sending && <Button title="재시도 그만두기"
                    onPress={() => {
                      if ('photos' in pending) setPhotos([]);
                      else setDraft('');
                      setPending(null);
                      setSendFailed(false);
                    }} />}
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
  composerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  photoPreviews: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  preview: { width: 44, height: 44, borderRadius: Spacing.one },
});
