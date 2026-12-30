import { Image, type ImageSource } from 'expo-image';
import { Link } from 'expo-router';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignupColors } from '@/constants/theme';

export type RecoveryOption = { id: string; label: string; url: `https://${string}`; logo: ImageSource };

type Props = {
  options: readonly RecoveryOption[];
  supportUrl: `https://${string}` | null;
  onClose: () => void;
};

export function AccountRecoverySheet({ options, supportUrl, onClose }: Props) {
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable accessibilityLabel="계정 복구 안내 닫기" style={StyleSheet.absoluteFill} onPress={onClose} />
        <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>소셜 계정 복구</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="닫기" style={styles.close} onPress={onClose}>
                <View style={styles.cross}><View style={styles.crossBar} /></View>
              </Pressable>
            </View>
            <Text style={styles.description}>두밋에 연결한 소셜 계정의 복구 절차를 확인하세요.</Text>
            <View style={styles.options}>
              {options.map(({ id, label, url, logo }) => (
                <Pressable key={id} accessibilityRole="link" onPress={() => void Linking.openURL(url)}
                  style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
                  <View style={[styles.logoBox, id === 'apple' && styles.appleBox, id === 'kakao' && styles.kakaoBox]}>
                    <Image accessible={false} source={logo} contentFit={id === 'apple' ? 'cover' : 'contain'}
                      style={id === 'apple' ? styles.appleLogo : styles.logo} />
                  </View>
                  <Text style={styles.optionLabel}>{label}</Text>
                  <Text accessible={false} style={styles.chevron}>›</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.hint}>다른 소셜 계정도 연결했다면 그 계정으로 로그인할 수 있어요.</Text>
            {supportUrl && (
              <Link href={supportUrl} style={styles.support}>어떤 계정으로 가입했는지 모르겠다면 문의하기</Link>
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.36)' },
  sheet: { backgroundColor: SignupColors.background, maxHeight: '90%', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  content: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 20, gap: 16, width: '100%', maxWidth: 480, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 22, lineHeight: 31, letterSpacing: -0.7, fontWeight: '700', color: SignupColors.text, flexShrink: 1 },
  close: { width: 44, height: 44, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  cross: { width: 20, height: 2, borderRadius: 1, backgroundColor: SignupColors.secondaryText, transform: [{ rotate: '45deg' }] },
  crossBar: { width: 20, height: 2, borderRadius: 1, backgroundColor: SignupColors.secondaryText, transform: [{ rotate: '90deg' }] },
  description: { fontSize: 15, lineHeight: 22, color: SignupColors.secondaryText },
  options: { gap: 8 },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16,
    borderWidth: 1, borderColor: '#E8EBF0', borderRadius: 14 },
  pressed: { backgroundColor: SignupColors.fieldBackground },
  logoBox: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 16, height: 16 },
  appleBox: { backgroundColor: '#000000', borderRadius: 6, overflow: 'hidden' },
  kakaoBox: { backgroundColor: '#FEE500', borderRadius: 6 },
  appleLogo: { width: 24, height: 24 },
  optionLabel: { flex: 1, fontSize: 16, fontWeight: '600', color: SignupColors.text },
  chevron: { fontSize: 24, lineHeight: 26, color: SignupColors.secondaryText },
  hint: { fontSize: 14, lineHeight: 21, color: SignupColors.secondaryText },
  support: { minHeight: 44, paddingVertical: 10, fontSize: 14, fontWeight: '700', color: '#134C98' },
});
