export const LYRIC_MAP_STORAGE_KEY = 'musaix.lyric-map.lyrics';
export const MAX_LYRIC_CHARS = 20000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function readStoredLyrics(storage: Pick<Storage, 'getItem'>): string {
  try {
    const raw = storage.getItem(LYRIC_MAP_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { lyrics?: unknown };
    return typeof parsed.lyrics === 'string' ? parsed.lyrics.slice(0, MAX_LYRIC_CHARS) : '';
  } catch {
    return '';
  }
}

export function writeStoredLyrics(storage: Pick<Storage, 'setItem'>, lyrics: string): void {
  const payload = JSON.stringify({ lyrics: lyrics.slice(0, MAX_LYRIC_CHARS) });
  storage.setItem(LYRIC_MAP_STORAGE_KEY, payload);
}

export function memoryStorage(): Store & { snapshot(): string | null } {
  let value: string | null = null;
  return {
    getItem: () => value,
    setItem: (_key, next) => {
      value = next;
    },
    snapshot: () => value,
  };
}
