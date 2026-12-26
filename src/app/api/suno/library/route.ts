import { parseHandle } from '@/lib/suno/allowlist';
import { loadLibrary } from '@/lib/suno/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LIBRARY_CACHE_CONTROL = 'public, s-maxage=120, stale-while-revalidate=600';

export async function GET(request: Request) {
  const handle = parseHandle(new URL(request.url).searchParams.get('handle'));
  if (typeof handle !== 'string') {
    return Response.json({ account: null, tracks: [], error: handle.error }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const library = await loadLibrary(handle);
  // A public profile changes slowly and a cold read walks up to 25 Suno pages,
  // so let the CDN serve it. Responses with an error are never cached.
  const headers = library.error ? { 'Cache-Control': 'no-store' } : { 'Cache-Control': LIBRARY_CACHE_CONTROL };
  return Response.json(library, { status: 200, headers });
}
