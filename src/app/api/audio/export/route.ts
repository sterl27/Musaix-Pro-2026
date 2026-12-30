import { exportReportJson, exportReportMarkdown, reportFilename } from '@/lib/audio/analysis-export';
import { signedInAudioUser, unauthorized } from '@/lib/audio/analysis-session';
import { latestTrackReport, recordExport } from '@/lib/audio/analysis-store';
import type { MusaixTrack } from '@/types/musaix-supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await signedInAudioUser();
  if (!session) return unauthorized();

  const url = new URL(request.url);
  const trackId = url.searchParams.get('trackId')?.trim() ?? '';
  const format = url.searchParams.get('format') === 'markdown' ? 'markdown' : 'json';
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
    if (!report) return Response.json({ error: 'Analyze this track before exporting a report.' }, { status: 404 });
    const filename = reportFilename(track.id, format);
    await recordExport(session.client, {
      userId: session.user.id,
      trackId: track.id,
      reportId: report.id,
      format,
      filename
    });
    const body = format === 'markdown' ? exportReportMarkdown(report) : exportReportJson(report);
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': format === 'markdown' ? 'text/markdown; charset=utf-8' : 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store'
      }
    });
  } catch (caught) {
    return Response.json({ error: caught instanceof Error ? caught.message : 'Unable to export the report.' }, { status: 500 });
  }
}
