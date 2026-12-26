import type { LyricMetatag } from '../metatags';

/**
 * Public fields read from a Suno song page. `raw` is the resolved clip object
 * from the page's embedded JSON, so fields this interface does not name are
 * still kept.
 */
export interface SunoTrackMeta {
  id: string;
  title: string;
  /** Lyrics exactly as the page served them, bracketed metatags included. */
  lyrics: string;
  styles: string | null;
  negativeTags: string | null;
  imageUrl: string | null;
  imageLargeUrl: string | null;
  audioUrl: string | null;
  videoUrl: string | null;
  modelVersion: string | null;
  modelName: string | null;
  durationSec: number | null;
  createdAt: string | null;
  updatedAt: string | null;
  playCount: number | null;
  /** Suno exposes likes as `upvote_count` on the public clip. */
  likeCount: number | null;
  commentCount: number | null;
  artistName: string | null;
  artistHandle: string | null;
  personaId: string | null;
  personaName: string | null;
  parentIds: string[];
  relationType: string | null;
  isRemix: boolean | null;
  canRemix: boolean | null;
  concatHistory: { id: string; continueAt: number | null }[];
  metatags: LyricMetatag[];
  sourceUrl: string;
  raw: Record<string, unknown>;
}
