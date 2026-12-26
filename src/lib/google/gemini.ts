import { geminiConfig, type GeminiConfig } from './env';

const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';

export class GeminiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'GeminiError';
  }
}

export type GeminiRequest = {
  prompt: string;
  system?: string;
  /** Ask Gemini for strict JSON. The caller still parses and checks it. */
  json?: boolean;
  temperature?: number;
  signal?: AbortSignal;
};

type GeminiResponse = {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
};

/**
 * Calls the Gemini API in your Google project with the key in
 * GOOGLE_GENERATIVE_AI_API_KEY. The key goes in a header, never in the URL,
 * so it does not end up in request logs.
 */
export async function generateWithGemini(request: GeminiRequest, config: GeminiConfig | null = geminiConfig()): Promise<string> {
  if (!config) throw new GeminiError('Gemini is not configured. Set GOOGLE_GENERATIVE_AI_API_KEY.');

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
    generationConfig: {
      ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
      ...(request.json ? { responseMimeType: 'application/json' } : {})
    }
  };
  if (request.system) body.systemInstruction = { parts: [{ text: request.system }] };

  const url = `${GEMINI_API}/models/${encodeURIComponent(config.model)}:generateContent`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey },
    body: JSON.stringify(body),
    signal: request.signal
  });

  if (!response.ok) {
    throw new GeminiError(`Gemini answered ${response.status}.`, response.status);
  }

  const data = (await response.json()) as GeminiResponse;
  if (data.promptFeedback?.blockReason) {
    throw new GeminiError(`Gemini blocked the prompt (${data.promptFeedback.blockReason}).`);
  }
  const text = data.candidates?.[0]?.content?.parts?.map(part => part.text ?? '').join('') ?? '';
  if (!text.trim()) throw new GeminiError('Gemini returned no text.');
  return text;
}

/** Same as generateWithGemini with JSON output, parsed. Throws if the text is not JSON. */
export async function generateJsonWithGemini<T = unknown>(request: Omit<GeminiRequest, 'json'>, config?: GeminiConfig | null): Promise<T> {
  const text = await generateWithGemini({ ...request, json: true }, config === undefined ? geminiConfig() : config);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new GeminiError('Gemini returned text that is not JSON.');
  }
}
