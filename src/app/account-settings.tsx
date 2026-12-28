import { SettingsHeader } from '@/components/settings-ui';
import { Link, Redirect } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DiscoveryIcon } from '@/components/discovery-icon';
import { VisibilitySettings } from '@/features/profile/visibility-settings';
import { useTheme } from '@/hooks/use-theme';
import { CurrentSessionLogout } from '@/features/auth/current-session-logout';
import { useMemberSession } from '@/features/auth/member-session';

export default function AccountSettingsRoute() {
  const theme = useTheme();
  const { session, refreshSession, refreshStatus } = useMemberSession();
  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;
  return (
    <ThemedView style={styles.screen}>
      <SettingsHeader title="계정 설정" />
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
        {session?.type === 'authenticated' ? (
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.section}>
              <ThemedText accessibilityRole="header" themeColor="textSecondary" style={styles.heading}>계정 및 알림</ThemedText>
              <SettingsLink href="/social-accounts" label="소셜 계정 연결" />
              <SettingsLink href="/notifications" label="알림함 및 알림 설정" />
              <SettingsLink href="/sanction-notices" label="제재 알림" />
              <SettingsLink href="/blocked-users" label="차단 목록" />
            </View>
            <View style={[styles.section, styles.divided, { borderColor: theme.backgroundElement }]}>
              <ThemedText accessibilityRole="header" themeColor="textSecondary" style={styles.heading}>멤버 프로필 공개 범위</ThemedText>
              <VisibilitySettings token={session.accessToken} onExpired={refreshSession} />
            </View>
            <View style={[styles.section, styles.divided, { borderColor: theme.backgroundElement }]}>
              <ThemedText accessibilityRole="header" themeColor="textSecondary" style={styles.heading}>로그인 관리</ThemedText>
              <CurrentSessionLogout settings />
            </View>
            <Link href="/account-withdrawal" asChild>
              <Pressable accessibilityRole="link" style={styles.withdraw}>
                <ThemedText style={styles.withdrawLabel}>회원 탈퇴</ThemedText>
              </Pressable>
            </Link>
          </ScrollView>
        ) : refreshStatus === 'failed' ? (
          <Pressable accessibilityRole="button" style={styles.row} onPress={() => void refreshSession()}>
            <ThemedText>로그인 상태 다시 확인</ThemedText>
          </Pressable>
        ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
      </SafeAreaView>
    </ThemedView>
  );
}

function SettingsLink({ href, label }: {
  href: '/social-accounts' | '/notifications' | '/sanction-notices' | '/blocked-users';
  label: string;
}) {
  const theme = useTheme();
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" style={styles.row}>
        <ThemedText>{label}</ThemedText>
        <View style={styles.chevron}>
          <DiscoveryIcon name="down" size={18} color={theme.textSecondary} />
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 22, paddingBottom: 24 },
  section: { paddingTop: 22, paddingBottom: 14 },
  divided: { borderTopWidth: 1 },
  heading: { fontSize: 13, lineHeight: 20, fontWeight: '600', marginBottom: 7 },
  row: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chevron: { transform: [{ rotate: '-90deg' }], opacity: 0.65 },
  withdraw: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginTop: 10 },
  withdrawLabel: { fontSize: 16, fontWeight: '600', color: '#DC3737' },
});
