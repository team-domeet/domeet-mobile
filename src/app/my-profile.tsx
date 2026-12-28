import { Link, Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Button, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { getMyProfile, type MyProfile } from '@/features/profile/my-profile-api';
import { MyProfileEditor } from '@/features/profile/my-profile-editor';
import { myProfilePhotoEndpoint, ProfilePhoto } from '@/features/profile/profile-photo';

export default function MyProfileRoute() {
  const { session, refreshSession, refreshStatus } = useMemberSession();

  if (session?.type !== 'authenticated' && refreshStatus === 'idle') return <Redirect href="/" />;

  return (
    <ThemedView style={styles.screen}>
      {session?.type !== 'authenticated' && <Stack.Screen options={{ headerShown: true, title: '내 프로필' }} />}
      <SafeAreaView edges={['bottom']} style={styles.screen}>
        {session?.type === 'authenticated' ? (
          <ProfileDetails key={session.accessToken} token={session.accessToken} onExpired={refreshSession} />
        ) : refreshStatus === 'failed' ? (
          <ThemedView style={styles.content}>
            <ThemedText accessibilityRole="alert">로그인 상태를 확인하지 못했어요.</ThemedText>
            <Button title="다시 시도" onPress={() => void refreshSession()} />
          </ThemedView>
        ) : <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" />}
      </SafeAreaView>
    </ThemedView>
  );
}

function ProfileDetails({ token, onExpired }: { token: string; onExpired: () => Promise<void> }) {
  const [attempt, setAttempt] = useState(0);
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const [editing, setEditing] = useState(edit === '1');
  const [result, setResult] = useState<{
    attempt: number;
    profile?: MyProfile;
    error?: 'unavailable' | 'failed';
  }>();
  const loading = result?.attempt !== attempt;
  const profile = result?.profile;
  const error = loading ? undefined : result?.error;

  function reload() {
    setAttempt((value) => value + 1);
  }

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    void getMyProfile(token, controller.signal).then(async (value) => {
      if (!active) return;
      if (value === 'expired') {
        setResult({ attempt, error: 'unavailable' });
        await onExpired();
        return;
      }
      setResult(value === 'unavailable' ? { attempt, error: value } : { attempt, profile: value });
    }).catch(() => {
      if (active) setResult((previous) => ({ attempt, profile: previous?.profile, error: 'failed' }));
    }).finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt, onExpired, token]);

  if (editing) {
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: '프로필 수정', headerRight: undefined }} />
        <MyProfileEditor token={token} onExpired={onExpired} onCancel={() => setEditing(false)}
          onSaved={(saved) => {
            setResult({ attempt, profile: saved });
            setEditing(false);
          }} />
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{
        headerShown: true,
        title: '내 프로필',
        headerRight: profile ? () => (
          <Button title="프로필 편집" disabled={loading} onPress={() => setEditing(true)} />
        ) : undefined,
      }} />
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={Boolean(profile) && loading} onRefresh={reload} />}>
        {!profile && loading && <ActivityIndicator accessibilityLabel="내 프로필 불러오는 중" />}
        {error && (
          <>
            <ThemedText accessibilityRole="alert">{error === 'unavailable'
              ? '내 프로필을 볼 수 없어요.' : '내 프로필을 불러오지 못했어요.'}</ThemedText>
            <Button title="다시 시도" onPress={reload} />
          </>
        )}
        {profile && (
          <>
            <ProfilePhoto key={profile.profileImageKey} uri={myProfilePhotoEndpoint()} token={token} label="내 프로필 사진" />
            <ThemedText type="title">{profile.nickname}</ThemedText>
            <ThemedText type="smallBold">동네</ThemedText>
            <ThemedText>{profile.region.name}</ThemedText>
            <ThemedText type="smallBold">관심사</ThemedText>
            <ThemedText>{profile.interests.map(({ name }) => name).join(' · ')}</ThemedText>
            {profile.bio ? (
              <>
                <ThemedText type="smallBold">소개</ThemedText>
                <ThemedText>{profile.bio}</ThemedText>
              </>
            ) : null}
          </>
        )}
        <Link href="/account-settings"><ThemedText type="link">계정 설정</ThemedText></Link>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, padding: Spacing.four, gap: Spacing.two },
});
