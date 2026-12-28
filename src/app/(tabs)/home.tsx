import { Link, useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Button, Keyboard, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DomeetWordmark, wordmarkRow } from '@/components/domeet-wordmark';
import { interestIcons } from '@/components/interest-grid';
import { DiscoveryIcon } from '@/components/discovery-icon';
import { hasUnreadNotifications, NotificationRequestError } from '@/features/notifications/notification-api';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { CurrentSessionLogout } from '@/features/auth/current-session-logout';
import { countDiscoveryFilters, DiscoveryFilterModal, filterTitles, type FilterSection } from '@/features/groups/discovery-filter-modal';
import { getDiscoveryFilter, getDiscoveryOptions, GroupRequestError, saveDiscoveryFilter,
  type DiscoveryFilter, type DiscoveryOptions } from '@/features/groups/group-api';
import { DiscoveryPreview } from '@/features/groups/discovery-preview';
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

const previewKey = 'dev.discovery.preview';

function DiscoveryHome({ token, onExpired }: { token: string; onExpired: () => Promise<void> }) {
  const [previewEnabled, setPreviewEnabled] = useState(false);
  const previewChanged = useRef(false);
  useEffect(() => {
    if (!__DEV__) return;
    let active = true;
    const stored = Platform.OS === 'web'
      ? Promise.resolve().then(() => localStorage.getItem(previewKey))
      : SecureStore.getItemAsync(previewKey);
    void stored.then(value => {
      if (active && !previewChanged.current) setPreviewEnabled(value === 'on');
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  function setPreview(enabled: boolean) {
    if (!__DEV__) return;
    previewChanged.current = true;
    setPreviewEnabled(enabled);
    const value = enabled ? 'on' : 'off';
    const save = Platform.OS === 'web'
      ? Promise.resolve().then(() => localStorage.setItem(previewKey, value))
      : SecureStore.setItemAsync(previewKey, value);
    void save.catch(() => console.warn('미리보기 설정을 저장하지 못했어요.'));
  }
  const [search, setSearch] = useState('');
  const preview = __DEV__ && previewEnabled && !search.trim();
  const [applied, setApplied] = useState<DiscoveryFilter>();
  const [options, setOptions] = useState<DiscoveryOptions>();
  const [editing, setEditing] = useState<FilterSection>();
  const [unread, setUnread] = useState(false);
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
  const fieldColor = theme.text + '0A';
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
    if (request.current) return;
    Keyboard.dismiss();
    setError('');
    setEditing(section);
  }
  function clearFilter(section: Exclude<FilterSection, 'all'>) {
    if (!applied || request.current) return;
    Keyboard.dismiss();
    const reset = {
      region: { regionCodes: [] },
      age: { minAge: null, maxAge: null },
      gender: { gender: 'ALL' as const },
      interests: { interestIds: [] },
    };
    void apply({ ...applied, ...reset[section] });
  }

  const interests = applied?.interestIds.map(id => options?.interests.find(item => item.id === id)?.name ?? '관심사') ?? [];
  const interestLabel = interests.slice(0, 3).map(label => interestIcons.get(label) ?? '✨').join(' ')
    + (interests.length > 3 ? ' +' + (interests.length - 3) : '');
  const labels = applied?.regionCodes.map((code) => options?.regions.find((region) => region.code === code)?.name ?? code) ?? [];
  const chips = applied ? [
    { key: 'region', label: name ? '전국 검색' : labels.length ? labels[0] + (labels.length > 1 ? ' 외 ' + (labels.length - 1) : '') : '지역', active: !name && labels.length > 0 },
    { key: 'age', label: applied.minAge === null ? '나이' : applied.minAge + '~' + (applied.maxAge === 60 ? '60+' : applied.maxAge) + '세', active: applied.minAge !== null },
    { key: 'gender', label: { ALL: '성별', MALE: '남자', FEMALE: '여자', MIXED: '혼성' }[applied.gender], active: applied.gender !== 'ALL' },
    { key: 'interests', label: interestLabel, active: !!applied.interestIds.length },
  ] as const : [];
  const count = applied ? countDiscoveryFilters(applied) : 0;
  return (
    <>
      <View style={styles.header}>
        <View style={[wordmarkRow.centered, styles.brand]}>
          <Pressable disabled={!__DEV__} onLongPress={() => { setSearch(''); setPreview(!preview); }} hitSlop={6}>
            <DomeetWordmark size={30} color={theme.text} />
          </Pressable>
          <Link href="/notifications" asChild>
            <Pressable accessibilityLabel={unread ? '알림함, 새 알림 있음' : '알림함'} style={styles.bell}>
              <DiscoveryIcon name="bell" size={25} color={theme.text} />
              {unread && <View style={styles.dot} />}
            </Pressable>
          </Link>
        </View>
        <View style={styles.row}>
          <View style={styles.search}>
            <View pointerEvents="none" style={[styles.searchBackground, { backgroundColor: fieldColor }]} />
            <DiscoveryIcon name="search" size={18} color={theme.textSecondary} />
            <TextInput hitSlop={{ left: 37, right: 10 }} accessibilityLabel="그룹명 또는 관심사로 전국 검색" autoCapitalize="none" autoCorrect={false}
              placeholder="그룹명이나 관심사로 검색해 보세요" placeholderTextColor={theme.textSecondary} returnKeyType="search" maxLength={100}
              style={[styles.input, { color: theme.text }]} value={search} onChangeText={setSearch} />
            {!!search && <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" hitSlop={10} onPress={() => setSearch('')}>
              <ThemedText themeColor="textSecondary" style={styles.clear}>×</ThemedText>
            </Pressable>}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={'전체 필터, ' + count + '개 적용'} disabled={!applied}
            hitSlop={3} style={[styles.filter, { borderColor: theme.text + '0E' }]} onPress={() => openFilter()}>
            <DiscoveryIcon name="filter" size={19} color={count ? SignupColors.accent : theme.text} />
          </Pressable>
        </View>
        {!!chips.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}>
          {chips.filter(chip => chip.key === 'region' || chip.active).map(({ key, label, active }) => (
            <View key={key} style={[styles.chip, { backgroundColor: active ? '#FFF1ED' : fieldColor }]}>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} disabled={saving}
                accessibilityLabel={(key === 'interests' ? '관심사 ' + interests.join(', ') : label) + ' 선택'}
                onPress={() => openFilter(key)} hitSlop={{ top: 6, bottom: 6 }}
                style={[styles.chipBody, !active && { paddingRight: 10 }]}>
                {key === 'region' && <DiscoveryIcon name="pin" size={15} color={theme.text} />}
                <ThemedText type="small" style={[styles.chipText, active && styles.accent]}>{label}</ThemedText>
                {!active && <DiscoveryIcon name="down" size={14} color={theme.textSecondary} />}
              </Pressable>
              {active && <Pressable accessibilityRole="button" accessibilityLabel={filterTitles[key] + ' 필터 해제'}
                disabled={saving} onPress={() => clearFilter(key)} hitSlop={{ top: 6, bottom: 6 }} style={styles.remove}>
                <ThemedText style={[styles.accent, styles.cross]}>×</ThemedText>
              </Pressable>}
            </View>
          ))}
          {__DEV__ && preview && <Pressable onPress={() => setPreview(false)} style={styles.chip} accessibilityRole="button" accessibilityLabel="미리보기 종료">
            <ThemedText type="small" style={styles.accent}>미리보기 ×</ThemedText>
          </Pressable>}
        </ScrollView>}
        {!editing && !!error && <ThemedText type="small" accessibilityRole="alert" style={styles.accent}>{error}</ThemedText>}
      </View>
      {__DEV__ && preview ? <DiscoveryPreview /> : failed ? <View style={styles.header}>
        <ThemedText accessibilityRole="alert">탐색 설정을 불러오지 못했어요.</ThemedText>
        <Button title="다시 시도" onPress={() => { setFailed(false); setAttempt((value) => value + 1); }} />
      </View> : applied && options ? (
        <GroupDiscoveryList key={JSON.stringify([name, applied])} token={token} name={name} filter={applied}
          onExpired={onExpired} onChangeFilter={() => openFilter()} />
      ) : <ActivityIndicator accessibilityLabel="탐색 필터 불러오는 중" />}
      {editing && applied && options && <DiscoveryFilterModal token={token} onExpired={onExpired} section={editing} initial={applied} options={options} busy={saving}
        error={error} onClose={() => { setError(''); setEditing(undefined); }} onApply={(filter) => void apply(filter)} />}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 14, paddingTop: 4, gap: 4 },
  brand: { marginBottom: 6 },
  bell: { position: 'absolute', right: -6, marginTop: 7, width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  dot: { position: 'absolute', right: 7, top: 7, width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF453A' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11 },
  searchBackground: { ...StyleSheet.absoluteFill, top: 3, bottom: 3, borderRadius: 12 },
  input: { flex: 1, minHeight: 44, fontSize: 14, paddingVertical: 6 },
  clear: { fontSize: 22 },
  filter: { width: 38, minHeight: 38, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chips: { gap: 7, paddingVertical: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, minHeight: 32 },
  chipBody: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 10, minHeight: 32 },
  remove: { alignItems: 'center', justifyContent: 'center', width: 26, minHeight: 32, paddingRight: 3 },
  cross: { fontSize: 17, lineHeight: 20, fontWeight: '500' },
  chipText: { fontSize: 13, fontWeight: '600' },
  accent: { color: SignupColors.accentText },
});
