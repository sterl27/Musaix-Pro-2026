import { NextResponse } from 'next/server';
import { supabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { ReleaseRepository } from '@/lib/release/repository';
import { tempoKeyNeighbors, type CatalogTrack } from '@/lib/release/catalog';
import type { MusaixTrack } from '@/types/musaix-supabase';
import { parseNotes, SYSTEM_PROMPT } from '@/lib/release/notes';

/**
 * Drafts release notes and a release checklist for one analyzed track.
 * Reads only with the caller's own session (row-level security), and only the Musaix owner may use it,
 * because each call spends the owner's AI Gateway credit.
 */

const DEFAULT_MODEL = 'deepseek/deepseek-v4-flash';

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export async function POST(request: Request) {
  if (!supabaseEnv()) return NextResponse.json({ error: 'Accounts are not configured.' }, { status: 503 });

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  const user = auth?.user;
  if (authError || !user || user.is_anonymous) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });

  const owner = process.env.MUSAIX_OWNER_USER_ID?.trim();
  if (!owner || user.id !== owner) {
    return NextResponse.json({ error: 'The release agent is limited to the Musaix owner account.' }, { status: 403 });
  }

  let trackId = '';
  try {
    const body = await request.json();
    trackId = typeof body?.trackId === 'string' ? body.trackId : '';
  } catch {
    /* handled below */
  }
  if (!/^[0-9a-f-]{36}$/i.test(trackId)) return NextResponse.json({ error: 'Choose a track.' }, { status: 400 });

  const repo = new ReleaseRepository(supabase);
  const tracks = await repo.tracks();
  const track = tracks.find((t) => t.id === trackId) as MusaixTrack | undefined;
  if (!track) return NextResponse.json({ error: 'Track not found in your library.' }, { status: 404 });
  const analysis = await repo.analysis(trackId);
  if (!analysis) return NextResponse.json({ error: 'This track has no GPU analysis yet. Analyze it first.' }, { status: 409 });

  const f = analysis.features;
  const lyricsText = typeof f.lyrics?.text === 'string' ? f.lyrics.text : '';
  let lyricMatches: Awaited<ReturnType<typeof repo.lyricMatches>> = [];
  try {
    lyricMatches = lyricsText ? await repo.lyricMatches(lyricsText) : [];
  } catch {
    lyricMatches = [];
  }
  const catalog = tracks as unknown as CatalogTrack[];
  const others = tracks.filter((t) => t.id !== trackId);

  const context = {
    title: track.title,
    measured: {
      duration_sec: f.duration_sec,
      tempo_bpm: f.tempo_bpm,
      tempo_confidence: f.tempo_confidence,
      tempo_alternatives: f.tempo_alternatives,
      key: f.key,
      key_confidence: f.key_confidence,
      key_alternatives: f.key_alternatives?.slice(0, 2),
      loudness_lufs: f.loudness_lufs,
      true_peak_dbtp: f.true_peak_dbtp,
      loudness_range_lu: f.loudness_range_lu,
      clipped_samples: f.clipped_samples,
      sections: f.sections,
      loudest_section: f.loudest_section,
      instrumental: f.lyrics?.instrumental ?? null,
      vocal_presence: f.lyrics?.vocal_presence ?? null,
    },
    lyrics_transcript_first_lines: lyricsText.split('\n').slice(0, 24).join('\n'),
    limitations: analysis.limitations,
    sound_alikes: (f.similar ?? []).slice(0, 5),
    tempo_key_neighbors: tempoKeyNeighbors({ id: trackId, tempo: f.tempo_bpm ?? null, key: f.key ?? null }, catalog),
    suno_lyric_matches: lyricMatches.slice(0, 5).map((m) => ({ title: m.title, overlap: m.overlap, shared_lines: m.sharedLines })),
    catalog: {
      tracks: others.length,
      median_tempo_bpm: median(others.map((t) => Number(t.tempo_bpm)).filter(Number.isFinite)),
      median_duration_sec: median(others.map((t) => Number(t.duration_sec)).filter(Number.isFinite)),
    },
  };

  const apiKey = process.env.AI_GATEWAY_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Release notes need AI_GATEWAY_API_KEY on the server.' }, { status: 503 });

  const res = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.RELEASE_NOTES_MODEL?.trim() || DEFAULT_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify(context) },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.4,
    }),
  });
  if (!res.ok) return NextResponse.json({ error: `The model call failed (${res.status}).` }, { status: 502 });

  const data = await res.json();
  const parsed = parseNotes(data?.choices?.[0]?.message?.content);
  if (!parsed) return NextResponse.json({ error: 'The model returned notes in a shape I could not read. Try again.' }, { status: 502 });
  return NextResponse.json(parsed);
}
