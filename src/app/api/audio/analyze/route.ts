import { AUDIO_BUCKET, MAX_ANALYSIS_BYTES, ownedAudioPath } from '@/lib/audio/analysis-contract';
import { signedInAudioUser, unauthorized } from '@/lib/audio/analysis-session';
import { saveTrackReport } from '@/lib/audio/analysis-store';
import { summarizeMeasurement } from '@/lib/audio/analysis-summary';
import { AudioApiError, measureAudioFile } from '@/lib/audio/audio-api';
import type { MusaixTrack } from '@/types/musaix-supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request) {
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

  const filename = track.audio_path.endsWith('.mp3') ? `${track.title || 'track'}.mp3` : `${track.title || 'track'}.wav`;

  try {
    const measurement = await measureAudioFile(download.data, filename);
    const summary = await summarizeMeasurement(measurement, track.title);
    const report = await saveTrackReport(session.client, {
      userId: session.user.id,
      trackId: track.id,
      title: track.title,
      measurement,
      summary
    });
    return Response.json({ report });
  } catch (caught) {
    await session.client.from('musaix_tracks').update({ status: 'failed' }).eq('id', track.id).eq('user_id', session.user.id);
    if (caught instanceof AudioApiError) return jsonError(caught.message, caught.status);
    return jsonError(caught instanceof Error ? caught.message : 'Analysis failed.', 500);
  }
}
