const QUIET = new Set([
  '/investors',
  '/cockpit',
  '/brief',
  '/privacy',
  '/terms',
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password'
]);

const PROTECTED = new Set(['/brief']);

/** The visualizer draws its own transport, so the global player stays out of the way. */
const PLAYERLESS = new Set(['/visualizer']);

const SAFE_ORIGIN = 'https://sterlai.com';

/** The front door. It draws its own full screen, so the shared nav and player stay off it. */
export const LANDING_PATH = '/';

/** Where the front door's Enter action leads, and where the nav's home link points. */
export const APP_HOME_PATH = '/home';

/** Front-door concepts under comparison live at /landing and /landing/*. */
const LANDING_CONCEPTS = '/landing';

export function isLandingRoute(pathname: string): boolean {
  return pathname === LANDING_PATH || pathname === LANDING_CONCEPTS || pathname.startsWith(`${LANDING_CONCEPTS}/`);
}

/**
 * Accept only a same-origin path. URL parsers drop tab, CR, and LF before
 * resolving, so `/\t/evil.example` becomes `https://evil.example`. Those
 * characters, backslashes, and any result whose origin is not ours are refused.
 */
export function safeNext(value: string | null | undefined, fallback = '/brief'): string {
  if (!value) return fallback;
  const path = value.trim();
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.includes('://')) return fallback;
  if (/[\u0000-\u001F\u007F\s]/.test(path)) return fallback;
  try {
    const resolved = new URL(path, SAFE_ORIGIN);
    if (resolved.origin !== SAFE_ORIGIN) return fallback;
    if (!resolved.pathname.startsWith('/') || resolved.pathname.startsWith('//')) return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

export function isQuietRoute(pathname: string): boolean {
  if (QUIET.has(pathname)) return true;
  return pathname.startsWith('/auth/');
}

export function hidesGlobalPlayer(pathname: string): boolean {
  return isQuietRoute(pathname) || PLAYERLESS.has(pathname) || isLandingRoute(pathname);
}

/** Where the proxy should send this request, or null to continue. */
export function authRedirect(pathname: string, signedIn: boolean, nextParam?: string | null): string | null {
  if (!signedIn && PROTECTED.has(pathname)) {
    return `/sign-in?next=${encodeURIComponent(pathname)}`;
  }
  if (signedIn && (pathname === '/sign-in' || pathname === '/sign-up')) {
    return safeNext(nextParam, '/brief');
  }
  return null;
}
