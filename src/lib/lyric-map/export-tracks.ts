import type { SunoTrackMeta } from './suno/types';

const COLUMNS = [
  'id', 'title', 'artistName', 'artistHandle', 'styles', 'negativeTags', 'modelVersion', 'modelName',
  'durationSec', 'createdAt', 'updatedAt', 'playCount', 'likeCount', 'commentCount', 'personaId',
  'personaName', 'parentIds', 'relationType', 'isRemix', 'canRemix', 'imageUrl', 'imageLargeUrl',
  'audioUrl', 'videoUrl', 'sourceUrl', 'lyrics', 'metatags', 'concatHistory', 'raw',
] as const satisfies readonly (keyof SunoTrackMeta)[];

export function tracksToJson(tracks: SunoTrackMeta[]) {
  return JSON.stringify(tracks, null, 2);
}

export function tracksToCsv(tracks: SunoTrackMeta[]) {
  const lines = [COLUMNS.join(',')];
  for (const track of tracks) {
    lines.push(COLUMNS.map((key) => cell(track[key])).join(','));
  }
  return lines.join('\n');
}

export function styleTagCounts(tracks: Pick<SunoTrackMeta, 'styles'>[]) {
  const counts = new Map<string, { tag: string; count: number }>();
  for (const track of tracks) {
    const seen = new Set<string>();
    for (const part of (track.styles ?? '').split(',')) {
      const tag = part.trim();
      if (!tag) continue;
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const current = counts.get(key) ?? { tag, count: 0 };
      current.count += 1;
      counts.set(key, current);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'en'));
}

export function formatDuration(seconds: number | null) {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, '0')}`;
}

function cell(value: unknown) {
  let text = value === null || value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function downloadText(filename: string, mime: string, text: string) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
