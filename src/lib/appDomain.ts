export const APP_MAIN_DOMAIN = 'https://app.platinumfinancelimited.com';

export function appUrl(path = ''): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${APP_MAIN_DOMAIN}${path ? normalizedPath : ''}`;
}

export function normalizeToMainAppDomain(url: string): string {
  const input = String(url || '').trim();
  if (!input) return input;

  try {
    const parsed = new URL(input);
    return `${APP_MAIN_DOMAIN}${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    if (input.startsWith('/')) {
      return `${APP_MAIN_DOMAIN}${input}`;
    }
    return input;
  }
}
