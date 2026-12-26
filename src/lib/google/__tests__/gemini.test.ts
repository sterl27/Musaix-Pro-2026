// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GEMINI_MODEL, geminiConfig } from '@/lib/google/env';
import { GeminiError, generateJsonWithGemini, generateWithGemini } from '@/lib/google/gemini';

const config = { apiKey: 'test-key', model: 'gemini-test' };

function reply(text: string) {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
}

describe('geminiConfig', () => {
  it('is off without a key and defaults the model', () => {
    expect(geminiConfig({})).toBeNull();
    expect(geminiConfig({ GOOGLE_GENERATIVE_AI_API_KEY: ' k ' })).toEqual({ apiKey: 'k', model: DEFAULT_GEMINI_MODEL });
    expect(geminiConfig({ GOOGLE_GENERATIVE_AI_API_KEY: 'k', GEMINI_MODEL: 'gemini-x' })?.model).toBe('gemini-x');
  });
});

describe('generateWithGemini', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the key in a header, never in the URL', async () => {
    fetchMock.mockResolvedValue(reply('hello'));
    await expect(generateWithGemini({ prompt: 'hi', system: 'be brief', temperature: 0.2 }, config)).resolves.toBe('hello');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');
    expect(String(url)).not.toContain('test-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
    const body = JSON.parse(init.body);
    expect(body.systemInstruction.parts[0].text).toBe('be brief');
    expect(body.generationConfig).toEqual({ temperature: 0.2 });
  });

  it('asks for JSON and parses it', async () => {
    fetchMock.mockResolvedValue(reply('{"style_prompt":"dark piano"}'));
    await expect(generateJsonWithGemini({ prompt: 'x' }, config)).resolves.toEqual({ style_prompt: 'dark piano' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).generationConfig.responseMimeType).toBe('application/json');
  });

  it('fails clearly when unconfigured, on errors, on blocks and on non-JSON', async () => {
    await expect(generateWithGemini({ prompt: 'x' }, null)).rejects.toBeInstanceOf(GeminiError);
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 429 }));
    await expect(generateWithGemini({ prompt: 'x' }, config)).rejects.toMatchObject({ status: 429 });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } })));
    await expect(generateWithGemini({ prompt: 'x' }, config)).rejects.toThrow('SAFETY');

    fetchMock.mockResolvedValueOnce(reply('not json'));
    await expect(generateJsonWithGemini({ prompt: 'x' }, config)).rejects.toThrow('not JSON');
  });
});
