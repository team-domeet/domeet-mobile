import { Redirect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SettingsButton, SettingsEmpty, SettingsHeader } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useMemberSession } from '@/features/auth/member-session';
import { useTheme } from '@/hooks/use-theme';

import { BlockRequestError, listBlockedUsers, unblockUser, type BlockedUser } from './block-api';

export function BlockedUsersScreen() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return (
    <ThemedView style={styles.screen}>
      <SettingsHeader title="차단 목록" />
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
        {session?.type === 'authenticated' ? (
          <BlockedUsers key={session.accessToken} token={session.accessToken} onExpired={refreshSession} />
        ) : refreshStatus === 'failed' ? (
          <View style={styles.info}>
            <ThemedText accessibilityRole="alert">로그인 상태를 확인하지 못했어요.</ThemedText>
            <SettingsButton title="다시 시도" onPress={() => void refreshSession()} />
          </View>
        ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
      </SafeAreaView>
    </ThemedView>
  );
}

function BlockedUsers({ token, onExpired }: { token: string; onExpired: () => Promise<void> }) {
  const theme = useTheme();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; failed: boolean }>();
  const [users, setUsers] = useState<BlockedUser[]>();
  const [removing, setRemoving] = useState<number>();
  const [notice, setNotice] = useState('');
  const removingRef = useRef(false);
  const loading = result?.attempt !== attempt;
  const failed = !loading && result.failed;

  const handleFailure = useCallback((error: unknown) => {
    if (error instanceof BlockRequestError && error.status === 401) void onExpired();
  }, [onExpired]);

  const load = () => setAttempt((value) => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    listBlockedUsers(token, controller.signal).then((next) => {
      setUsers(next);
      setResult({ attempt, failed: false });
    }, (error: unknown) => {
      if (controller.signal.aborted) return;
      handleFailure(error);
      setResult({ attempt, failed: true });
    });
    return () => controller.abort();
  }, [attempt, handleFailure, token]);

  async function remove(user: BlockedUser) {
    if (removingRef.current) return;
    removingRef.current = true;
    setRemoving(user.userId);
    setNotice('');
    try {
      await unblockUser(token, user.userId);
      setUsers((previous) => previous?.filter((item) => item.userId !== user.userId));
    } catch (error) {
      handleFailure(error);
      setNotice('차단을 해제하지 못했어요. 다시 시도해 주세요.');
    } finally {
      removingRef.current = false;
      setRemoving(undefined);
    }
  }

  function confirmRemove(user: BlockedUser) {
    Alert.alert('차단을 해제할까요?', '이 사용자의 메시지가 다시 보이고, 이 사용자가 속한 그룹이 탐색에 다시 나타나요.', [
      { text: '취소', style: 'cancel' },
      { text: '해제', style: 'destructive', onPress: () => void remove(user) },
    ]);
  }

  return (
    <FlatList
      data={users ?? []}
      keyExtractor={(user) => String(user.userId)}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading && users !== undefined} onRefresh={load} />}
      ListHeaderComponent={failed || notice ? (
        <View style={styles.info}>
          <ThemedText accessibilityRole="alert">{failed ? '차단 목록을 불러오지 못했어요.' : notice}</ThemedText>
          {failed && <SettingsButton title="다시 시도" disabled={loading} onPress={load} />}
        </View>
      ) : undefined}
      ListEmptyComponent={users === undefined
        ? (loading ? <ActivityIndicator accessibilityLabel="차단 목록 불러오는 중" /> : undefined)
        : <SettingsEmpty>차단한 사용자가 없어요</SettingsEmpty>}
      renderItem={({ item }) => (
        <View style={[styles.row, { borderColor: theme.backgroundElement }]}>
          <View style={styles.fill}>
            <ThemedText numberOfLines={1} style={styles.name}>{item.nickname ?? '알 수 없는 사용자'}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {new Date(item.blockedAt).toLocaleDateString('ko-KR')} 차단
            </ThemedText>
          </View>
          <SettingsButton compact title={removing === item.userId ? '해제 중…' : '해제'}
            disabled={removing !== undefined} onPress={() => confirmRemove(item)} />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 22, paddingBottom: 24 },
  info: { paddingVertical: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  fill: { flex: 1, gap: 2 },
  name: { fontWeight: '700' },
});
