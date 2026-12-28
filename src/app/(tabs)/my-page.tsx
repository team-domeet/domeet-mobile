import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Button, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { DomeetWordmark, wordmarkRow } from '@/components/domeet-wordmark';
import { useTheme } from '@/hooks/use-theme';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, SignupColors } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { getMyGroups, listFavoriteGroups, listRecentGroups, selectMyGroup } from '@/features/groups/group-api';
import { GroupPhoto } from '@/features/groups/group-photo';
import { useGroupResource } from '@/features/groups/use-group-resource';
import { ActiveMatchVoteCards } from '@/features/matching/active-match-vote-cards';
import { getMyProfile, type MyProfile } from '@/features/profile/my-profile-api';
import { myProfilePhotoEndpoint, ProfilePhoto } from '@/features/profile/profile-photo';

export default function MyPage() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  const theme = useTheme();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const voteOffset = useRef(0);
  const [votes, setVotes] = useState<number>();
  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <View style={[wordmarkRow.centered, { marginTop: 4 }]}>
          <DomeetWordmark size={30} color={theme.text} />
          {session?.type === 'authenticated' && <Link href="/account-settings" asChild>
            <Pressable accessibilityLabel="계정 설정" style={styles.settings}>
              <DiscoveryIcon name="settings" color={theme.text} size={24} />
            </Pressable>
          </Link>}
        </View>
        <ScrollView ref={scroll} contentContainerStyle={styles.content}>
          {session?.type === 'authenticated' ? (
            <>
              <ProfileSummary token={session.accessToken} refreshSession={refreshSession} />
              <QuickMenu token={session.accessToken} votes={votes}
                showVotes={() => scroll.current?.scrollTo({ y: voteOffset.current, animated: true })} />
              <View onLayout={event => { voteOffset.current = event.nativeEvent.layout.y; }}>
                <ActiveMatchVoteCards token={session.accessToken} refreshSession={refreshSession} onCount={setVotes} />
              </View>
              <MyGroups token={session.accessToken} refreshSession={refreshSession} />
              <View style={[styles.links, { borderColor: theme.backgroundElement }]}>
                <Link href="/match-history" asChild>
                  <Pressable style={styles.menuLink}>
                    <DiscoveryIcon name="history" color={theme.text} size={21} />
                    <ThemedText style={styles.fill}>매칭 내역</ThemedText>
                    <Text style={styles.arrow}>›</Text>
                  </Pressable>
                </Link>
              </View>
            </>
          ) : (
            refreshStatus === 'failed' ? <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} /> :
              <ThemedText>{refreshStatus === 'pending' ? '로그인 상태를 확인하고 있어요.' : '마이페이지를 보려면 로그인해 주세요.'}</ThemedText>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function ProfileSummary({ token, refreshSession }: { token: string; refreshSession: () => Promise<void> }) {
  const theme = useTheme();
  const [profile, setProfile] = useState<MyProfile>();
  const [result, setResult] = useState<{ attempt: number; failed: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const failed = result?.attempt === attempt && result.failed;

  useFocusEffect(useCallback(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    setResult({ attempt, failed: false });
    void getMyProfile(token, controller.signal).then((result) => {
      if (!active) return;
      if (result === 'expired' || result === 'unavailable') {
        setProfile(undefined);
        setResult({ attempt, failed: true });
        if (result === 'expired') void refreshSession();
      } else setProfile(result);
    }).catch(() => {
      if (active) setResult({ attempt, failed: true });
    }).finally(() => clearTimeout(timeout));
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [token, refreshSession, attempt]));

  return (
    <ThemedView style={styles.profileCard}>
      {profile ? (
        <>
          <View style={styles.profileRow}>
            <ProfilePhoto key={profile.profileImageKey} uri={myProfilePhotoEndpoint()} token={token} label="내 프로필 사진" size={68} />
            <Link href="/my-profile" asChild>
              <Pressable accessibilityLabel="내 프로필 보기" style={styles.fill}>
                <ThemedText numberOfLines={1} style={styles.nickname}>{profile.nickname}</ThemedText>
                <View style={styles.location}>
                  <DiscoveryIcon name="pin" size={14} color="#798394" />
                  <ThemedText numberOfLines={1} style={{ flexShrink: 1 }} type="small" themeColor="textSecondary">{profile.region.name}</ThemedText>
                </View>
              </Pressable>
            </Link>
            <Link href={{ pathname: '/my-profile', params: { edit: '1' } }} asChild>
              <Pressable hitSlop={6} style={StyleSheet.flatten([styles.edit, { borderColor: theme.backgroundSelected }])}>
                <ThemedText style={{fontSize:13, fontWeight:'600'}}>프로필 편집</ThemedText>
              </Pressable>
            </Link>
          </View>
          {!!profile.bio && <ThemedText numberOfLines={2} style={{ fontSize: 15, lineHeight: 22 }}>{profile.bio}</ThemedText>}
        </>
      ) : !failed ? <ActivityIndicator accessibilityLabel="프로필 불러오는 중" /> : null}
      {failed && <>
        <ThemedText accessibilityRole="alert">프로필을 불러오지 못했어요.</ThemedText>
        <Button title="다시 시도" onPress={() => setAttempt((value) => value + 1)} />
      </>}
    </ThemedView>
  );
}

function QuickMenu({ token, votes, showVotes }: { token: string; votes?: number; showVotes: () => void }) {
  const theme = useTheme();
  const [likes, setLikes] = useState<string>();
  const [recent, setRecent] = useState<number>();
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(), 12000);
    setLikes(undefined);
    setRecent(undefined);
    void listFavoriteGroups(token, null, signal).then(({ groups, nextCursor }) => {
      if (!signal.aborted) setLikes(String(groups.length) + (nextCursor ? '+' : ''));
    }).catch(() => {});
    void listRecentGroups(token, signal).then(({ groups }) => {
      if (!signal.aborted) setRecent(groups.length);
    }).catch(() => {});
    return () => { clearTimeout(timer); controller.abort(); };
  }, [token]));

  function metric(icon: 'heart' | 'history' | 'vote', title: string, value?: string | number) {
    const color = icon === 'vote' && votes ? SignupColors.accent : theme.text;
    return <>
      <Text style={{ color, fontSize: 21, fontWeight: '700' }}>{value ?? '–'}</Text>
      <ThemedText themeColor="textSecondary" style={styles.label}>{title}</ThemedText>
    </>;
  }
  return <View style={[styles.menuRow, { backgroundColor: theme.background === '#ffffff' ? '#F6F7F9' : theme.backgroundElement }]}>
    <Link href="/favorite-groups" asChild><Pressable style={styles.metric}>{metric('heart', '좋아요', likes)}</Pressable></Link>
    <View style={[styles.divider, { backgroundColor: theme.backgroundSelected }]} />
    <Link href="/recent-groups" asChild><Pressable style={styles.metric}>{metric('history', '최근 본 그룹', recent)}</Pressable></Link>
    <View style={[styles.divider, { backgroundColor: theme.backgroundSelected }]} />
    <Pressable accessibilityRole="button" disabled={!votes} onPress={showVotes} style={styles.metric}>
      {metric('vote', '진행 중 투표', votes)}
    </Pressable>
  </View>;
}

function MyGroups({ token, refreshSession }: { token: string; refreshSession: () => Promise<void> }) {
  const theme = useTheme();
  const load = useCallback((signal: AbortSignal) => getMyGroups(token, signal), [token]);
  const { state, reload, update, saving, actionError } = useGroupResource(load, refreshSession);
  const groups = state.status === 'ready' ? state.data.groups : undefined;
  return <View style={{ gap: 14, marginTop: 24 }}>
    <View style={styles.groupHeader}>
      <ThemedText style={styles.section} accessibilityRole="header">내 그룹{!!groups?.length && <Text style={styles.accent}> {groups.length}</Text>}</ThemedText>
      <Link href="/create-group" asChild>
        <Pressable accessibilityRole="link" style={styles.create}>
          <Text style={[styles.accent, { fontWeight: '600' }]}>＋ 그룹 만들기</Text>
        </Pressable>
      </Link>
    </View>
    {state.status === 'loading' && <ActivityIndicator accessibilityLabel="내 그룹 불러오는 중" />}
    {(state.status === 'failed' || state.status === 'unavailable') && <>
      <ThemedText accessibilityRole="alert">내 그룹을 불러오지 못했어요.</ThemedText>
      <Button title="다시 시도" onPress={reload} />
    </>}
    {actionError && <ThemedText accessibilityRole="alert">그룹을 전환하지 못했어요. 현재 선택을 확인해 주세요.</ThemedText>}
    {groups?.length === 0 && (
      <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
        아직 소속된 그룹이 없어요.
      </ThemedText>
    )}
    {state.status === 'ready' && state.data.groups.map(group => {
      const selected = group.groupId === state.data.selectedGroupId;
      return <View key={group.groupId} style={[styles.card, { borderColor: theme.backgroundElement }, selected && styles.selected]}>
        <Link href={{ pathname: '/groups/[id]', params: { id: String(group.groupId) } }} asChild>
          <Pressable style={StyleSheet.flatten([styles.profileRow, styles.fill])} accessibilityLabel={group.name + ' 상세 보기'}>
            <GroupPhoto groupId={group.groupId} photoKey={group.profileImageKey} name={group.name} token={token} style={styles.groupPhoto} />
            <View style={styles.fill}>
              <ThemedText numberOfLines={1} style={{ fontWeight: '700' }}>{group.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{group.memberCount}명</ThemedText>
            </View>
          </Pressable>
        </Link>
        {selected ? <Text style={[styles.accent, { fontWeight: '700' }]}>✓ 선택 중</Text> :
          <Pressable accessibilityRole="button" accessibilityLabel={group.name + ' 선택'} disabled={saving}
            style={styles.select} onPress={() => void update(signal => selectMyGroup(token, group.groupId, signal))}>
            <ThemedText type="smallBold">선택</ThemedText>
          </Pressable>}
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fill: { flex: 1 },
  settings: { position: 'absolute', right: 8, width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  content: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: BottomTabInset + 36 },
  profileCard: { paddingTop: 24, gap: 15 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  nickname: { fontSize: 21, lineHeight: 27, fontWeight: '800' },
  location: { flexDirection: 'row', alignItems: 'center', gap: 4, marginVertical: 4 },
  arrow: { fontSize: 24, color: '#98A1AF' },
  edit: { borderWidth: 1, borderRadius: 18, minHeight: 34, paddingHorizontal: 13, justifyContent: 'center' },
  menuRow: { flexDirection: 'row', alignItems: 'center', marginTop: 19, paddingVertical: 17, borderRadius: 17, marginBottom: 12 },
  divider: { width: 1, height: 30 },
  metric: { flex: 1, alignItems: 'center', gap: 4 },
  label: { fontSize: 13, lineHeight: 19 },
  groupHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { fontWeight: '700', fontSize: 18 },
  accent: { color: SignupColors.accent },
  empty: { textAlign: 'center', paddingTop: 10, paddingBottom: 18 },
  create: { minHeight: 44, justifyContent: 'center' },
  links: { marginTop: 30, paddingTop: 14, borderTopWidth: 1 },
  menuLink: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 12, borderRadius: 16 },
  selected: { backgroundColor: '#FF643410', borderColor: '#FF936C' },
  select: { minHeight: 44, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  groupPhoto: { width: 52, aspectRatio: 1, borderRadius: 13 },
});
