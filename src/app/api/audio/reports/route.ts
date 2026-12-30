import { latestTrackReport } from '@/lib/audio/analysis-store';
import { signedInAudioUser, unauthorized } from '@/lib/audio/analysis-session';
import type { MusaixTrack } from '@/types/musaix-supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await signedInAudioUser();
  if (!session) return unauthorized();

  const trackId = new URL(request.url).searchParams.get('trackId')?.trim() ?? '';
  if (!trackId) return Response.json({ error: 'Send a track id.' }, { status: 400 });

  const { data, error } = await session.client
    .from('musaix_tracks')
    .select('*')
    .eq('id', trackId)
    .eq('user_id', session.user.id)
    .maybeSingle();
  if (error) return Response.json({ error: 'Unable to load that track.' }, { status: 500 });
  const track = data as MusaixTrack | null;
  if (!track || track.user_id !== session.user.id) return Response.json({ error: 'You do not have access to this track.' }, { status: 404 });

  try {
    const report = await latestTrackReport(session.client, session.user.id, track.id, track.title);
    return Response.json({ report });
  } catch (caught) {
    return Response.json({ error: caught instanceof Error ? caught.message : 'Unable to load the report.' }, { status: 500 });
  }
}
