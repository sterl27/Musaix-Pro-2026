export const SUNO_HANDLES = ['musaixpro', 's73rl'] as const;

export type SunoHandle = (typeof SUNO_HANDLES)[number];

export type SunoTrack = {
  id: string;
  title: string;
  handle: string;
  audioUrl: string;
  imageUrl: string;
  duration: number;
  tags: string[];
  playCount: number;
  upvoteCount: number;
  createdAt: string;
  songUrl: string;
};

export type SunoAccount = {
  handle: SunoHandle;
  displayName: string;
  avatarUrl: string;
  clipCount: number;
  profileUrl: string;
};

export type SunoLibraryResponse = {
  account: SunoAccount | null;
  tracks: SunoTrack[];
  error: string | null;
};

export type SunoTrackResponse = {
  track: SunoTrack | null;
  error: string | null;
};
