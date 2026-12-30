'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Gauge } from 'lucide-react';
import { measuredTempoBpm, strongestPitchClass, type MusaixTrackReport } from '@/lib/audio/analysis-contract';
import type { MusaixTrack } from '@/types/musaix-supabase';

function formatNumber(value: number, digits = 3): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(digits);
}

async function downloadExport(trackId: string, format: 'json' | 'markdown') {
  const response = await fetch(`/api/audio/export?trackId=${encodeURIComponent(trackId)}&format=${format}`);
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Unable to export the report.' })) as { error?: string };
    throw new Error(body.error || 'Unable to export the report.');
  }
  const blob = await response.blob();
  const filename = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1]
    ?? (format === 'markdown' ? 'musaix-track-report.md' : 'musaix-track-report.json');
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(href);
}

export function TrackAnalysisPanel({
  signedIn,
  tracks,
  activeTrackId,
  onActiveTrackId,
  onAnalyzed
}: {
  signedIn: boolean;
  tracks: MusaixTrack[];
  activeTrackId: string | null;
  onActiveTrackId: (id: string | null) => void;
  onAnalyzed?: () => void;
}) {
  const [loaded, setLoaded] = useState<{ trackId: string; report: MusaixTrackReport | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const readGeneration = useRef(0);
  const activeTrackIdRef = useRef(activeTrackId);
  const report = signedIn && activeTrackId && loaded?.trackId === activeTrackId ? loaded.report : null;

  useEffect(() => {
    activeTrackIdRef.current = activeTrackId;
  }, [activeTrackId]);

  useEffect(() => {
    if (!signedIn || !activeTrackId) return;
    const generation = ++readGeneration.current;
    void fetch(`/api/audio/reports?trackId=${encodeURIComponent(activeTrackId)}`)
      .then(async response => {
        const body = await response.json() as { report?: MusaixTrackReport | null; error?: string };
        if (generation !== readGeneration.current) return;
        if (!response.ok) throw new Error(body.error || 'Unable to load the saved report.');
        setLoaded({ trackId: activeTrackId, report: body.report ?? null });
        setError('');
      })
      .catch(caught => {
        if (generation === readGeneration.current) {
          setError(caught instanceof Error ? caught.message : 'Unable to load the saved report.');
        }
      });
    return () => {
      readGeneration.current += 1;
    };
  }, [signedIn, activeTrackId]);

  async function analyze() {
    if (!activeTrackId || busy) return;
    const trackId = activeTrackId;
    readGeneration.current += 1;
    setBusy(true);
    setError('');
    setMessage('Measuring the stored track…');
    try {
      const response = await fetch('/api/audio/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackId })
      });
      const body = await response.json() as { report?: MusaixTrackReport; error?: string };
      if (!response.ok || !body.report) throw new Error(body.error || 'Analysis failed.');
      if (activeTrackIdRef.current !== trackId) return;
      setLoaded({ trackId, report: body.report });
      onAnalyzed?.();
      setMessage(body.report.summary.status === 'ready' ? 'Measured metrics and summary are ready.' : 'Measured metrics are ready. The summary was not generated.');
    } catch (caught) {
      if (activeTrackIdRef.current !== trackId) return;
      setError(caught instanceof Error ? caught.message : 'Analysis failed.');
      setMessage('');
    } finally {
      setBusy(false);
    }
  }

  async function exportReport(format: 'json' | 'markdown') {
    if (!activeTrackId || !report || busy) return;
    setBusy(true);
    setError('');
    try {
      await downloadExport(activeTrackId, format);
      setMessage(format === 'markdown' ? 'Markdown report downloaded.' : 'JSON report downloaded.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to export the report.');
    } finally {
      setBusy(false);
    }
  }

  const track = tracks.find(item => item.id === activeTrackId) ?? null;
  const metrics = report?.measurement.metrics;

  return (
    <section className="audio-section" aria-label="Track analysis">
      <div className="audio-row">
        <h2>Track analysis</h2>
        <span className="audio-section-note">{signedIn ? 'Measured in the audio service' : 'Sign in and save a track first'}</span>
      </div>
      <p className="lyric-intro">Save a WAV or MP3 to your private library, then measure it. Metrics come from the Python audio service. The summary only interprets those numbers.</p>
      {!signedIn ? (
        <div className="audio-empty">Sign in, save a track, and analyze it here. Local playback stays on this device until you save.</div>
      ) : tracks.length === 0 ? (
        <div className="audio-empty">Save a track to your library, then analyze it.</div>
      ) : (
        <div className="track-analysis">
          <label className="lyric-field">
            Track
            <select value={activeTrackId ?? ''} onChange={event => onActiveTrackId(event.target.value || null)}>
              <option value="">Choose a saved track</option>
              {tracks.map(item => (
                <option key={item.id} value={item.id}>{item.title}</option>
              ))}
            </select>
          </label>
          <div className="audio-actions">
            <button className="audio-primary" type="button" disabled={!track || busy} onClick={() => void analyze()}>
              <Gauge size={15} />
              {busy ? 'Working…' : report ? 'Analyze again' : 'Analyze track'}
            </button>
            <button className="audio-secondary" type="button" disabled={!report || busy} onClick={() => void exportReport('json')}>
              <Download size={15} />
              Export JSON
            </button>
            <button className="audio-secondary" type="button" disabled={!report || busy} onClick={() => void exportReport('markdown')}>
              <Download size={15} />
              Export Markdown
            </button>
          </div>
        </div>
      )}
      <div className="audio-message" role={error ? 'alert' : 'status'}>{error || message}</div>
      {report && metrics ? (
        <div className="lyric-results">
          <dl className="lyric-stats">
            <div><dt>Duration</dt><dd>{formatNumber(report.measurement.duration_seconds, 2)}s</dd><span>{report.measurement.sample_rate} Hz</span></div>
            <div><dt>Tempo</dt><dd>{measuredTempoBpm(metrics.tempo_bpm) == null ? 'Unavailable' : formatNumber(metrics.tempo_bpm, 1)}</dd><span>{measuredTempoBpm(metrics.tempo_bpm) == null ? 'not detected' : 'BPM, measured'}</span></div>
            <div><dt>RMS mean</dt><dd>{formatNumber(metrics.rms_mean, 4)}</dd><span>amplitude</span></div>
            <div><dt>RMS max</dt><dd>{formatNumber(metrics.rms_max, 4)}</dd><span>amplitude</span></div>
            <div><dt>Centroid</dt><dd>{formatNumber(metrics.spectral_centroid_mean, 0)}</dd><span>Hz</span></div>
            <div><dt>Rolloff</dt><dd>{formatNumber(metrics.spectral_rolloff_mean, 0)}</dd><span>Hz</span></div>
            <div><dt>Zero-crossing</dt><dd>{formatNumber(metrics.zero_crossing_rate_mean, 4)}</dd><span>mean</span></div>
            <div><dt>Strongest chroma</dt><dd>{strongestPitchClass(metrics.chroma_mean)}</dd><span>not a key label</span></div>
          </dl>
          {report.summary.status === 'ready' ? (
            <div className="track-summary">
              <h3>{report.summary.text.headline}</h3>
              <p>{report.summary.text.overview}</p>
              <ul>{report.summary.text.notes.map(note => <li key={note}>{note}</li>)}</ul>
              <p className="audio-section-note">Summary from {report.summary.provider} · {report.summary.model}. Metrics above are measured.</p>
            </div>
          ) : (
            <p className="lyric-callout" role="status">{report.summary.reason}</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
