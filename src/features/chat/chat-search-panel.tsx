import { useRef, useState } from 'react';
import { Button, FlatList, Modal, Pressable, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { ChatRequestError, getChatSearchSource, isUnavailableRoom, searchChatMessages, type ChatMessage } from './chat-api';

type Props = {
  token: string;
  roomId: number;
  onClose: () => void;
  onAccessFailure: (error: unknown) => void;
  onSource: (message: ChatMessage) => void;
};

export function ChatSearchPanel({ token, roomId, onClose, onAccessFailure, onSource }: Props) {
  const theme = useTheme();
  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState<ChatMessage[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const request = useRef(false);
  const query = keyword.trim();
  const valid = query.length > 0 && Array.from(query).length <= 100 && !query.includes('\0');

  async function runSearch(before?: string) {
    if (!valid || request.current) return;
    request.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const page = await searchChatMessages(token, roomId, query, before);
      setResults((previous) => {
        if (!before) return page.messages;
        const known = new Set(previous.map((message) => message.id));
        return [...previous, ...page.messages.filter((message) => !known.has(message.id))];
      });
      setCursor(page.nextCursor);
      setSearched(true);
    } catch (error) {
      onAccessFailure(error);
      setFeedback('검색하지 못했어요. 다시 시도해 주세요.');
    } finally {
      request.current = false;
      setBusy(false);
    }
  }

  async function openSource(messageId: number) {
    if (request.current) return;
    request.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      onSource(await getChatSearchSource(token, roomId, messageId));
    } catch (error) {
      onAccessFailure(error);
      if (error instanceof ChatRequestError && error.status === 404 && !isUnavailableRoom(error)) {
        setResults((previous) => previous.filter((message) => message.id !== messageId));
        setFeedback('이 메시지는 더 이상 볼 수 없어요.');
      } else {
        setFeedback('원문을 불러오지 못했어요. 다시 시도해 주세요.');
      }
    } finally {
      request.current = false;
      setBusy(false);
    }
  }

  function close() {
    if (!request.current) onClose();
  }

  return (
    <Modal onRequestClose={close} animationType="slide">
      <ThemedView style={styles.screen}>
        <SafeAreaView style={styles.screen}>
          <ThemedView style={styles.controls}>
            <Button title="검색 닫기" disabled={busy} onPress={close} />
            <ThemedText type="subtitle">채팅방 검색</ThemedText>
            <TextInput value={keyword} editable={!busy} placeholder="검색어 (1~100자)"
              accessibilityLabel="채팅방 검색어" placeholderTextColor={theme.textSecondary}
              returnKeyType="search" onSubmitEditing={() => void runSearch()}
              style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              onChangeText={(text) => {
                setKeyword(text);
                setResults([]);
                setSearched(false);
                setCursor(null);
                setFeedback(null);
              }} />
            <Button title={busy ? '불러오는 중…' : '검색'} disabled={!valid || busy} onPress={() => void runSearch()} />
            {feedback && <ThemedText accessibilityRole="alert">{feedback}</ThemedText>}
          </ThemedView>
          <FlatList data={results} keyExtractor={(message) => String(message.id)} keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.controls}
            ListEmptyComponent={searched && !busy && !feedback ? <ThemedText>검색 결과가 없어요.</ThemedText> : undefined}
            ListFooterComponent={cursor ? <Button title="다음 결과" disabled={busy} onPress={() => void runSearch(cursor)} /> : undefined}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void openSource(item.id)}>
                <ThemedView type="backgroundElement" style={styles.result}>
                  <ThemedText numberOfLines={3}>{item.content}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{new Date(item.createdAt).toLocaleString()}</ThemedText>
                </ThemedView>
              </Pressable>
            )}
          />
        </SafeAreaView>
      </ThemedView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  controls: { padding: Spacing.four, gap: Spacing.two },
  input: { padding: Spacing.three, borderRadius: Spacing.two },
  result: { padding: Spacing.three, borderRadius: Spacing.two, gap: Spacing.one },
});
