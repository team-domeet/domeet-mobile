import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DiscoveryIcon } from '@/components/discovery-icon';
import { interestIcons, useInterestColumnStyle } from '@/components/interest-grid';
import { SignupPrimaryButton } from '@/features/auth/signup-primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { AgeRange } from './age-range';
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

export function countDiscoveryFilters(filter: DiscoveryFilter) {
  return Number(filter.gender !== 'ALL') + Number(filter.minAge !== null) + filter.interestIds.length;
}

export function DiscoveryFilterModal({ section, initial, options, busy, error, onClose, onApply }: {
  section: FilterSection;
  initial: DiscoveryFilter;
  options: DiscoveryOptions;
  busy: boolean;
  error: string;
  onClose: () => void;
  onApply: (filter: DiscoveryFilter) => void;
}) {
  const column = useInterestColumnStyle();
  const [draft, setDraft] = useState(initial);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<DiscoveryRegion['level']>('SIDO');
  const theme = useTheme();
  const startY = useRef(0);
  const filter = draft.minAge === 19 && draft.maxAge === 60
    ? { ...draft, minAge: null, maxAge: null } : draft;
  const count = section === 'region' ? draft.regionCodes.length : countDiscoveryFilters(filter);
  const regions = new Map(options.regions.map((region) => [region.code, region]));
  const selected = new Set(draft.regionCodes);
  const visible = options.regions.filter((region) => query.trim()
    ? region.name.includes(query.trim()) : region.level === level).slice(0, 80);
  const ageEnabled = draft.minAge !== null && draft.maxAge !== null;
  const [invalidAge, setInvalidAge] = useState(false);
  const [range, setRange] = useState({ minAge: initial.minAge ?? 19, maxAge: initial.maxAge ?? 35 });
  function reset() {
    const cleared = {
      all: { ...defaultDiscoveryFilter, regionCodes: draft.regionCodes }, region: { regionCodes: [] }, gender: { gender: defaultDiscoveryFilter.gender },
      age: { minAge: null, maxAge: null }, interests: { interestIds: [] },
    };
    setQuery('');
    setInvalidAge(false);
    setRange({ minAge: 19, maxAge: 35 });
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
    <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.backdrop}>
        <Pressable accessibilityLabel="필터 닫기" accessibilityRole="button" disabled={busy} style={StyleSheet.absoluteFill} onPress={onClose} />
        <ThemedView style={styles.sheet}>
          <View style={styles.handleArea} onStartShouldSetResponder={() => !busy}
            onResponderGrant={event => { startY.current = event.nativeEvent.pageY; }}
            onResponderRelease={event => { if (!busy && event.nativeEvent.pageY - startY.current > 40) onClose(); }}>
            <View style={styles.handle} />
          </View>
          <View style={styles.header}>
            <ThemedText accessibilityRole="header" style={styles.title}>{filterTitles[section]}</ThemedText>
            <Pressable accessibilityRole="button" accessibilityLabel="닫기" disabled={busy} onPress={onClose} style={styles.close}>
              <ThemedText style={styles.cross}>×</ThemedText>
            </Pressable>
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {section === 'region' && <>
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
              {section === 'all' && <Heading icon="gender" title="성별" />}
              <View style={styles.grid}>
                {genders.map((item) => <Choice gender key={item.value} label={item.label} selected={draft.gender === item.value}
                  disabled={busy} onPress={() => setDraft((current) => ({ ...current, gender: item.value }))} />)}
              </View>
            </>}
            {(section === 'all' || section === 'age') && <>
              <View style={styles.ageHeader}>
                <Heading icon="user" title={section === 'age' ? '연령 범위' : '평균 연령'} />
                <Pressable accessibilityRole="switch" accessibilityLabel="평균 연령 필터" accessibilityState={{ checked: ageEnabled }}
                  disabled={busy} hitSlop={6} style={styles.toggle}
                  onPress={() => {
                    setInvalidAge(false);
                    setDraft(current => ({ ...current, ...(ageEnabled ? { minAge: null, maxAge: null } : range) }));
                  }}>
                  <ThemedText type="small" themeColor="textSecondary">{ageEnabled ? '직접 설정' : '전체'}</ThemedText>
                  <View style={[styles.switch, { backgroundColor: ageEnabled ? SignupColors.accent : theme.backgroundSelected }]}>
                    <View style={[styles.knob, { alignSelf: ageEnabled ? 'flex-end' : 'flex-start' }]} />
                  </View>
                </Pressable>
              </View>
              {ageEnabled && <AgeRange onInvalid={setInvalidAge} min={range.minAge} max={range.maxAge} disabled={busy} onChange={(minAge, maxAge) => {
                setRange({ minAge, maxAge });
                setDraft(current => ({ ...current, minAge, maxAge }));
              }} />}
            </>}
            {(section === 'all' || section === 'interests') && <>
              {section === 'all' && <Heading icon="heart" title="관심사" />}
              <View style={styles.grid}>
                {options.interests.map((item) => <Choice key={item.id} column={column} label={item.name}
                  selected={draft.interestIds.includes(item.id)}
                  disabled={busy} onPress={() => setDraft((current) => ({
                    ...current, interestIds: current.interestIds.includes(item.id)
                      ? current.interestIds.filter((id) => id !== item.id) : [...current.interestIds, item.id],
                  }))} />)}
              </View>
            </>}
          </ScrollView>
          {!!error && <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText>}
          <SafeAreaView edges={['bottom']} style={{ borderTopWidth: 1, borderColor: theme.backgroundElement }}>
            <View style={styles.footer}>
              <Pressable accessibilityRole="button" disabled={busy} onPress={reset}
                style={[styles.reset, { borderColor: theme.backgroundSelected }]}>
                <ThemedText themeColor="textSecondary" style={styles.resetText}>초기화</ThemedText>
              </Pressable>
              <SignupPrimaryButton label={busy ? '저장 중…' : count ? '적용하기 (' + count + ')' : '적용하기'}
                busy={busy} disabled={invalidAge} onPress={() => onApply(filter)} style={styles.apply} />
            </View>
          </SafeAreaView>
        </ThemedView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Heading({ icon, title }: { icon: 'gender' | 'user' | 'heart'; title: string }) {
  const theme = useTheme();
  return <View style={styles.heading}>
    <DiscoveryIcon name={icon} size={17} color={theme.textSecondary} />
    <ThemedText style={styles.headingText}>{title}</ThemedText>
  </View>;
}

function Choice({ column, gender, label, selected, disabled, onPress }: {
  column?: ReturnType<typeof useInterestColumnStyle>;
  gender?: boolean; label: string; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  const theme = useTheme();
  const compact = column && label.length >= 4;
  const neutral = theme.background === '#ffffff' ? '#F5F6F8' : theme.backgroundElement;
  return <Pressable accessibilityLabel={label} accessibilityRole={gender ? "radio" : "checkbox"} accessibilityState={{ checked: selected, disabled }}
    disabled={disabled} onPress={onPress}
    style={[styles.chip, gender && styles.gender, column && styles.interest, column, { borderColor: selected ? SignupColors.accent : 'transparent',
      backgroundColor: selected ? '#FFF1ED' : neutral }]}>
    {column && <ThemedText style={styles.emoji}>{interestIcons.get(label) ?? '✨'}</ThemedText>}
    <ThemedText type="small" style={[styles.label, compact && styles.compact, selected && styles.selected]}>
      {label}
    </ThemedText>
  </Pressable>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000069' },
  sheet: { maxHeight: '90%', borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden' },
  handleArea: { alignItems: 'center', paddingTop: 11, paddingBottom: 4 },
  handle: { width: 38, height: 5, borderRadius: 3, backgroundColor: '#C6CAD3' },
  header: { paddingLeft: 20, paddingRight: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 22, lineHeight: 32, fontWeight: '700', letterSpacing: -0.7 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  cross: { fontSize: 29, lineHeight: 34, fontWeight: '400' },
  content: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 24, gap: 10 },
  ageHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggle: { marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  switch: { width: 40, padding: 3, borderRadius: 14 },
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff' },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
  headingText: { fontWeight: '600', fontSize: 16, letterSpacing: -0.45 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: '2%', rowGap: 9 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 8 },
  regionChips: { flexDirection: 'row', gap: Spacing.two },
  chip: { borderRadius: 22, borderWidth: 1, minHeight: 36, paddingHorizontal: 10, justifyContent: 'center', alignItems: 'center' },
  gender: { flexGrow: 1, flexBasis: '21%', minHeight: 42, paddingHorizontal: 4, borderRadius: 14 },
  interest: { minHeight: 44, flexDirection: 'row', gap: 3, paddingHorizontal: 1, borderRadius: 14 },
  emoji: { fontSize: 17, lineHeight: 23 },
  label: { flexShrink: 1, fontSize: 14, fontWeight: '500', letterSpacing: -0.45, textAlign: 'center' },
  compact: { fontSize: 12 },
  selected: { color: SignupColors.accentText, fontWeight: '600' },
  input: { padding: Spacing.three, borderRadius: 10, minHeight: 44 },
  footer: { gap: 10, flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 14 },
  reset: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 16 },
  resetText: { fontWeight: '700' },
  apply: { flex: 1, borderRadius: 16 },
  error: { color: SignupColors.accentText, paddingHorizontal: 20, paddingBottom: 10 },
});
