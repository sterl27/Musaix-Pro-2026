import { importSunoTrack } from '@/lib/lyric-map/suno/import';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ONE = 'Send one Suno song link.';

export function GET() {
  return Response.json({ error: 'Send the song link with POST.' }, { status: 405 });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 2000) return Response.json({ error: ONE }, { status: 400 });
    body = JSON.parse(text) as unknown;
  } catch {
    return Response.json({ error: ONE }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: ONE }, { status: 400 });
  const record = body as Record<string, unknown>;
  if ('urls' in record || 'links' in record) return Response.json({ error: ONE }, { status: 400 });
  if (typeof record.url !== 'string' || record.url.includes('\n') || record.url.includes('\r')) {
    return Response.json({ error: ONE }, { status: 400 });
  }
  const result = await importSunoTrack(record.url, { fetchImpl: fetch });
  if (!result.ok) {
    const status = result.error.startsWith('Only public') ? 400 : 422;
    return Response.json({ error: result.error }, { status });
  }
  return Response.json({ track: result.track });
}
