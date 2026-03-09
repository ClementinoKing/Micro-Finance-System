export const APP_MAIN_DOMAIN = 'https://app.platinumfinancelimited.com';

export function appUrl(path = ''): string {
  if (!path) return APP_MAIN_DOMAIN;
  return `${APP_MAIN_DOMAIN}${path.startsWith('/') ? path : `/${path}`}`;
}
