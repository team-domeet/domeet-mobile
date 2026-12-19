import { ReportPanel } from '@/features/reports/report-panel';

import { getChatReportStatus, reportChatMessage } from './chat-api';

type Props = {
  token: string;
  roomId: number;
  messageId: number;
  onClose: () => void;
  onAccessFailure: (error: unknown) => void;
};

export function ChatReportPanel({ token, roomId, messageId, onClose, onAccessFailure }: Props) {
  return (
    <ReportPanel
      title="메시지 신고"
      unavailableMessage="이 메시지를 신고할 수 없어요."
      submit={(reason, description) => reportChatMessage(token, roomId, messageId, reason, description)}
      refresh={(reportId) => getChatReportStatus(token, reportId)}
      onClose={onClose}
      onAccessFailure={onAccessFailure}
    />
  );
}
