import { parseMetatags } from '../metatags';
import type { SunoTrackMeta } from './types';
import { isSunoCdnUrl } from './urls';

const NIL_ID = '00000000-0000-0000-0000-000000000000';
const REF = /^\$([0-9a-zA-Z]+)$/;
const PARENT_KEYS = [
  'cover_clip_id', 'upsample_clip_id', 'edited_clip_id', 'source_clip_id', 'continue_clip_id',
  'remix_clip_id', 'history_clip_id', 'concat_clip_id', 'stem_from_id', 'parent_clip_id',
];

export type ParsedSunoPage =
  | { kind: 'track'; track: Omit<SunoTrackMeta, 'sourceUrl'> }
  | { kind: 'private' }
  | { kind: 'instrumental' }
  | { kind: 'unreadable' };

export function parseSunoPage(html: string): ParsedSunoPage {
  if (!html.trim()) return { kind: 'unreadable' };
  const rows = parseFlightRows(extractFlightPayload(html));
  const nextData = extractNextData(html);
  const clip = findClip(rows) ?? findClipIn(nextData);
  if (!clip) return { kind: 'private' };
  const resolved = resolveValue(clip, rows, 0);
  if (!resolved || typeof resolved !== 'object' || Array.isArray(resolved)) return { kind: 'unreadable' };
  const record = resolved as Record<string, unknown>;
  if (record.is_public === false) return { kind: 'private' };
  const lyrics = lyricsOf(record);
  if (lyrics === null) return { kind: 'instrumental' };
  return { kind: 'track', track: toTrack(record, lyrics, personaFrom(record, rows)) };
}

export function extractFlightPayload(html: string) {
  const marker = 'self.__next_f.push(';
  let from = 0;
  let out = '';
  while (from < html.length) {
    const at = html.indexOf(marker, from);
    if (at < 0) break;
    const json = sliceJsonValue(html, at + marker.length);
    if (!json) break;
    try {
      const parsed = JSON.parse(json) as unknown;
      if (Array.isArray(parsed)) {
        for (const part of parsed) if (typeof part === 'string') out += part;
      }
    } catch {
      // A broken push is ignored. Another one may still hold the clip.
    }
    from = at + marker.length + json.length;
  }
  return out;
}

function sliceJsonValue(source: string, start: number) {
  const open = source[start];
  if (open !== '[' && open !== '{') return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i]!;
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '[' || ch === '{') depth += 1;
    else if (ch === ']' || ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  return null;
}

function extractNextData(html: string): unknown {
  const match = /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]) as unknown;
  } catch {
    return null;
  }
}

export function parseFlightRows(payload: string) {
  const rows = new Map<string, unknown>();
  let i = 0;
  while (i < payload.length) {
    const match = /^([0-9a-zA-Z]+):/.exec(payload.slice(i));
    if (!match) {
      i += 1;
      continue;
    }
    const id = match[1]!;
    i += match[0].length;
    if (payload[i] === 'T') {
      const lenMatch = /^T([0-9a-fA-F]+),/.exec(payload.slice(i));
      if (!lenMatch) break;
      const length = Number.parseInt(lenMatch[1]!, 16);
      if (!Number.isFinite(length) || length < 0) break;
      i += lenMatch[0].length;
      rows.set(id, payload.slice(i, i + length));
      i += length;
      if (payload[i] === '\n') i += 1;
      continue;
    }
    const nl = payload.indexOf('\n', i);
    const raw = nl === -1 ? payload.slice(i) : payload.slice(i, nl);
    i = nl === -1 ? payload.length : nl + 1;
    rows.set(id, parseRowValue(raw));
  }
  return rows;
}

function parseRowValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === '$undefined') return null;
  const first = trimmed[0] ?? '';
  if ('"[{tfn-0123456789'.includes(first)) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function resolveValue(value: unknown, rows: Map<string, unknown>, depth: number): unknown {
  if (typeof value === 'string') {
    const ref = REF.exec(value);
    if (ref && depth < 6 && rows.has(ref[1]!)) return resolveValue(rows.get(ref[1]!), rows, depth + 1);
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => resolveValue(item, rows, depth));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = resolveValue(item, rows, depth);
    return out;
  }
  return value;
}

function isClip(obj: Record<string, unknown>) {
  if (obj.entity_type === 'song_schema') return true;
  const meta = obj.metadata;
  return typeof obj.id === 'string' && typeof obj.title === 'string' && !!meta && typeof meta === 'object' && 'prompt' in meta;
}

function findClip(rows: Map<string, unknown>) {
  let found: Record<string, unknown> | null = null;
  for (const value of rows.values()) {
    walk(value, (obj) => {
      if (found?.entity_type === 'song_schema') return;
      if (isClip(obj)) found = obj;
    });
  }
  return found;
}

function findClipIn(value: unknown) {
  let found: Record<string, unknown> | null = null;
  walk(value, (obj) => {
    if (found?.entity_type === 'song_schema') return;
    if (isClip(obj)) found = obj;
  });
  return found;
}

function walk(value: unknown, visit: (obj: Record<string, unknown>) => void) {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit);
    return;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    visit(record);
    for (const item of Object.values(record)) walk(item, visit);
  }
}

function lyricsOf(clip: Record<string, unknown>) {
  const meta = asRecord(clip.metadata);
  const prompt = meta?.prompt;
  if (typeof prompt !== 'string') return null;
  const lyrics = prompt.replace(/^\uFEFF/, '');
  if (!lyrics.trim() || REF.test(lyrics.trim())) return null;
  return lyrics.slice(0, 100_000);
}

function personaFrom(clip: Record<string, unknown>, rows: Map<string, unknown>) {
  const direct = asPersona(clip.persona) ?? asPersona(asRecord(clip.metadata)?.persona);
  if (direct.name || direct.id) return direct;
  let found = { id: null as string | null, name: null as string | null };
  for (const value of rows.values()) {
    walk(value, (obj) => {
      if (found.name) return;
      const persona = asPersona(obj.persona);
      if (persona.name) found = persona;
    });
  }
  return found;
}

function asPersona(value: unknown) {
  const record = asRecord(value);
  if (!record) return { id: null, name: null };
  return { id: text(record.id), name: text(record.name) ?? text(record.title) };
}

function toTrack(clip: Record<string, unknown>, lyrics: string, persona: { id: string | null; name: string | null }): Omit<SunoTrackMeta, 'sourceUrl'> {
  const meta = asRecord(clip.metadata) ?? {};
  const id = text(clip.id) ?? 'unknown';
  const concatHistory = concatOf(meta);
  const parentIds = uniqueIds([
    ...PARENT_KEYS.map((key) => text(meta[key]) ?? text(clip[key])),
    ...concatHistory.map((item) => item.id),
  ], id);
  const imageUrl = cdnOrNull(clip.image_url);
  const imageLargeUrl = cdnOrNull(clip.image_large_url);
  return {
    id,
    title: text(clip.title) ?? 'Untitled',
    lyrics,
    styles: text(meta.tags) ?? text(meta.style) ?? text(clip.tags),
    negativeTags: text(meta.negative_tags) ?? text(meta.negativeTags) ?? text(clip.negative_tags),
    imageUrl,
    imageLargeUrl,
    audioUrl: httpsUrl(clip.audio_url),
    videoUrl: httpsUrl(clip.video_url),
    modelVersion: text(clip.major_model_version) ?? text(meta.major_model_version),
    modelName: text(clip.model_name) ?? text(meta.model_name),
    durationSec: number(meta.duration) ?? number(clip.duration),
    createdAt: text(clip.created_at),
    updatedAt: text(clip.updated_at),
    playCount: number(clip.play_count),
    likeCount: number(clip.upvote_count) ?? number(clip.like_count),
    commentCount: number(clip.comment_count),
    artistName: text(clip.display_name) ?? text(clip.user_display_name),
    artistHandle: text(clip.handle) ?? text(clip.user_handle),
    personaId: persona.id,
    personaName: persona.name,
    parentIds,
    relationType: text(meta.type),
    isRemix: bool(meta.is_remix),
    canRemix: bool(meta.can_remix),
    concatHistory,
    metatags: parseMetatags(lyrics),
    raw: clip,
  };
}

function concatOf(meta: Record<string, unknown>) {
  if (!Array.isArray(meta.concat_history)) return [];
  return meta.concat_history.flatMap((item) => {
    const record = asRecord(item);
    if (!record) return [];
    const id = text(record.id);
    if (!id) return [];
    return [{ id, continueAt: number(record.continue_at) }];
  });
}

function uniqueIds(ids: (string | null)[], self: string) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (!id || id === NIL_ID || id === self || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function cdnOrNull(value: unknown) {
  const url = httpsUrl(value);
  return url && isSunoCdnUrl(url) ? url : null;
}

function httpsUrl(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function number(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function bool(value: unknown) {
  return typeof value === 'boolean' ? value : null;
}
