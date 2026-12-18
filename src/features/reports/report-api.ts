import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type ReportReason = 'ABUSE' | 'SEXUAL_CONTENT' | 'SPAM' | 'IMPERSONATION' | 'OTHER';
export type ReportStatus = { reportId: number; status: 'RECEIVED' | 'REVIEWING' | 'COMPLETED' };

export class ReportRequestError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super('Report request failed');
  }
}

async function request(token: string, path: string, body?: { reason: ReportReason; description: string | null }): Promise<ReportStatus> {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new Error('Missing report endpoint');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new ReportRequestError(response.status, error?.code);
    }
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export function reportGroup(token: string, groupId: number, reason: ReportReason, description: string) {
  return request(token, `groups/${groupId}/reports`, { reason, description: description.trim() || null });
}

export function getOwnReportStatus(token: string, reportId: number) {
  return request(token, `users/me/reports/${reportId}`);
}
