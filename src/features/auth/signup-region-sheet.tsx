import * as Location from 'expo-location';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { SignupColors } from '@/constants/theme';

import type { ProfileOptions } from './signup-options';

type Props = {
  regions: ProfileOptions['regions'];
  selected: string;
  // Resolves a coordinate to an administrative dong code on the server; null when outside every dong.
  resolveLocation?: (longitude: number, latitude: number, signal: AbortSignal) => Promise<string | null>;
  onSelect: (code: string) => void;
  onClose: () => void;
};

// Profile options contain full display names and leaf codes only.
function provinceOf(label: string) {
  const [first, ...rest] = label.split(/\s+/);
  return rest.length ? first : '기타';
}

export function SignupRegionSheet({ regions, selected, resolveLocation, onSelect, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [suggestion, setSuggestion] = useState<Props['regions'][number]>();
  const [message, setMessage] = useState('');
  const [locating, setLocating] = useState(false);
  const searching = useRef(false);
  const lookup = useRef<AbortController | null>(null);
  useEffect(() => () => lookup.current?.abort(), []);
  const keyword = query.trim().replace(/\s/g, '');
  const provinces = useMemo(() => [...new Set(regions.map(item => provinceOf(item.label)))]
    .sort((a, b) => Number(a === '기타') - Number(b === '기타') || a.localeCompare(b, 'ko')), [regions]);
  const current = regions.find(item => item.value === selected);
  const [province, setProvince] = useState(() => current?.label.includes(' ') ? provinceOf(current.label) : '');
  const [district, setDistrict] = useState('');
  const split = !keyword && provinces.length > 1;
  const rows = useMemo(() => {
    if (keyword) return regions.filter(item => item.label.replace(/\s/g, '').includes(keyword))
      .map(item => ({ ...item, branch: false }));
    const groups = new Set<string>();
    const items = [];
    for (const item of regions) {
      if (!province || !split) {
        items.push({ ...item, branch: false });
        continue;
      }
      if (provinceOf(item.label) !== province) continue;
      const parts = item.label.split(/\s+/);
      const label = parts.pop()!;
      const area = parts.slice(1).join(' ');
      if (district && district !== area) continue;
      if (!district && area) {
        if (!groups.has(area)) items.push({ value: 'area:' + area, label: area, branch: true });
        groups.add(area);
      } else items.push({ ...item, label, branch: false });
    }
    if (!split || !province) return items;
    return items.sort((a, b) => a.label.localeCompare(b.label, 'ko', { numeric: true }));
  }, [regions, province, district, keyword, split]);

  async function recommendRegion() {
    if (searching.current || !resolveLocation) return;
    searching.current = true;
    const controller = new AbortController();
    lookup.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    setLocating(true);
    setSuggestion(undefined);
    setMessage('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setMessage('위치 권한이 없어요. 동네를 검색해 주세요.');
        return;
      }
      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      if (controller.signal.aborted) return;
      const code = await resolveLocation(location.coords.longitude, location.coords.latitude, controller.signal);
      const match = code ? regions.find(item => item.value === code) : undefined;
      if (match) setSuggestion(match);
      else setMessage('현재 위치에 맞는 동네가 없어요. 직접 검색해 주세요.');
    } catch {
      if (lookup.current === controller) setMessage('위치를 확인하지 못했어요. 동네를 검색해 주세요.');
    } finally {
      clearTimeout(timeout);
      if (lookup.current === controller) {
        lookup.current = null;
        searching.current = false;
        setLocating(false);
      }
    }
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>동네 선택</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="닫기" onPress={onClose} style={styles.close}>
              <Text style={styles.cross}>×</Text>
            </Pressable>
          </View>
          <View style={styles.search}>
            <DiscoveryIcon name="search" size={18} color={SignupColors.secondaryText} />
            <TextInput accessibilityLabel="동네 검색" placeholder="시·군·구 또는 동 검색" placeholderTextColor={SignupColors.secondaryText}
              style={styles.input} value={query} onChangeText={setQuery} returnKeyType="search" />
            {!!query && <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" hitSlop={10} onPress={() => setQuery('')}>
              <Text style={styles.clear}>×</Text>
            </Pressable>}
          </View>
          {resolveLocation && Platform.OS !== 'web' && (
            <Pressable accessibilityRole="button" accessibilityState={{ busy: locating }} disabled={locating}
              onPress={recommendRegion} style={({ pressed }) => [styles.locate, pressed && styles.pressed]}>
              <DiscoveryIcon name="pin" size={16} color={SignupColors.accentText} />
              <Text style={styles.label}>{locating ? '위치 확인 중…' : '현재 위치로 찾기'}</Text>
            </Pressable>
          )}
          {!!message && <Text accessibilityRole="alert" style={styles.help}>{message}</Text>}
          {suggestion && (
            <View style={styles.suggestion}>
              <View style={styles.place}>
                <Text style={styles.caption}>현재 위치</Text>
                <Text style={styles.placeName}>{suggestion.label}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`${suggestion.label}로 설정`}
                onPress={() => onSelect(suggestion.value)} style={({ pressed }) => [styles.apply, pressed && styles.applyPressed]}>
                <Text style={styles.applyLabel}>이 동네로 설정</Text>
              </Pressable>
            </View>
          )}
          <View style={styles.body}>
            {split && <ScrollView style={styles.sidebar} showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled" contentOffset={{ x: 0, y: Math.max(0, provinces.indexOf(province) - 2) * 46 }}>
              {['', ...provinces].map(name => (
                <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: name === province }}
                  onPress={() => { setProvince(name); setDistrict(''); }}
                  style={[styles.tab, name === province && styles.active]}>
                  <Text style={[styles.muted, name === province && styles.accent]}>
                    {name.replace(/(특별자치도|특별자치시|특별시|광역시)$/, '') || '전국'}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>}
            <View style={styles.list}>
              {split && !!district && <Pressable accessibilityRole="button" accessibilityLabel={district + ', 상위 지역 보기'}
                style={styles.row} onPress={() => setDistrict('')}>
                <Text style={styles.label}>‹  {district}</Text>
              </Pressable>}
              <FlatList key={JSON.stringify([province, district, keyword])} data={rows} keyboardShouldPersistTaps="handled"
                keyExtractor={item => item.value}
                ListEmptyComponent={<Text style={styles.help}>검색 결과가 없어요. 다른 동네 이름을 입력해 주세요.</Text>}
                renderItem={({ item }) => {
                  const checked = !item.branch && item.value === selected;
                  return (
                    <Pressable accessibilityRole="button" accessibilityState={{ selected: checked }}
                      onPress={() => item.branch ? setDistrict(item.label) : onSelect(item.value)}
                      style={({ pressed }) => [styles.row, pressed && styles.pressed, checked && styles.checked]}>
                      <Text style={[styles.text, checked && styles.accent]}>{item.label}</Text>
                      {checked && <Text style={styles.accent}>✓</Text>}
                      {item.branch && <Text style={styles.clear}>›</Text>}
                    </Pressable>
                  );
                }}
              />
            </View>
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.36)' },
  sheet: { width: '100%', maxWidth: 480, alignSelf: 'center', height: '78%', backgroundColor: SignupColors.background,
    borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 11, backgroundColor: '#D3D7DE' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 9, marginVertical: 8 },
  title: { color: SignupColors.text, fontSize: 20, fontWeight: '700' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  cross: { fontSize: 28, color: SignupColors.text },
  clear: { fontSize: 22, color: SignupColors.secondaryText },
  search: { flexDirection: 'row', alignItems: 'center', gap: 9, marginHorizontal: 20, paddingHorizontal: 14,
    backgroundColor: SignupColors.fieldBackground, borderRadius: 14, marginBottom: 6 },
  input: { flex: 1, minHeight: 44, color: SignupColors.text, fontSize: 15 },
  locate: { flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 44, marginHorizontal: 20, marginTop: 2,
    marginBottom: 6, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: '#E4E8EE' },
  label: { color: SignupColors.text, fontSize: 15, fontWeight: '600' },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, marginBottom: 6,
    padding: 14, borderRadius: 14, backgroundColor: '#FFF1ED' },
  place: { flex: 1, gap: 2 },
  caption: { color: SignupColors.secondaryText, fontSize: 13 },
  placeName: { color: SignupColors.text, fontSize: 15, fontWeight: '700', lineHeight: 21 },
  apply: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, backgroundColor: SignupColors.accent },
  applyPressed: { opacity: 0.85 },
  applyLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  body: { flex: 1, flexDirection: 'row', marginTop: 5, marginBottom: 18, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#E4E8EE' },
  sidebar: { width: '28%', flexGrow: 0, backgroundColor: '#F6F7F9' },
  tab: { minHeight: 46, justifyContent: 'center', paddingHorizontal: 14 },
  active: { backgroundColor: '#FFFFFF' },
  muted: { color: SignupColors.secondaryText, fontSize: 14 },
  list: { flex: 1, paddingHorizontal: 10, paddingTop: 5 },
  row: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
  checked: { backgroundColor: '#FFF1ED' },
  pressed: { backgroundColor: '#F6F7F9' },
  text: { flex: 1, color: SignupColors.text, fontSize: 15 },
  accent: { color: SignupColors.accentText, fontWeight: '600', fontSize: 15 },
  help: { color: SignupColors.secondaryText, fontSize: 14, lineHeight: 21, paddingHorizontal: 20, paddingVertical: 8 },
});
