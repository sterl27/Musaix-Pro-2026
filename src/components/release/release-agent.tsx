'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Cpu, FileText, Loader2, RefreshCw, Save, Sparkles, Upload } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { TrackRepository, validateAudioFile } from '@/lib/audio/track-repository';
import { ReleaseRepository, savedNotes, type Analysis, type AnalysisJob, type ReleaseNotes } from '@/lib/release/repository';
import { tempoKeyNeighbors, type LyricMatch } from '@/lib/release/catalog';
import type { MusaixTrack } from '@/types/musaix-supabase';

/** How long a job may sit queued before the page says the PC worker is probably off. */
export const WORKER_IDLE_MS = 90_000;
const POLL_MS = 4000;

type Deps = {
  client?: SupabaseClient | null;
  /** Injected in tests; defaults to calling /api/release-notes. */
  writeNotes?: (trackId: string) => Promise<ReleaseNotes>;
  now?: () => number;
};

async function fetchNotes(trackId: string): Promise<ReleaseNotes> {
  const res = await fetch('/api/release-notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trackId }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || `Release notes failed (${res.status}).`);
  return body as ReleaseNotes;
}

function fmtTime(sec?: number | null): string {
  if (sec == null || !Number.isFinite(sec)) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtNum(v: number | null | undefined, digits = 1, unit = ''): string {
  return v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(digits)}${unit}`;
}

function jobLabel(job: AnalysisJob | undefined, track: MusaixTrack): string {
  if (!job) return track.audio_path ? 'Not analyzed' : 'No audio';
  if (job.status === 'queued') return 'Waiting for your PC';
  if (job.status === 'processing') return `On your GPU · ${job.progress}%`;
  if (job.status === 'completed') return 'Analyzed';
  return 'Failed';
}

export function ReleaseAgent({ client: injected, writeNotes = fetchNotes, now = Date.now }: Deps = {}) {
  const clientRef = useRef<SupabaseClient | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [tracks, setTracks] = useState<MusaixTrack[]>([]);
  const [jobs, setJobs] = useState<Record<string, AnalysisJob>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [matches, setMatches] = useState<LyricMatch[] | null>(null);
  const [notes, setNotes] = useState<ReleaseNotes | null>(null);
  const [busy, setBusy] = useState<'' | 'upload' | 'queue' | 'notes' | 'save'>('');
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const repo = useCallback(() => {
    if (!clientRef.current) throw new Error('Accounts are not configured on this site.');
    return new ReleaseRepository(clientRef.current);
  }, []);

  const refresh = useCallback(async () => {
    const r = repo();
    const rows = await r.tracks();
    setTracks(rows);
    setJobs(await r.latestJobs(rows.map((t) => t.id)));
    return rows;
  }, [repo]);

  // Session and first load.
  useEffect(() => {
    let live = true;
    let off: (() => void) | undefined;
    try {
      const client = injected ?? createClient();
      clientRef.current = client;
      void client.auth.getUser().then(({ data }) => {
        if (!live) return;
        const ok = Boolean(data.user && !data.user.is_anonymous);
        setSignedIn(ok);
        setReady(true);
        if (ok) refresh().catch((e) => live && setError(e instanceof Error ? e.message : 'Unable to load your tracks.'));
      });
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        if (live) setSignedIn(Boolean(session?.user && !session.user.is_anonymous));
      });
      off = () => data.subscription.unsubscribe();
    } catch {
      // No Supabase settings on this deployment: show the signed-out view.
      void Promise.resolve().then(() => live && setReady(true));
    }
    return () => {
      live = false;
      off?.();
    };
  }, [injected, refresh]);

  const selectedTrack = tracks.find((t) => t.id === selected) ?? null;
  const selectedJob = selected ? jobs[selected] : undefined;

  // Load the analysis, lyric matches and any saved notes when a track is picked or its job finishes.
  useEffect(() => {
    if (!selected || !clientRef.current) return;
    let live = true;
    setAnalysis(null);
    setMatches(null);
    const track = tracks.find((t) => t.id === selected);
    setNotes(savedNotes(track));
    repo()
      .analysis(selected)
      .then(async (a) => {
        if (!live) return;
        setAnalysis(a);
        const text = a?.features.lyrics?.text;
        if (text) {
          const found = await repo().lyricMatches(text).catch(() => []);
          if (live) setMatches(found);
        } else if (live) setMatches([]);
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Unable to load the analysis.'));
    return () => {
      live = false;
    };
    // Re-run when the selected job completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, selectedJob?.status]);

  // Poll while any job is queued or running on the PC.
  const active = Object.values(jobs).some((j) => j.status === 'queued' || j.status === 'processing');
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      refresh().catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [active, refresh]);

  async function upload(file?: File) {
    if (!file || busy) return;
    setError('');
    setBusy('upload');
    setMessage('Uploading to your private library…');
    try {
      await validateAudioFile(file);
      const track = await new TrackRepository(clientRef.current!).uploadTrack(file);
      await repo().queue(track);
      await refresh();
      setSelected(track.id);
      setMessage(`${track.title} is queued for your GPU.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
      setMessage('');
    } finally {
      setBusy('');
    }
  }

  async function queue(track: MusaixTrack) {
    if (busy) return;
    setError('');
    setBusy('queue');
    try {
      await repo().queue(track);
      await refresh();
      setSelected(track.id);
      setMessage(`${track.title} is queued for your GPU.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to queue the analysis.');
    } finally {
      setBusy('');
    }
  }

  async function draft() {
    if (!selectedTrack || busy) return;
    setError('');
    setBusy('notes');
    setMessage('Writing release notes from the measurements…');
    try {
      const n = await writeNotes(selectedTrack.id);
      setNotes({ markdown: n.markdown, checklist: n.checklist ?? [] });
      setMessage('Draft ready. Edit it, then save it to the track.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Release notes failed.');
      setMessage('');
    } finally {
      setBusy('');
    }
  }

  async function save() {
    if (!selectedTrack || !notes || busy) return;
    setError('');
    setBusy('save');
    try {
      const updated = await repo().saveNotes(selectedTrack, notes);
      setTracks((rows) => rows.map((t) => (t.id === updated.id ? updated : t)));
      setNotes(savedNotes(updated));
      setMessage('Saved on the track.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setBusy('');
    }
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length !== 1) {
      setError('Drop one track at a time.');
      return;
    }
    void upload(event.dataTransfer.files[0]);
  }

  const f = analysis?.features;
  const neighbors = useMemo(
    () =>
      selectedTrack && f
        ? tempoKeyNeighbors({ id: selectedTrack.id, tempo: f.tempo_bpm ?? null, key: f.key ?? null }, tracks)
        : [],
    [selectedTrack, f, tracks],
  );
  const workerIdle =
    selectedJob?.status === 'queued' && now() - new Date(selectedJob.created_at).getTime() > WORKER_IDLE_MS;

  if (!ready) return <main className="audio-workspace release-page"><p className="audio-message">Loading…</p></main>;

  if (!signedIn) {
    return (
      <main className="audio-workspace release-page">
        <header className="audio-hero">
          <span className="audio-eyebrow">Release agent</span>
          <h1>Drop a track.<br />Get it release-ready.</h1>
          <p>Your GPU measures it, the agent compares it with your catalog and drafts the notes.</p>
        </header>
        <p className="audio-empty">
          <Link href="/sign-in?next=/release">Sign in</Link> to use the release agent. It only works on your private library.
        </p>
      </main>
    );
  }

  const tracksWithAudio = tracks.filter((t) => t.audio_path);

  return (
    <main className="audio-workspace release-page">
      <header className="audio-hero">
        <span className="audio-eyebrow">Release agent</span>
        <h1>Drop a track.<br />Get it release-ready.</h1>
        <p>Your RTX 4070 Super measures stems, tempo, key, loudness and lyrics. The agent compares it with your catalog and drafts release notes for you to approve.</p>
      </header>

      <section
        className={`audio-drop ${dragging ? 'dragging' : ''}`}
        aria-label="Drop a track"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
      >
        <Cpu size={30} strokeWidth={1.3} />
        <h2>Drop a new track</h2>
        <p>WAV or MP3 · up to 100 MB · saved privately, then analyzed on your PC</p>
        <div className="audio-actions">
          <button className="audio-primary" disabled={Boolean(busy)} onClick={() => input.current?.click()}>
            {busy === 'upload' ? <Loader2 size={15} className="release-spin" /> : <Upload size={15} />}
            {busy === 'upload' ? 'Uploading…' : 'Choose a track'}
          </button>
        </div>
        <input
          ref={input}
          type="file"
          aria-label="Choose a track to analyze"
          className="audio-sr-only"
          accept=".wav,.mp3,audio/wav,audio/mpeg"
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </section>
      <div className="audio-message" role={error ? 'alert' : 'status'}>{error || message}</div>

      <div className="release-grid">
        <section className="audio-section release-list" aria-label="Your tracks">
          <div className="audio-row">
            <h2>Your tracks</h2>
            <button className="audio-icon" aria-label="Refresh" onClick={() => void refresh().catch(() => undefined)}>
              <RefreshCw size={15} />
            </button>
          </div>
          {tracksWithAudio.length ? (
            <ol className="audio-tracklist">
              {tracksWithAudio.map((t) => {
                const job = jobs[t.id];
                return (
                  <li key={t.id} className={t.id === selected ? 'release-active' : ''}>
                    <button className="release-pick" onClick={() => setSelected(t.id)}>
                      <span className="audio-title">
                        <strong>{t.title}</strong>
                        <span>
                          {t.tempo_bpm ? `${Math.round(Number(t.tempo_bpm))} BPM` : ''}
                          {t.estimated_key ? ` · ${t.estimated_key}` : ''}
                          {savedNotes(t) ? ' · notes saved' : ''}
                        </span>
                      </span>
                    </button>
                    <span className={`audio-badge release-status release-${job?.status ?? 'none'}`}>{jobLabel(job, t)}</span>
                    {!job || job.status === 'failed' ? (
                      <button className="audio-secondary" disabled={Boolean(busy)} onClick={() => void queue(t)}>
                        Analyze
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="audio-empty">No tracks with audio yet. Drop one above, or into the drop folder on your PC.</p>
          )}
        </section>

        <section className="audio-section release-detail" aria-label="Track details">
          {!selectedTrack ? (
            <p className="audio-empty">Pick a track to see its measurements and release notes.</p>
          ) : (
            <>
              <div className="audio-row">
                <h2>{selectedTrack.title}</h2>
                <span className="audio-section-note">{jobLabel(selectedJob, selectedTrack)}</span>
              </div>

              {selectedJob && (selectedJob.status === 'queued' || selectedJob.status === 'processing') ? (
                <div className="release-progress" role="progressbar" aria-valuenow={selectedJob.progress} aria-valuemin={0} aria-valuemax={100} aria-label="GPU analysis progress">
                  <div style={{ width: `${Math.max(3, selectedJob.progress)}%` }} />
                </div>
              ) : null}
              {workerIdle ? (
                <p className="release-warn">
                  Your PC worker hasn&apos;t picked this up yet. Start it on the PC with{' '}
                  <code>start-worker.ps1</code> in <code>Musaix\gpu-worker</code>.
                </p>
              ) : null}
              {selectedJob?.status === 'failed' ? <p className="release-warn">{selectedJob.error_message || 'The analysis failed.'}</p> : null}

              {f ? (
                <>
                  <dl className="lyric-stats release-stats">
                    <div><dt>Tempo</dt><dd>{fmtNum(f.tempo_bpm, 1)}</dd><span>{f.tempo_alternatives?.length ? `or ${f.tempo_alternatives.join(' / ')}` : 'BPM'}</span></div>
                    <div><dt>Key</dt><dd>{f.key ?? '—'}</dd><span>{f.key_confidence != null ? `confidence ${Math.round(f.key_confidence * 100)}%` : ''}</span></div>
                    <div><dt>Loudness</dt><dd>{fmtNum(f.loudness_lufs, 1)}</dd><span>LUFS integrated</span></div>
                    <div><dt>True peak</dt><dd>{fmtNum(f.true_peak_dbtp, 1)}</dd><span>dBTP{f.true_peak_dbtp != null && f.true_peak_dbtp > -1 ? ' · above -1' : ''}</span></div>
                    <div><dt>Range</dt><dd>{fmtNum(f.loudness_range_lu, 1)}</dd><span>LU</span></div>
                    <div><dt>Length</dt><dd>{fmtTime(f.duration_sec)}</dd><span>{f.lyrics?.instrumental ? 'instrumental' : 'vocal'}</span></div>
                  </dl>

                  {f.sections?.length ? (
                    <div className="release-sections" aria-label="Sections by energy">
                      {f.sections.map((s) => (
                        <span
                          key={s.index}
                          title={`Section ${s.index}: ${fmtTime(s.start)}–${fmtTime(s.end)}, energy ${Math.round(s.energy * 100)}%`}
                          style={{ flexGrow: Math.max(1, s.end - s.start), opacity: 0.25 + 0.75 * s.energy }}
                          className={s.index === f.loudest_section ? 'loudest' : ''}
                        />
                      ))}
                    </div>
                  ) : null}

                  <div className="lyric-extras">
                    <div>
                      <h3>Sounds closest to</h3>
                      {f.similar?.length ? (
                        <ul>{f.similar.slice(0, 5).map((s, i) => <li key={i}>{s.title}<span>{Math.round(s.score * 100)}%</span></li>)}</ul>
                      ) : (
                        <p className="audio-section-note">No earlier GPU analyses to compare with yet.</p>
                      )}
                    </div>
                    <div>
                      <h3>Tempo and key neighbors</h3>
                      {neighbors.length ? (
                        <ul>{neighbors.map((n) => <li key={n.id}>{n.title}<span>{Math.round(n.tempoBpm)} BPM{n.key ? ` · ${n.key}` : ''}{n.keyMatch ? ' · key match' : ''}</span></li>)}</ul>
                      ) : (
                        <p className="audio-section-note">None within 4 BPM.</p>
                      )}
                    </div>
                  </div>

                  {f.lyrics?.text ? (
                    <details className="release-lyrics">
                      <summary>Lyrics transcript (machine draft, proofread before publishing)</summary>
                      <pre>{f.lyrics.text}</pre>
                      {matches?.length ? (
                        <div className="release-matches">
                          <h3>Overlaps with your Suno songs</h3>
                          <ul>
                            {matches.map((m) => (
                              <li key={m.id}>
                                <strong>{m.title}</strong> · {Math.round(m.overlap * 100)}% word overlap
                                {m.sharedLines.length ? <em> · shared: “{m.sharedLines[0]}”</em> : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : matches ? (
                        <p className="audio-section-note">No overlap with your Suno songs.</p>
                      ) : null}
                    </details>
                  ) : null}

                  {analysis?.limitations?.length ? (
                    <ul className="release-limits">{analysis.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul>
                  ) : null}

                  <div className="release-notes">
                    <div className="audio-row">
                      <h2><FileText size={16} /> Release notes</h2>
                      <div className="audio-actions">
                        <button className="audio-secondary" disabled={Boolean(busy)} onClick={() => void draft()}>
                          {busy === 'notes' ? <Loader2 size={14} className="release-spin" /> : <Sparkles size={14} />}
                          {notes ? 'Write again' : 'Write release notes'}
                        </button>
                        {notes ? (
                          <button className="audio-primary" disabled={Boolean(busy)} onClick={() => void save()}>
                            <Save size={14} /> {busy === 'save' ? 'Saving…' : 'Save to track'}
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {notes ? (
                      <>
                        {notes.saved_at ? <p className="audio-section-note">Saved {new Date(notes.saved_at).toLocaleString()}</p> : null}
                        <label className="lyric-field">
                          Notes (Markdown, edit freely)
                          <textarea value={notes.markdown} onChange={(e) => setNotes({ ...notes, markdown: e.target.value, saved_at: undefined })} />
                        </label>
                        <ul className="release-checklist" aria-label="Release checklist">
                          {notes.checklist.map((c, i) => (
                            <li key={i}>
                              <label>
                                <input
                                  type="checkbox"
                                  checked={c.done}
                                  onChange={() =>
                                    setNotes({
                                      ...notes,
                                      saved_at: undefined,
                                      checklist: notes.checklist.map((x, j) => (j === i ? { ...x, done: !x.done } : x)),
                                    })
                                  }
                                />
                                {c.item}
                              </label>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <p className="audio-section-note">Drafted from the measurements above. Nothing is published; you edit and save.</p>
                    )}
                  </div>
                </>
              ) : selectedJob?.status === 'completed' ? (
                <p className="audio-empty">Loading the analysis…</p>
              ) : !selectedJob ? (
                <p className="audio-empty">Not analyzed yet. Press Analyze to send it to your GPU.</p>
              ) : null}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
