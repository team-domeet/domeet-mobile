import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Button, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors, Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';
import { CurrentSessionLogout } from '@/features/auth/current-session-logout';
import { DiscoveryFilterModal } from '@/features/groups/discovery-filter-modal';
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
  const [editing, setEditing] = useState(false);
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
      setEditing(false);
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

  const openFilter = () => { setError(''); setEditing(true); };
  const labels = applied?.regionCodes.map((code) => options?.regions.find((region) => region.code === code)?.name ?? code) ?? [];
  const count = applied ? Number(applied.gender !== 'ALL') + Number(applied.minAge !== null)
    + Number(applied.interestIds.length > 0) + Number(applied.regionCodes.length > 0) : 0;
  return (
    <>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <ThemedText type="subtitle" accessibilityRole="header">그룹 탐색</ThemedText>
          <Link href="/notifications"><ThemedText type="linkPrimary">알림함</ThemedText></Link>
        </View>
        <TextInput accessibilityLabel="그룹명 전국 검색" autoCapitalize="none" autoCorrect={false}
          placeholder="전국 그룹명 검색" placeholderTextColor={theme.textSecondary} returnKeyType="search" maxLength={100}
          style={[styles.search, { color: theme.text, backgroundColor: theme.backgroundElement }]}
          value={search} onChangeText={setSearch} />
        {applied && options && <View style={styles.titleRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.regions}>
            {(name ? ['전국 검색'] : labels.length ? labels : ['전체 지역']).map((label, index) => (
              <Pressable key={label + index} onPress={openFilter} style={styles.regionChip} accessibilityRole="button">
                <ThemedText type="small" style={styles.accent}>{label}</ThemedText>
              </Pressable>
            ))}
          </ScrollView>
          <Button title={count ? '필터 (' + count + ')' : '필터'} onPress={openFilter} />
        </View>}
      </View>
      {failed ? <View style={styles.header}>
        <ThemedText accessibilityRole="alert">탐색 설정을 불러오지 못했어요.</ThemedText>
        <Button title="다시 시도" onPress={() => { setFailed(false); setAttempt((value) => value + 1); }} />
      </View> : applied && options ? (
        <GroupDiscoveryList key={JSON.stringify([name, applied])} token={token} name={name} filter={applied}
          onExpired={onExpired} onChangeFilter={openFilter} />
      ) : <ActivityIndicator accessibilityLabel="탐색 필터 불러오는 중" />}
      {editing && applied && options && <DiscoveryFilterModal initial={applied} options={options} busy={saving}
        error={error} onClose={() => setEditing(false)} onApply={(filter) => void apply(filter)} />}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  search: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderRadius: Spacing.two, fontSize: 16, minHeight: 44 },
  regions: { flexDirection: 'row', gap: Spacing.two },
  regionChip: { paddingHorizontal: 12, minHeight: 40, justifyContent: 'center', backgroundColor: '#FFF1ED', borderRadius: 20 },
  accent: { color: SignupColors.accentText },
});
