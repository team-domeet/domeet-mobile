import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SettingsButton, SettingsHeader } from '@/components/settings-ui';
import { ThemedView } from '@/components/themed-view';
import { useMemberSession } from '@/features/auth/member-session';
import { MyProfileEditor } from '@/features/profile/my-profile-editor';

export default function MyProfileRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  const [finished, setFinished] = useState(false);
  const finish = () => setFinished(true);

  // Unmount the editor's unsaved-changes guard before leaving.
  useEffect(() => {
    if (!finished) return;
    if (router.canGoBack()) router.back();
    else router.replace('/my-page');
  }, [finished]);

  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return (
    <ThemedView style={styles.screen}>
      <SettingsHeader title="프로필 편집" />
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.screen}>
        {!finished && (session?.type === 'authenticated' ? (
          <MyProfileEditor key={session.accessToken} token={session.accessToken} onExpired={refreshSession}
            onCancel={finish} onSaved={finish} />
        ) : refreshStatus === 'failed' ? (
          <SettingsButton title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
        ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />)}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
