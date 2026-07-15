export const APP_MAIN_DOMAIN =
  Deno.env.get('APP_URL')?.trim().replace(/\/+$/, '') || 'http://localhost:5173';

export function appUrl(path = ''): string {
  if (!path) return APP_MAIN_DOMAIN;
  return `${APP_MAIN_DOMAIN}${path.startsWith('/') ? path : `/${path}`}`;
}
