import { isUuid, SunoUrlError } from '@/lib/suno/allowlist';
import { loadPlayableAudio } from '@/lib/suno/client';
import { SunoRequestError } from '@/lib/suno/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id')?.toLowerCase() ?? '';
  if (!isUuid(id)) {
    return Response.json({ error: 'That clip id is not valid.' }, { status: 400 });
  }

  try {
    const audio = await loadPlayableAudio(id);
    const range = parseRange(request.headers.get('range'), audio.body.length);
    if (range === 'invalid') {
      return new Response(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${audio.body.length}`,
          'Accept-Ranges': 'bytes'
        }
      });
    }

    const bytes = range ? audio.body.subarray(range.start, range.end + 1) : audio.body;
    const body = new Uint8Array(bytes);
    const headers = new Headers({
      'Content-Type': audio.contentType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=120',
      'Content-Length': String(body.length)
    });
    if (range) {
      headers.set('Content-Range', `bytes ${range.start}-${range.end}/${audio.body.length}`);
      return new Response(body, { status: 206, headers });
    }
    return new Response(body, { status: 200, headers });
  } catch (error) {
    const status = error instanceof SunoRequestError ? error.statusCode ?? 502 : error instanceof SunoUrlError ? 400 : 502;
    // Only our own Suno errors carry a message written for people; anything else stays generic.
    const message =
      error instanceof SunoRequestError || error instanceof SunoUrlError ? error.message : 'Could not stream that Suno clip.';
    if (status >= 500) console.error('[suno/stream]', error);
    return Response.json({ error: message }, { status });
  }
}

function parseRange(header: string | null, size: number): { start: number; end: number } | 'invalid' | null {
  if (!header) return null;
  const match = header.match(/^bytes=(\d*)-(\d*)$/);
  if (!match) return 'invalid';
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || start >= size) return 'invalid';
  return { start, end: Math.min(end, size - 1) };
}
