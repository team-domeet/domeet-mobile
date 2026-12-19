import { File, Paths } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';

import { getApiEndpoint } from '@/features/auth/auth-endpoint';
import type { IdentityAttempt } from '@/features/auth/signup-identity-api';

type Suspension = { id: number; type: 'SUSPEND_7D' | 'SUSPEND_30D' | 'PERMANENT'; reason: string; endsAt: string | null };
export type Restriction =
  | { kind: 'formal'; sanction: Suspension }
  | { kind: 'temporary'; startsAt: string; endsAt: string }
  | { kind: 'none' };
export type Appeal = {
  id: number;
  status: 'RECEIVED' | 'REVIEWING' | 'DELAYED' | 'COMPLETED';
  dueAt: string;
  result: 'UPHELD' | 'REDUCED' | 'RELEASED' | null;
  decisionReason: string | null;
};
export type Notice = { id: number; sanctionId: number | null; title: string; body: string; type: string; readAt: string | null };
export type NoticesPage = { notifications: Notice[]; nextBeforeId: number | null };

export class SanctionsApiError extends Error {
  constructor(public readonly status: number, public readonly code?: string) {
    super('Sanctions request failed');
  }
}

async function request<T>(token: string, path: string, options?: RequestInit): Promise<T | null> {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new SanctionsApiError(0);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (options?.signal?.aborted) cancel();
  else options?.signal?.addEventListener('abort', cancel);
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, ...options?.headers },
      signal: controller.signal,
      redirect: 'error',
    });
    if (response.status === 204) return null;
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new SanctionsApiError(response.status, body?.code);
    }
    return await response.json() as T;
  } finally {
    clearTimeout(timeout);
    options?.signal?.removeEventListener('abort', cancel);
  }
}

function appealPath(id: number) {
  return `users/me/sanctions/${id}/appeals`;
}

export async function readRestriction(token: string, signal?: AbortSignal): Promise<Restriction> {
  const formal = await request<Suspension>(token, 'users/me/suspension', { signal });
  if (formal) return { kind: 'formal', sanction: formal };
  const temporary = await request<{ restricted: boolean; startsAt: string; endsAt: string }>(
    token, 'users/me/temporary-restriction', { signal },
  );
  if (!temporary) throw new SanctionsApiError(0);
  return temporary.restricted ? { kind: 'temporary', startsAt: temporary.startsAt, endsAt: temporary.endsAt } : { kind: 'none' };
}

export async function readAppeal(token: string, id: number) {
  try {
    return await request<Appeal>(token, appealPath(id));
  } catch (error) {
    if (error instanceof SanctionsApiError && error.status === 404) return null;
    throw error;
  }
}

export async function startAppealIdentity(token: string, id: number): Promise<IdentityAttempt> {
  const data = await request<{ verificationId: string; storeId: string; channelKey: string; expiresAt: string }>(
    token, `users/me/sanctions/${id}/appeal-identity-verifications`, { method: 'POST' },
  );
  if (!data?.verificationId || !data.storeId || !data.channelKey) throw new SanctionsApiError(0);
  const expiresAt = Date.parse(data.expiresAt);
  if (!Number.isFinite(expiresAt)) throw new SanctionsApiError(0);
  return { identityVerificationId: data.verificationId, storeId: data.storeId, channelKey: data.channelKey, expiresAt };
}

export async function submitAppeal(token: string, id: number, verificationId: string, reason: string, photo: ImagePickerAsset | null) {
  const json = JSON.stringify({ verificationId, reason });
  if (!photo) {
    await request(token, appealPath(id), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json,
    });
    return;
  }
  const form = new FormData();
  if (photo.file) {
    form.append('request', new Blob([json], { type: 'application/json' }), 'request.json');
    form.append('photo', photo.file);
    await request(token, appealPath(id), { method: 'POST', body: form });
    return;
  }

  const requestFile = new File(Paths.cache, `appeal-${id}-${Date.now()}.json`);
  try {
    requestFile.create();
    requestFile.write(json);
    form.append('request', { uri: requestFile.uri, name: 'request.json', type: 'application/json' } as unknown as Blob);
    form.append('photo', { uri: photo.uri, name: photo.fileName ?? 'evidence.jpg', type: photo.mimeType ?? 'image/jpeg' } as unknown as Blob);
    await request(token, appealPath(id), { method: 'POST', body: form });
  } finally {
    if (requestFile.exists) requestFile.delete();
  }
}

export async function readNotices(token: string, beforeId?: number) {
  const page = await request<NoticesPage>(token, beforeId ? `notifications?beforeId=${beforeId}` : 'notifications');
  if (!page) throw new SanctionsApiError(0);
  return page;
}

export async function markNoticeRead(token: string, id: number) {
  await request(token, `notifications/${id}/read`, { method: 'PUT' });
}

export function appealError(error: unknown) {
  if (error instanceof SanctionsApiError) {
    if (error.status === 401) return '로그인 상태를 다시 확인해 주세요.';
    if (error.code === 'SANCTION_APPEAL_IDENTITY_MISMATCH') return '가입할 때 확인한 본인 정보와 일치하지 않아요.';
    if (error.code === 'SANCTION_APPEAL_NOT_ELIGIBLE') return '접수 기한이 지났거나 이 제재에는 이의제기할 수 없어요.';
    if (error.code === 'IDENTITY_VERIFICATION_ATTEMPT_NOT_FOUND') return '본인확인 시간이 지났어요. 다시 인증해 주세요.';
    if (error.code === 'IDENTITY_VERIFICATION_NOT_COMPLETED') return '본인확인을 완료한 뒤 다시 제출해 주세요.';
    if (error.status === 400 || error.status === 413) return '입력 내용과 사진 형식·크기를 확인해 주세요.';
  }
  return '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
}
