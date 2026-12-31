import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors } from '@/constants/theme';
import { getApiEndpoint } from '@/features/auth/auth-endpoint';

/** 사람 얼굴이 주로 위쪽에 있어 가운데보다 조금 위를 기준으로 자른다. */
export const groupPhotoPosition = { top: '30%' } as const;

/** expandable이면 사진을 눌러 잘리지 않은 원본 전체를 볼 수 있다. */
export function GroupPhoto({ groupId, photoKey, name, token, style, expandable }: {
  groupId: number; photoKey: string | null; name: string; token: string; style?: StyleProp<ViewStyle>; expandable?: boolean;
}) {
  const uri = photoKey ? getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'groups/' + groupId + '/photo') : null;
  return <PhotoContent key={groupId + ':' + (photoKey ?? '')} uri={uri} name={name} token={token} style={style} expandable={expandable} />;
}

function PhotoContent({ uri, name, token, style, expandable }: {
  uri: string | null; name: string; token: string; style?: StyleProp<ViewStyle>; expandable?: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const [viewing, setViewing] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  return <ThemedView type="backgroundSelected" style={[styles.cover, style]}>
    {!uri ? <View accessibilityLabel="그룹 사진 없음" style={styles.empty}>
        <Image accessible={false} source={require('@/assets/images/discovery/people.svg')} tintColor={SignupColors.accent}
          contentFit="contain" style={styles.emptyIcon} />
      </View>
      : status === 'failed' ? (
        <Pressable accessibilityRole="button" accessibilityLabel={name + ' 그룹 사진 다시 불러오기'} style={styles.retry}
          onPress={() => { setAttempt((value) => value + 1); setStatus('loading'); }}>
          <ThemedText type="small">사진 다시 시도</ThemedText>
        </Pressable>
      ) : (
        <>
          {status === 'loading' && <ActivityIndicator accessibilityLabel="그룹 사진 불러오는 중" />}
          <Image key={attempt} source={{ uri, headers: { Authorization: 'Bearer ' + token } }} cachePolicy="none"
            accessibilityLabel={name + ' 그룹 사진'} contentFit="cover" contentPosition={groupPhotoPosition} style={StyleSheet.absoluteFill}
            onLoad={() => setStatus('ready')} onError={() => setStatus('failed')} />
          {expandable && status === 'ready' && <Pressable accessibilityRole="imagebutton" accessibilityLabel={name + ' 그룹 사진 크게 보기'}
            style={StyleSheet.absoluteFill} onPress={() => setViewing(true)} />}
          {viewing && <Modal animationType="fade" onRequestClose={() => setViewing(false)} statusBarTranslucent>
            <SafeAreaView style={styles.viewer}>
              <Image source={{ uri, headers: { Authorization: 'Bearer ' + token } }} cachePolicy="none"
                accessibilityLabel={name + ' 그룹 사진 원본'} contentFit="contain" style={StyleSheet.absoluteFill} />
              <Pressable accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8} style={styles.close} onPress={() => setViewing(false)}>
                <Text style={styles.closeText}>✕</Text>
              </Pressable>
            </SafeAreaView>
          </Modal>}
        </>
      )}
  </ThemedView>;
}

const styles = StyleSheet.create({
  cover: { aspectRatio: 1.4, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  empty: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF1ED' },
  emptyIcon: { width: '30%', maxWidth: 64, aspectRatio: 1 },
  viewer: { flex: 1, backgroundColor: '#000' },
  close: { alignSelf: 'flex-end', margin: 16, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff3' },
  closeText: { color: '#fff', fontSize: 18, fontWeight: '600' },
  retry: { alignSelf: 'stretch', flex: 1, alignItems: 'center', justifyContent: 'center' },
});
