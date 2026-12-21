import { assertSunoApiUrl, assertSunoMediaUrl, assertSunoPageUrl, SunoUrlError } from './allowlist';

export const SUNO_USER_AGENT = 'MusaixProSunoPlayer/0.1 (public library playback; +https://github.com/sterl27/Musaix-Pro-2026)';
const TIMEOUT_MS = 12_000;

export class SunoRequestError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'SunoRequestError';
    this.statusCode = statusCode;
  }
}

export async function sunoFetch(url: string, init: RequestInit & { kind: 'api' | 'page' | 'media' }): Promise<Response> {
  const parsed = assertKind(url, init.kind);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(parsed.toString(), {
      ...init,
      redirect: init.kind === 'page' ? 'manual' : 'error',
      signal: controller.signal,
      headers: {
        Accept: init.kind === 'media' ? '*/*' : 'application/json',
        'User-Agent': SUNO_USER_AGENT,
        Origin: 'https://suno.com',
        Referer: 'https://suno.com/',
        ...(init.headers ?? {})
      },
      cache: 'no-store'
    });
    return response;
  } catch (error) {
    if (error instanceof SunoUrlError) throw error;
    throw new SunoRequestError('Suno is unreachable right now.');
  } finally {
    clearTimeout(timer);
  }
}

export async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new SunoRequestError('Suno returned an unreadable response.', response.status);
  }
}

function assertKind(url: string, kind: 'api' | 'page' | 'media'): URL {
  switch (kind) {
    case 'api':
      return assertSunoApiUrl(url);
    case 'page':
      return assertSunoPageUrl(url);
    case 'media':
      return assertSunoMediaUrl(url);
    default: {
      const exhaustive: never = kind;
      throw new SunoUrlError(`Unsupported fetch kind: ${exhaustive}`);
    }
  }
}
