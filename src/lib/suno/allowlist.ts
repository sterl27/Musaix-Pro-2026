import { SUNO_HANDLES, type SunoHandle } from './types';

export const SUNO_API_HOST = 'studio-api.prod.suno.com';
export const SUNO_PAGE_HOSTS = new Set(['suno.com', 'www.suno.com']);
export const SUNO_IMAGE_HOSTS = new Set(['cdn1.suno.ai', 'cdn2.suno.ai', 'cdn-o.suno.com']);
export const SUNO_MEDIA_HOSTS = new Set(['d2lwuy8qc234o3.cloudfront.net']);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHARE_CODE = /^[A-Za-z0-9_-]{4,64}$/;
const HANDLE = /^[a-z0-9_]{2,32}$/;

export class SunoUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SunoUrlError';
  }
}

export function isSunoHandle(value: unknown): value is SunoHandle {
  return typeof value === 'string' && (SUNO_HANDLES as readonly string[]).includes(value);
}

export function parseHandle(value: unknown): SunoHandle | { error: string } {
  if (value == null || value === '') return 'musaixpro';
  if (typeof value !== 'string') return { error: 'Choose @musaixpro or @s73rl.' };
  const handle = value.trim().replace(/^@/, '').toLowerCase();
  if (!HANDLE.test(handle) || !isSunoHandle(handle)) {
    return { error: 'Only the @musaixpro and @s73rl libraries can be loaded.' };
  }
  return handle;
}

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export type ParsedSunoLink =
  | { kind: 'song'; id: string }
  | { kind: 'share'; code: string };

export function parseSunoTrackUrl(input: unknown): ParsedSunoLink | { error: string } {
  const rejected = { error: 'Paste a public https://suno.com/song or https://suno.com/s link.' };
  if (typeof input !== 'string') return rejected;
  const raw = input.trim();
  if (!raw || raw.length > 300) return rejected;
  if (/[\u0000-\u001F\u007F]/.test(raw)) return rejected;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return rejected;
  }

  if (url.protocol !== 'https:' || url.username || url.password || url.port) return rejected;
  const host = url.hostname.toLowerCase();
  if (isIpHost(host) || !SUNO_PAGE_HOSTS.has(host)) return rejected;

  const song = url.pathname.match(/^\/song\/([0-9a-f-]{36})\/?$/i);
  if (song && UUID.test(song[1])) return { kind: 'song', id: song[1].toLowerCase() };

  const share = url.pathname.match(/^\/s\/([^/]+)\/?$/);
  if (share && SHARE_CODE.test(share[1])) return { kind: 'share', code: share[1] };

  return rejected;
}

export function assertSunoApiUrl(input: string): URL {
  return assertHttpsHost(input, new Set([SUNO_API_HOST]), 'That Suno API host is not allowed.');
}

export function assertSunoPageUrl(input: string): URL {
  return assertHttpsHost(input, SUNO_PAGE_HOSTS, 'That Suno page host is not allowed.');
}

export function assertSunoMediaUrl(input: string): URL {
  const url = assertHttpsHost(input, SUNO_MEDIA_HOSTS, 'That Suno media host is not allowed.');
  if (!/^\/1\/clip\/[0-9a-f-]{36}\.m4a$/i.test(url.pathname) || url.search || url.hash) {
    throw new SunoUrlError('That Suno media path is not allowed.');
  }
  return url;
}

export function safeImageUrl(input: unknown): string {
  if (typeof input !== 'string' || !input) return '';
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    if (!SUNO_IMAGE_HOSTS.has(url.hostname.toLowerCase())) return '';
    return url.toString();
  } catch {
    return '';
  }
}

export function streamPath(id: string): string {
  return `/api/suno/stream?id=${encodeURIComponent(id)}`;
}

export function songPageUrl(id: string): string {
  return `https://suno.com/song/${id}`;
}

export function profilePageUrl(handle: SunoHandle): string {
  return `https://suno.com/@${handle}`;
}

function assertHttpsHost(input: string, hosts: Set<string>, message: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new SunoUrlError(message);
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || url.port || isIpHost(host) || !hosts.has(host)) {
    throw new SunoUrlError(message);
  }
  return url;
}

function isIpHost(host: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  return host.includes(':') || host.startsWith('[');
}
