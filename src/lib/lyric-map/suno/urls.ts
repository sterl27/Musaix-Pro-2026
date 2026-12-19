const SONG_PATH = /^\/song\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
const SHARE_PATH = /^\/s\/([A-Za-z0-9_-]{4,80})\/?$/;
const CDN_HOSTS = new Set(['cdn.suno.ai', 'cdn1.suno.ai', 'cdn2.suno.ai', 'cdn1.suno.com', 'cdn2.suno.com']);

export type SunoLink = { kind: 'song'; id: string; url: URL } | { kind: 'share'; code: string; url: URL };

function isSunoHost(host: string) {
  return host === 'suno.com' || host === 'www.suno.com';
}

/** One public song URL or share URL. Anything else is refused. */
export function parseSunoLink(input: string): SunoLink | null {
  let text = input.trim();
  if (!text || /\s/.test(text) || text.length > 300) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  if (!isSunoHost(url.hostname.toLowerCase())) return null;
  const song = url.pathname.match(SONG_PATH);
  if (song) {
    const id = song[1]!.toLowerCase();
    return { kind: 'song', id, url: new URL(`https://suno.com/song/${id}`) };
  }
  const share = url.pathname.match(SHARE_PATH);
  if (share) return { kind: 'share', code: share[1]!, url: new URL(`https://suno.com/s/${share[1]}`) };
  return null;
}

/** A hop Suno itself may send us to: song or share path, optional `sh` query, nothing else. */
export function isAllowedSunoPage(url: URL) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  if (!isSunoHost(url.hostname.toLowerCase())) return false;
  if (!SONG_PATH.test(url.pathname) && !SHARE_PATH.test(url.pathname)) return false;
  for (const key of url.searchParams.keys()) {
    if (key !== 'sh') return false;
  }
  return true;
}

export function isSunoCdnUrl(value: string | null) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && CDN_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}
