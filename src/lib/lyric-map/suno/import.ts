import { parseSunoPage } from './parse';
import type { SunoTrackMeta } from './types';
import { isAllowedSunoPage, parseSunoLink } from './urls';

const TIMEOUT_MS = 8000;
const MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;

export type SunoImportResult = { ok: true; track: SunoTrackMeta } | { ok: false; error: string };

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

const INVALID = 'Only public suno.com song or share links are accepted.';

export async function importSunoTrack(input: string, deps: { fetchImpl: FetchLike; timeoutMs?: number } ): Promise<SunoImportResult> {
  const link = parseSunoLink(input);
  if (!link) return { ok: false, error: INVALID };
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS;
  let current = link.url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isAllowedSunoPage(current)) return { ok: false, error: 'The song page redirected away from suno.com.' };
    let response: Response;
    try {
      response = await deps.fetchImpl(current.href, {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          accept: 'text/html,application/xhtml+xml',
          'user-agent': 'MusaixProLyricMap/0.1 (public song page lookup)',
        },
      });
    } catch (error) {
      if (isTimeout(error)) return { ok: false, error: 'The song page timed out.' };
      return { ok: false, error: 'The song page could not be read.' };
    }
    if (response.status >= 300 && response.status < 400) {
      const next = resolveRedirect(current, response.headers.get('location'));
      if (!next || !isAllowedSunoPage(next)) return { ok: false, error: 'The song page redirected away from suno.com.' };
      current = next;
      continue;
    }
    if (response.status === 401 || response.status === 403 || response.status === 404) return { ok: false, error: 'private or not found' };
    if (!response.ok) return { ok: false, error: 'The song page could not be read.' };
    const html = await readLimited(response, MAX_BYTES);
    if (html === null) return { ok: false, error: 'The song page could not be read.' };
    const parsed = parseSunoPage(html);
    if (parsed.kind === 'private') return { ok: false, error: 'private or not found' };
    if (parsed.kind === 'instrumental') return { ok: false, error: 'no lyrics (instrumental)' };
    if (parsed.kind === 'unreadable') return { ok: false, error: 'The song page could not be read.' };
    const sourceUrl = current.href;
    return { ok: true, track: { ...parsed.track, sourceUrl } };
  }
  return { ok: false, error: 'The song page redirected away from suno.com.' };
}

function resolveRedirect(current: URL, location: string | null) {
  if (!location || location.startsWith('//')) return null;
  try {
    return new URL(location, current);
  } catch {
    return null;
  }
}

function isTimeout(error: unknown) {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

async function readLimited(response: Response, maxBytes: number) {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    return text.length > maxBytes ? null : text;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(out);
}
