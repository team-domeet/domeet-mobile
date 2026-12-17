import { Link } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Button, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { CurrentSessionLogout } from '@/features/auth/current-session-logout';
import { useMemberSession } from '@/features/auth/member-session';
import { GroupDiscoveryList } from '@/features/groups/group-discovery-list';
import { useTheme } from '@/hooks/use-theme';

export default function HomeScreen() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  const [search, setSearch] = useState('');
  const theme = useTheme();
  const name = search.trim();
  const authenticated = session?.type === 'authenticated';

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <ThemedText type="subtitle" accessibilityRole="header">그룹 탐색</ThemedText>
          {authenticated && (
            <>
              <View style={styles.links}>
                <Link href="/notifications"><ThemedText type="linkPrimary">알림함</ThemedText></Link>
                <Link href="/my-profile"><ThemedText type="linkPrimary">내 프로필</ThemedText></Link>
              </View>
              <TextInput
                accessibilityLabel="그룹명 검색"
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="그룹명 검색"
                placeholderTextColor={theme.textSecondary}
                returnKeyType="search"
                maxLength={100}
                style={[styles.search, { color: theme.text, backgroundColor: theme.backgroundElement }]}
                value={search}
                onChangeText={setSearch}
              />
            </>
          )}
          {session && <CurrentSessionLogout />}
        </View>
        {authenticated ? (
          <GroupDiscoveryList key={JSON.stringify([session.accessToken, name])}
            token={session.accessToken} name={name} onExpired={refreshSession} />
        ) : (
          <View style={styles.header}>
            {refreshStatus === 'pending' ? <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" /> :
              refreshStatus === 'failed' ? (
                <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
              ) : <ThemedText>그룹을 보려면 로그인해 주세요.</ThemedText>}
          </View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, gap: Spacing.two },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  search: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderRadius: Spacing.two, fontSize: 16, minHeight: 44 },
});
