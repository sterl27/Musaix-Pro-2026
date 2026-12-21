import { loadTrackFromUrl } from '@/lib/suno/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return respond(new URL(request.url).searchParams.get('url'));
}

export async function POST(request: Request) {
  let payload: unknown = null;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ track: null, error: 'Paste a public Suno song link.' }, { status: 400 });
  }
  const url = payload && typeof payload === 'object' && 'url' in payload ? (payload as { url: unknown }).url : null;
  return respond(url);
}

async function respond(url: unknown) {
  const result = await loadTrackFromUrl(url);
  const status = result.track ? 200 : result.error?.includes('Paste a public') ? 400 : 404;
  return Response.json(result, { status: result.track ? 200 : status });
}
