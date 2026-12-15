import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Button, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

import { chatPhotoEndpoint } from './chat-api';

type Props = { token: string; roomId: number; messageId: number; count: number };

export function ChatMessagePhotos({ token, roomId, messageId, count }: Props) {
  const [visible, setVisible] = useState(false);

  return (
    <ThemedView type="backgroundElement" style={styles.photos}>
      <Button title={visible ? '사진 닫기' : `사진 ${count}장 보기`} onPress={() => setVisible(!visible)} />
      {visible && Array.from({ length: count }, (_, index) => {
        const position = index + 1;
        const uri = chatPhotoEndpoint(roomId, messageId, position);
        return uri ? <ChatPhoto key={position} token={token} uri={uri} position={position} /> : null;
      })}
    </ThemedView>
  );
}

function ChatPhoto({ token, uri, position }: { token: string; uri: string; position: number }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  return (
    <ThemedView type="backgroundElement" style={styles.photos}>
      {status === 'loading' && <ActivityIndicator />}
      {status === 'failed' ? <ThemedText type="small">사진을 불러올 수 없어요.</ThemedText> : (
        <Image
          accessibilityLabel={`채팅 사진 ${position}`}
          source={{ uri, headers: { Authorization: `Bearer ${token}` } }}
          cachePolicy="none"
          contentFit="contain"
          style={styles.photo}
          onLoad={() => setStatus('ready')}
          onError={() => setStatus('failed')}
        />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  photos: { gap: Spacing.two },
  photo: { width: 220, maxWidth: '100%', height: 160 },
});
