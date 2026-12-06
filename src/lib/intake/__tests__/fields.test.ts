import { describe, expect, it } from 'vitest';
import {
  aiStageOpen,
  emptyValues,
  isPasteField,
  noteToMidi,
  parseList,
  toRowPayload,
  validateDraft,
  validateSubmit,
  valuesFromRow,
  wordCount,
  type IntakeValues
} from '@/lib/intake/fields';

function complete(): IntakeValues {
  return {
    ...emptyValues(),
    project_id: '00000000-0000-0000-0000-000000000001',
    song_title: 'Sad Sad City',
    lyrics: 'Line one\nLine two',
    lyrics_structure: 'Verse, hook, verse',
    story: 'A night drive through the city after the show.',
    emotion: ['longing'],
    genre_primary: 'Hip-hop',
    instruments: ['808', 'Rhodes'],
    song_meaning: 'Leaving a place that made you, and missing it.',
    style_description: 'Slow, warm, late-night, a lot of air.',
    vocal_range_type: 'baritone',
    cadence: 'Laid back, behind the beat.',
    human_attested: true
  };
}

describe('Module One fields', () => {
  it('lets a blank draft save', () => {
    expect(validateDraft(emptyValues())).toEqual({});
  });

  it('accepts a complete brief for submit', () => {
    expect(validateSubmit(complete())).toEqual({});
  });

  it('asks for every required field and the attestation before submit', () => {
    const errors = validateSubmit(emptyValues());
    for (const key of [
      'project_id',
      'song_title',
      'lyrics',
      'lyrics_structure',
      'story',
      'emotion',
      'genre_primary',
      'instruments',
      'song_meaning',
      'style_description',
      'vocal_range_type',
      'cadence',
      'human_attested'
    ]) {
      expect(errors, key).toHaveProperty(key);
    }
  });

  it('enforces the table minimums', () => {
    const values = { ...complete(), story: 'too short', cadence: 'short' };
    const errors = validateSubmit(values);
    expect(errors.story).toMatch(/at least 20/);
    expect(errors.cadence).toMatch(/at least 10/);
  });

  it('checks list sizes, notes and tempo on every save', () => {
    const values = {
      ...emptyValues(),
      emotion: ['a', 'b', 'c', 'd', 'e', 'f'],
      genre_secondary: ['x', 'y', 'z'],
      vocal_range_low: 'H2',
      vocal_range_high: 'C3',
      tempo_bpm: '300'
    };
    const errors = validateDraft(values);
    expect(errors.emotion).toBeDefined();
    expect(errors.genre_secondary).toBeDefined();
    expect(errors.vocal_range_low).toBeDefined();
    expect(errors.tempo_bpm).toBeDefined();
  });

  it('requires the highest note above the lowest', () => {
    expect(validateDraft({ ...emptyValues(), vocal_range_low: 'E4', vocal_range_high: 'A2' }).vocal_range_high).toBeDefined();
    expect(validateDraft({ ...emptyValues(), vocal_range_low: 'A2', vocal_range_high: 'E4' })).toEqual({});
  });

  it('matches the database note math', () => {
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('Bb3')).toBe(58);
    expect(noteToMidi('F#2')).toBe(42);
    expect(noteToMidi('nope')).toBeNull();
  });

  it('parses comma lists without blanks or repeats', () => {
    expect(parseList(' longing, joy,, Longing ,  ')).toEqual(['longing', 'joy']);
  });

  it('counts lyric words', () => {
    expect(wordCount('  one two\nthree  ')).toBe(3);
    expect(wordCount('   ')).toBe(0);
  });

  it('shapes a row payload with nulls for blanks and leaves generated columns alone', () => {
    const payload = toRowPayload({ ...emptyValues(), lyrics: 'hello  world\n', tempo_bpm: '92' });
    expect(payload.song_title).toBeNull();
    expect(payload.project_id).toBeNull();
    expect(payload.lyrics).toBe('hello  world\n');
    expect(payload).not.toHaveProperty('lyrics_word_count');
    expect(payload.tempo_bpm).toBe(92);
    expect(payload.emotion).toEqual([]);
    expect(payload).not.toHaveProperty('status');
    expect(payload).not.toHaveProperty('artist_id');
  });

  it('round-trips a row into form values', () => {
    const values = valuesFromRow(null);
    expect(values).toEqual(emptyValues());
  });

  it('only logs pastes for fields the table accepts', () => {
    expect(isPasteField('lyrics')).toBe(true);
    expect(isPasteField('emotion')).toBe(true);
    expect(isPasteField('project_id')).toBe(false);
    expect(isPasteField('human_attested')).toBe(false);
  });

  it('opens the AI stage only for a submitted newest version', () => {
    expect(aiStageOpen(null)).toBe(false);
    expect(aiStageOpen({ status: 'draft' })).toBe(false);
    expect(aiStageOpen({ status: 'submitted' })).toBe(true);
  });
});
