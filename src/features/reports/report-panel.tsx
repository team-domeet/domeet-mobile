import { useRef, useState } from 'react';
import { Button, Modal, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { ReportReason, ReportStatus } from './report-api';

const reasons: Record<ReportReason, string> = {
  ABUSE: '욕설·괴롭힘',
  SEXUAL_CONTENT: '성적 콘텐츠',
  SPAM: '스팸·광고',
  IMPERSONATION: '사칭',
  OTHER: '기타',
};
const statusLabels: Record<ReportStatus['status'], string> = {
  RECEIVED: '접수 완료',
  REVIEWING: '검토 중',
  COMPLETED: '처리 완료',
};

type Props = {
  title: string;
  unavailableMessage: string;
  submit: (reason: ReportReason, description: string) => Promise<ReportStatus>;
  refresh: (reportId: number) => Promise<ReportStatus>;
  onClose: () => void;
  onAccessFailure: (error: unknown) => void;
};

export function ReportPanel({ title, unavailableMessage, submit, refresh, onClose, onAccessFailure }: Props) {
  const theme = useTheme();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [description, setDescription] = useState('');
  const [receipt, setReceipt] = useState<ReportStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const request = useRef(false);

  async function submitOrRefresh() {
    if (request.current || (!receipt && !reason)) return;
    request.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      if (receipt) setReceipt(await refresh(receipt.reportId));
      else if (reason) setReceipt(await submit(reason, description));
    } catch (error) {
      onAccessFailure(error);
      if (error instanceof Error && 'status' in error && error.status === 404) {
        setUnavailable(true);
        setFeedback(receipt ? '이 신고 상태를 더 이상 조회할 수 없어요.' : unavailableMessage);
      } else if (error instanceof Error && 'code' in error && error.code === 'REPORT_ALREADY_RECEIVED') {
        setFeedback('같은 사유로 이미 접수한 신고가 있어요.');
      } else if (error instanceof Error && 'status' in error && error.status === 503) {
        setFeedback('지금은 신고를 처리할 수 없어요. 잠시 후 다시 시도해 주세요.');
      } else {
        setFeedback(receipt ? '신고 상태를 확인하지 못했어요.' : '신고를 접수하지 못했어요. 다시 시도해 주세요.');
      }
    } finally {
      request.current = false;
      setBusy(false);
    }
  }

  function close() {
    if (!request.current) onClose();
  }

  return (
    <Modal onRequestClose={close} animationType="slide">
      <ThemedView style={styles.screen}>
        <SafeAreaView style={styles.screen}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Button title="닫기" disabled={busy} onPress={close} />
            <ThemedText type="subtitle">{title}</ThemedText>
            {receipt ? (
              <>
                <ThemedText accessibilityLiveRegion="polite">{statusLabels[receipt.status]}</ThemedText>
                <Button title="신고 상태 확인" disabled={busy || unavailable} onPress={() => void submitOrRefresh()} />
              </>
            ) : (
              <>
                {Object.entries(reasons).map(([value, label]) => (
                  <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: reason === value }}
                    disabled={busy || unavailable} onPress={() => setReason(value as ReportReason)}>
                    <ThemedView type={reason === value ? 'backgroundSelected' : 'backgroundElement'} style={styles.option}>
                      <ThemedText>{label}</ThemedText>
                    </ThemedView>
                  </Pressable>
                ))}
                <TextInput accessibilityLabel="상세 설명 (선택)" placeholder="상세 설명 (선택)" maxLength={1000}
                  multiline editable={!busy && !unavailable} value={description} onChangeText={setDescription}
                  placeholderTextColor={theme.textSecondary}
                  style={[styles.option, { color: theme.text, backgroundColor: theme.backgroundElement }]} />
                <Button title={busy ? '접수 중…' : '신고 접수'} disabled={!reason || busy || unavailable}
                  onPress={() => void submitOrRefresh()} />
              </>
            )}
            {feedback && <ThemedText accessibilityRole="alert">{feedback}</ThemedText>}
          </ScrollView>
        </SafeAreaView>
      </ThemedView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  option: { padding: Spacing.three, borderRadius: Spacing.two },
});
