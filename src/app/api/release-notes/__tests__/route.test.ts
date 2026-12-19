import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, fakeWorker } from '@/test/fake-supabase';

const OWNER = '11111111-1111-4111-8111-111111111111';
const TRACK = '22222222-2222-4222-8222-222222222222';

const mocks = vi.hoisted(() => ({ supabaseEnv: vi.fn(), createClient: vi.fn() }));
vi.mock('@/lib/supabase/env', () => ({ supabaseEnv: mocks.supabaseEnv }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));

import { POST } from '@/app/api/release-notes/route';
import { parseNotes } from '@/lib/release/notes';

const req = (body: unknown = { trackId: TRACK }) =>
  new Request('https://sterlai.com/api/release-notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function analyzedDb() {
  const { client, db } = fakeSupabase(OWNER, {
    musaix_tracks: [
      { id: TRACK, user_id: OWNER, title: 'Night Shift', audio_path: `${OWNER}/a.wav`, created_at: '2026-12-19T00:00:00Z', metadata: {} },
      { id: 'other', user_id: OWNER, title: 'Cold Block', tempo_bpm: 130, estimated_key: 'F minor', created_at: '2026-12-01T00:00:00Z' },
    ],
    musaix_analysis_jobs: [{ id: 'j1', user_id: OWNER, track_id: TRACK, status: 'queued', progress: 0, created_at: '2026-12-19T00:00:00Z' }],
    suno_songs: [{ id: 's1', title: 'Quiet City', lyrics: 'Streets too quiet when the city sleep\nanother line' }],
  });
  const worker = fakeWorker(db);
  worker.claim();
  worker.finish();
  return client;
}

describe('POST /api/release-notes', () => {
  const env = { ...process.env };
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mocks.supabaseEnv.mockReturnValue({ url: 'https://example.supabase.co', key: 'k' });
    process.env.MUSAIX_OWNER_USER_ID = OWNER;
    process.env.AI_GATEWAY_API_KEY = 'test-key';
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...env };
  });

  it('refuses signed-out callers', async () => {
    mocks.createClient.mockResolvedValue(fakeSupabase(null).client);
    expect((await POST(req())).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses anyone but the owner, and fails closed when the owner id is unset', async () => {
    mocks.createClient.mockResolvedValue(fakeSupabase('33333333-3333-4333-8333-333333333333').client);
    expect((await POST(req())).status).toBe(403);
    delete process.env.MUSAIX_OWNER_USER_ID;
    mocks.createClient.mockResolvedValue(fakeSupabase(OWNER).client);
    expect((await POST(req())).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('needs a finished analysis before spending a model call', async () => {
    mocks.createClient.mockResolvedValue(
      fakeSupabase(OWNER, { musaix_tracks: [{ id: TRACK, user_id: OWNER, title: 'Night Shift', created_at: 'x' }] }).client,
    );
    expect((await POST(req())).status).toBe(409);
    expect((await POST(req({ trackId: 'nope' }))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the measurements to the cheap model and returns parsed notes', async () => {
    mocks.createClient.mockResolvedValue(analyzedDb());
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: '```json\n{"markdown":"## Night Shift","checklist":["Proofread lyrics"]}\n```' } }] })),
    );
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ markdown: '## Night Shift', checklist: [{ item: 'Proofread lyrics', done: false }] });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.model).toBe('deepseek/deepseek-v4-flash');
    const context = JSON.parse(body.messages[1].content);
    expect(context.measured.tempo_bpm).toBe(131);
    expect(context.tempo_key_neighbors[0].title).toBe('Cold Block');
    expect(context.suno_lyric_matches[0].title).toBe('Quiet City');
    expect(JSON.stringify(context)).not.toContain('clap_embedding');
  });
});

describe('parseNotes', () => {
  it('rejects empty or malformed output', () => {
    expect(parseNotes('not json')).toBeNull();
    expect(parseNotes('{"markdown":""}')).toBeNull();
    expect(parseNotes({})).toBeNull();
  });
});
