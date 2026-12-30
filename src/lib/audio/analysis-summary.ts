import { generateJsonWithGemini } from '@/lib/google/gemini';
import { geminiConfig } from '@/lib/google/env';
import { measuredTempoBpm, parseSummary, type MusaixAnalysisMeasurement, type MusaixAnalysisSummary, type MusaixSummaryState } from './analysis-contract';

const SYSTEM_PROMPT =
  'You write a short producer note from measured audio metrics. Use only the numbers in the JSON. Do not invent tempo, key, loudness, LUFS, genre, lyrics, or structure that is not in the metrics. Do not name any recording artist. Return JSON with headline (string), overview (string), and notes (array of 2 to 4 short strings).';

type SummaryProviderName = 'gateway' | 'gemini' | 'openai';
type SummaryProvider = { provider: SummaryProviderName; model: string };

function analysisModel(env: Record<string, string | undefined> = process.env): string {
  return env.MUSAIX_MODEL?.trim() || 'openai/gpt-5.5';
}

export function summaryProvider(env: Record<string, string | undefined> = process.env): SummaryProvider | null {
  if (env.AI_GATEWAY_API_KEY?.trim()) return { provider: 'gateway', model: analysisModel(env) };
  const gemini = geminiConfig(env);
  if (gemini) return { provider: 'gemini', model: gemini.model };
  if (env.OPENAI_API_KEY?.trim()) return { provider: 'openai', model: env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini' };
  return null;
}

function summaryMetrics(measurement: MusaixAnalysisMeasurement) {
  return {
    sample_rate: measurement.sample_rate,
    duration_seconds: measurement.duration_seconds,
    metrics: {
      rms_mean: measurement.metrics.rms_mean,
      rms_max: measurement.metrics.rms_max,
      zero_crossing_rate_mean: measurement.metrics.zero_crossing_rate_mean,
      spectral_centroid_mean: measurement.metrics.spectral_centroid_mean,
      spectral_rolloff_mean: measurement.metrics.spectral_rolloff_mean,
      tempo_bpm: measuredTempoBpm(measurement.metrics.tempo_bpm),
      chroma_mean: measurement.metrics.chroma_mean
    }
  };
}

function userPrompt(measurement: MusaixAnalysisMeasurement): string {
  return JSON.stringify({
    instruction: 'Interpret these verified measurements only.',
    measurement: summaryMetrics(measurement)
  });
}

export function summaryContradictsMeasurement(text: MusaixAnalysisSummary, measurement: MusaixAnalysisMeasurement): boolean {
  const prose = [text.headline, text.overview, ...text.notes].join('\n');
  if (/\bLUFS\b/i.test(prose) || /true[\s-]?peak/i.test(prose) || /\bdBTP\b/i.test(prose)) return true;
  const tempo = measuredTempoBpm(measurement.metrics.tempo_bpm);
  const claimed = [...prose.matchAll(/(\d+(?:\.\d+)?)\s*BPM/gi)].map(match => Number(match[1]));
  if (claimed.some(value => !Number.isFinite(value))) return true;
  if (tempo == null) return claimed.length > 0;
  return claimed.some(value => Math.abs(value - tempo) > 1);
}

const DEFAULT_SUMMARY_TIMEOUT_MS = 45_000;

function summaryTimeoutMs(timeoutMs?: number): number {
  if (timeoutMs === undefined) return DEFAULT_SUMMARY_TIMEOUT_MS;
  return Math.max(1, Math.min(DEFAULT_SUMMARY_TIMEOUT_MS, Math.floor(timeoutMs)));
}

async function gatewaySummary(
  measurement: MusaixAnalysisMeasurement,
  env: Record<string, string | undefined>,
  timeoutMs: number
): Promise<unknown> {
  const apiKey = env.AI_GATEWAY_API_KEY?.trim();
  if (!apiKey) throw new Error('AI Gateway is not configured.');
  const response = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: analysisModel(env),
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt(measurement) }
      ]
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw new Error(`AI Gateway answered ${response.status}.`);
  const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('AI Gateway returned no summary text.');
  return JSON.parse(text) as unknown;
}

async function openaiSummary(
  measurement: MusaixAnalysisMeasurement,
  env: Record<string, string | undefined>,
  timeoutMs: number
): Promise<unknown> {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error('OpenAI is not configured.');
  const model = env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini';
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt(measurement) }
      ]
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw new Error(`OpenAI answered ${response.status}.`);
  const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI returned no summary text.');
  return JSON.parse(text) as unknown;
}

export async function summarizeMeasurement(
  measurement: MusaixAnalysisMeasurement,
  env: Record<string, string | undefined> = process.env,
  timeoutMs?: number
): Promise<MusaixSummaryState> {
  const selected = summaryProvider(env);
  if (!selected) {
    return {
      status: 'unavailable',
      reason: 'No model key is configured. Metrics are real; a summary was not generated.'
    };
  }
  if (timeoutMs !== undefined && timeoutMs < 1_000) {
    return {
      status: 'unavailable',
      reason: 'The request ran out of time before a summary could be generated. Metrics are saved.'
    };
  }

  const budget = summaryTimeoutMs(timeoutMs);
  try {
    let raw: unknown;
    switch (selected.provider) {
      case 'gateway':
        raw = await gatewaySummary(measurement, env, budget);
        break;
      case 'gemini':
        raw = await generateJsonWithGemini({
          system: SYSTEM_PROMPT,
          prompt: userPrompt(measurement),
          temperature: 0.2,
          signal: AbortSignal.timeout(budget)
        }, geminiConfig(env));
        break;
      case 'openai':
        raw = await openaiSummary(measurement, env, budget);
        break;
      default: {
        const exhaustive: never = selected.provider;
        return { status: 'unavailable', reason: `The selected summary provider is not supported: ${exhaustive}` };
      }
    }
    const text = parseSummary(raw);
    if (!text) {
      return { status: 'unavailable', reason: 'The model returned a summary in the wrong shape. Metrics are unchanged.' };
    }
    if (summaryContradictsMeasurement(text, measurement)) {
      return { status: 'unavailable', reason: 'The model summary contradicted the measured values. Metrics are unchanged.' };
    }
    return { status: 'ready', provider: selected.provider, model: selected.model, text };
  } catch {
    return { status: 'unavailable', reason: 'The model did not return a summary. Metrics are unchanged.' };
  }
}
