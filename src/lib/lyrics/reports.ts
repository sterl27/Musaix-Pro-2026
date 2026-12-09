// Saved lyric analysis reports for signed-in, non-guest accounts.
// The analysis runs in the browser; a saved report keeps the lyrics, the tempo
// and a short summary, and is re-analyzed from the lyrics when opened.
import type { SupabaseClient } from '@supabase/supabase-js';
import { MAX_LYRICS_CHARS, sectionHeader, validBpm, type LyricAnalysis } from './analyze';

export const REPORTS_TABLE = 'musaix_lyric_reports';
export const MAX_TITLE_CHARS = 120;
export const REPORT_LIST_LIMIT = 50;
export const ANALYZER_VERSION = 1;
const COLUMNS = 'id, title, lyrics_text, bpm, summary, created_at';

export type ReportSummary = {
  lines: number;
  words: number;
  sections: number;
  rhymeDensity: number;
  vocabularyRichness: number;
  avgSyllablesPerLine: number;
  avgSyllablesPerBeat: number | null;
  feel: string | null;
};

export type LyricReport = {
  id: string;
  title: string;
  lyrics_text: string;
  bpm: number | null;
  summary: Partial<ReportSummary>;
  created_at: string;
};

type DbError = { code?: string; message?: string } | null;

export function reportSummary(analysis: LyricAnalysis): ReportSummary {
  const { stats, flow } = analysis;
  return {
    lines: stats.lines,
    words: stats.words,
    sections: stats.sections,
    rhymeDensity: stats.rhymeDensity,
    vocabularyRichness: stats.vocabularyRichness,
    avgSyllablesPerLine: stats.avgSyllablesPerLine,
    avgSyllablesPerBeat: flow?.avgSyllablesPerBeat ?? null,
    feel: flow?.feel ?? null,
  };
}

/** A title from the first lyric line that isn't a section header, cut to fit. */
export function defaultTitle(text: string): string {
  const line = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !sectionHeader(l)) ?? '';
  const clean = line.replace(/\s+/g, ' ');
  if (!clean) return 'Untitled lyrics';
  return clean.length > 60 ? `${clean.slice(0, 57).trimEnd()}…` : clean;
}

function reportError(error: DbError, fallback: string): Error {
  if (error?.code === '42P01' || error?.code === 'PGRST205') return new Error('Saving reports isn’t switched on yet.');
  if (error?.code === '42501') return new Error('Only a signed-in account can keep reports. Guest sessions can’t.');
  if (error?.code === '23514') return new Error('That report is outside what can be saved. Check the title and lyrics.');
  return new Error(fallback);
}

export class LyricReportRepository {
  constructor(private readonly client: SupabaseClient) {}

  async list(): Promise<LyricReport[]> {
    const { data, error } = await this.client
      .from(REPORTS_TABLE)
      .select(COLUMNS)
      .order('created_at', { ascending: false })
      .limit(REPORT_LIST_LIMIT);
    if (error) throw reportError(error, 'Your saved reports couldn’t load. Try again in a moment.');
    return (data ?? []) as LyricReport[];
  }

  async save(input: { title: string; lyrics: string; bpm: number | null; analysis: LyricAnalysis }): Promise<LyricReport> {
    const lyrics = input.lyrics.trim();
    if (!lyrics || !input.analysis.lines.length) throw new Error('Add some lyrics before saving.');
    if (lyrics.length > MAX_LYRICS_CHARS) throw new Error(`Keep lyrics under ${MAX_LYRICS_CHARS.toLocaleString('en-US')} characters to save them.`);
    const title = (input.title.trim() || defaultTitle(lyrics)).slice(0, MAX_TITLE_CHARS);
    const { data: auth, error: authError } = await this.client.auth.getUser();
    if (authError || !auth.user) throw new Error('Sign in to save reports.');
    if (auth.user.is_anonymous) throw new Error('Only a signed-in account can keep reports. Guest sessions can’t.');
    const bpm = validBpm(input.bpm);
    const { data, error } = await this.client
      .from(REPORTS_TABLE)
      .insert({
        user_id: auth.user.id,
        title,
        lyrics_text: lyrics,
        bpm: bpm === null ? null : Math.round(bpm * 10) / 10,
        summary: reportSummary(input.analysis),
        analyzer_version: ANALYZER_VERSION,
      })
      .select(COLUMNS)
      .single();
    if (error || !data) throw reportError(error, 'The report didn’t save. Your lyrics are still here, so try again.');
    return data as LyricReport;
  }

  async remove(id: string): Promise<void> {
    const { data, error } = await this.client.from(REPORTS_TABLE).delete().eq('id', id).select('id');
    if (error) throw reportError(error, 'That report couldn’t be deleted. Try again in a moment.');
    if (!data?.length) throw new Error('That report is already gone. Reload to refresh the list.');
  }
}
