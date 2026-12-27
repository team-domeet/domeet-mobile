import * as Location from 'expo-location';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { ThemedText as Text } from '@/components/themed-text';
import { SignupColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { GroupRequestError, listRegions, resolveRegion, type Boundary, type DiscoveryRegion, type MapRegion } from './group-api';
import { RegionMap } from './region-map';

type Props = {
  locating: boolean; setLocating: (value: boolean) => void;
  token: string; onExpired: () => Promise<void>; regions: DiscoveryRegion[];
  codes: string[]; busy: boolean; onChange: (codes: string[]) => void;
};

export function RegionPicker({ locating, setLocating, token, onExpired, regions, codes, busy, onChange }: Props) {
  const theme = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const index = useMemo(() => new Map(regions.map(r => [r.code, r])), [regions]);
  const [parent, setParent] = useState(() => codes.length ? index.get(codes[0])?.parentCode ?? '' : index.has('11') ? '11' : '');
  const [map, setMap] = useState(false);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState(false);
  const [result, setResult] = useState<{ key: string; data: MapRegion[] }>();
  const [failure, setFailure] = useState<{ key: string; message: string }>();
  const [retry, setRetry] = useState(0);
  const [position, setPosition] = useState<{ longitude: number; latitude: number }>();
  const [notice, setNotice] = useState('');
  const [cache] = useState(() => new Map<string, Boundary>());
  const location = useRef<AbortController | null>(null);
  const term = query.trim();
  const key = JSON.stringify([parent, term, retry]);
  const rows = result?.key === key ? result.data : undefined;
  const error = failure?.key === key ? failure.message : '';
  const current = index.get(parent);
  const selected = new Set(codes);
  const locked = busy || locating;
  useEffect(() => () => location.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void listRegions(token, parent, term, controller.signal).then(data => {
        if (!controller.signal.aborted) { setFailure(undefined); setResult({ key, data }); }
      }).catch(reason => {
        if (controller.signal.aborted) return;
        if (reason instanceof GroupRequestError && reason.status === 401) void onExpired();
        setFailure({ key, message: reason instanceof GroupRequestError && reason.status === 403 ? '지역 조회가 제한됐어요.' : '지역을 불러오지 못했어요.' });
      });
    }, term ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [token, parent, term, key, onExpired]);

  function covered(code: string, set: Set<string>) {
    let ancestor = index.get(code)?.parentCode;
    const visited = new Set<string>();
    while (ancestor && !visited.has(ancestor)) {
      visited.add(ancestor);
      if (set.has(ancestor)) return true;
      ancestor = index.get(ancestor)?.parentCode;
    }
    return false;
  }
  function toggle(code: string) {
    if (locked) return;
    if (!code) return onChange([]);
    if (selected.has(code)) return onChange(codes.filter(c => c !== code));
    if (covered(code, selected)) return;
    const next = new Set([...codes, code]);
    onChange([...next].filter(c => !covered(c, next)));
  }
  function browse(code: string) {
    setPosition(undefined);
    setParent(code);
    setQuery('');
    setSearch(false);
    setNotice('');
  }
  async function locate() {
    if (locked) return;
    const controller = new AbortController();
    location.current = controller;
    setLocating(true);
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (controller.signal.aborted) return;
      if (!permission.granted) {
        setPosition(undefined);
        setNotice('');
        Alert.alert('위치 권한이 필요해요', '설정에서 위치 접근을 허용한 뒤 내 위치를 다시 눌러 주세요. 권한 없이도 지역을 직접 선택할 수 있어요.', [
          { text: '닫기', style: 'cancel' },
          { text: '설정 열기', onPress: () => {
            void Linking.openSettings().catch(() => Alert.alert('기기 설정에서 두밋의 위치 권한을 확인해 주세요.'));
          } },
        ]);
        return;
      }
      deadline = setTimeout(() => {
        if (controller.signal.aborted) return;
        controller.abort();
        setLocating(false);
        setPosition(undefined);
        setNotice('위치 확인이 늦어지고 있어요. 다시 시도해 주세요.');
      }, 20000);
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      if (controller.signal.aborted) return;
      const result = await resolveRegion(token, coords.longitude, coords.latitude, controller.signal);
      if (controller.signal.aborted) return;
      browse(result.parentCode ?? '');
      setPosition({ longitude: coords.longitude, latitude: coords.latitude });
      setNotice('내 위치 · ' + result.fullName);
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof GroupRequestError && reason.status === 401) void onExpired();
      setPosition(undefined);
      setNotice('현재 위치를 찾지 못했어요. 목록에서 선택해 주세요.');
      setMap(false);
    } finally {
      clearTimeout(deadline);
      if (!controller.signal.aborted) setLocating(false);
    }
  }

  const quick = term ? [] : parent === '11' ? ['11680','11650','11440','11110','11200'] : (rows ?? []).slice(0, 5).map(r => r.code);
  const columns = term ? 1 : Math.max(1, Math.min(3, Math.floor((width - 32) / (102 * fontScale))));
  const fill = theme.backgroundElement;
  return <View style={{ flex: 1 }} pointerEvents={locked ? 'none' : 'auto'}>
    <View style={s.tabs}>
      {(['list', 'map'] as const).map(icon => {
        const active = map === (icon === 'map');
        return <Pressable key={icon} accessibilityRole="tab" accessibilityState={{ selected: active }}
          onPress={() => { setMap(icon === 'map'); setSearch(false); setQuery(''); }}
          style={[s.tab, { backgroundColor: fill }, active && s.active]}>
          <DiscoveryIcon name={icon} size={18} color={active ? SignupColors.accentText : theme.text} />
          <Text style={[s.label, active && s.orange]}>{icon === 'list' ? '목록 보기' : '지도 보기'}</Text>
        </Pressable>;
      })}
    </View>
    <View style={{ height: 48 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
        {['', ...new Set([...quick.filter(c => index.has(c)), ...codes])].map(code => {
          const active = code ? selected.has(code) : !codes.length;
          const disabled = covered(code, selected);
          return <Pressable key={code} accessibilityRole="checkbox" accessibilityState={{ checked: active || disabled }}
            disabled={locked || disabled} onPress={() => toggle(code)}
            style={[s.chip, { backgroundColor: fill }, (active || disabled) && s.active]}>
            <Text style={[s.small, (active || disabled) && s.orange]}>{code ? index.get(code)?.name.split(' ').pop() ?? code : '전체'}</Text>
          </Pressable>;
        })}
        <Pressable style={[s.chip, { backgroundColor: fill }]} onPress={() => { browse(''); setMap(false); }}>
          <Text style={s.small}>더보기 ›</Text>
        </Pressable>
      </ScrollView>
    </View>
    {search ? <View style={s.bar}>
      <TextInput autoFocus accessibilityLabel="전국 지역 검색" placeholder="시·군·구 또는 동 검색" maxLength={100}
        placeholderTextColor={theme.textSecondary} value={query} onChangeText={setQuery}
        style={[s.input, { backgroundColor: fill, color: theme.text }]} />
      <Pressable onPress={() => browse(parent)} hitSlop={8}><Text style={s.label}>취소</Text></Pressable>
    </View> : <View style={s.bar}>
      <Pressable hitSlop={8} disabled={!parent} onPress={() => browse(current?.parentCode ?? '')}>
        <Text style={s.label}>{current ? '‹  ' + current.name.split(' ').pop() : '전국'}</Text>
      </Pressable>
      <Pressable accessibilityLabel="지역 검색" hitSlop={10} onPress={() => { setMap(false); setSearch(true); }}>
        <DiscoveryIcon name="search" size={19} color={theme.textSecondary} />
      </Pressable>
    </View>}
    {!!notice && <Text style={s.message}>{notice}</Text>}
    {error ? <Pressable style={s.center} onPress={() => setRetry(n => n + 1)}>
      <Text style={s.label}>{error}</Text><Text style={s.orange}>다시 시도</Text>
    </Pressable> : !rows ? <ActivityIndicator style={s.center} /> : !rows.length ?
      <Text style={s.message}>일치하는 지역이 없어요.</Text> :
      map ? <RegionMap position={position} cache={cache} token={token} rows={rows} selected={new Set(rows.filter(r => selected.has(r.code) || covered(r.code, selected)).map(r => r.code))} onToggle={toggle} onExpired={onExpired}
        locating={locating} onLocate={locate} /> :
      <FlatList key={columns + parent + term} data={term ? rows : [null, ...rows]} numColumns={columns}
        keyboardShouldPersistTaps="handled" contentContainerStyle={s.grid} keyExtractor={item => item?.code ?? 'all'}
        renderItem={({ item }) => {
          const code = item?.code ?? '';
          const disabled = covered(code, selected);
          const checked = code ? selected.has(code) || disabled : !codes.length;
          const more = item && item.level !== 'EUPMYEONDONG';
          return <View style={[s.cell, { width: `${100 / columns}%` }, checked && s.checked]}>
            <Pressable style={s.choice} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }}
              disabled={locked || disabled} onPress={() => toggle(code)}>
              <View style={[s.box, checked && s.filled]}>{checked && <Text style={s.tick}>✓</Text>}</View>
              <Text style={[s.small, checked && s.orange]}>{item ? term ? item.fullName : item.name : '전체'}</Text>
            </Pressable>
            {more && <Pressable accessibilityRole="button" accessibilityLabel={item.name + ' 하위 지역 보기'}
              style={s.arrow} onPress={() => browse(code)}><Text themeColor="textSecondary">›</Text></Pressable>}
          </View>;
        }} />}
  </View>;
}

const s = StyleSheet.create({
  tabs: { marginHorizontal: 18, flexDirection: 'row', gap: 8, marginTop: 8, marginBottom: 6 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: 'transparent' },
  chips: { paddingHorizontal: 18, gap: 6, alignItems: 'center' },
  chip: { paddingHorizontal: 12, minHeight: 34, justifyContent: 'center', borderRadius: 20, borderWidth: 1, borderColor: 'transparent' },
  active: { borderColor: SignupColors.accent, backgroundColor: '#FFEEE9' },
  label: { fontSize: 15, lineHeight: 22, fontWeight: '600', letterSpacing: -0.4 },
  small: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontWeight: '500', letterSpacing: -0.5 },
  orange: { color: SignupColors.accentText, fontWeight: '600' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 21, minHeight: 42, gap: 12, marginBottom: 4 },
  input: { flex: 1, borderRadius: 12, paddingHorizontal: 12, height: 40 },
  grid: { paddingHorizontal: 14, paddingBottom: 12 },
  cell: { flexDirection: 'row', alignItems: 'center', borderRadius: 10 },
  checked: { backgroundColor: '#FFF0EB' },
  choice: { flex: 1, flexDirection: 'row', minHeight: 44, alignItems: 'center', paddingLeft: 6, gap: 6 },
  arrow: { width: 26, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  box: { width: 17, height: 17, borderRadius: 5, borderWidth: 1.4, borderColor: '#C3C9D2', alignItems: 'center', justifyContent: 'center' },
  filled: { backgroundColor: SignupColors.accent, borderColor: SignupColors.accent },
  tick: { fontSize: 12, lineHeight: 15, color: 'white', fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  message: { fontSize: 13, textAlign: 'center', paddingVertical: 6 },
});
