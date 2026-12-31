import { getAuthEndpoint } from './auth-endpoint';
import { parseMemberTokens } from './member-token-api';

export type ProfileDraft = {
  photoId: string;
  nickname: string;
  gender: 'MALE' | 'FEMALE';
  regionCode: string;
  bio: string | null;
};

export class SignupRequestError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super('Signup request failed');
  }
}

async function request(token: string, path: string, method: 'PUT' | 'POST',
  payload: FormData | ProfileDraft | { interestIds: number[]; issueSession: true } | { longitude: number; latitude: number },
  signal: AbortSignal, expectedStatus: number) {
  const endpoint = getAuthEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, `signup/${path}`);
  if (!endpoint) throw new SignupRequestError(0);
  const multipart = payload instanceof FormData;
  const response = await fetch(endpoint, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(multipart ? {} : { 'Content-Type': 'application/json' }),
    },
    body: multipart ? payload : JSON.stringify(payload),
    redirect: 'error',
    signal,
  });
  const body: unknown = await response.json().catch(() => null);
  if (response.status !== expectedStatus || !body || typeof body !== 'object') {
    const code = body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' ? body.code : undefined;
    throw new SignupRequestError(response.status, code);
  }
  return body;
}

export async function uploadSignupPhoto(token: string, photo: FormData, signal: AbortSignal) {
  const body = await request(token, 'profile-photos', 'POST', photo, signal, 201);
  if (!('photoId' in body) || typeof body.photoId !== 'string' ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(body.photoId)) throw new SignupRequestError(201);
  return body.photoId;
}

export async function saveSignupProfile(token: string, draft: ProfileDraft, signal: AbortSignal): Promise<'INTERESTS'> {
  const body = await request(token, 'profile', 'PUT', draft, signal, 200);
  if (!('nextStep' in body) || body.nextStep !== 'INTERESTS') throw new SignupRequestError(200);
  return body.nextStep;
}

export async function completeSignup(token: string, interestIds: number[], signal: AbortSignal) {
  const startedAt = Date.now();
  const body = await request(token, 'completions', 'POST', { interestIds, issueSession: true }, signal, 200);
  if (!('result' in body) || body.result !== 'SIGNUP_COMPLETED') throw new SignupRequestError(200);
  // A replay confirms completion without issuing another member session.
  return parseMemberTokens(body, startedAt);
}

// Returns null when the point is outside every administrative dong.
export async function resolveSignupRegion(token: string, longitude: number, latitude: number, signal: AbortSignal) {
  try {
    const body = await request(token, 'region-resolutions', 'POST', { longitude, latitude }, signal, 200);
    if (!('code' in body) || typeof body.code !== 'string') throw new SignupRequestError(200);
    return body.code;
  } catch (error) {
    if (error instanceof SignupRequestError && error.status === 404) return null;
    throw error;
  }
}
