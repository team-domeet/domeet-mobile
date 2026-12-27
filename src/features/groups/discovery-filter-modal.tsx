import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { interestIcons } from '@/components/interest-grid';
import { SignupPrimaryButton } from '@/features/auth/signup-primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { defaultDiscoveryFilter, type DiscoveryFilter, type DiscoveryOptions, type DiscoveryRegion } from './group-api';

const genders = [{ value: 'ALL', label: '전체' }, { value: 'MALE', label: '남자' },
  { value: 'FEMALE', label: '여자' }, { value: 'MIXED', label: '혼성' }] as const;
const levels = [{ value: 'SIDO', label: '시·도' }, { value: 'SIGUNGU', label: '시·군·구' },
  { value: 'EUPMYEONDONG', label: '읍·면·동' }] as const;

function hasAncestor(code: string, selected: Set<string>, regions: Map<string, DiscoveryRegion>) {
  const visited = new Set<string>();
  let parent = regions.get(code)?.parentCode;
  while (parent && !visited.has(parent)) {
    if (selected.has(parent)) return true;
    visited.add(parent);
    parent = regions.get(parent)?.parentCode;
  }
  return false;
}

export const filterTitles = { all: '필터', region: '지역', gender: '성별', age: '평균 나이', interests: '관심사' };
export type FilterSection = keyof typeof filterTitles;

export function DiscoveryFilterModal({ section, initial, options, busy, error, onClose, onApply }: {
  section: FilterSection;
  initial: DiscoveryFilter;
  options: DiscoveryOptions;
  busy: boolean;
  error: string;
  onClose: () => void;
  onApply: (filter: DiscoveryFilter) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<DiscoveryRegion['level']>('SIDO');
  const theme = useTheme();
  const regions = new Map(options.regions.map((region) => [region.code, region]));
  const selected = new Set(draft.regionCodes);
  const visible = options.regions.filter((region) => query.trim()
    ? region.name.includes(query.trim()) : region.level === level).slice(0, 80);
  const minAge = draft.minAge ?? 19;
  const maxAge = draft.maxAge ?? 60;
  function reset() {
    const cleared = {
      all: defaultDiscoveryFilter, region: { regionCodes: [] }, gender: { gender: defaultDiscoveryFilter.gender },
      age: { minAge: null, maxAge: null }, interests: { interestIds: [] },
    };
    setQuery('');
    setDraft({ ...draft, ...cleared[section] });
  }
  function toggleRegion(code: string) {
    setDraft((current) => {
      const next = new Set(current.regionCodes);
      if (next.has(code)) next.delete(code);
      else {
        if (hasAncestor(code, next, regions)) return current;
        next.add(code);
        for (const candidate of next) {
          if (hasAncestor(candidate, next, regions)) next.delete(candidate);
        }
      }
      return { ...current, regionCodes: [...next] };
    });
  }

  return (
    <Modal animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
      <ThemedView style={styles.screen}>
        <SafeAreaView style={styles.screen}>
          <View style={styles.header}>
            <ThemedText type="subtitle" style={styles.title}>{filterTitles[section]}</ThemedText>
            <Pressable accessibilityRole="button" disabled={busy} onPress={onClose} style={styles.action}><ThemedText>닫기</ThemedText></Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {(section === 'all' || section === 'region') && <>
              {section === 'all' && <ThemedText type="smallBold">지역</ThemedText>}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.regionChips}>
                <Choice label="전체" selected={!selected.size} disabled={busy}
                  onPress={() => setDraft((current) => ({ ...current, regionCodes: [] }))} />
                {draft.regionCodes.map((code) => (
                  <Choice key={code} label={(regions.get(code)?.name ?? code) + ' ×'} selected disabled={busy}
                    onPress={() => toggleRegion(code)} />
                ))}
              </ScrollView>
              <View style={styles.chips}>
                {levels.map((item) => <Choice key={item.value} label={item.label} selected={level === item.value}
                  disabled={busy} onPress={() => { setLevel(item.value); setQuery(''); }} />)}
              </View>
              <TextInput accessibilityLabel="지역 검색" placeholder="행정구역 이름 검색" value={query} editable={!busy}
                onChangeText={setQuery} placeholderTextColor={theme.textSecondary}
                style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]} />
              {!visible.length && <ThemedText type="small">검색 결과가 없어요.</ThemedText>}
              <View style={styles.chips}>
                {visible.map((region) => {
                  const covered = hasAncestor(region.code, selected, regions);
                  return <Choice key={region.code} label={region.name} selected={selected.has(region.code) || covered}
                    disabled={busy || covered} onPress={() => toggleRegion(region.code)} />;
                })}
              </View>
              {visible.length === 80 && <ThemedText type="small" themeColor="textSecondary">지역명을 검색하면 더 정확하게 선택할 수 있어요.</ThemedText>}
            </>}
            {(section === 'all' || section === 'gender') && <>
              {section === 'all' && <ThemedText type="smallBold">성별</ThemedText>}
              <View style={styles.chips}>
                {genders.map((item) => <Choice key={item.value} label={item.label} selected={draft.gender === item.value}
                  disabled={busy} onPress={() => setDraft((current) => ({ ...current, gender: item.value }))} />)}
              </View>
            </>}
            {(section === 'all' || section === 'age') && <>
              <ThemedText type="smallBold">평균 연령 · {minAge === 19 && maxAge === 60 ? '전체' : minAge + '세 ~ ' + (maxAge === 60 ? '60세 이상' : maxAge + '세')}</ThemedText>
              <AgeSlider label="최소 연령" value={minAge} low={19} high={maxAge} disabled={busy}
                onChange={(value) => setDraft((current) => ({ ...current, minAge: value, maxAge }))} />
              <AgeSlider label="최대 연령" value={maxAge} low={minAge} high={60} disabled={busy}
                onChange={(value) => setDraft((current) => ({ ...current, minAge, maxAge: value }))} />
            </>}
            {(section === 'all' || section === 'interests') && <>
              {section === 'all' && <ThemedText type="smallBold">관심사</ThemedText>}
              <View style={styles.chips}>
                {options.interests.map((item) => <Choice key={item.id} label={(interestIcons.get(item.name) ?? '✨') + ' ' + item.name} selected={draft.interestIds.includes(item.id)}
                  disabled={busy} onPress={() => setDraft((current) => ({
                    ...current, interestIds: current.interestIds.includes(item.id)
                      ? current.interestIds.filter((id) => id !== item.id) : [...current.interestIds, item.id],
                  }))} />)}
              </View>
            </>}
            {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
          </ScrollView>
          <View style={styles.footer}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={reset} style={styles.action}><ThemedText>초기화</ThemedText></Pressable>
            <SignupPrimaryButton label={busy ? '저장 중…' : '적용하기'} busy={busy} onPress={() => onApply(draft)} style={styles.screen} />
          </View>
        </SafeAreaView>
      </ThemedView>
    </Modal>
  );
}

function Choice({ label, selected, disabled, onPress }: {
  label: string; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  const theme = useTheme();
  return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled }}
    disabled={disabled} onPress={onPress}
    style={[styles.chip, { borderColor: selected ? SignupColors.accent : theme.backgroundSelected,
      backgroundColor: selected ? '#FFF1ED' : theme.backgroundElement }]}>
    <ThemedText type="small" style={selected ? { color: SignupColors.accentText } : undefined}>{label}</ThemedText>
  </Pressable>;
}

function AgeSlider({ label, value, low, high, disabled, onChange }: {
  label: string; value: number; low: number; high: number; disabled: boolean; onChange: (value: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const origin = useRef(0);
  const adjust = (x: number) => onChange(Math.max(low, Math.min(high, 19 + Math.round(x / Math.max(1, width) * 41))));
  const position = (value - 19) / 41 * width;
  return <View style={styles.ageRow}>
    <ThemedText type="small">{label} {value === 60 ? '60세 이상' : value + '세'}</ThemedText>
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label}
      accessibilityValue={{ min: low, max: high, now: value }} accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => {
        if (!disabled) onChange(Math.max(low, Math.min(high, value + (event.nativeEvent.actionName === 'increment' ? 1 : -1))));
      }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => !disabled}
      onResponderGrant={(event) => {
        origin.current = event.nativeEvent.pageX - event.nativeEvent.locationX;
        adjust(event.nativeEvent.locationX);
      }}
      onResponderMove={(event) => adjust(event.nativeEvent.pageX - origin.current)} style={styles.trackHit}>
      <View pointerEvents="none" style={styles.track} />
      <View pointerEvents="none" style={[styles.fill, { width: position }]} />
      <View pointerEvents="none" style={[styles.thumb, { left: Math.max(0, Math.min(width - 18, position - 9)) }]} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  title: { fontSize: 23, fontWeight: '700' },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  header: { paddingTop: 12, paddingHorizontal: Spacing.four, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  content: { padding: Spacing.four, gap: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  regionChips: { flexDirection: 'row', gap: Spacing.two },
  chip: { borderRadius: 20, borderWidth: 1, minHeight: 40, paddingHorizontal: 12, justifyContent: 'center' },
  input: { padding: Spacing.three, borderRadius: 10, minHeight: 44 },
  footer: { gap: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.three },
  ageRow: { gap: 4 },
  trackHit: { height: 44, justifyContent: 'center' },
  track: { height: 5, borderRadius: 3, backgroundColor: '#A0A0A0' },
  fill: { position: 'absolute', height: 5, borderRadius: 3, backgroundColor: SignupColors.accent },
  thumb: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: SignupColors.accent },
});
