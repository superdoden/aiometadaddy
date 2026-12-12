/**
 * Jellyfin admin (fork): while the dashboard edits a configuration with the
 * configuration page's own sections, their requests (which would carry that
 * configuration's password or session) carry the admin key instead. The
 * server's holdsConfig accepts it for any configuration.
 *
 * Signed in through the identity provider, the session cookie already does
 * this and no key is set. Only same-origin /api/ requests are touched.
 */
let installed: { key: string; original: typeof window.fetch } | null = null;

function isOwnApi(input: RequestInfo | URL): boolean {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, window.location.origin);
    return url.origin === window.location.origin && url.pathname.startsWith('/api/');
  } catch {
    return false;
  }
}

/** Adds the admin key to the page's own API requests until the returned function is called. */
export function signRequestsAsAdmin(key: string | null): () => void {
  if (!key || installed) return () => undefined;
  const original = window.fetch;
  installed = { key, original };
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (!installed || !isOwnApi(input)) return original(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has('x-admin-key')) headers.set('x-admin-key', installed.key);
    return original(input, { ...init, headers });
  };
  return () => {
    if (installed?.original === original) {
      window.fetch = original;
      installed = null;
    }
  };
}
