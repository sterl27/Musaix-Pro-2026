import { describe, expect, it } from 'vitest';
import { measuredTempoBpm, ownedAudioPath, parseMeasurement, parseSummary, storedAudioFilename, strongestPitchClass } from '../analysis-contract';
import { exportReportJson, exportReportMarkdown, reportFilename } from '../analysis-export';
import type { MusaixTrackReport } from '../analysis-contract';

const measurement = {
  filename: 'tone.wav',
  sample_rate: 22050,
  duration_seconds: 1.02,
  metrics: {
    rms_mean: 0.12,
    rms_max: 0.4,
    zero_crossing_rate_mean: 0.04,
    spectral_centroid_mean: 2210.4,
    spectral_rolloff_mean: 8240.1,
    tempo_bpm: 94,
    chroma_mean: [0.1, 0.2, 0.1, 0.1, 0.9, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1]
  }
};

describe('analysis contract', () => {
  it('accepts a complete measurement and rejects invented or incomplete payloads', () => {
    expect(parseMeasurement(measurement)?.metrics.tempo_bpm).toBe(94);
    expect(parseMeasurement({ ...measurement, metrics: { ...measurement.metrics, tempo_bpm: 'fast' } })).toBeNull();
    expect(parseMeasurement({ ...measurement, metrics: { ...measurement.metrics, chroma_mean: [1, 2] } })).toBeNull();
    expect(parseMeasurement({ filename: 'x.wav' })).toBeNull();
  });

  it('accepts a shaped summary and rejects empty copy', () => {
    expect(parseSummary({ headline: 'Bright tone', overview: 'The centroid sits high.', notes: ['Tempo is 94 BPM.'] })?.headline).toBe('Bright tone');
    expect(parseSummary({ headline: '', overview: 'x', notes: ['y'] })).toBeNull();
    expect(parseSummary({ headline: 'x', overview: 'y', notes: [] })).toBeNull();
  });

  it('keeps storage paths inside the owner folder', () => {
    expect(ownedAudioPath('user-1/track.wav', 'user-1')).toBe(true);
    expect(ownedAudioPath('user-2/track.wav', 'user-1')).toBe(false);
    expect(ownedAudioPath('user-1/../user-2/track.wav', 'user-1')).toBe(false);
  });

  it('names the strongest chroma class without calling it a key', () => {
    expect(strongestPitchClass(measurement.metrics.chroma_mean)).toBe('E');
  });

  it('treats a non-positive tempo as unavailable', () => {
    expect(measuredTempoBpm(0)).toBeNull();
    expect(measuredTempoBpm(-1)).toBeNull();
    expect(measuredTempoBpm(94)).toBe(94);
  });

  it('does not invent a chroma class when the vector has no energy', () => {
    expect(strongestPitchClass([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe('Unavailable');
  });

  it('keeps the stored audio extension for measurement', () => {
    expect(storedAudioFilename('user-1/beat.m4a', 'Studio beat')).toBe('Studio beat.m4a');
    expect(storedAudioFilename('user-1/track.wav', 'Night sketch')).toBe('Night sketch.wav');
    expect(storedAudioFilename('user-1/notes.txt', 'Notes')).toBeNull();
  });
});

describe('report export', () => {
  const report: MusaixTrackReport = {
    id: 'report-1',
    trackId: 'track-1',
    title: 'Night sketch',
    createdAt: '2026-12-30T00:00:00Z',
    measurement,
    summary: { status: 'unavailable', reason: 'No model key is configured. Metrics are real; a summary was not generated.' }
  };

  it('exports measured numbers and does not invent a summary', () => {
    const json = JSON.parse(exportReportJson(report)) as { measurement: typeof measurement; summary: { status: string } };
    expect(json.measurement.metrics.tempo_bpm).toBe(94);
    expect(json.summary.status).toBe('unavailable');
    const markdown = exportReportMarkdown(report);
    expect(markdown).toContain('Tempo: 94 BPM');
    expect(markdown).toContain('No AI summary is included');
    expect(markdown).toContain('LUFS and true peak were not measured');
    expect(reportFilename('track-1', 'json')).toBe('musaix-track-report-track-1.json');
  });

  it('exports a missing tempo as unavailable instead of 0 BPM', () => {
    const silent: MusaixTrackReport = {
      ...report,
      measurement: { ...measurement, metrics: { ...measurement.metrics, tempo_bpm: 0 } }
    };
    expect(exportReportMarkdown(silent)).toContain('Tempo: Unavailable');
    expect(exportReportMarkdown(silent)).not.toContain('Tempo: 0 BPM');
    const json = JSON.parse(exportReportJson(silent)) as { measurement: { metrics: { tempo_bpm: number | null } }; tempo: string };
    expect(json.measurement.metrics.tempo_bpm).toBeNull();
    expect(json.tempo).toBe('unavailable');
  });
});
