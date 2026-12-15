export function getApiEndpoint(baseUrl: string | undefined, path: string): string | null {
  if (!baseUrl) return null;

  try {
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      return null;
    }
    return `${url.href.replace(/\/+$/, '')}/api/v1/${path}`;
  } catch {
    return null;
  }
}

export function getAuthEndpoint(baseUrl: string | undefined, path: string): string | null {
  return getApiEndpoint(baseUrl, `auth/${path}`);
}
