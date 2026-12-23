const prefix = 'domeetmobile://invite/';

export function invitationLink(token: string) {
  return prefix + token;
}

export function parseInvitationLink(url: string) {
  if (!url.startsWith(prefix)) return null;
  const token = url.slice(prefix.length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

// Keep one pending invitation in memory across sign-in, outside navigation state.
let pending: { token: string; revision: number } | null = null;
let revision = 0;
const listeners = new Set<() => void>();

export function subscribeInvitation(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getPendingInvitation() {
  return pending;
}

export function setPendingInvitation(token: string | null) {
  pending = token === null ? null : { token, revision: ++revision };
  listeners.forEach((listener) => listener());
}
