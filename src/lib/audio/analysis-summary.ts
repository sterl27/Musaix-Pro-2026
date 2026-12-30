import { generateJsonWithGemini } from '@/lib/google/gemini';
import { geminiConfig } from '@/lib/google/env';
import { parseSummary, type MusaixAnalysisMeasurement, type MusaixSummaryState } from './analysis-contract';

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

function userPrompt(measurement: MusaixAnalysisMeasurement, title: string): string {
  return JSON.stringify({
    title,
    instruction: 'Interpret these verified measurements only.',
    measurement
  });
}

async function gatewaySummary(measurement: MusaixAnalysisMeasurement, title: string, env: Record<string, string | undefined>): Promise<unknown> {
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
        { role: 'user', content: userPrompt(measurement, title) }
      ]
    }),
    signal: AbortSignal.timeout(45_000)
  });
  if (!response.ok) throw new Error(`AI Gateway answered ${response.status}.`);
  const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('AI Gateway returned no summary text.');
  return JSON.parse(text) as unknown;
}

async function openaiSummary(measurement: MusaixAnalysisMeasurement, title: string, env: Record<string, string | undefined>): Promise<unknown> {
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
        { role: 'user', content: userPrompt(measurement, title) }
      ]
    }),
    signal: AbortSignal.timeout(45_000)
  });
  if (!response.ok) throw new Error(`OpenAI answered ${response.status}.`);
  const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI returned no summary text.');
  return JSON.parse(text) as unknown;
}

export async function summarizeMeasurement(
  measurement: MusaixAnalysisMeasurement,
  title: string,
  env: Record<string, string | undefined> = process.env
): Promise<MusaixSummaryState> {
  const selected = summaryProvider(env);
  if (!selected) {
    return {
      status: 'unavailable',
      reason: 'No model key is configured. Metrics are real; a summary was not generated.'
    };
  }

  try {
    let raw: unknown;
    switch (selected.provider) {
      case 'gateway':
        raw = await gatewaySummary(measurement, title, env);
        break;
      case 'gemini':
        raw = await generateJsonWithGemini({
          system: SYSTEM_PROMPT,
          prompt: userPrompt(measurement, title),
          temperature: 0.2
        }, geminiConfig(env));
        break;
      case 'openai':
        raw = await openaiSummary(measurement, title, env);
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
    return { status: 'ready', provider: selected.provider, model: selected.model, text };
  } catch {
    return { status: 'unavailable', reason: 'The model did not return a summary. Metrics are unchanged.' };
  }
}
