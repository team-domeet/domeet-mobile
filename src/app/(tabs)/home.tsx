import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Button, Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { hasUnreadNotifications, NotificationRequestError } from '@/features/notifications/notification-api';
import { useHomeFavorites } from '@/features/groups/use-home-favorites';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors, Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { CurrentSessionLogout } from '@/features/auth/current-session-logout';
import { DiscoveryFilterModal, type FilterSection } from '@/features/groups/discovery-filter-modal';
import { getDiscoveryFilter, getDiscoveryOptions, GroupRequestError, saveDiscoveryFilter,
  type DiscoveryFilter, type DiscoveryOptions } from '@/features/groups/group-api';
import { GroupDiscoveryList } from '@/features/groups/group-discovery-list';
import { useTheme } from '@/hooks/use-theme';

export default function HomeScreen() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        {session?.type === 'authenticated' ? (
          <DiscoveryHome key={session.accessToken} token={session.accessToken} onExpired={refreshSession} />
        ) : (
          <View style={styles.header}>
            <ThemedText type="subtitle">그룹 탐색</ThemedText>
            {refreshStatus === 'pending' ? <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" /> :
              refreshStatus === 'failed' ? <Button title="로그인 상태 다시 확인" onPress={() => void refreshSession()} />
                : <ThemedText>그룹을 보려면 로그인해 주세요.</ThemedText>}
            {session?.type === 'preview' && <CurrentSessionLogout />}
          </View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function DiscoveryHome({ token, onExpired }: { token: string; onExpired: () => Promise<void> }) {
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState<DiscoveryFilter>();
  const [options, setOptions] = useState<DiscoveryOptions>();
  const [editing, setEditing] = useState<FilterSection>();
  const [unread, setUnread] = useState(false);
  const favorites = useHomeFavorites(token, onExpired);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    void hasUnreadNotifications(token, controller.signal).then((value) => {
      if (!controller.signal.aborted) setUnread(value);
    }).catch((cause) => {
      if (!controller.signal.aborted && cause instanceof NotificationRequestError && cause.status === 401) void onExpired();
    });
    return () => controller.abort();
  }, [token, onExpired]));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const theme = useTheme();
  const name = search.trim();

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 12_000);
    void Promise.all([getDiscoveryFilter(token, controller.signal), getDiscoveryOptions(token, controller.signal)])
      .then(([filter, choices]) => {
        if (active) { setApplied(filter); setOptions(choices); setFailed(false); }
      }).catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof GroupRequestError && cause.status === 401) void onExpired();
        setFailed(true);
      }).finally(() => clearTimeout(timeout));
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [token, onExpired, attempt]);

  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);

  async function apply(filter: DiscoveryFilter) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 12_000);
    setSaving(true);
    setError('');
    try {
      const saved = await saveDiscoveryFilter(token, filter, controller.signal);
      if (request.current !== controller) return;
      setApplied(saved);
      if (editing === 'region') setSearch('');
      setEditing(undefined);
    } catch (cause) {
      if (request.current !== controller) return;
      if (cause instanceof GroupRequestError && cause.status === 401) void onExpired();
      setError(cause instanceof GroupRequestError && cause.status === 400
        ? '선택한 지역이나 관심사를 확인해 주세요.' : '필터 저장을 확인하지 못했어요. 다시 시도해 주세요.');
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) { request.current = null; setSaving(false); }
    }
  }

  function openFilter(section: FilterSection = 'all') {
    Keyboard.dismiss();
    setError('');
    setEditing(section);
  }
  const labels = applied?.regionCodes.map((code) => options?.regions.find((region) => region.code === code)?.name ?? code) ?? [];
  const chips = applied ? [
    { key: 'region', label: name ? '전국 검색' : labels.length ? labels[0] + (labels.length > 1 ? ' 외 ' + (labels.length - 1) : '') : '전체 지역', active: !name && labels.length > 0 },
    { key: 'age', label: applied.minAge === null ? '나이' : applied.minAge + '~' + (applied.maxAge === 60 ? '60+' : applied.maxAge) + '세', active: applied.minAge !== null },
    { key: 'gender', label: { ALL: '성별', MALE: '남자', FEMALE: '여자', MIXED: '혼성' }[applied.gender], active: applied.gender !== 'ALL' },
    { key: 'interests', label: applied.interestIds.length ? '관심사 ' + applied.interestIds.length : '관심사', active: !!applied.interestIds.length },
  ] as const : [];
  const count = chips.filter((chip) => chip.active).length;
  return (
    <>
      <View style={styles.header}>
        <View style={styles.brand}>
          <ThemedText accessibilityRole="header" style={styles.logo}>두밋</ThemedText>
          <View style={styles.ray} /><View style={[styles.ray, styles.sideRay]} />
          <Link href="/notifications" asChild>
            <Pressable accessibilityLabel={unread ? '알림함, 새 알림 있음' : '알림함'} style={styles.bell}>
              <DiscoveryIcon name="bell" size={25} color={theme.text} />
              {unread && <View style={styles.dot} />}
            </Pressable>
          </Link>
        </View>
        <View style={styles.row}>
          <View style={[styles.search, { backgroundColor: theme.backgroundElement }]}>
            <DiscoveryIcon name="search" size={21} color={theme.textSecondary} />
            <TextInput accessibilityLabel="그룹명 전국 검색" autoCapitalize="none" autoCorrect={false}
              placeholder="그룹 이름으로 검색해 보세요" placeholderTextColor={theme.textSecondary} returnKeyType="search" maxLength={100}
              style={[styles.input, { color: theme.text }]} value={search} onChangeText={setSearch} />
            {!!search && <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" hitSlop={10} onPress={() => setSearch('')}>
              <ThemedText themeColor="textSecondary" style={styles.clear}>×</ThemedText>
            </Pressable>}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={'전체 필터, ' + count + '개 적용'} disabled={!applied}
            style={[styles.filter, { borderColor: theme.backgroundElement }]} onPress={() => openFilter()}>
            <DiscoveryIcon name="filter" color={count ? SignupColors.accent : theme.text} />
          </Pressable>
        </View>
        {!!chips.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}>
          {chips.map(({ key, label, active }) => (
            <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: active }}
              onPress={() => openFilter(key)}
              style={[styles.chip, { backgroundColor: active ? '#FFF1ED' : theme.backgroundElement }]}>
              {key === 'region' && <DiscoveryIcon name="pin" size={15} color={active ? SignupColors.accentText : theme.text} />}
              <ThemedText type="small" style={[styles.chipText, active && styles.accent]}>{label}</ThemedText>
              <DiscoveryIcon name="down" size={14} color={active ? SignupColors.accentText : theme.textSecondary} />
            </Pressable>
          ))}
        </ScrollView>}
        {!!favorites.error && <Pressable onPress={favorites.retry} accessibilityRole="button">
          <ThemedText type="small" accessibilityLiveRegion="polite" style={styles.accent}>{favorites.error} 다시 확인</ThemedText>
        </Pressable>}
      </View>
      {failed ? <View style={styles.header}>
        <ThemedText accessibilityRole="alert">탐색 설정을 불러오지 못했어요.</ThemedText>
        <Button title="다시 시도" onPress={() => { setFailed(false); setAttempt((value) => value + 1); }} />
      </View> : applied && options ? (
        <GroupDiscoveryList key={JSON.stringify([name, applied])} token={token} name={name} filter={applied}
          onExpired={onExpired} favorites={favorites} onChangeFilter={() => openFilter()} />
      ) : <ActivityIndicator accessibilityLabel="탐색 필터 불러오는 중" />}
      {editing && applied && options && <DiscoveryFilterModal section={editing} initial={applied} options={options} busy={saving}
        error={error} onClose={() => setEditing(undefined)} onApply={(filter) => void apply(filter)} />}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, gap: Spacing.two },
  brand: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  logo: { fontSize: 32, lineHeight: 44, fontWeight: '900', letterSpacing: -2 },
  ray: { position: 'absolute', left: '50%', marginLeft: 28, top: 1, height: 9, width: 3.5, borderRadius: 2, backgroundColor: '#FF852C', transform: [{ rotate: '15deg' }] },
  sideRay: { marginLeft: 36, top: 8, transform: [{ rotate: '64deg' }] },
  bell: { position: 'absolute', right: -6, width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  dot: { position: 'absolute', right: 7, top: 7, width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF453A' },
  row: { flexDirection: 'row', gap: 10 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13, borderRadius: 15 },
  input: { flex: 1, minHeight: 46, fontSize: 15, paddingVertical: 8 },
  clear: { fontSize: 22 },
  filter: { width: 46, minHeight: 46, borderWidth: 1, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  chips: { gap: 7, paddingVertical: 3 },
  chip: { flexDirection: 'row', gap: 4, alignItems: 'center', paddingHorizontal: 10, borderRadius: 18, minHeight: 36 },
  chipText: { fontSize: 13, fontWeight: '600' },
  accent: { color: SignupColors.accentText },
});
