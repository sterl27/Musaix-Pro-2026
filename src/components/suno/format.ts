export function formatSunoTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return '0:00';
  return `${Math.floor(value / 60)}:${Math.floor(value % 60).toString().padStart(2, '0')}`;
}

export function filterTracks<T extends { title: string; tags: string[]; handle: string }>(tracks: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return tracks;
  return tracks.filter(track => `${track.title} ${track.handle} ${track.tags.join(' ')}`.toLowerCase().includes(needle));
}
