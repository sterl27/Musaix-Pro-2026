import { isUuid, safeImageUrl, songPageUrl, streamPath } from './allowlist';
import type { SunoAccount, SunoHandle, SunoTrack } from './types';

type UnknownRecord = Record<string, unknown>;

export function parseProfilePayload(payload: unknown, handle: SunoHandle): { account: SunoAccount; tracks: SunoTrack[]; total: number; page: number } {
  const data = asRecord(payload);
  const clips = Array.isArray(data?.clips) ? data.clips : [];
  const tracks = clips.map(clip => parseClip(clip)).filter((track): track is SunoTrack => Boolean(track));
  const total = asCount(data?.num_total_clips) || tracks.length;
  const page = asCount(data?.current_page) || 1;
  const displayName = asText(data?.display_name) || handle;
  return {
    account: {
      handle,
      displayName,
      avatarUrl: safeImageUrl(data?.avatar_image_url),
      clipCount: total,
      profileUrl: `https://suno.com/@${handle}`
    },
    tracks,
    total,
    page
  };
}

export function parseClip(payload: unknown): SunoTrack | null {
  const clip = asRecord(payload);
  if (!clip) return null;
  const id = asText(clip.id).toLowerCase();
  if (!isUuid(id)) return null;
  if (clip.is_public === false || clip.is_trashed === true || clip.is_hidden === true) return null;
  const status = asText(clip.status);
  if (status && status !== 'complete') return null;

  const metadata = asRecord(clip.metadata);
  const title = asText(clip.title) || 'Untitled clip';
  const handle = asText(clip.handle).replace(/^@/, '') || 'suno';
  return {
    id,
    title,
    handle,
    audioUrl: streamPath(id),
    imageUrl: safeImageUrl(clip.image_large_url) || safeImageUrl(clip.image_url),
    duration: asDuration(metadata?.duration),
    tags: parseTags(clip.display_tags, metadata?.tags),
    playCount: asCount(clip.play_count),
    upvoteCount: asCount(clip.upvote_count),
    createdAt: asText(clip.created_at),
    songUrl: songPageUrl(id)
  };
}

export function mediaUrlFromClip(payload: unknown): string | null {
  const clip = asRecord(payload);
  const media = Array.isArray(clip?.media_urls) ? clip.media_urls : [];
  for (const entry of media) {
    const item = asRecord(entry);
    if (!item) continue;
    const contentType = asText(item.content_type);
    const delivery = asText(item.delivery) || 'progressive';
    const encoding = asText(item.encoding);
    const url = asText(item.url);
    if (contentType === 'm4a-opus' && delivery === 'progressive' && encoding === '1.0.0' && url) return url;
  }
  return null;
}

function parseTags(displayTags: unknown, metadataTags: unknown): string[] {
  const source = asText(displayTags) || shortStyleTags(asText(metadataTags));
  if (!source) return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of source.split(/[,/|]/)) {
    const tag = part.trim().replace(/\s+/g, ' ');
    if (!tag || tag.length > 32) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= 6) break;
  }
  return tags;
}

function shortStyleTags(value: string): string {
  if (!value || value.length > 80 || value.includes('\n')) return '';
  return value;
}

function asRecord(value: unknown): UnknownRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as UnknownRecord) : null;
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function asDuration(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}
