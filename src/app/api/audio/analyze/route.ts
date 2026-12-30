import { AUDIO_BUCKET, MAX_ANALYSIS_BYTES, ownedAudioPath, storedAudioFilename } from '@/lib/audio/analysis-contract';
import { signedInAudioUser, unauthorized } from '@/lib/audio/analysis-session';
import { saveTrackReport, updateTrackReportSummary } from '@/lib/audio/analysis-store';
import { summarizeMeasurement } from '@/lib/audio/analysis-summary';
import { AudioApiError, MIN_MEASURE_TIMEOUT_MS, measureAudioFile } from '@/lib/audio/audio-api';
import type { MusaixTrack } from '@/types/musaix-supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const ROUTE_BUDGET_MS = maxDuration * 1000;
const SAVE_BUFFER_MS = 8_000;

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

function remainingAfterSaveBufferMs(startedAt: number): number {
  return ROUTE_BUDGET_MS - (Date.now() - startedAt) - SAVE_BUFFER_MS;
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const session = await signedInAudioUser();
  if (!session) return unauthorized();

  let trackId = '';
  try {
    const body = await request.json() as { trackId?: unknown };
    trackId = typeof body.trackId === 'string' ? body.trackId.trim() : '';
  } catch {
    return jsonError('Send a track id.', 400);
  }
  if (!trackId) return jsonError('Send a track id.', 400);

  const { data, error } = await session.client
    .from('musaix_tracks')
    .select('*')
    .eq('id', trackId)
    .eq('user_id', session.user.id)
    .maybeSingle();
  if (error) return jsonError('Unable to load that track.', 500);
  const track = data as MusaixTrack | null;
  if (!track || track.user_id !== session.user.id) return jsonError('You do not have access to this track.', 404);
  if (!ownedAudioPath(track.audio_path, session.user.id)) return jsonError('Track path is outside your private library.', 403);

  const download = await session.client.storage.from(AUDIO_BUCKET).download(track.audio_path);
  if (download.error || !download.data) return jsonError('Unable to read the stored audio.', 502);
  if (download.data.size > MAX_ANALYSIS_BYTES) return jsonError('Audio must be 100 MB or smaller.', 413);

  const filename = storedAudioFilename(track.audio_path, track.title || 'track');
  if (!filename) return jsonError('This stored file type cannot be measured.', 415);

  const measureTimeoutMs = remainingAfterSaveBufferMs(startedAt);
  if (measureTimeoutMs < MIN_MEASURE_TIMEOUT_MS) {
    return jsonError('Analysis ran out of time before measurement could start. No metrics were invented.', 504);
  }

  let measured = false;
  try {
    const measurement = await measureAudioFile(download.data, filename, { timeoutMs: measureTimeoutMs });
    measured = true;
    const saved = await saveTrackReport(session.client, {
      userId: session.user.id,
      trackId: track.id,
      title: track.title,
      measurement,
      existingTempoBpm: track.tempo_bpm,
      summary: {
        status: 'unavailable',
        reason: 'Metrics are saved. A summary was not generated yet.'
      }
    });

    const summary = await summarizeMeasurement(measurement, track.title, process.env, remainingAfterSaveBufferMs(startedAt));
    try {
      const report = await updateTrackReportSummary(session.client, {
        userId: session.user.id,
        reportId: saved.id,
        title: track.title,
        summary
      });
      return Response.json({ report });
    } catch {
      return Response.json({
        report: {
          ...saved,
          summary: summary.status === 'ready'
            ? { status: 'unavailable', reason: 'Metrics are saved. The summary could not be stored.' }
            : summary
        }
      });
    }
  } catch (caught) {
    const fileRejected = caught instanceof AudioApiError && (caught.status === 400 || caught.status === 413 || caught.status === 415);
    if (!measured && fileRejected && track.status !== 'analyzed') {
      try {
        await session.client.from('musaix_tracks').update({ status: 'failed' }).eq('id', track.id).eq('user_id', session.user.id);
      } catch {
        // Keep the original analysis error if the status write fails.
      }
    }
    if (caught instanceof AudioApiError) return jsonError(caught.message, caught.status);
    return jsonError(caught instanceof Error ? caught.message : 'Analysis failed.', 500);
  }
}
