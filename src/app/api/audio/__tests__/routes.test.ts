// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  signedInAudioUser: vi.fn()
}));

vi.mock('@/lib/audio/analysis-session', async () => {
  const actual = await vi.importActual<typeof import('@/lib/audio/analysis-session')>('@/lib/audio/analysis-session');
  return { ...actual, signedInAudioUser: mocks.signedInAudioUser };
});

import { POST as analyze } from '@/app/api/audio/analyze/route';
import { GET as reports } from '@/app/api/audio/reports/route';
import { GET as exportReport } from '@/app/api/audio/export/route';

const measurement = {
  filename: 'tone.wav',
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
};

function clientFor(track: Record<string, unknown> | null, report: Record<string, unknown> | null = null) {
  const download = vi.fn(async () => ({ data: new Blob(['RIFFWAVE']), error: null }));
  const savedRow = {
    id: 'report-1',
    user_id: 'user-1',
    track_id: 'track-1',
    report_version: '1.0.0',
    skill: 'musaix-librosa-core-loop',
    summary: { status: 'unavailable', reason: 'Metrics are saved. A summary was not generated yet.' },
    raw_report: measurement,
    created_at: '2026-12-30T00:00:00Z'
  };
  const insertReport = vi.fn(() => ({
    select: () => ({
      single: async () => ({ data: savedRow, error: null })
    })
  }));
  const updateReport = vi.fn((patch: { summary?: unknown }) => ({
    eq: () => ({
      eq: () => ({
        select: () => ({
          single: async () => ({ data: { ...savedRow, summary: patch.summary ?? savedRow.summary }, error: null })
        })
      })
    })
  }));
  const update = vi.fn((patch: Record<string, unknown>) => {
    void patch;
    return { eq: () => ({ eq: async (): Promise<{ error: { message: string } | null }> => ({ error: null }) }) };
  });
  const maybeSingle = vi.fn(async () => ({ data: track, error: null }));
  const reportMaybe = vi.fn(async () => ({ data: report, error: null }));
  const from = vi.fn((table: string) => {
    if (table === 'musaix_tracks') {
      return {
        select: () => ({ eq: () => ({ eq: () => ({ maybeSingle }) }) }),
        update
      };
    }
    if (table === 'musaix_audio_reports') {
      return {
        insert: insertReport,
        update: updateReport,
        select: () => ({ eq: () => ({ eq: () => ({ order: () => ({ limit: () => ({ maybeSingle: reportMaybe }) }) }) }) })
      };
    }
    return { insert: vi.fn(async () => ({ error: null })) };
  });
  return {
    client: { from, storage: { from: () => ({ download }) } },
    download,
    insertReport,
    updateReport,
    update
  };
}

describe('audio analysis routes', () => {
  const originalGateway = process.env.AI_GATEWAY_API_KEY;
  const originalGemini = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const originalOpenAi = process.env.OPENAI_API_KEY;
  const originalAudio = process.env.MUSAIX_AUDIO_API_URL;
  const originalAudioKey = process.env.MUSAIX_AUDIO_API_KEY;

  beforeEach(() => {
    mocks.signedInAudioUser.mockReset();
    delete process.env.AI_GATEWAY_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    process.env.MUSAIX_AUDIO_API_URL = 'http://audio.test';
    process.env.MUSAIX_AUDIO_API_KEY = 'worker-secret';
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (originalGateway === undefined) delete process.env.AI_GATEWAY_API_KEY; else process.env.AI_GATEWAY_API_KEY = originalGateway;
    if (originalGemini === undefined) delete process.env.GOOGLE_GENERATIVE_AI_API_KEY; else process.env.GOOGLE_GENERATIVE_AI_API_KEY = originalGemini;
    if (originalOpenAi === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = originalOpenAi;
    if (originalAudio === undefined) delete process.env.MUSAIX_AUDIO_API_URL; else process.env.MUSAIX_AUDIO_API_URL = originalAudio;
    if (originalAudioKey === undefined) delete process.env.MUSAIX_AUDIO_API_KEY; else process.env.MUSAIX_AUDIO_API_KEY = originalAudioKey;
  });

  it('rejects unsigned analysis before reading a track', async () => {
    mocks.signedInAudioUser.mockResolvedValue(null);
    const response = await analyze(new Request('https://sterlai.com/api/audio/analyze', { method: 'POST', body: JSON.stringify({ trackId: 'track-1' }) }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Sign in required.' });
  });

  it('measures a stored track and does not invent a summary when no model key is set', async () => {
    const fake = clientFor({ id: 'track-1', user_id: 'user-1', title: 'Night sketch', audio_path: 'user-1/track-1.wav' });
    mocks.signedInAudioUser.mockResolvedValue({ client: fake.client, user: { id: 'user-1' } });
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(measurement), { status: 200 }));

    const response = await analyze(new Request('https://sterlai.com/api/audio/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId: 'track-1' })
    }));
    const body = await response.json() as { report: { measurement: typeof measurement; summary: { status: string } } };
    expect(response.status).toBe(200);
    expect(body.report.measurement.metrics.tempo_bpm).toBe(120);
    expect(body.report.summary.status).toBe('unavailable');
    expect(fake.download).toHaveBeenCalledWith('user-1/track-1.wav');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fake.insertReport).toHaveBeenCalledTimes(1);
    expect(fake.updateReport).toHaveBeenCalledTimes(1);
    expect(fake.insertReport.mock.invocationCallOrder[0]).toBeLessThan(fake.updateReport.mock.invocationCallOrder[0] ?? 0);
  });

  it('saves metrics before asking a model for a summary', async () => {
    process.env.AI_GATEWAY_API_KEY = 'gateway-test';
    const fake = clientFor({ id: 'track-1', user_id: 'user-1', title: 'Night sketch', audio_path: 'user-1/track-1.wav' });
    mocks.signedInAudioUser.mockResolvedValue({ client: fake.client, user: { id: 'user-1' } });
    const order: string[] = [];
    fake.insertReport.mockImplementation(() => {
      order.push('insert');
      return {
        select: () => ({
          single: async () => ({
            data: {
              id: 'report-1',
              user_id: 'user-1',
              track_id: 'track-1',
              report_version: '1.0.0',
              skill: 'musaix-librosa-core-loop',
              summary: { status: 'unavailable', reason: 'Metrics are saved. A summary was not generated yet.' },
              raw_report: measurement,
              created_at: '2026-12-30T00:00:00Z'
            },
            error: null
          })
        })
      };
    });
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/analyze')) {
        order.push('measure');
        return new Response(JSON.stringify(measurement), { status: 200 });
      }
      order.push('summary');
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({
          headline: 'Steady click',
          overview: 'Tempo sits near 120 BPM.',
          notes: ['RMS mean is 0.2.']
        }) } }]
      }), { status: 200 });
    });

    const response = await analyze(new Request('https://sterlai.com/api/audio/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId: 'track-1' })
    }));
    const body = await response.json() as { report: { summary: { status: string; text?: { headline: string } } } };
    expect(response.status).toBe(200);
    expect(order).toEqual(['measure', 'insert', 'summary']);
    expect(body.report.summary.status).toBe('ready');
    expect(body.report.summary.text?.headline).toBe('Steady click');
  });

  it('does not let a long measurement consume the save window', async () => {
    let now = 1_000_000;
    const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    const fake = clientFor({ id: 'track-1', user_id: 'user-1', title: 'Night sketch', audio_path: 'user-1/track-1.wav' });
    fake.download.mockImplementation(async () => {
      now += 40_000;
      return { data: new Blob(['RIFFWAVE']), error: null };
    });
    mocks.signedInAudioUser.mockResolvedValue({ client: fake.client, user: { id: 'user-1' } });
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(measurement), { status: 200 }));

    const response = await analyze(new Request('https://sterlai.com/api/audio/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId: 'track-1' })
    }));
    expect(response.status).toBe(200);
    expect(timeoutSpy).toHaveBeenCalledWith(72_000);
    expect(timeoutSpy).not.toHaveBeenCalledWith(110_000);
    expect(fake.insertReport).toHaveBeenCalledTimes(1);
    dateSpy.mockRestore();
    timeoutSpy.mockRestore();
  });

  it('fails before measurement when too little time remains to save a report', async () => {
    let now = 1_000_000;
    const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const fake = clientFor({ id: 'track-1', user_id: 'user-1', title: 'Night sketch', audio_path: 'user-1/track-1.wav' });
    fake.download.mockImplementation(async () => {
      now += 112_000;
      return { data: new Blob(['RIFFWAVE']), error: null };
    });
    mocks.signedInAudioUser.mockResolvedValue({ client: fake.client, user: { id: 'user-1' } });
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(measurement), { status: 200 }));

    const response = await analyze(new Request('https://sterlai.com/api/audio/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId: 'track-1' })
    }));
    const body = await response.json() as { error?: string; report?: unknown };
    expect(response.status).toBe(504);
    expect(body.error).toMatch(/No metrics were invented/);
    expect(body.report).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
    expect(fake.insertReport).not.toHaveBeenCalled();
    dateSpy.mockRestore();
  });

  it('keeps a stored m4a extension when measuring', async () => {
    const fake = clientFor({ id: 'track-1', user_id: 'user-1', title: 'Studio beat', audio_path: 'user-1/track-1.m4a', status: 'uploaded', tempo_bpm: 92 });
    mocks.signedInAudioUser.mockResolvedValue({ client: fake.client, user: { id: 'user-1' } });
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(measurement), { status: 200 }));

    const response = await analyze(new Request('https://sterlai.com/api/audio/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId: 'track-1' })
    }));
    expect(response.status).toBe(200);
    const sent = vi.mocked(fetch).mock.calls[0]?.[1] as { body: FormData; headers: { Authorization: string } };
    expect((sent.body.get('file') as File).name).toBe('Studio beat.m4a');
    expect(sent.headers.Authorization).toBe('Bearer worker-secret');
    expect(fake.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'analyzed', duration_sec: 1.1 }));
    expect(fake.update.mock.calls[0]?.[0]).toEqual(expect.not.objectContaining({ tempo_bpm: expect.anything() }));
  });

  it('does not mark an analyzed track failed when re-analysis cannot reach the worker', async () => {
    const fake = clientFor({ id: 'track-1', user_id: 'user-1', title: 'Night sketch', audio_path: 'user-1/track-1.wav', status: 'analyzed', tempo_bpm: 120 });
    mocks.signedInAudioUser.mockResolvedValue({ client: fake.client, user: { id: 'user-1' } });
    vi.mocked(fetch).mockRejectedValue(new Error('offline'));

    const response = await analyze(new Request('https://sterlai.com/api/audio/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId: 'track-1' })
    }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'The audio measurement service did not answer. No metrics were invented.' });
    expect(fake.update).not.toHaveBeenCalled();
    expect(fake.insertReport).not.toHaveBeenCalled();
  });

  it('does not write a zero tempo onto a track that has none', async () => {
    const silent = { ...measurement, metrics: { ...measurement.metrics, tempo_bpm: 0 } };
    const fake = clientFor({ id: 'track-1', user_id: 'user-1', title: 'Night sketch', audio_path: 'user-1/track-1.wav', status: 'uploaded', tempo_bpm: null });
    mocks.signedInAudioUser.mockResolvedValue({ client: fake.client, user: { id: 'user-1' } });
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(silent), { status: 200 }));

    const response = await analyze(new Request('https://sterlai.com/api/audio/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId: 'track-1' })
    }));
    expect(response.status).toBe(200);
    expect(fake.update.mock.calls[0]?.[0]).toEqual(expect.not.objectContaining({ tempo_bpm: expect.anything() }));
  });

  it('returns the saved report when the track status update fails', async () => {
    const fake = clientFor({ id: 'track-1', user_id: 'user-1', title: 'Night sketch', audio_path: 'user-1/track-1.wav', status: 'uploaded' });
    fake.update.mockImplementation(() => ({ eq: () => ({ eq: async () => ({ error: { message: 'status write failed' } }) }) }));
    mocks.signedInAudioUser.mockResolvedValue({ client: fake.client, user: { id: 'user-1' } });
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(measurement), { status: 200 }));

    const response = await analyze(new Request('https://sterlai.com/api/audio/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId: 'track-1' })
    }));
    const body = await response.json() as { report?: { id: string }; error?: string };
    expect(response.status).toBe(200);
    expect(body.report?.id).toBe('report-1');
    expect(body.error).toBeUndefined();
    expect(fake.insertReport).toHaveBeenCalledTimes(1);
  });

  it('refuses another user track and a path outside the owner folder', async () => {
    mocks.signedInAudioUser.mockResolvedValue({ client: clientFor(null).client, user: { id: 'user-1' } });
    const missing = await analyze(new Request('https://sterlai.com/api/audio/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId: 'track-9' })
    }));
    expect(missing.status).toBe(404);

    const stolen = clientFor({ id: 'track-1', user_id: 'user-1', title: 'Night sketch', audio_path: 'user-2/track-1.wav' });
    mocks.signedInAudioUser.mockResolvedValue({ client: stolen.client, user: { id: 'user-1' } });
    const forbidden = await analyze(new Request('https://sterlai.com/api/audio/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId: 'track-1' })
    }));
    expect(forbidden.status).toBe(403);
    expect(stolen.download).not.toHaveBeenCalled();
  });

  it('loads a saved report and exports it', async () => {
    const row = {
      id: 'report-1',
      user_id: 'user-1',
      track_id: 'track-1',
      raw_report: measurement,
      summary: { status: 'unavailable', reason: 'No model key is configured. Metrics are real; a summary was not generated.' },
      created_at: '2026-12-30T00:00:00Z'
    };
    const fake = clientFor({ id: 'track-1', user_id: 'user-1', title: 'Night sketch', audio_path: 'user-1/track-1.wav' }, row);
    mocks.signedInAudioUser.mockResolvedValue({ client: fake.client, user: { id: 'user-1' } });

    const loaded = await reports(new Request('https://sterlai.com/api/audio/reports?trackId=track-1'));
    expect(loaded.status).toBe(200);
    expect((await loaded.json() as { report: { id: string } }).report.id).toBe('report-1');

    const exported = await exportReport(new Request('https://sterlai.com/api/audio/export?trackId=track-1&format=markdown'));
    expect(exported.status).toBe(200);
    expect(exported.headers.get('content-disposition')).toContain('musaix-track-report-track-1.md');
    expect(await exported.text()).toContain('Tempo: 120 BPM');
  });
});
