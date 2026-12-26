// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const supabase = vi.hoisted(() => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u', is_anonymous: false } }, error: null }) }
  }))
}));
vi.mock('@/lib/supabase/server', () => supabase);

import { POST } from '@/app/api/generate-prompt/route';

const live = {
  style_prompt: 'dark piano',
  structure_prompt: 'intro, verse',
  vocal_direction: 'close',
  production_notes: 'felt piano',
  negative_prompt: 'no drums'
};

function request() {
  return new Request('https://sterlai.com/api/generate-prompt', { method: 'POST', body: JSON.stringify({ reference: 'night drive' }) });
}

describe('generate-prompt providers', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'pk');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('keeps AI Gateway as the default provider', async () => {
    vi.stubEnv('AI_GATEWAY_API_KEY', 'gw');
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'g');
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(live) } }] })));
    const response = await POST(request());
    expect(fetchMock.mock.calls[0][0]).toBe('https://ai-gateway.vercel.sh/v1/chat/completions');
    expect(response.headers.get('X-Musaix-Prompt-Source')).toBe('live');
  });

  it('uses Gemini when MUSAIX_PROMPT_PROVIDER=gemini', async () => {
    vi.stubEnv('MUSAIX_PROMPT_PROVIDER', 'gemini');
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'g');
    vi.stubEnv('AI_GATEWAY_API_KEY', 'gw');
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(live) }] } }] })));
    const response = await POST(request());
    expect(String(fetchMock.mock.calls[0][0])).toContain('generativelanguage.googleapis.com');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(response.headers.get('X-Musaix-Prompt-Source')).toBe('live');
    expect(await response.json()).toEqual(live);
  });

  it('returns the stock prompt when Gemini answers JSON of the wrong shape', async () => {
    vi.stubEnv('MUSAIX_PROMPT_PROVIDER', 'gemini');
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'g');
    for (const text of ['{}', JSON.stringify({ ...live, negative_prompt: ['no drums'] }), '[]']) {
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })));
      const response = await POST(request());
      expect(response.headers.get('X-Musaix-Prompt-Source')).toBe('fallback');
    }
  });

  it('returns the labeled stock prompt when Gemini has no key or fails, without trying the gateway', async () => {
    vi.stubEnv('MUSAIX_PROMPT_PROVIDER', 'gemini');
    vi.stubEnv('AI_GATEWAY_API_KEY', 'gw');
    let response = await POST(request());
    expect(response.headers.get('X-Musaix-Prompt-Source')).toBe('fallback');
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'g');
    fetchMock.mockResolvedValue(new Response('{}', { status: 500 }));
    response = await POST(request());
    expect(response.headers.get('X-Musaix-Prompt-Source')).toBe('fallback');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
