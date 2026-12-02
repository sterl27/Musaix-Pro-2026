/**
 * Module One: the human-only artist intake.
 *
 * Field names, limits and the submit rules mirror the live Supabase table
 * `public.musaix_intake_module_one` (constraints `submitted_is_complete`,
 * the per-column length checks and the vocal-note pattern). The database is
 * the final word; this file gives the artist friendly messages first.
 */

export const VOCAL_RANGE_TYPES = ['bass', 'baritone', 'tenor', 'alto', 'mezzo', 'soprano', 'other'] as const;
export type VocalRangeType = (typeof VOCAL_RANGE_TYPES)[number];

export const TEXT_FIELDS = [
  'song_title',
  'lyrics',
  'lyrics_structure',
  'rhyme_patterns',
  'story',
  'genre_primary',
  'inspirations',
  'sound_design',
  'research',
  'song_meaning',
  'style_description',
  'vocal_range_low',
  'vocal_range_high',
  'cadence'
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export const LIST_FIELDS = ['emotion', 'genre_secondary', 'instruments'] as const;
export type ListField = (typeof LIST_FIELDS)[number];

/** Fields the paste-events table accepts (its `field` check constraint). */
export const PASTE_FIELDS = [...TEXT_FIELDS, ...LIST_FIELDS] as const;
export type PasteField = (typeof PASTE_FIELDS)[number];

export type IntakeValues = Record<TextField, string> &
  Record<ListField, string[]> & {
    project_id: string;
    vocal_range_type: string;
    tempo_bpm: string;
    human_attested: boolean;
  };

export type IntakeRow = {
  id: string;
  artist_id: string;
  project_id: string | null;
  version: number;
  previous_version_id: string | null;
  status: 'draft' | 'submitted';
  song_title: string | null;
  lyrics: string | null;
  lyrics_word_count: number | null;
  lyrics_structure: string | null;
  rhyme_patterns: string | null;
  story: string | null;
  emotion: string[];
  genre_primary: string | null;
  genre_secondary: string[];
  instruments: string[];
  inspirations: string | null;
  sound_design: string | null;
  research: string | null;
  song_meaning: string | null;
  style_description: string | null;
  vocal_range_type: string | null;
  vocal_range_low: string | null;
  vocal_range_high: string | null;
  cadence: string | null;
  tempo_bpm: number | null;
  human_attested: boolean;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
};

export const INTAKE_COLUMNS =
  'id, artist_id, project_id, version, previous_version_id, status, song_title, lyrics, lyrics_word_count, lyrics_structure, rhyme_patterns, story, emotion, genre_primary, genre_secondary, instruments, inspirations, sound_design, research, song_meaning, style_description, vocal_range_type, vocal_range_low, vocal_range_high, cadence, tempo_bpm, human_attested, submitted_at, created_at, updated_at';

type TextSpec = { field: TextField; label: string; hint: string; max: number; min?: number; rows: number; required?: boolean };
type ListSpec = { field: ListField; label: string; hint: string; max: number; min?: number; itemMax: number; required?: boolean };

export const TEXT_SPECS: Record<TextField, TextSpec> = {
  song_title: { field: 'song_title', label: 'Song title', hint: 'What you are calling it today.', max: 200, min: 1, rows: 1, required: true },
  lyrics: { field: 'lyrics', label: 'Lyrics', hint: 'The words, as you want them.', max: 20000, min: 1, rows: 10, required: true },
  lyrics_structure: { field: 'lyrics_structure', label: 'Structure', hint: 'How the song moves. Intro, verse, hook, bridge.', max: 500, min: 3, rows: 2, required: true },
  rhyme_patterns: { field: 'rhyme_patterns', label: 'Rhyme patterns', hint: 'AABB, internal rhymes, multis. Optional.', max: 2000, rows: 2 },
  story: { field: 'story', label: 'Story', hint: 'What happens in the song.', max: 5000, min: 20, rows: 4, required: true },
  genre_primary: { field: 'genre_primary', label: 'Primary genre', hint: 'Where it sits.', max: 100, min: 1, rows: 1, required: true },
  inspirations: { field: 'inspirations', label: 'Inspirations', hint: 'Records or artists you are near. Name them yourself. Optional.', max: 2000, rows: 3 },
  sound_design: { field: 'sound_design', label: 'Sound design', hint: 'Textures, space, effects. Optional.', max: 3000, rows: 3 },
  research: { field: 'research', label: 'Research', hint: 'Anything you looked into for this song. Optional.', max: 5000, rows: 3 },
  song_meaning: { field: 'song_meaning', label: 'Song meaning', hint: 'What it means to you.', max: 3000, min: 20, rows: 4, required: true },
  style_description: { field: 'style_description', label: 'Style', hint: 'How it should sound and feel, in your words.', max: 2000, min: 20, rows: 3, required: true },
  vocal_range_low: { field: 'vocal_range_low', label: 'Lowest note', hint: 'e.g. A2. Optional.', max: 3, rows: 1 },
  vocal_range_high: { field: 'vocal_range_high', label: 'Highest note', hint: 'e.g. E4. Optional.', max: 3, rows: 1 },
  cadence: { field: 'cadence', label: 'Cadence', hint: 'How the line speaks and breathes.', max: 1000, min: 10, rows: 3, required: true }
};

export const LIST_SPECS: Record<ListField, ListSpec> = {
  emotion: { field: 'emotion', label: 'Emotion', hint: 'Up to 5, separated by commas.', max: 5, min: 1, itemMax: 60, required: true },
  genre_secondary: { field: 'genre_secondary', label: 'Secondary genres', hint: 'Up to 2, separated by commas. Optional.', max: 2, itemMax: 100 },
  instruments: { field: 'instruments', label: 'Instruments', hint: 'Up to 20, separated by commas.', max: 20, min: 1, itemMax: 80, required: true }
};

const NOTE = /^[A-G][#b]?[0-8]$/;

export function emptyValues(): IntakeValues {
  const values = {
    project_id: '',
    vocal_range_type: '',
    tempo_bpm: '',
    human_attested: false
  } as IntakeValues;
  for (const field of TEXT_FIELDS) values[field] = '';
  for (const field of LIST_FIELDS) values[field] = [];
  return values;
}

export function valuesFromRow(row: IntakeRow | null): IntakeValues {
  const values = emptyValues();
  if (!row) return values;
  for (const field of TEXT_FIELDS) values[field] = row[field] ?? '';
  for (const field of LIST_FIELDS) values[field] = [...(row[field] ?? [])];
  values.project_id = row.project_id ?? '';
  values.vocal_range_type = row.vocal_range_type ?? '';
  values.tempo_bpm = row.tempo_bpm == null ? '' : String(row.tempo_bpm);
  values.human_attested = row.human_attested;
  return values;
}

/** "a, b ,, c" -> ["a", "b", "c"], de-duplicated, order kept. */
export function parseList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const item = part.trim();
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function noteToMidi(note: string): number | null {
  if (!NOTE.test(note)) return null;
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const accidental = note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0;
  const octave = Number(note[note.length - 1]);
  return (octave + 1) * 12 + base[note[0]] + accidental;
}

export type FieldErrors = Partial<Record<keyof IntakeValues, string>>;

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** Shape the values into a row the table accepts (drafts may be blank). */
export function toRowPayload(values: IntakeValues) {
  const tempo = values.tempo_bpm.trim() ? Number(values.tempo_bpm.trim()) : null;
  const payload: Record<string, unknown> = {
    project_id: values.project_id || null,
    vocal_range_type: values.vocal_range_type || null,
    tempo_bpm: tempo != null && Number.isFinite(tempo) ? Math.round(tempo) : null,
    human_attested: values.human_attested
  };
  for (const field of TEXT_FIELDS) {
    // Lyrics keep their own line breaks and leading spaces.
    payload[field] = field === 'lyrics' ? (values.lyrics.trim() ? values.lyrics : null) : textOrNull(values[field]);
  }
  for (const field of LIST_FIELDS) payload[field] = values[field].map(item => item.trim()).filter(Boolean);
  // lyrics_word_count is a generated column; the database counts it.
  return payload;
}

/** Checks that apply to every save, draft or not: anything the table would refuse. */
export function validateDraft(values: IntakeValues): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of TEXT_FIELDS) {
    const spec = TEXT_SPECS[field];
    const length = (field === 'lyrics' ? values.lyrics : values[field].trim()).length;
    if (length > spec.max) errors[field] = `${spec.label} can be at most ${spec.max} characters.`;
  }
  for (const field of LIST_FIELDS) {
    const spec = LIST_SPECS[field];
    if (values[field].length > spec.max) errors[field] = `${spec.label}: at most ${spec.max}.`;
    else if (values[field].some(item => item.length > spec.itemMax)) errors[field] = `${spec.label}: keep each one under ${spec.itemMax} characters.`;
  }
  const low = values.vocal_range_low.trim();
  const high = values.vocal_range_high.trim();
  if (low && !NOTE.test(low)) errors.vocal_range_low = 'Write a note like A2 or F#3.';
  if (high && !NOTE.test(high)) errors.vocal_range_high = 'Write a note like E4 or Bb4.';
  const lowMidi = low ? noteToMidi(low) : null;
  const highMidi = high ? noteToMidi(high) : null;
  if (lowMidi != null && highMidi != null && lowMidi >= highMidi) errors.vocal_range_high = 'The highest note has to sit above the lowest.';
  if (values.vocal_range_type && !(VOCAL_RANGE_TYPES as readonly string[]).includes(values.vocal_range_type)) {
    errors.vocal_range_type = 'Pick a voice type from the list.';
  }
  const tempo = values.tempo_bpm.trim();
  if (tempo) {
    const bpm = Number(tempo);
    if (!Number.isInteger(bpm) || bpm < 40 || bpm > 220) errors.tempo_bpm = 'Tempo is a whole number from 40 to 220.';
  }
  return errors;
}

/** Everything the table's `submitted_is_complete` check needs, plus the draft checks. */
export function validateSubmit(values: IntakeValues): FieldErrors {
  const errors = validateDraft(values);
  if (!values.project_id) errors.project_id = 'Pick or create the project this song belongs to.';
  for (const field of TEXT_FIELDS) {
    const spec = TEXT_SPECS[field];
    if (!spec.required || errors[field]) continue;
    const length = (field === 'lyrics' ? values.lyrics.trim() : values[field].trim()).length;
    if (length === 0) errors[field] = `${spec.label} is needed before you submit.`;
    else if (spec.min && length < spec.min) errors[field] = `${spec.label} needs at least ${spec.min} characters.`;
  }
  for (const field of LIST_FIELDS) {
    const spec = LIST_SPECS[field];
    if (spec.min && !errors[field] && values[field].length < spec.min) errors[field] = `${spec.label}: add at least ${spec.min}.`;
  }
  if (!values.vocal_range_type && !errors.vocal_range_type) errors.vocal_range_type = 'Pick a voice type before you submit.';
  if (!values.human_attested) errors.human_attested = 'Confirm this brief is your own work.';
  return errors;
}

export function isPasteField(value: string): value is PasteField {
  return (PASTE_FIELDS as readonly string[]).includes(value);
}

/** The AI stage opens only once the newest intake in the chain is submitted. */
export function aiStageOpen(latest: Pick<IntakeRow, 'status'> | null): boolean {
  return latest?.status === 'submitted';
}
