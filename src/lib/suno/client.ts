import {
  isUuid,
  parseSunoTrackUrl,
  profilePageUrl,
  SunoUrlError
} from './allowlist';
import { decryptSunoMedia, parseRights } from './decrypt';
import { readJson, sunoFetch, SunoRequestError } from './http';
import { mediaUrlFromClip, parseClip, parseProfilePayload } from './parse';
import type { SunoHandle, SunoLibraryResponse, SunoTrackResponse } from './types';

const PAGE_SIZE_GUARD = 25;
const PROFILE_QUERY = 'playlists_sort_by=created_at&clips_sort_by=created_at';
const LIBRARY_TTL_MS = 60_000;
const libraryCache = new Map<SunoHandle, { at: number; value: SunoLibraryResponse }>();

export function resetLibraryCache() {
  libraryCache.clear();
}

export async function loadLibrary(handle: SunoHandle): Promise<SunoLibraryResponse> {
  const cached = libraryCache.get(handle);
  if (cached && Date.now() - cached.at < LIBRARY_TTL_MS) return cached.value;

  try {
    const first = await fetchProfilePage(handle, 1);
    const tracks = [...first.tracks];
    const seen = new Set(tracks.map(track => track.id));
    const totalPages = Math.min(PAGE_SIZE_GUARD, Math.max(1, Math.ceil(first.total / 20) || 1));
    let partialError: string | null = null;
    for (let page = 2; page <= totalPages; page += 1) {
      await sleep(220);
      try {
        const next = await fetchProfilePage(handle, page);
        if (!next.tracks.length) break;
        for (const track of next.tracks) {
          if (seen.has(track.id)) continue;
          seen.add(track.id);
          tracks.push(track);
        }
      } catch (error) {
        partialError = errorMessage(error, `Loaded ${tracks.length} clips from @${handle} before Suno asked us to slow down.`);
        break;
      }
    }
    const value = {
      account: first.account,
      tracks,
      error: tracks.length ? partialError : `No public clips on @${handle} yet.`
    };
    libraryCache.set(handle, { at: Date.now(), value });
    return value;
  } catch (error) {
    return {
      account: {
        handle,
        displayName: handle,
        avatarUrl: '',
        clipCount: 0,
        profileUrl: profilePageUrl(handle)
      },
      tracks: [],
      error: errorMessage(error, `Could not load the @${handle} library.`)
    };
  }
}

export async function loadTrackFromUrl(input: unknown): Promise<SunoTrackResponse> {
  const parsed = parseSunoTrackUrl(input);
  if ('error' in parsed) return { track: null, error: parsed.error };
  try {
    const id = parsed.kind === 'song' ? parsed.id : await resolveShareCode(parsed.code);
    const clip = await fetchClip(id);
    const track = parseClip(clip);
    if (!track) return { track: null, error: 'That Suno clip is private, incomplete, or unavailable.' };
    return { track, error: null };
  } catch (error) {
    return { track: null, error: errorMessage(error, 'Could not load that Suno track.') };
  }
}

export async function loadPlayableAudio(id: string): Promise<{ body: Buffer; contentType: string }> {
  if (!isUuid(id)) throw new SunoUrlError('That clip id is not valid.');
  const clip = await fetchClip(id);
  const track = parseClip(clip);
  if (!track) throw new SunoRequestError('That Suno clip is private, incomplete, or unavailable.', 404);
  const mediaUrl = mediaUrlFromClip(clip);
  if (!mediaUrl) throw new SunoRequestError('That clip has no public audio stream.', 404);

  const rightsResponse = await sunoFetch('https://studio-api.prod.suno.com/api/mango/rights', {
    kind: 'api',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content_params: { content_id: id, content_type: 'clip' } })
  });
  if (!rightsResponse.ok) throw new SunoRequestError('Suno did not grant playback for that clip.', rightsResponse.status);
  const rights = parseRights(await readJson(rightsResponse));
  if (!rights) throw new SunoRequestError('Suno returned an incomplete playback grant.', 502);

  const mediaResponse = await sunoFetch(mediaUrl, { kind: 'media', method: 'GET' });
  if (!mediaResponse.ok) throw new SunoRequestError('The Suno audio stream could not be fetched.', mediaResponse.status);
  const encrypted = Buffer.from(await mediaResponse.arrayBuffer());
  if (!encrypted.length) throw new SunoRequestError('The Suno audio stream was empty.', 502);
  return { body: decryptSunoMedia(encrypted, rights, id), contentType: 'audio/mp4' };
}

async function fetchProfilePage(handle: SunoHandle, page: number) {
  const url = `https://studio-api.prod.suno.com/api/profiles/${handle}?${PROFILE_QUERY}&page=${page}`;
  let lastStatus = 0;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await sunoFetch(url, { kind: 'api', method: 'GET' });
    lastStatus = response.status;
    if (response.status === 404) throw new SunoRequestError(`No public Suno profile for @${handle}.`, 404);
    if (response.status === 429) {
      await sleep(800 * (attempt + 1));
      continue;
    }
    if (!response.ok) throw new SunoRequestError('Suno is unreachable right now.', response.status);
    return parseProfilePayload(await readJson(response), handle);
  }
  throw new SunoRequestError('Suno asked us to slow down. Try again in a moment.', lastStatus || 429);
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchClip(id: string): Promise<unknown> {
  const response = await sunoFetch(`https://studio-api.prod.suno.com/api/clip/${id}`, { kind: 'api', method: 'GET' });
  if (response.status === 404) throw new SunoRequestError('That Suno clip was not found.', 404);
  if (!response.ok) throw new SunoRequestError('Suno is unreachable right now.', response.status);
  return readJson(response);
}

async function resolveShareCode(code: string): Promise<string> {
  let current = `https://suno.com/s/${encodeURIComponent(code)}`;
  for (let hop = 0; hop < 4; hop += 1) {
    const response = await sunoFetch(current, { kind: 'page', method: 'GET' });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      const next = new URL(location, current);
      const parsed = parseSunoTrackUrl(next.toString());
      if (!('error' in parsed) && parsed.kind === 'song') return parsed.id;
      if (next.protocol !== 'https:' || (next.hostname !== 'suno.com' && next.hostname !== 'www.suno.com')) {
        throw new SunoUrlError('That short link left suno.com.');
      }
      current = next.toString();
      continue;
    }
    const parsed = parseSunoTrackUrl(current);
    if (!('error' in parsed) && parsed.kind === 'song') return parsed.id;
    throw new SunoRequestError('That Suno short link could not be resolved.', response.status);
  }
  throw new SunoRequestError('That Suno short link redirected too many times.', 502);
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof SunoRequestError || error instanceof SunoUrlError) return error.message;
  return fallback;
}
