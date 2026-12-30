import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioApiError, audioApiUrl, measureAudioFile } from '../audio-api';

const measurement = {
  filename: 'tone.wav',
  sample_rate: 22050,
  duration_seconds: 1,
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

describe('audio API client', () => {
  const originalKey = process.env.MUSAIX_AUDIO_API_KEY;

  beforeEach(() => {
    process.env.MUSAIX_AUDIO_API_KEY = 'worker-secret';
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.MUSAIX_AUDIO_API_KEY;
    else process.env.MUSAIX_AUDIO_API_KEY = originalKey;
  });

  it('uses the configured worker URL and refuses a missing production URL', () => {
    expect(audioApiUrl({ MUSAIX_AUDIO_API_URL: 'https://audio.example/' })).toBe('https://audio.example');
    expect(audioApiUrl({ NODE_ENV: 'development' })).toBe('http://127.0.0.1:8080');
    expect(audioApiUrl({ NODE_ENV: 'production' })).toBeNull();
  });

  it('returns validated measurements from the worker', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify(measurement), { status: 200 }));
    const result = await measureAudioFile(new Blob(['wav']), 'tone.wav', { url: 'http://audio.test', fetchImpl });
    expect(result.metrics.tempo_bpm).toBe(120);
    expect(fetchImpl).toHaveBeenCalledWith('http://audio.test/analyze', expect.objectContaining({
      method: 'POST',
      headers: { Authorization: 'Bearer worker-secret' }
    }));
    const sent = fetchImpl.mock.calls[0]?.[1] as { body: FormData };
    const uploaded = sent.body.get('file');
    expect(uploaded).toBeInstanceOf(Blob);
    expect((uploaded as Blob).type).toBe('audio/wav');
  });

  it('labels an untyped stored download as WAV before measuring', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify(measurement), { status: 200 }));
    await measureAudioFile(new Blob(['RIFFWAVE'], { type: 'application/octet-stream' }), 'tone.wav', {
      url: 'http://audio.test',
      fetchImpl
    });
    const sent = fetchImpl.mock.calls[0]?.[1] as { body: FormData };
    expect((sent.body.get('file') as Blob).type).toBe('audio/wav');
  });

  it('keeps the duration and decode rejection messages from the worker', async () => {
    await expect(measureAudioFile(new Blob(['wav']), 'tone.wav', {
      url: 'http://audio.test',
      fetchImpl: vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'Audio is longer than 12 minutes' }), { status: 413 }))
    })).rejects.toThrow(/longer than 12 minutes/);

    await expect(measureAudioFile(new Blob(['wav']), 'tone.wav', {
      url: 'http://audio.test',
      fetchImpl: vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'Audio file contains no decodable samples' }), { status: 400 }))
    })).rejects.toThrow(/could not be decoded/);
  });

  it('does not invent metrics when the worker fails or returns junk', async () => {
    await expect(measureAudioFile(new Blob(['wav']), 'tone.wav', {
      url: 'http://audio.test',
      fetchImpl: vi.fn().mockResolvedValue(new Response('nope', { status: 500 }))
    })).rejects.toBeInstanceOf(AudioApiError);

    await expect(measureAudioFile(new Blob(['wav']), 'tone.wav', {
      url: 'http://audio.test',
      fetchImpl: vi.fn().mockResolvedValue(new Response(JSON.stringify({ filename: 'tone.wav' }), { status: 200 }))
    })).rejects.toThrow(/unexpected shape/);
  });

  it('does not call the worker when the measurement credential is missing', async () => {
    delete process.env.MUSAIX_AUDIO_API_KEY;
    const fetchImpl = vi.fn();
    await expect(measureAudioFile(new Blob(['wav']), 'tone.wav', {
      url: 'http://audio.test',
      fetchImpl
    })).rejects.toThrow(/MUSAIX_AUDIO_API_KEY/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('does not start measurement when the request has no time left', async () => {
    const fetchImpl = vi.fn();
    await expect(measureAudioFile(new Blob(['wav']), 'tone.wav', {
      url: 'http://audio.test',
      fetchImpl,
      timeoutMs: 200
    })).rejects.toThrow(/ran out of time before measurement/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('caps a measurement timeout to the remaining request time', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify(measurement), { status: 200 }));
    await measureAudioFile(new Blob(['wav']), 'tone.wav', {
      url: 'http://audio.test',
      fetchImpl,
      timeoutMs: 72_000
    });
    expect(timeoutSpy).toHaveBeenCalledWith(72_000);
    timeoutSpy.mockRestore();
  });
});
