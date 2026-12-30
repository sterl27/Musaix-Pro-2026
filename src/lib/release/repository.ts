import type { SupabaseClient } from '@supabase/supabase-js';
import type { MusaixTrack } from '@/types/musaix-supabase';
import { keywords, rankLyricMatches, type LyricMatch } from './catalog';

/** Everything here runs with the signed-in user's session, so row-level security keeps it to their own rows. */

export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed';
export type AnalysisJob = {
  id: string;
  track_id: string;
  status: JobStatus;
  progress: number;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
};

export type Section = { index: number; start: number; end: number; energy: number };
export type SoundAlike = { title: string; score: number; track_id?: string; source?: string };
export type Features = {
  duration_sec?: number;
  tempo_bpm?: number | null;
  tempo_confidence?: number;
  tempo_alternatives?: number[];
  tempo_source?: string;
  key?: string | null;
  key_confidence?: number;
  key_alternatives?: { key: string; score: number }[];
  loudness_lufs?: number | null;
  true_peak_dbtp?: number | null;
  loudness_range_lu?: number | null;
  clipped_samples?: number;
  sections?: Section[];
  loudest_section?: number | null;
  lyrics?: { text?: string; instrumental?: boolean | null; vocal_presence?: number; model?: string };
  similar?: SoundAlike[];
  gpu?: string | null;
};
export type Analysis = { id: string; created_at: string; analyzer_version: string; features: Features; limitations: string[] };

export type ReleaseNotes = {
  markdown: string;
  checklist: { item: string; done: boolean }[];
  saved_at?: string;
};

export const ANALYZER = 'musaix-gpu-worker';

export class ReleaseRepository {
  constructor(private client: SupabaseClient) {}

  private async userId(): Promise<string> {
    const { data, error } = await this.client.auth.getUser();
    if (error || !data.user || data.user.is_anonymous) throw new Error('Sign in to use the release agent.');
    return data.user.id;
  }

  async tracks(): Promise<MusaixTrack[]> {
    const uid = await this.userId();
    const { data, error } = await this.client
      .from('musaix_tracks')
      .select('*')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message || 'Unable to load tracks.');
    return (data ?? []) as MusaixTrack[];
  }

  /** Latest job per track, for the given track ids. */
  async latestJobs(trackIds: string[]): Promise<Record<string, AnalysisJob>> {
    if (!trackIds.length) return {};
    const uid = await this.userId();
    const { data, error } = await this.client
      .from('musaix_analysis_jobs')
      .select('id,track_id,status,progress,error_message,created_at,started_at,completed_at')
      .eq('user_id', uid)
      .in('track_id', trackIds)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message || 'Unable to load jobs.');
    const out: Record<string, AnalysisJob> = {};
    for (const job of (data ?? []) as AnalysisJob[]) if (!out[job.track_id]) out[job.track_id] = job;
    return out;
  }

  /** Queues a GPU analysis. The live insert policy only accepts a fresh queued job for your own track. */
  async queue(track: MusaixTrack): Promise<AnalysisJob> {
    const uid = await this.userId();
    if (!track.audio_path || !track.audio_path.startsWith(`${uid}/`)) {
      throw new Error('This track has no audio in your private library, so the worker has nothing to analyze.');
    }
    const { data, error } = await this.client
      .from('musaix_analysis_jobs')
      .insert({ user_id: uid, track_id: track.id, status: 'queued', progress: 0, input_path: track.audio_path })
      .select('id,track_id,status,progress,error_message,created_at,started_at,completed_at')
      .single();
    if (error || !data) throw new Error(error?.message || 'Unable to queue the analysis.');
    return data as AnalysisJob;
  }

  async analysis(trackId: string): Promise<Analysis | null> {
    const { data, error } = await this.client
      .from('musaix_mir_analyses')
      .select('id,created_at,analyzer_version,features,limitations')
      .eq('track_id', trackId)
      .eq('analyzer', ANALYZER)
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message || 'Unable to load the analysis.');
    const row = data?.[0];
    if (!row) return null;
    const features = { ...((row.features ?? {}) as Features & { clap_embedding?: unknown }) };
    delete features.clap_embedding;
    return {
      id: row.id,
      created_at: row.created_at,
      analyzer_version: row.analyzer_version,
      features,
      limitations: Array.isArray(row.limitations) ? (row.limitations as string[]) : [],
    };
  }

  /** Suno songs whose lyrics overlap with this transcript. */
  async lyricMatches(lyrics: string): Promise<LyricMatch[]> {
    const kw = keywords(lyrics);
    if (kw.length < 2) return [];
    const { data, error } = await this.client
      .from('suno_songs')
      .select('id,title,lyrics')
      .textSearch('lyrics_tsv', kw.join(' or '), { config: 'english', type: 'websearch' })
      .limit(300);
    if (error) throw new Error(error.message || 'Unable to search your Suno lyrics.');
    return rankLyricMatches(lyrics, (data ?? []) as { id: string; title: string | null; lyrics: string | null }[]);
  }

  async saveNotes(track: MusaixTrack, notes: ReleaseNotes): Promise<MusaixTrack> {
    const uid = await this.userId();
    const current = (track.metadata && typeof track.metadata === 'object' && !Array.isArray(track.metadata) ? track.metadata : {}) as Record<string, unknown>;
    const metadata = {
      ...current,
      release_notes: { markdown: notes.markdown, checklist: notes.checklist, saved_at: new Date().toISOString(), written_by: 'musaix-release-agent' },
    };
    const { data, error } = await this.client
      .from('musaix_tracks')
      .update({ metadata, updated_at: new Date().toISOString() })
      .eq('id', track.id)
      .eq('user_id', uid)
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message || 'Unable to save the notes.');
    return data as MusaixTrack;
  }
}

export function savedNotes(track: MusaixTrack | null | undefined): ReleaseNotes | null {
  const meta = track?.metadata;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  const notes = (meta as Record<string, unknown>).release_notes as ReleaseNotes | undefined;
  if (!notes || typeof notes.markdown !== 'string') return null;
  return { markdown: notes.markdown, checklist: Array.isArray(notes.checklist) ? notes.checklist : [], saved_at: notes.saved_at };
}
