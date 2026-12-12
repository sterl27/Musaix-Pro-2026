'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { Check, FolderOpen, Save, Trash2 } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { LyricAnalysis } from '@/lib/lyrics/analyze';
import { defaultTitle, LyricReportRepository, MAX_TITLE_CHARS, type LyricReport } from '@/lib/lyrics/reports';

/** A signed-in account. `key` changes when the account changes, so lists reload. */
export type ReportAccount = { client: SupabaseClient; key: string };

const percent = (value: number | undefined) => (typeof value === 'number' ? `${Math.round(value * 100)}%` : null);
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function SaveLyricReport({ account, accountsAvailable, title, onTitle, lyrics, bpm, analysis, saved, onSaved }: {
  account: ReportAccount | null;
  accountsAvailable: boolean;
  title: string;
  onTitle: (value: string) => void;
  lyrics: string;
  bpm: number | null;
  analysis: LyricAnalysis | null;
  saved: boolean;
  onSaved: () => void;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const accountKey = useRef(account?.key);
  useEffect(() => { accountKey.current = account?.key; }, [account?.key]);

  if (!account) {
    return accountsAvailable ? <p className="audio-section-note lyric-save-hint">Sign in under Your library to save this report to your account.</p> : null;
  }

  async function save() {
    if (!account || !analysis || busy) return;
    const key = account.key;
    setBusy(true); setError('');
    try {
      await new LyricReportRepository(account.client).save({ title, lyrics, bpm, analysis });
      if (accountKey.current === key) onSaved();
    } catch (e) {
      if (accountKey.current === key) setError(e instanceof Error ? e.message : 'The report didn’t save.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="lyric-save">
    <div className="lyric-field"><label htmlFor={`${id}-title`}>Report title</label>
      <input id={`${id}-title`} type="text" maxLength={MAX_TITLE_CHARS} value={title} placeholder={defaultTitle(lyrics)} onChange={(event) => onTitle(event.target.value)} />
    </div>
    <button type="button" className="audio-secondary" disabled={busy || saved || !analysis} onClick={() => void save()}>
      {saved ? <><Check size={14} />Saved</> : <><Save size={14} />{busy ? 'Saving…' : 'Save report'}</>}
    </button>
    {error ? <p className="lyric-error" role="alert">{error}</p> : null}
  </div>;
}

export function SavedLyricReports({ account, version, onOpen }: { account: ReportAccount; version: number; onOpen: (report: LyricReport) => void }) {
  const ids = useId();
  const [reports, setReports] = useState<LyricReport[] | null>(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const live = useRef(account.key);

  useEffect(() => {
    live.current = account.key;
    const key = account.key;
    let active = true;
    new LyricReportRepository(account.client).list()
      .then((rows) => { if (active && live.current === key) { setReports(rows); setError(''); } })
      .catch((e) => { if (active && live.current === key) { setReports([]); setError(e instanceof Error ? e.message : 'Your saved reports couldn’t load.'); } });
    return () => { active = false; };
  }, [account.client, account.key, version]);

  async function remove(report: LyricReport) {
    const key = account.key;
    setDeleting(report.id); setError('');
    try {
      await new LyricReportRepository(account.client).remove(report.id);
      if (live.current === key) setReports((rows) => rows?.filter((row) => row.id !== report.id) ?? rows);
    } catch (e) {
      if (live.current === key) setError(e instanceof Error ? e.message : 'That report couldn’t be deleted.');
    } finally {
      setDeleting(null); setConfirming(null);
    }
  }

  return <div className="lyric-saved" aria-labelledby={`${ids}-saved`}>
    <div className="audio-row"><h3 id={`${ids}-saved`}>Saved reports</h3><span className="audio-section-note">Private · Only you</span></div>
    {error ? <p className="lyric-error" role="alert">{error}</p> : null}
    {reports === null ? <p className="audio-section-note">Loading your reports…</p>
      : reports.length ? <ol className="lyric-report-list">{reports.map((report) => {
        const s = report.summary ?? {};
        const facts = [
          typeof s.lines === 'number' ? `${s.lines} lines` : null,
          percent(s.rhymeDensity) ? `${percent(s.rhymeDensity)} rhyming` : null,
          report.bpm !== null ? `${Number(report.bpm)} BPM` : null,
        ].filter(Boolean).join(' · ');
        return <li key={report.id}>
          <div className="lyric-report-title"><strong>{report.title}</strong><span>{dateFormat.format(new Date(report.created_at))}{facts ? ` · ${facts}` : ''}</span></div>
          {confirming === report.id
            ? <div className="lyric-report-actions"><button type="button" className="audio-secondary lyric-danger" disabled={deleting === report.id} onClick={() => void remove(report)}>{deleting === report.id ? 'Deleting…' : 'Delete for good'}</button><button type="button" className="audio-secondary" disabled={deleting === report.id} onClick={() => setConfirming(null)}>Keep</button></div>
            : <div className="lyric-report-actions"><button type="button" className="audio-secondary" aria-label={`Open ${report.title}`} onClick={() => onOpen(report)}><FolderOpen size={14} />Open</button><button type="button" className="audio-icon" aria-label={`Delete ${report.title}`} onClick={() => setConfirming(report.id)}><Trash2 size={15} /></button></div>}
        </li>;
      })}</ol>
      : <p className="audio-section-note">No saved reports yet. Save one above and it shows up here.</p>}
  </div>;
}
