import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  supabaseEnv: vi.fn<() => { url: string; key: string } | null>(),
  createClient: vi.fn(),
  getUser: vi.fn()
}));

vi.mock('@/lib/supabase/env', () => ({
  supabaseEnv: mocks.supabaseEnv
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient
}));

import { POST } from '@/app/api/generate-prompt/route';

function makeRequest(payload: unknown = { reference: { title: 'Test Song' } }) {
  return new Request('https://sterlai.com/api/generate-prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

describe('POST /api/generate-prompt', () => {
  const originalApiKey = process.env.AI_GATEWAY_API_KEY;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mocks.supabaseEnv.mockReset().mockReturnValue({ url: 'https://example.supabase.co', key: 'sb-publishable-key' });
    mocks.getUser.mockReset();
    mocks.createClient.mockReset().mockResolvedValue({ auth: { getUser: mocks.getUser } });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    process.env.AI_GATEWAY_API_KEY = 'test-gateway-key';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalApiKey === undefined) {
      delete process.env.AI_GATEWAY_API_KEY;
    } else {
      process.env.AI_GATEWAY_API_KEY = originalApiKey;
    }
  });

  it('rejects unauthenticated requests with 401 JSON before calling the AI provider', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });

    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toEqual({ error: 'Sign in required.' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects requests when Supabase auth returns an error', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'Invalid session' } });

    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Sign in required.' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects anonymous guest sessions with 401 before calling the AI provider', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'anon-1', is_anonymous: true } }, error: null });

    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Sign in required.' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails closed with 401 when Supabase env is not configured', async () => {
    mocks.supabaseEnv.mockReturnValue(null);

    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Sign in required.' });
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('allows signed-in requests and returns the generated prompt from AI Gateway', async () => {
    const generated = {
      style_prompt: 'Intimate acoustic ballad',
      structure_prompt: 'Intro, verse, chorus, outro',
      vocal_direction: 'Warm close vocal',
      production_notes: 'Dry room mic',
      negative_prompt: 'No drums'
    };

    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-123', is_anonymous: false } }, error: null });
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(generated) } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    );

    const payload = { reference: { title: 'Signed-in Song' }, constraints: 'acoustic only' };
    const response = await POST(makeRequest(payload));

    expect(response.status).toBe(200);
    expect(response.headers.get('X-Musaix-Prompt-Source')).toBe('live');
    expect(await response.json()).toEqual(generated);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://ai-gateway.vercel.sh/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-gateway-key',
          'Content-Type': 'application/json'
        })
      })
    );
  });

  it('returns the fallback prompt for signed-in users when AI_GATEWAY_API_KEY is unset', async () => {
    delete process.env.AI_GATEWAY_API_KEY;
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-123', is_anonymous: false } }, error: null });

    const response = await POST(makeRequest());
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.style_prompt).toContain('piano-only ballad');
    expect(response.headers.get('X-Musaix-Prompt-Source')).toBe('fallback');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('marks the fallback prompt when AI Gateway fails', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-123', is_anonymous: false } }, error: null });
    fetchMock.mockResolvedValue(new Response('upstream error', { status: 502 }));

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get('X-Musaix-Prompt-Source')).toBe('fallback');
  });

  it('uses the labeled stock prompt when AI Gateway cannot be reached or times out', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-123', is_anonymous: false } }, error: null });
    fetchMock.mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'));

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get('X-Musaix-Prompt-Source')).toBe('fallback');
    expect(fetchMock.mock.calls[0][1]).toHaveProperty('signal');
  });

  it('uses the stock prompt when the model answers in the wrong shape', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-123', is_anonymous: false } }, error: null });
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ style_prompt: 'Only one field' }) } }] }), { status: 200 })
    );

    const response = await POST(makeRequest());

    expect(response.headers.get('X-Musaix-Prompt-Source')).toBe('fallback');
  });

  it('answers 400 for a body that is not a JSON object, without calling the model', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-123', is_anonymous: false } }, error: null });
    const broken = new Request('https://sterlai.com/api/generate-prompt', { method: 'POST', body: '{not json' });

    expect((await POST(broken)).status).toBe(400);
    expect((await POST(makeRequest(['a', 'list']))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 413 for an oversized body, without calling the model', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-123', is_anonymous: false } }, error: null });

    const response = await POST(makeRequest({ notes: 'x'.repeat(20_000) }));

    expect(response.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
