import { afterEach, describe, expect, it, vi } from 'vitest';
import { summarizeMeasurement, summaryContradictsMeasurement, summaryProvider } from '../analysis-summary';

const measurement = {
  filename: 'tone.wav',
  sample_rate: 22050,
  duration_seconds: 1,
  metrics: {
    rms_mean: 0.2,
    rms_max: 0.4,
    zero_crossing_rate_mean: 0.05,
    spectral_centroid_mean: 1000,
    spectral_rolloff_mean: 2000,
    tempo_bpm: 120,
    chroma_mean: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  }
};

describe('analysis summary', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not invent a summary when no model key is configured', async () => {
    expect(summaryProvider({})).toBeNull();
    const summary = await summarizeMeasurement(measurement, {});
    expect(summary.status).toBe('unavailable');
    if (summary.status === 'unavailable') {
      expect(summary.reason).toMatch(/No model key is configured/);
    }
  });

  it('does not start a model call when the request has no time left', async () => {
    const summary = await summarizeMeasurement(measurement, { AI_GATEWAY_API_KEY: 'gateway' }, 200);
    expect(summary).toEqual({
      status: 'unavailable',
      reason: 'The request ran out of time before a summary could be generated. Metrics are saved.'
    });
  });

  it('prefers AI Gateway, then Gemini, then OpenAI', () => {
    expect(summaryProvider({ AI_GATEWAY_API_KEY: 'gateway' })?.provider).toBe('gateway');
    expect(summaryProvider({ GOOGLE_GENERATIVE_AI_API_KEY: 'gemini' })?.provider).toBe('gemini');
    expect(summaryProvider({ OPENAI_API_KEY: 'openai' })?.provider).toBe('openai');
  });

  it('sends only numeric measurement fields to the model', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({
        headline: 'Steady tone',
        overview: 'Tempo sits near 120 BPM.',
        notes: ['RMS mean is 0.2.']
      }) } }]
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const summary = await summarizeMeasurement(measurement, { AI_GATEWAY_API_KEY: 'gateway' });
    expect(summary.status).toBe('ready');
    const call = fetchMock.mock.calls.at(0) as [RequestInfo, RequestInit] | undefined;
    const body = JSON.parse(String(call?.[1]?.body ?? '{}')) as { messages: Array<{ content: string }> };
    const prompt = body.messages[1]?.content ?? '';
    expect(prompt).not.toContain('tone.wav');
    expect(prompt).not.toContain('filename');
    expect(prompt).not.toContain('Night sketch');
    expect(JSON.parse(prompt).measurement.metrics.rms_mean).toBe(0.2);
  });

  it('keeps metrics and drops a summary that claims unmeasured loudness', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({
        headline: 'Loud master',
        overview: 'The track sits at -8 LUFS.',
        notes: ['True peak is -0.2 dBTP.']
      }) } }]
    }), { status: 200 })));
    const summary = await summarizeMeasurement(measurement, { AI_GATEWAY_API_KEY: 'gateway' });
    expect(summary).toEqual({
      status: 'unavailable',
      reason: 'The model summary contradicted the measured values. Metrics are unchanged.'
    });
  });

  it('rejects a summary that invents loudness or a different tempo', () => {
    expect(summaryContradictsMeasurement({
      headline: 'Loud master',
      overview: 'The track sits at -8 LUFS.',
      notes: ['Tempo is 120 BPM.']
    }, measurement)).toBe(true);
    expect(summaryContradictsMeasurement({
      headline: 'Steady click',
      overview: 'Tempo sits near 120 BPM.',
      notes: ['RMS mean is 0.2.']
    }, measurement)).toBe(false);
  });
});
