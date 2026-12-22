import * as Location from 'expo-location';
import { useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors } from '@/constants/theme';

import type { ProfileOptions } from './signup-options';
import { matchSignupRegion } from './signup-region-match';

type Props = {
  regions: ProfileOptions['regions'];
  selected: string;
  allowLocation: boolean;
  onSelect: (code: string) => void;
  onClose: () => void;
};

export function SignupRegionSheet({ regions, selected, allowLocation, onSelect, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [suggestion, setSuggestion] = useState<Props['regions'][number]>();
  const [message, setMessage] = useState('');
  const [locating, setLocating] = useState(false);
  const searching = useRef(false);
  const keyword = query.trim();
  const results = keyword ? regions.filter(({ label }) => label.includes(keyword)) : regions;

  async function recommendRegion() {
    if (searching.current) return;
    searching.current = true;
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
      const addresses = await Location.reverseGeocodeAsync(location.coords);
      const match = matchSignupRegion(regions, addresses);
      if (match) setSuggestion(match);
      else setMessage('현재 위치에 맞는 동네가 없어요. 직접 검색해 주세요.');
    } catch {
      setMessage('위치를 확인하지 못했어요. 동네를 검색해 주세요.');
    } finally {
      searching.current = false;
      setLocating(false);
    }
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>동네 선택</Text>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.close}>
              <Text style={styles.text}>닫기</Text>
            </Pressable>
          </View>
          <TextInput accessibilityLabel="동네 검색" placeholder="동네 이름 검색" placeholderTextColor={SignupColors.secondaryText}
            style={styles.input} value={query} onChangeText={setQuery} returnKeyType="search" />
          {allowLocation && Platform.OS !== 'web' && (
            <Pressable accessibilityRole="button" disabled={locating} onPress={recommendRegion} style={styles.row}>
              <Text style={styles.accent}>{locating ? '위치 확인 중…' : '현재 위치로 찾기'}</Text>
            </Pressable>
          )}
          {!!message && <Text accessibilityRole="alert" style={styles.help}>{message}</Text>}
          {suggestion && (
            <Pressable accessibilityRole="button" onPress={() => onSelect(suggestion.value)} style={styles.row}>
              <Text style={styles.accent}>{suggestion.label} 선택하기</Text>
            </Pressable>
          )}
          <FlatList
            key={keyword}
            data={results}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(item) => item.value}
            ListEmptyComponent={<Text style={styles.help}>검색 결과가 없어요. 다른 동네 이름을 입력해 주세요.</Text>}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" accessibilityState={{ selected: item.value === selected }}
                onPress={() => onSelect(item.value)} style={styles.row}>
                <Text style={item.value === selected ? styles.accent : styles.text}>{item.label}</Text>
              </Pressable>
            )}
          />
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.36)' },
  sheet: { width: '100%', maxWidth: 480, alignSelf: 'center', height: '82%', backgroundColor: SignupColors.background,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { color: SignupColors.text, fontSize: 21, fontWeight: '700' },
  close: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  input: { backgroundColor: SignupColors.fieldBackground, borderRadius: 12, minHeight: 48, paddingHorizontal: 14, color: SignupColors.text, fontSize: 16 },
  row: { minHeight: 52, justifyContent: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E4E8EE' },
  text: { color: SignupColors.text, fontSize: 16 },
  accent: { color: SignupColors.accentText, fontWeight: '600', fontSize: 16 },
  help: { color: SignupColors.secondaryText, fontSize: 14, lineHeight: 21, paddingVertical: 12 },
});
