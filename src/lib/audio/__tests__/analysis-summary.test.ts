import { describe, expect, it } from 'vitest';
import { summarizeMeasurement, summaryProvider } from '../analysis-summary';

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
  it('does not invent a summary when no model key is configured', async () => {
    expect(summaryProvider({})).toBeNull();
    const summary = await summarizeMeasurement(measurement, 'Night sketch', {});
    expect(summary.status).toBe('unavailable');
    if (summary.status === 'unavailable') {
      expect(summary.reason).toMatch(/No model key is configured/);
    }
  });

  it('does not start a model call when the request has no time left', async () => {
    const summary = await summarizeMeasurement(measurement, 'Night sketch', { AI_GATEWAY_API_KEY: 'gateway' }, 200);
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
});
