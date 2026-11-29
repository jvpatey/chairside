/** Shown on legal pages; update when policy copy changes materially. */
export const LEGAL_LAST_UPDATED = 'November 29, 2026';

/**
 * Production web origin for absolute legal URLs (App Store Connect).
 * Set EXPO_PUBLIC_WEB_BASE_URL in production, e.g. https://chairsidedental.app
 */
export function getPublicWebBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_WEB_BASE_URL?.trim().replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://chairsidedental.app';
}

export const PUBLIC_LEGAL_PATHS = {
  privacy: '/privacy',
  support: '/support',
  terms: '/terms',
} as const;

export type LegalPathKey = keyof typeof PUBLIC_LEGAL_PATHS;

export function getPublicLegalUrl(path: LegalPathKey): string {
  return `${getPublicWebBaseUrl()}${PUBLIC_LEGAL_PATHS[path]}`;
}
