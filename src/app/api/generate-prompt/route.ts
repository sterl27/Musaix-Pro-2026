import { NextResponse } from 'next/server';
import { generateJsonWithGemini } from '@/lib/google/gemini';
import { geminiConfig } from '@/lib/google/env';
import { supabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';

const fallback = {
  style_prompt: 'Slow sad piano-only ballad with intimate felt keys, sparse voicings, heavy emotional pauses, and a controlled rise into a powerful piano-led chorus.',
  structure_prompt: 'Piano intro, verse, rising pre-chorus, heavy piano chorus, post-chorus harmony bloom, second verse pullback, piano-only bridge crescendo, final chorus, solo piano outro.',
  vocal_direction: 'Wounded but controlled lead vocal. Start close and breathy, then open into sustained high notes during the chorus. Harmonies stay soft and emotional.',
  production_notes: 'Use close-mic felt piano, natural pedal noise, dynamic velocity, plate reverb, and room tone. Build intensity through piano register, chord density, and vocal lift only.',
  negative_prompt: 'No drums, no guitars, no bass guitar, no synths, no brass, no EDM drop, no trap percussion, no upbeat pop groove, no BPM tags.'
};

// Tells the Canvas whether the prompt came from the model or is the stock fallback,
// so a canned prompt is never shown as if it were generated from the reference.
const SOURCE_HEADER = 'X-Musaix-Prompt-Source';

const SYSTEM_PROMPT =
  'You generate structured Musaix Pro music prompts. Return only strict JSON with style_prompt, structure_prompt, vocal_direction, production_notes, and negative_prompt. Do not include BPM values.';

/**
 * Which model account writes the prompt. Unset or "gateway" keeps Vercel AI
 * Gateway. "gemini" calls Gemini in your own Google project with
 * GOOGLE_GENERATIVE_AI_API_KEY. Neither falls back to the other.
 */
function promptProvider(): 'gateway' | 'gemini' {
  return (process.env.MUSAIX_PROMPT_PROVIDER ?? '').trim().toLowerCase() === 'gemini' ? 'gemini' : 'gateway';
}

function stock() {
  return NextResponse.json(fallback, { headers: { [SOURCE_HEADER]: 'fallback' } });
}

function live(prompt: unknown) {
  return NextResponse.json(prompt, { headers: { [SOURCE_HEADER]: 'live' } });
}

async function isSignedIn(): Promise<boolean> {
  if (!supabaseEnv()) {
    return false;
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    return Boolean(!error && data?.user && !data.user.is_anonymous);
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!(await isSignedIn())) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  const body = await request.json();

  if (promptProvider() === 'gemini') {
    return geminiPrompt(body);
  }

  const apiKey = process.env.AI_GATEWAY_API_KEY;

  if (!apiKey) {
    return stock();
  }

  const response = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'openai/gpt-5.5',
      messages: [
        {
          role: 'system',
          content: SYSTEM_PROMPT
        },
        {
          role: 'user',
          content: JSON.stringify(body)
        }
      ],
      temperature: 0.7
    })
  });

  if (!response.ok) {
    return stock();
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;

  try {
    return live(JSON.parse(text));
  } catch {
    return stock();
  }
}

async function geminiPrompt(body: unknown) {
  const config = geminiConfig();
  if (!config) {
    return stock();
  }
  try {
    const prompt = await generateJsonWithGemini({ system: SYSTEM_PROMPT, prompt: JSON.stringify(body), temperature: 0.7 }, config);
    // JSON mode guarantees JSON, not this shape. Anything else gets the labeled stock prompt.
    return isPromptSet(prompt) ? live(pickPromptFields(prompt)) : stock();
  } catch {
    return stock();
  }
}

const PROMPT_FIELDS = ['style_prompt', 'structure_prompt', 'vocal_direction', 'production_notes', 'negative_prompt'] as const;
type PromptFields = Record<(typeof PROMPT_FIELDS)[number], string>;

function isPromptSet(value: unknown): value is PromptFields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return PROMPT_FIELDS.every(field => {
    const text = record[field];
    return typeof text === 'string' && text.trim().length > 0;
  });
}

function pickPromptFields(value: PromptFields): PromptFields {
  return Object.fromEntries(PROMPT_FIELDS.map(field => [field, value[field]])) as PromptFields;
}
