import { describe, expect, it } from 'vitest';
import { detectTempo } from '../detect-tempo';

function clickTrack(bpm: number, seconds: number, sampleRate = 22050) {
  const data = new Float32Array(Math.floor(seconds * sampleRate));
  const period = (60 / bpm) * sampleRate;
  for (let beat = 0.5 * sampleRate; beat < data.length; beat += period) {
    for (let i = 0; i < 0.03 * sampleRate && beat + i < data.length; i++) {
      data[Math.floor(beat) + i] = Math.sin((i * 2 * Math.PI * 60) / sampleRate) * Math.exp(-i / (0.008 * sampleRate));
    }
  }
  return { sampleRate, length: data.length, numberOfChannels: 1, duration: seconds, getChannelData: () => data } as unknown as AudioBuffer;
}

const file = { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Blob;
const decodingTo = (buffer: AudioBuffer) => () => ({ decodeAudioData: async () => buffer });

describe('detectTempo', () => {
  it('finds the tempo of a decoded song', async () => {
    expect((await detectTempo(file, decodingTo(clickTrack(92, 20))))?.bpm).toBe(92);
    expect((await detectTempo(file, decodingTo(clickTrack(100, 20))))?.bpm).toBe(100);
  });

  it('returns null when the song is too short to find a beat', async () => {
    expect(await detectTempo(file, decodingTo(clickTrack(100, 2)))).toBeNull();
  });

  it('returns null when the browser cannot decode the file or has no audio support', async () => {
    expect(await detectTempo(file, () => ({ decodeAudioData: () => Promise.reject(new Error('EncodingError')) }))).toBeNull();
    expect(await detectTempo(file, () => null)).toBeNull();
  });
});
