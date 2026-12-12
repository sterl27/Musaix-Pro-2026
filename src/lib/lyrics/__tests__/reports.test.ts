import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { analyzeLyrics } from '../analyze';
import { defaultTitle, LyricReportRepository, reportSummary } from '../reports';

const LYRICS = '[Verse 1]\nCold case on the streets at night\nI keep my circle tight, I keep my vision bright';

function client(user: { id: string; is_anonymous?: boolean } | null = { id: 'owner' }) {
  const row = { id: 'r1', title: 'T', lyrics_text: LYRICS, bpm: 92, summary: {}, created_at: '2026-12-09T00:00:00Z' };
  const single = vi.fn(async () => ({ data: row, error: null as unknown }));
  const insert = vi.fn(() => ({ select: () => ({ single }) }));
  const limit = vi.fn(async () => ({ data: [row], error: null as unknown }));
  const order = vi.fn(() => ({ limit }));
  const delSelect = vi.fn(async () => ({ data: [{ id: 'r1' }], error: null as unknown }));
  const eq = vi.fn(() => ({ select: delSelect }));
  const from = vi.fn(() => ({ insert, select: () => ({ order }), delete: () => ({ eq }) }));
  const sb = { auth: { getUser: vi.fn(async () => ({ data: { user }, error: null })) }, from };
  return { repo: new LyricReportRepository(sb as unknown as SupabaseClient), insert, single, limit, eq, delSelect, from };
}

describe('lyric reports', () => {
  it('titles a report from its first lyric line', () => {
    expect(defaultTitle(LYRICS)).toBe('Cold case on the streets at night');
    expect(defaultTitle('[Hook]\n\n')).toBe('Untitled lyrics');
    expect(defaultTitle('a'.repeat(80))).toHaveLength(58);
  });

  it('summarizes stats and flow', () => {
    const summary = reportSummary(analyzeLyrics(LYRICS, { bpm: 92 }));
    expect(summary.lines).toBe(2);
    expect(summary.avgSyllablesPerBeat).toBeGreaterThan(0);
    expect(reportSummary(analyzeLyrics(LYRICS)).feel).toBeNull();
  });

  it('saves for the signed-in owner with a default title', async () => {
    const { repo, insert } = client();
    await repo.save({ title: '  ', lyrics: `  ${LYRICS}  `, bpm: 92.04, analysis: analyzeLyrics(LYRICS, { bpm: 92.04 }) });
    const payload = (insert.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(payload).toMatchObject({ user_id: 'owner', title: 'Cold case on the streets at night', lyrics_text: LYRICS, bpm: 92 });
    expect(payload.summary).toMatchObject({ lines: 2 });
  });

  it('refuses signed-out, guest and empty saves before writing', async () => {
    const analysis = analyzeLyrics(LYRICS);
    const signedOut = client(null);
    await expect(signedOut.repo.save({ title: '', lyrics: LYRICS, bpm: null, analysis })).rejects.toThrow(/sign in/i);
    const guest = client({ id: 'g', is_anonymous: true });
    await expect(guest.repo.save({ title: '', lyrics: LYRICS, bpm: null, analysis })).rejects.toThrow(/guest/i);
    const empty = client();
    await expect(empty.repo.save({ title: '', lyrics: '  ', bpm: null, analysis: analyzeLyrics('') })).rejects.toThrow(/add some lyrics/i);
    expect(signedOut.insert).not.toHaveBeenCalled();
    expect(guest.insert).not.toHaveBeenCalled();
    expect(empty.insert).not.toHaveBeenCalled();
  });

  it('explains a missing table and a failed list', async () => {
    const { repo, single, limit } = client();
    single.mockResolvedValueOnce({ data: null as never, error: { code: 'PGRST205' } });
    await expect(repo.save({ title: 'x', lyrics: LYRICS, bpm: null, analysis: analyzeLyrics(LYRICS) })).rejects.toThrow(/switched on/);
    limit.mockResolvedValueOnce({ data: null as never, error: { code: 'XX000' } });
    await expect(repo.list()).rejects.toThrow(/couldn’t load/);
  });

  it('deletes by id and reports a report that is already gone', async () => {
    const { repo, eq, delSelect } = client();
    await repo.remove('r1');
    expect(eq).toHaveBeenCalledWith('id', 'r1');
    delSelect.mockResolvedValueOnce({ data: [], error: null });
    await expect(repo.remove('r1')).rejects.toThrow(/already gone/);
  });
});
