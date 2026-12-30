import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TrackAnalysisPanel } from '../track-analysis';
import type { MusaixTrack } from '@/types/musaix-supabase';

const track = {
  id: 'track-1',
  user_id: 'user-1',
  project_id: null,
  title: 'Night sketch',
  artist: null,
  source_type: 'upload',
  audio_path: 'user-1/track-1.wav',
  waveform_path: null,
  cover_path: null,
  duration_sec: null,
  tempo_bpm: null,
  estimated_key: null,
  status: 'uploaded',
  metadata: {},
  created_at: '2026-12-30T00:00:00Z',
  updated_at: '2026-12-30T00:00:00Z'
} as MusaixTrack;

describe('track analysis panel', () => {
  it('asks a signed-out user to sign in and save a track', () => {
    render(<TrackAnalysisPanel signedIn={false} tracks={[]} activeTrackId={null} onActiveTrackId={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Track analysis' })).toBeInTheDocument();
    expect(screen.getByText(/Sign in, save a track/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Analyze track' })).not.toBeInTheDocument();
  });

  it('shows measured metrics from the API and does not treat a missing summary as a result', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/api/audio/reports')) return new Response(JSON.stringify({ report: null }), { status: 200 });
      return new Response(JSON.stringify({
        report: {
          id: 'report-1',
          trackId: 'track-1',
          title: 'Night sketch',
          createdAt: '2026-12-30T00:00:00Z',
          measurement: {
            filename: 'Night sketch.wav',
            sample_rate: 22050,
            duration_seconds: 1.1,
            metrics: {
              rms_mean: 0.2,
              rms_max: 0.4,
              zero_crossing_rate_mean: 0.05,
              spectral_centroid_mean: 1000,
              spectral_rolloff_mean: 2000,
              tempo_bpm: 120,
              chroma_mean: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
            }
          },
          summary: { status: 'unavailable', reason: 'No model key is configured. Metrics are real; a summary was not generated.' }
        }
      }), { status: 200 });
    }));

    render(<TrackAnalysisPanel signedIn tracks={[track]} activeTrackId="track-1" onActiveTrackId={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Analyze track' }));
    expect(await screen.findByText('BPM, measured')).toBeInTheDocument();
    expect(screen.getByText('120')).toBeInTheDocument();
    expect(screen.getByText(/No model key is configured/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export JSON' })).toBeEnabled();
    vi.unstubAllGlobals();
  });

  it('keeps a finished analysis when an older report read arrives later', async () => {
    let releaseRead: ((value: Response) => void) | undefined;
    const pendingRead = new Promise<Response>(resolve => {
      releaseRead = resolve;
    });
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/api/audio/reports')) return pendingRead;
      return new Response(JSON.stringify({
        report: {
          id: 'report-2',
          trackId: 'track-1',
          title: 'Night sketch',
          createdAt: '2026-12-30T00:01:00Z',
          measurement: {
            filename: 'Night sketch.wav',
            sample_rate: 22050,
            duration_seconds: 1.1,
            metrics: {
              rms_mean: 0.2,
              rms_max: 0.4,
              zero_crossing_rate_mean: 0.05,
              spectral_centroid_mean: 1000,
              spectral_rolloff_mean: 2000,
              tempo_bpm: 120,
              chroma_mean: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
            }
          },
          summary: { status: 'unavailable', reason: 'No model key is configured. Metrics are real; a summary was not generated.' }
        }
      }), { status: 200 });
    }));

    render(<TrackAnalysisPanel signedIn tracks={[track]} activeTrackId="track-1" onActiveTrackId={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Analyze track' }));
    expect(await screen.findByText('BPM, measured')).toBeInTheDocument();
    releaseRead?.(new Response(JSON.stringify({ report: null }), { status: 200 }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Export JSON' })).toBeEnabled());
    expect(screen.getByText('120')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('shows a zero tempo as unavailable instead of measured', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/api/audio/reports')) {
        return new Response(JSON.stringify({
          report: {
            id: 'report-1',
            trackId: 'track-1',
            title: 'Night sketch',
            createdAt: '2026-12-30T00:00:00Z',
            measurement: {
              filename: 'Night sketch.wav',
              sample_rate: 22050,
              duration_seconds: 1.1,
              metrics: {
                rms_mean: 0.2,
                rms_max: 0.4,
                zero_crossing_rate_mean: 0.05,
                spectral_centroid_mean: 1000,
                spectral_rolloff_mean: 2000,
                tempo_bpm: 0,
                chroma_mean: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
              }
            },
            summary: { status: 'unavailable', reason: 'No model key is configured. Metrics are real; a summary was not generated.' }
          }
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'unused' }), { status: 500 });
    }));

    render(<TrackAnalysisPanel signedIn tracks={[track]} activeTrackId="track-1" onActiveTrackId={() => {}} />);
    expect(await screen.findByText('Unavailable')).toBeInTheDocument();
    expect(screen.getByText('not detected')).toBeInTheDocument();
    expect(screen.queryByText('BPM, measured')).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('does not keep one track status after another track is selected', async () => {
    const other = { ...track, id: 'track-2', title: 'Second sketch', audio_path: 'user-1/track-2.wav' };
    let finishAnalyze: ((value: Response) => void) | undefined;
    const pendingAnalyze = new Promise<Response>(resolve => {
      finishAnalyze = resolve;
    });
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/api/audio/reports')) return new Response(JSON.stringify({ report: null }), { status: 200 });
      return pendingAnalyze;
    }));

    const view = render(<TrackAnalysisPanel signedIn tracks={[track, other]} activeTrackId="track-1" onActiveTrackId={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Analyze track' }));
    expect(await screen.findByText('Measuring the stored track…')).toBeInTheDocument();
    view.rerender(<TrackAnalysisPanel signedIn tracks={[track, other]} activeTrackId="track-2" onActiveTrackId={() => {}} />);
    expect(screen.queryByText('Measuring the stored track…')).not.toBeInTheDocument();
    finishAnalyze?.(new Response(JSON.stringify({
      report: {
        id: 'report-1',
        trackId: 'track-1',
        title: 'Night sketch',
        createdAt: '2026-12-30T00:00:00Z',
        measurement: {
          filename: 'Night sketch.wav',
          sample_rate: 22050,
          duration_seconds: 1.1,
          metrics: {
            rms_mean: 0.2,
            rms_max: 0.4,
            zero_crossing_rate_mean: 0.05,
            spectral_centroid_mean: 1000,
            spectral_rolloff_mean: 2000,
            tempo_bpm: 120,
            chroma_mean: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
          }
        },
        summary: { status: 'unavailable', reason: 'No model key is configured. Metrics are real; a summary was not generated.' }
      }
    }), { status: 200 }));
    await waitFor(() => expect(screen.queryByText('BPM, measured')).not.toBeInTheDocument());
    expect(screen.queryByText(/Measured metrics are ready/)).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('keeps the saved report when analyze again fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/api/audio/reports')) {
        return new Response(JSON.stringify({
          report: {
            id: 'report-1',
            trackId: 'track-1',
            title: 'Night sketch',
            createdAt: '2026-12-30T00:00:00Z',
            measurement: {
              filename: 'Night sketch.wav',
              sample_rate: 22050,
              duration_seconds: 1.1,
              metrics: {
                rms_mean: 0.2,
                rms_max: 0.4,
                zero_crossing_rate_mean: 0.05,
                spectral_centroid_mean: 1000,
                spectral_rolloff_mean: 2000,
                tempo_bpm: 120,
                chroma_mean: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
              }
            },
            summary: { status: 'unavailable', reason: 'No model key is configured. Metrics are real; a summary was not generated.' }
          }
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'The audio measurement service did not answer. No metrics were invented.' }), { status: 503 });
    }));

    render(<TrackAnalysisPanel signedIn tracks={[track]} activeTrackId="track-1" onActiveTrackId={() => {}} />);
    expect(await screen.findByText('BPM, measured')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Analyze again' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No metrics were invented/);
    expect(screen.getByText('120')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export JSON' })).toBeEnabled();
    vi.unstubAllGlobals();
  });
});
