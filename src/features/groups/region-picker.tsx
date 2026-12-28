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

  const provinces = useMemo(() => {
    const order = (code: string) => ['11', '41', '28'].indexOf(code) + 1 || 4;
    return regions.filter(r => r.level === 'SIDO')
      .sort((a, b) => order(a.code) - order(b.code) || a.code.localeCompare(b.code));
  }, [regions]);
  const province = current?.level === 'SIGUNGU' ? current.parentCode : parent;
  const short = (name: string) => name.split(' ').pop() ?? name;
  const surface = theme.background === '#ffffff' ? '#F6F7F9' : theme.backgroundElement;
  const divider = { borderColor: theme.backgroundElement };
  const columns = term || !parent || width / fontScale < 350 || rows?.some(r => r.name.length > 5) ? 1 : 2;
  const activeRow = Math.max(0, provinces.findIndex(r => r.code === province) + 1);
  const title = current ? short(current.name) : '전국';
  const path = current?.name ?? '전국';
  return <View style={{ flex: 1 }} pointerEvents={locked ? 'none' : 'auto'}>
    <View style={[s.tabs, divider]}>
      {(['list', 'map'] as const).map(icon => {
        const active = map === (icon === 'map');
        return <Pressable key={icon} accessibilityRole="tab" accessibilityState={{ selected: active }}
          onPress={() => { setMap(icon === 'map'); setSearch(false); setQuery(''); }}
          style={[s.tab, active && { borderBottomColor: theme.text }]}>
          <DiscoveryIcon name={icon} size={17} color={active ? theme.text : theme.textSecondary} />
          <Text style={[s.label, { color: active ? theme.text : theme.textSecondary }]}>{icon === 'list' ? '목록 보기' : '지도 보기'}</Text>
        </Pressable>;
      })}
    </View>
    <View style={s.bar}>
      {search ? <>
        <View style={[s.field, { backgroundColor: surface }]}>
          <DiscoveryIcon name="search" size={17} color={theme.textSecondary} />
          <TextInput autoFocus accessibilityLabel="전국 지역 검색" placeholder="시·군·구 또는 동 검색" maxLength={100}
            placeholderTextColor={theme.textSecondary} value={query} onChangeText={setQuery}
            style={[s.input, { color: theme.text }]} />
        </View>
        <Pressable onPress={() => browse(parent)} hitSlop={8}><Text style={s.label}>취소</Text></Pressable>
      </> : <>
        <Pressable style={s.path} hitSlop={6} disabled={!parent} accessibilityLabel={path + ', 상위 지역 보기'}
          onPress={() => browse(current?.parentCode ?? '')}>
          {parent !== '' && <Text style={s.back}>‹</Text>}
          <Text numberOfLines={1} style={s.label}>{path}</Text>
        </Pressable>
        <Pressable style={s.search} accessibilityRole="button" hitSlop={8} onPress={() => { setMap(false); setSearch(true); }}>
          <DiscoveryIcon name="search" size={16} color={theme.textSecondary} />
          <Text themeColor="textSecondary" style={s.small}>지역 검색</Text>
        </Pressable>
      </>}
    </View>
    {!!notice && map && <Text style={s.message}>{notice}</Text>}
    <View style={[s.body, divider]}>
      {!map && !term && <ScrollView key={province} contentOffset={{ x: 0, y: Math.max(0, activeRow - 3) * 46 }} style={{ width: Math.min(width * 0.29, 135), flexGrow: 0, backgroundColor: surface }}
        keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {[null, ...provinces].map(item => {
          const code = item?.code ?? '';
          const active = code === province;
          return <Pressable key={code} accessibilityRole="tab" accessibilityState={{ selected: active }}
            onPress={() => browse(code)} style={[s.province, active && { backgroundColor: theme.background }]}>
            <Text style={[s.small, { color: active ? SignupColors.accentText : theme.textSecondary }, active && s.bold]}>
              {item ? item.name.replace(/(특별자치시|특별자치도|특별시|광역시)$/, '') : '전국'}
            </Text>
          </Pressable>;
        })}
      </ScrollView>}
      <View style={{ flex: 1 }}>
      {error ? <Pressable style={s.center} onPress={() => setRetry(n => n + 1)}>
        <Text style={s.label}>{error}</Text><Text style={s.orange}>다시 시도</Text>
      </Pressable> : !rows ? <ActivityIndicator style={s.center} /> : !rows.length ?
        <Text style={s.message}>일치하는 지역이 없어요.</Text> :
        map ? <RegionMap position={position} cache={cache} token={token} rows={rows} selected={new Set(rows.filter(r => selected.has(r.code) || covered(r.code, selected)).map(r => r.code))} onToggle={toggle} onExpired={onExpired}
          locating={locating} onLocate={locate} /> :
        <FlatList key={columns + ':' + parent + ':' + term} data={rows} numColumns={columns}
          keyboardShouldPersistTaps="handled" contentContainerStyle={s.grid} keyExtractor={item => item.code}
          ListHeaderComponent={term ? undefined : <Pressable style={[s.all, divider]} accessibilityRole="checkbox"
            accessibilityState={{ checked: parent ? selected.has(parent) || covered(parent, selected) : !codes.length }}
            disabled={covered(parent, selected)} onPress={() => toggle(parent)}>
            <Text style={s.label}>{title} 전체</Text>
            {(parent ? selected.has(parent) || covered(parent, selected) : !codes.length) && <Text style={s.orange}>✓</Text>}
          </Pressable>}
          renderItem={({ item }) => {
            const disabled = covered(item.code, selected);
            const checked = selected.has(item.code) || disabled;
            const more = item.level !== 'EUPMYEONDONG';
            return <View style={[s.cell, { width: `${100 / columns}%` }]}>
              <Pressable style={[s.choice, checked && !disabled && s.checked]} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }}
                disabled={locked || disabled} onPress={() => toggle(item.code)}>
                <Text style={[s.small, checked && !disabled && s.orange, disabled && { color: theme.textSecondary }]}>{term ? item.fullName : item.name}</Text>
                {checked && !disabled && (columns === 1 || item.name.length < 5) && <Text style={s.orange}>✓</Text>}
              </Pressable>
              {more && <Pressable accessibilityRole="button" accessibilityLabel={item.name + ' 하위 지역 보기'}
                style={s.arrow} onPress={() => browse(item.code)}><Text themeColor="textSecondary" style={s.chevron}>›</Text></Pressable>}
            </View>;
          }} />}
      </View>
    </View>
    {codes.length > 0 && <View style={[s.tray, divider]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
        {codes.map(code => {
          const name = index.get(code)?.name ?? code;
          return <Pressable key={code} accessibilityRole="button" accessibilityLabel={name + ' 해제'}
            onPress={() => toggle(code)} style={s.chip}>
            <Text style={[s.small, s.orange]}>{name}</Text><Text style={s.orange}>×</Text>
          </Pressable>;
        })}
      </ScrollView>
    </View>}
  </View>;
}

const s = StyleSheet.create({
  tabs: { paddingHorizontal: 20, flexDirection: 'row', borderBottomWidth: 1 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  label: { flexShrink: 1, fontSize: 15, lineHeight: 22, fontWeight: '600', letterSpacing: -0.4 },
  small: { flexShrink: 1, fontSize: 14, lineHeight: 21, fontWeight: '500', letterSpacing: -0.4 },
  bold: { fontWeight: '700' },
  orange: { color: SignupColors.accentText, fontWeight: '600', fontSize: 14 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 20, minHeight: 54, gap: 12 },
  path: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { fontSize: 24, lineHeight: 27, marginBottom: 3 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 12, paddingHorizontal: 12 },
  input: { flex: 1, height: 40, paddingVertical: 0 },
  body: { flex: 1, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  province: { minHeight: 46, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  grid: { paddingHorizontal: 10, paddingBottom: 12 },
  all: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 46, paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 4 },
  cell: { flexDirection: 'row', alignItems: 'center', minHeight: 46 },
  checked: { backgroundColor: '#FFF0EB' },
  choice: { flex: 1, flexDirection: 'row', minHeight: 40, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 7, borderRadius: 10 },
  arrow: { width: 34, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  chevron: { fontSize: 19, opacity: 0.6, marginBottom: 3 },
  tray: { borderTopWidth: StyleSheet.hairlineWidth, minHeight: 54, maxHeight: 70 },
  chips: { paddingHorizontal: 18, gap: 8, alignItems: 'center', paddingVertical: 9 },
  chip: { paddingHorizontal: 12, minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 18, backgroundColor: '#FFF0EB' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  message: { fontSize: 13, textAlign: 'center', paddingBottom: 8 },
});
