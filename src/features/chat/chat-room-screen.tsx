import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Button, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput,
  useColorScheme, View, type FlatListProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';

import { canRetrySend, ChatRequestError, deleteChatMessage, isUnavailableRoom, listChatMessages, markChatRead, sendChatMessageWithRetry,
  syncChatMessages, type ChatMessage, type OutgoingMessage, type OutgoingPhotos } from './chat-api';
import { ChatMessagePhotos } from './chat-message-photos';
import { ChatPhotoSelectionError, maxChatPhotos, prepareChatPhotos } from './chat-photo-selection';
import { ChatReportPanel } from './chat-report-panel';
import { ChatSearchPanel } from './chat-search-panel';
import { OfficialChatActions } from './official-chat-actions';
import { useChatViewPresence } from './use-chat-view-presence';
import { PushPreferenceAction } from '@/features/notifications/push-preference-action';
import { blockErrorMessage, blockUser, BlockRequestError } from '@/features/blocks/block-api';

type Props = { roomId: number; title?: string; token: string; official: boolean; onExpired: () => void };

const FOREGROUND_SYNC_INTERVAL_MS = 8000;
const MAX_DELETION_CHECK_IDS = 50;

function isAppActive() {
  return AppState.currentState === 'active' || AppState.currentState === null;
}

// 이전 서버가 작성 여부를 보내지 않으면 차단을 표시하지 않는다.
function canBlockSender(message: ChatMessage | null): message is ChatMessage & { senderUserId: number } {
  return message?.isMine === false && message.senderUserId != null && !message.deleted && !message.senderBlocked;
}

function mergeSyncedMessages(previous: ChatMessage[], incoming: ChatMessage[]) {
  if (incoming.length === 0) return previous;
  const received = new Set(incoming.map((message) => message.id));
  const deleted = new Map(previous.filter((message) => message.deleted).map((message) => [message.id, message]));
  return [...incoming.map((message) => deleted.get(message.id) ?? message),
    ...previous.filter((message) => !received.has(message.id))]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id);
}

export function ChatRoomScreen({ roomId, title, token, official, onExpired }: Props) {
  const colors = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const [firstUnreadMessageId, setFirstUnreadMessageId] = useState<number | null>();
  const [closed, setClosed] = useState(false);
  useChatViewPresence(token, roomId, !closed);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<OutgoingMessage | OutgoingPhotos | null>(null);
  const [photos, setPhotos] = useState<ReturnType<typeof prepareChatPhotos>>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [syncFailed, setSyncFailed] = useState(false);
  const [resumePending, setResumePending] = useState(false);
  const [hasMoreNew, setHasMoreNew] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<number | null>(null);
  const [actionTarget, setActionTarget] = useState<ChatMessage | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const blockRequest = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const deleteRequest = useRef(false);
  const [highlightedMessage, setHighlightedMessage] = useState<number | null>(null);
  const [focusedSource, setFocusedSource] = useState<ChatMessage | null>(null);
  const list = useRef<FlatList<ChatMessage>>(null);
  const lastSource = useRef<ChatMessage | null>(null);
  const loadingRequest = useRef<AbortController | null>(null);
  const sendingRequest = useRef(false);
  const pickingRequest = useRef(false);
  const syncedThrough = useRef<number | null>(null);
  const focused = useRef(false);
  const visibleMessages = useRef<number[]>([]);

  const rememberVisibleMessages = useCallback<NonNullable<FlatListProps<ChatMessage>['onViewableItemsChanged']>>(({ viewableItems }) => {
    visibleMessages.current = viewableItems
      .filter(({ item, isViewable }) => isViewable && item && !item.deleted)
      .map(({ item }) => item.id);
  }, []);

  const applyDeletions = useCallback((messageIds: number[]) => {
    if (messageIds.length === 0) return;
    const deleted = new Set(messageIds);
    setMessages((previous) => previous.map((message) => deleted.has(message.id) ? {
      ...message, deleted: true, canDelete: false, content: '삭제된 메시지입니다.', imageCount: 0,
    } : message));
    setFocusedSource((source) => source && deleted.has(source.id) ? null : source);
    setActionTarget((target) => target && deleted.has(target.id) ? null : target);
    setReportTarget((target) => target !== null && deleted.has(target) ? null : target);
    if (lastSource.current && deleted.has(lastSource.current.id)) lastSource.current = null;
  }, []);

  const stopReading = useCallback(() => {
    loadingRequest.current?.abort();
    loadingRequest.current = null;
    setLoading(false);
  }, []);

  const handleAccessFailure = useCallback((error: unknown) => {
    if (error instanceof ChatRequestError && error.status === 401) {
      onExpired();
    }
    if (isUnavailableRoom(error)) {
      stopReading();
      setMessages([]);
      setFocusedSource(null);
      setSearchOpen(false);
      setReportTarget(null);
      setActionTarget(null);
      setClosed(true);
    }
  }, [onExpired, stopReading]);

  const load = useCallback(async (before?: string, quiet = false) => {
    if (loadingRequest.current || !focused.current || !isAppActive()) return;
    const controller = new AbortController();
    loadingRequest.current = controller;
    if (!quiet) {
      setLoading(true);
      setLoadFailed(false);
    }
    try {
      const page = await listChatMessages(token, roomId, before, controller.signal);
      if (controller.signal.aborted || !focused.current || !isAppActive()) return;
      if (!before) {
        setFirstUnreadMessageId((current) => current === undefined ? page.firstUnreadMessageId ?? null : current);
      }
      setMessages((previous) => {
        if (!before && !quiet) return page.messages;
        if (quiet) return mergeSyncedMessages(previous, page.messages);
        const known = new Set(previous.map((message) => message.id));
        return [...previous, ...page.messages.filter((message) => !known.has(message.id))];
      });
      setCursor(page.nextCursor);
      setLoaded(true);
      if (!before && page.messages[0]) {
        syncedThrough.current = page.messages[0].id;
        try {
          await markChatRead(token, roomId, page.messages[0].id, controller.signal);
        } catch (error) {
          if (!controller.signal.aborted) handleAccessFailure(error);
        }
      }
      if (quiet && !controller.signal.aborted) setSyncFailed(false);
    } catch (error) {
      if (controller.signal.aborted) return;
      handleAccessFailure(error);
      if (quiet) setSyncFailed(true);
      else setLoadFailed(true);
    } finally {
      if (loadingRequest.current === controller) {
        loadingRequest.current = null;
        if (!quiet) setLoading(false);
      }
    }
  }, [handleAccessFailure, roomId, token]);

  const sync = useCallback(async (quiet = false) => {
    if (loadingRequest.current || sendingRequest.current || pickingRequest.current || deleteRequest.current) return;
    if (!focused.current || !isAppActive()) return;
    if (!quiet) setSyncFailed(false);
    let after = syncedThrough.current;
    if (after === null) {
      await load(undefined, quiet);
      return;
    }
    const controller = new AbortController();
    loadingRequest.current = controller;
    if (!quiet) setLoading(true);
    try {
      while (!controller.signal.aborted && focused.current && isAppActive()) {
        const ids = new Set<number>();
        if (lastSource.current) ids.add(lastSource.current.id);
        for (const id of visibleMessages.current) {
          if (ids.size >= MAX_DELETION_CHECK_IDS) break;
          ids.add(id);
        }
        const page = await syncChatMessages(token, roomId, after, [...ids], controller.signal);
        if (controller.signal.aborted || !focused.current || !isAppActive()) return;
        applyDeletions(page.deletedMessageIds ?? []);
        const newest = page.messages.at(-1);
        if (!newest || newest.id === after) {
          setHasMoreNew(false);
          break;
        }
        await markChatRead(token, roomId, newest.id, controller.signal);
        if (controller.signal.aborted || !focused.current || !isAppActive()) return;
        syncedThrough.current = newest.id;
        after = newest.id;
        setMessages((previous) => mergeSyncedMessages(previous, page.messages));
        setHasMoreNew(page.nextAfterMessageId !== null);
        if (page.nextAfterMessageId === null) break;
      }
      if (!controller.signal.aborted) setSyncFailed(false);
    } catch (error) {
      if (controller.signal.aborted) return;
      handleAccessFailure(error);
      if (error instanceof ChatRequestError && error.code === 'CHAT_MESSAGE_NOT_FOUND') {
        // An anchor from a previous participation must not keep its cached history visible.
        syncedThrough.current = null;
        lastSource.current = null;
        setMessages([]);
        setCursor(null);
        setFirstUnreadMessageId(undefined);
        setFocusedSource(null);
        setSearchOpen(false);
        setReportTarget(null);
        setActionTarget(null);
        setHasMoreNew(false);
        setDraft('');
        setPending(null);
        setPhotos([]);
        setLoaded(false);
        loadingRequest.current = null;
        await load();
        return;
      }
      setSyncFailed(true);
    } finally {
      if (loadingRequest.current === controller) {
        loadingRequest.current = null;
        if (!quiet) setLoading(false);
      }
    }
  }, [applyDeletions, handleAccessFailure, load, roomId, token]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    if (isAppActive()) setResumePending(true);
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && previousState !== 'active') setResumePending(true);
      if (state !== 'active') stopReading();
      previousState = state;
    });
    return () => {
      focused.current = false;
      stopReading();
      subscription.remove();
    };
  }, [stopReading]));

  useFocusEffect(useCallback(() => {
    if (!loaded || closed) return;

    const timer = setInterval(() => {
      if (isAppActive()) void sync(true);
    }, FOREGROUND_SYNC_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [closed, loaded, sync]));

  useEffect(() => {
    if (!resumePending || loading || sending || picking || deleting || closed) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setResumePending(false);
      if (focused.current && isAppActive()) void sync();
    });
    return () => { active = false; };
  }, [closed, deleting, loading, picking, resumePending, sending, sync]);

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

  function showSource(source: ChatMessage) {
    setSearchOpen(false);
    lastSource.current = source;
    setHighlightedMessage(source.id);
    const index = messages.findIndex((message) => message.id === source.id);
    if (index < 0 || !list.current) {
      setFocusedSource(source);
      return;
    }
    setFocusedSource(null);
    list.current.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
  }

  function openMessageActions(message: ChatMessage) {
    if (message.deleted || message.senderBlocked || loading) return;
    setActionTarget(message);
    setConfirmDelete(false);
    setConfirmBlock(false);
    setDeleteError(null);
  }

  async function blockSender() {
    if (!canBlockSender(actionTarget) || blockRequest.current) return;
    const { senderUserId } = actionTarget;
    blockRequest.current = true;
    setBlocking(true);
    setDeleteError(null);
    try {
      await blockUser(token, senderUserId);
      // Hide already loaded messages right away; later pages come masked from the server.
      setMessages((previous) => previous.map((message) => message.senderUserId === senderUserId
        ? { ...message, senderBlocked: true, content: '', imageCount: 0, canDelete: false } : message));
      setFocusedSource((previous) => previous?.senderUserId === senderUserId ? null : previous);
      setActionTarget(null);
    } catch (error) {
      if (error instanceof BlockRequestError && error.status === 401) onExpired();
      setDeleteError(blockErrorMessage(error));
    } finally {
      blockRequest.current = false;
      setBlocking(false);
    }
  }

  async function removeMessage() {
    if (!actionTarget?.canDelete || deleteRequest.current) return;
    const targetId = actionTarget.id;
    deleteRequest.current = true;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteChatMessage(token, roomId, targetId);
      applyDeletions([targetId]);
    } catch (error) {
      if (error instanceof ChatRequestError && error.code === 'CHAT_MESSAGE_DELETE_FORBIDDEN') {
        setDeleteError('본인이 보낸 메시지만 삭제할 수 있어요.');
      } else {
        handleAccessFailure(error);
        setDeleteError(error instanceof ChatRequestError && error.code === 'CHAT_MESSAGE_DELETE_EXPIRED'
          ? '메시지를 보낸 지 24시간이 지나 삭제할 수 없어요.'
          : error instanceof ChatRequestError && error.code === 'CHAT_MESSAGE_NOT_FOUND'
            ? '이 메시지는 더 이상 볼 수 없어요.'
            : '삭제하지 못했어요. 다시 시도해 주세요.');
      }
      if (error instanceof ChatRequestError && [403, 404, 409].includes(error.status)) {
        setConfirmDelete(false);
        setActionTarget((previous) => previous && { ...previous, canDelete: false });
        if (error.code === 'CHAT_MESSAGE_NOT_FOUND') {
          setMessages((previous) => previous.filter((message) => message.id !== targetId));
          setFocusedSource((previous) => previous?.id === targetId ? null : previous);
          if (lastSource.current?.id === targetId) lastSource.current = null;
        } else {
          setMessages((previous) => previous.map((message) => message.id === targetId
            ? { ...message, canDelete: false } : message));
        }
      }
    } finally {
      deleteRequest.current = false;
      setDeleting(false);
    }
  }

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ThemedView style={styles.header}>
            <Link href="/chat" dismissTo><ThemedText type="link">채팅 목록</ThemedText></Link>
            <ThemedText type="subtitle" numberOfLines={1}>{title || '채팅방'}</ThemedText>
            {loaded && !closed && <PushPreferenceAction token={token} roomId={roomId} onExpired={onExpired} />}
            {loaded && !closed && (
              <View style={styles.composerActions}>
                <Button title={hasMoreNew ? '새 메시지 더 보기' : '새 메시지 확인'}
                  disabled={loading || sending} onPress={() => void sync()} />
                <Button title="메시지 검색" disabled={loading || sending}
                  onPress={() => { setFocusedSource(null); setHighlightedMessage(null); setSearchOpen(true); }} />
                {official && <OfficialChatActions token={token} roomId={roomId} disabled={loading || sending || picking}
                  onAccessFailure={handleAccessFailure} />}
              </View>
            )}
            {syncFailed && !closed && <ThemedText accessibilityRole="alert">새 메시지를 확인하지 못했어요.</ThemedText>}
          </ThemedView>
          {closed ? <ThemedText style={styles.section}>이 채팅방에 더 이상 들어갈 수 없어요.</ThemedText> :
            !loaded ? (
              <ThemedView style={styles.section}>
                {loading || !loadFailed ? <ActivityIndicator accessibilityLabel="메시지 불러오는 중" /> : (
                  <>
                    <ThemedText accessibilityRole="alert">메시지를 불러오지 못했어요.</ThemedText>
                    <Button title="다시 시도" onPress={() => void load()} />
                  </>
                )}
              </ThemedView>
            ) : (
              <>
                <Button title="최신 메시지로 이동" disabled={!awayFromLatest}
                  onPress={() => list.current?.scrollToOffset({ offset: 0 })} />
                {focusedSource && (
                  <ThemedView type="backgroundSelected" style={styles.section}>
                    <ThemedText type="smallBold">검색한 원문</ThemedText>
                    <ThemedText>{focusedSource.content}</ThemedText>
                    <ThemedText type="small">{new Date(focusedSource.createdAt).toLocaleString()}</ThemedText>
                    <View style={styles.composerActions}>
                      <Button title="메시지 옵션" onPress={() => openMessageActions(focusedSource)} />
                      <Button title="원문 닫기" onPress={() => setFocusedSource(null)} />
                    </View>
                  </ThemedView>
                )}
                <FlatList
                  ref={list}
                  style={styles.screen}
                  data={messages}
                  onViewableItemsChanged={rememberVisibleMessages}
                  extraData={{ highlightedMessage, firstUnreadMessageId }}
                  onScrollToIndexFailed={() => setFocusedSource(lastSource.current)}
                  inverted
                  maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 40 }}
                  onScroll={(event) => setAwayFromLatest(event.nativeEvent.contentOffset.y > 120)}
                  scrollEventThrottle={32}
                  onEndReachedThreshold={0.25}
                  onEndReached={() => {
                    if (cursor && !loadFailed && !loading) void load(cursor);
                  }}
                  keyExtractor={(message) => String(message.id)}
                  contentContainerStyle={styles.section}
                  ListEmptyComponent={<ThemedText>아직 메시지가 없어요.</ThemedText>}
                  ListFooterComponent={cursor ? (
                    <Button title={loadFailed ? '이전 메시지 다시 불러오기' : '이전 메시지 보기'}
                      disabled={loading} onPress={() => void load(cursor)} />
                  ) : undefined}
                  renderItem={({ item }) => (
                    <View style={styles.messageRow}>
                      {item.id === firstUnreadMessageId && (
                        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.unreadMarker}>
                          여기부터 안 읽은 메시지
                        </ThemedText>
                      )}
                      <ThemedView type={item.id === highlightedMessage ? 'backgroundSelected' : 'backgroundElement'}
                        style={styles.bubble}>
                        {item.imageCount > 0 && <ChatMessagePhotos token={token} roomId={roomId}
                          messageId={item.id} count={item.imageCount} />}
                        <Pressable onLongPress={() => openMessageActions(item)} disabled={item.deleted || item.senderBlocked}
                          accessibilityActions={[{ name: 'actions', label: '메시지 옵션' }]}
                          onAccessibilityAction={(event) => {
                            if (event.nativeEvent.actionName === 'actions') openMessageActions(item);
                          }}>
                          {item.senderUserId === null && <ThemedText type="small" themeColor="textSecondary">탈퇴한 사용자</ThemedText>}
                          {item.senderBlocked ? <ThemedText themeColor="textSecondary">차단한 사용자의 메시지예요.</ThemedText>
                            : item.content ? <ThemedText>{item.content}</ThemedText> : null}
                          <ThemedText type="small" themeColor="textSecondary">
                            {new Date(item.createdAt).toLocaleString()}
                            {!!item.unreadParticipantCount && ` · 미읽음 ${item.unreadParticipantCount}`}
                          </ThemedText>
                        </Pressable>
                      </ThemedView>
                    </View>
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
      {searchOpen && <ChatSearchPanel token={token} roomId={roomId} onSource={showSource}
        onClose={() => setSearchOpen(false)} onAccessFailure={handleAccessFailure} />}
      {reportTarget !== null && <ChatReportPanel token={token} roomId={roomId} messageId={reportTarget}
        onClose={() => setReportTarget(null)} onAccessFailure={handleAccessFailure} />}
      {actionTarget && (
        <Modal transparent animationType="fade" onRequestClose={() => {
          if (!deleteRequest.current && !blockRequest.current) setActionTarget(null);
        }}>
          <View style={styles.modalBackdrop}>
            <ThemedView type="backgroundElement" style={styles.messageActions}>
              <ThemedText type="smallBold">
                {confirmDelete ? '모두에게 삭제할까요?' : confirmBlock ? '이 사용자를 차단할까요?' : '메시지 옵션'}
              </ThemedText>
              {confirmDelete ? (
                <>
                  <ThemedText>삭제하면 대화에서 원문과 사진을 다시 볼 수 없어요.</ThemedText>
                  <Button title={deleting ? '삭제 중…' : '모두에게 삭제'} disabled={deleting} onPress={() => void removeMessage()} />
                </>
              ) : confirmBlock ? (
                <>
                  <ThemedText>
                    이 사용자의 메시지가 가려지고, 이 사용자가 속한 그룹은 탐색과 매칭 신청에서 제외돼요.
                    상대에게는 알리지 않으며 계정 설정에서 해제할 수 있어요.
                  </ThemedText>
                  <Button title={blocking ? '차단 중…' : '차단하기'} disabled={blocking} onPress={() => void blockSender()} />
                </>
              ) : (
                <>
                  {actionTarget.canDelete && <Button title="모두에게 삭제" onPress={() => setConfirmDelete(true)} />}
                  <Button title="신고하기" onPress={() => {
                    setReportTarget(actionTarget.id);
                    setActionTarget(null);
                  }} />
                  {canBlockSender(actionTarget)
                    && <Button title="이 사용자 차단" onPress={() => setConfirmBlock(true)} />}
                </>
              )}
              {deleteError && <ThemedText accessibilityRole="alert">{deleteError}</ThemedText>}
              <Button title="닫기" disabled={deleting || blocking} onPress={() => setActionTarget(null)} />
            </ThemedView>
          </View>
        </Modal>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { padding: Spacing.four, gap: Spacing.two },
  section: { padding: Spacing.four, gap: Spacing.two },
  input: { borderRadius: Spacing.two, minHeight: 44, maxHeight: 120, padding: Spacing.three },
  bubble: { borderRadius: Spacing.three, alignSelf: 'flex-start', padding: Spacing.three, gap: Spacing.one },
  messageRow: { gap: Spacing.two },
  unreadMarker: { textAlign: 'center' },
  composerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  photoPreviews: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  preview: { width: 44, height: 44, borderRadius: Spacing.one },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: Spacing.four, backgroundColor: 'rgba(0,0,0,0.45)' },
  messageActions: { padding: Spacing.four, borderRadius: Spacing.three, gap: Spacing.two },
});
