import { parseHandle } from '@/lib/suno/allowlist';
import { loadLibrary } from '@/lib/suno/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const handle = parseHandle(new URL(request.url).searchParams.get('handle'));
  if (typeof handle !== 'string') {
    return Response.json({ account: null, tracks: [], error: handle.error }, { status: 400 });
  }
  const library = await loadLibrary(handle);
  return Response.json(library, { status: 200 });
}
