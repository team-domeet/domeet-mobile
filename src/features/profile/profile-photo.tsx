import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export function myProfilePhotoEndpoint() {
  return getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'users/me/profile/photo');
}

export function publicProfilePhotoEndpoint(groupId: number, photoKey: string) {
  return getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL,
    `groups/${groupId}/member-profile-photos?key=${encodeURIComponent(photoKey)}`);
}

export function ProfilePhoto({ uri, token, label, size = 96 }: {
  uri: string | null;
  token: string;
  label: string;
  size?: number;
}) {
  const [attempt, setAttempt] = useState(0);
  return <PhotoContent key={`${uri}-${attempt}`} uri={uri} token={token} label={label} size={size}
    retry={() => setAttempt((value) => value + 1)} />;
}

function PhotoContent({ uri, token, label, size, retry }: {
  uri: string | null;
  token: string;
  label: string;
  size: number;
  retry: () => void;
}) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const dimensions = { width: size, height: size, borderRadius: size / 2 };
  if (!uri || status === 'failed') return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} 다시 불러오기`} onPress={retry}
      style={[styles.placeholder, dimensions]}>
      <ThemedText type="small">재시도</ThemedText>
    </Pressable>
  );
  return (
    <View style={dimensions}>
      {status === 'loading' && <ActivityIndicator style={StyleSheet.absoluteFill} accessibilityLabel={`${label} 불러오는 중`} />}
      <Image accessibilityLabel={label} source={{ uri, headers: { Authorization: `Bearer ${token}` } }}
        cachePolicy="none" contentFit="cover" style={dimensions}
        onLoad={() => setStatus('ready')} onError={() => setStatus('failed')} />
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { alignItems: 'center', justifyContent: 'center', borderColor: '#A0A0A0', borderWidth: 1 },
});
