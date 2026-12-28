import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type BlockedUser = { userId: number; nickname: string | null; blockedAt: string };

export class BlockRequestError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super('Block request failed');
  }
}

async function request(token: string, path: string, method?: 'POST' | 'DELETE', body?: unknown, signal?: AbortSignal) {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new Error('Missing block endpoint');
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort);
  const timeout = setTimeout(abort, 12_000);
  try {
    const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) {
      const error: { code?: unknown } | null = await response.json().catch(() => null);
      throw new BlockRequestError(response.status, typeof error?.code === 'string' ? error.code : undefined);
    }
    return response.status === 204 ? undefined : await response.json();
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export async function blockUser(token: string, targetUserId: number) {
  await request(token, 'users/me/blocks', 'POST', { targetUserId });
}

export async function unblockUser(token: string, targetUserId: number) {
  await request(token, `users/me/blocks/${targetUserId}`, 'DELETE');
}

export async function listBlockedUsers(token: string, signal?: AbortSignal): Promise<BlockedUser[]> {
  const body: { users: BlockedUser[] } = await request(token, 'users/me/blocks', undefined, undefined, signal);
  return body.users;
}

export function blockErrorMessage(error: unknown) {
  if (error instanceof BlockRequestError) {
    if (error.code === 'USER_BLOCK_SELF_NOT_ALLOWED') return '내 메시지는 차단할 수 없어요.';
    if (error.code === 'USER_BLOCK_TARGET_NOT_FOUND') return '차단할 사용자를 찾을 수 없어요.';
  }
  return '처리하지 못했어요. 다시 시도해 주세요.';
}
