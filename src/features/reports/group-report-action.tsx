import { useState } from 'react';
import { Button } from 'react-native';

import { getOwnReportStatus, reportGroup, ReportRequestError } from './report-api';
import { ReportPanel } from './report-panel';

export function GroupReportAction({ token, groupId, refreshSession }: {
  token: string;
  groupId: number;
  refreshSession: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button title="그룹 신고" onPress={() => setOpen(true)} />
      {open && (
        <ReportPanel
          title="그룹 신고"
          unavailableMessage="이 그룹을 신고할 수 없어요."
          submit={(reason, description) => reportGroup(token, groupId, reason, description)}
          refresh={(reportId) => getOwnReportStatus(token, reportId)}
          onClose={() => setOpen(false)}
          onAccessFailure={(error) => {
            if (error instanceof ReportRequestError && error.status === 401) void refreshSession();
          }}
        />
      )}
    </>
  );
}
