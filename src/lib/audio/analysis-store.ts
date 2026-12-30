import type { SupabaseClient } from '@supabase/supabase-js';
import type { MusaixAudioReport } from '@/types/musaix-supabase';
import {
  ANALYSIS_REPORT_VERSION,
  ANALYSIS_SKILL,
  parseMeasurement,
  parseSummary,
  type MusaixSummaryState,
  type MusaixTrackReport
} from './analysis-contract';

function asSummary(value: unknown): MusaixSummaryState {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (record.status === 'ready') {
      const text = parseSummary(record.text);
      if (text && typeof record.provider === 'string' && typeof record.model === 'string') {
        return { status: 'ready', provider: record.provider, model: record.model, text };
      }
    }
    if (record.status === 'unavailable' && typeof record.reason === 'string') {
      return { status: 'unavailable', reason: record.reason };
    }
  }
  return { status: 'unavailable', reason: 'This report has no stored AI summary.' };
}

export function reportFromRow(row: MusaixAudioReport, title: string): MusaixTrackReport | null {
  const measurement = parseMeasurement(row.raw_report);
  if (!measurement) return null;
  return {
    id: row.id,
    trackId: row.track_id,
    title,
    createdAt: row.created_at,
    measurement,
    summary: asSummary(row.summary)
  };
}

export async function latestTrackReport(
  client: SupabaseClient,
  userId: string,
  trackId: string,
  title: string
): Promise<MusaixTrackReport | null> {
  const { data, error } = await client
    .from('musaix_audio_reports')
    .select('*')
    .eq('user_id', userId)
    .eq('track_id', trackId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message || 'Unable to load the saved report.');
  if (!data) return null;
  return reportFromRow(data as MusaixAudioReport, title);
}

export async function saveTrackReport(
  client: SupabaseClient,
  input: {
    userId: string;
    trackId: string;
    title: string;
    measurement: NonNullable<ReturnType<typeof parseMeasurement>>;
    summary: MusaixSummaryState;
    existingTempoBpm?: number | null;
  }
): Promise<MusaixTrackReport> {
  const { data, error } = await client
    .from('musaix_audio_reports')
    .insert({
      user_id: input.userId,
      track_id: input.trackId,
      report_version: ANALYSIS_REPORT_VERSION,
      skill: ANALYSIS_SKILL,
      summary: input.summary,
      mix_critique: {},
      alic3x_observations: [],
      raw_report: input.measurement
    })
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Unable to save the analysis report.');

  const trackPatch: { duration_sec: number; status: 'analyzed'; tempo_bpm?: number } = {
    duration_sec: input.measurement.duration_seconds,
    status: 'analyzed'
  };
  const measuredTempo = input.measurement.metrics.tempo_bpm;
  if (input.existingTempoBpm == null && measuredTempo > 0) {
    trackPatch.tempo_bpm = measuredTempo;
  }

  await client
    .from('musaix_tracks')
    .update(trackPatch)
    .eq('id', input.trackId)
    .eq('user_id', input.userId);

  const report = reportFromRow(data as MusaixAudioReport, input.title);
  if (!report) throw new Error('The saved report could not be read back.');
  return report;
}

export async function updateTrackReportSummary(
  client: SupabaseClient,
  input: { userId: string; reportId: string; title: string; summary: MusaixSummaryState }
): Promise<MusaixTrackReport> {
  const { data, error } = await client
    .from('musaix_audio_reports')
    .update({ summary: input.summary })
    .eq('id', input.reportId)
    .eq('user_id', input.userId)
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Unable to store the summary.');
  const report = reportFromRow(data as MusaixAudioReport, input.title);
  if (!report) throw new Error('The updated report could not be read back.');
  return report;
}

export async function recordExport(
  client: SupabaseClient,
  input: { userId: string; trackId: string; reportId: string; format: 'json' | 'markdown'; filename: string }
): Promise<void> {
  const { error } = await client.from('musaix_report_exports').insert({
    user_id: input.userId,
    track_id: input.trackId,
    report_id: input.reportId,
    export_type: input.format,
    filename: input.filename,
    metadata: { source: 'core-loop' }
  });
  if (error) throw new Error(error.message || 'Unable to record the export.');
}
