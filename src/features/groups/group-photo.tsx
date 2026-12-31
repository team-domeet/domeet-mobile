import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SignupColors } from '@/constants/theme';
import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export function GroupPhoto({ groupId, photoKey, name, token, style }: {
  groupId: number; photoKey: string | null; name: string; token: string; style?: StyleProp<ViewStyle>;
}) {
  const uri = photoKey ? getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'groups/' + groupId + '/photo') : null;
  return <PhotoContent key={groupId + ':' + (photoKey ?? '')} uri={uri} name={name} token={token} style={style} />;
}

function PhotoContent({ uri, name, token, style }: {
  uri: string | null; name: string; token: string; style?: StyleProp<ViewStyle>;
}) {
  const [attempt, setAttempt] = useState(0);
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
            accessibilityLabel={name + ' 그룹 사진'} contentFit="cover" style={StyleSheet.absoluteFill}
            onLoad={() => setStatus('ready')} onError={() => setStatus('failed')} />
        </>
      )}
  </ThemedView>;
}

const styles = StyleSheet.create({
  cover: { aspectRatio: 1.4, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  empty: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF1ED' },
  emptyIcon: { width: '30%', maxWidth: 64, aspectRatio: 1 },
  retry: { alignSelf: 'stretch', flex: 1, alignItems: 'center', justifyContent: 'center' },
});
