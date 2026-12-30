import { IdentityVerification } from '@portone/react-native-sdk';
import { Modal, Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { IdentityVerificationWindowProps } from './identity-verification-window';

export const supportsIdentityVerification = true;

function isCancellation(code: unknown) {
  return typeof code === 'string' && /cancel|closed/i.test(code);
}

// 개발 빌드에서만 실패 원인을 남긴다. 본인확인 ID나 결과 원본은 기록하지 않는다.
function logFailure(source: string, code: unknown, message?: unknown) {
  if (__DEV__) console.warn(`[identity-verification] ${source}`, { code, message });
}

export function IdentityVerificationWindow({ attempt, onClose, onFailure, onComplete }: IdentityVerificationWindowProps) {
  return (
    <Modal onRequestClose={onClose} animationType="slide">
      <SafeAreaView style={styles.screen}>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.close}>
          <Text style={styles.closeLabel}>인증창 닫기</Text>
        </Pressable>
        <IdentityVerification
          request={{
            storeId: attempt.storeId,
            channelKey: attempt.channelKey,
            identityVerificationId: attempt.identityVerificationId,
            bypass: { inicisUnified: { flgFixedUser: 'N' } },
          }}
          onComplete={(response) => {
            if (isCancellation(response.code)) onClose();
            else if (response.code || response.identityVerificationId !== attempt.identityVerificationId) {
              logFailure('complete', response.code ?? 'ID_MISMATCH', response.message);
              onFailure();
            } else onComplete();
          }}
          onError={(error) => {
            if (isCancellation(error.code)) onClose();
            else {
              logFailure('error', error.code, error.message);
              onFailure();
            }
          }}
          onHttpError={(event) => {
            logFailure('http', event.nativeEvent.statusCode);
            onFailure();
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  close: { alignSelf: 'flex-end', minHeight: 48, paddingHorizontal: 20, justifyContent: 'center' },
  closeLabel: { color: '#304E74', fontWeight: '700' },
});
