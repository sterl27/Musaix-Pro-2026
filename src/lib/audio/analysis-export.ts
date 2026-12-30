import { measuredTempoBpm, strongestPitchClass, type MusaixTrackReport } from './analysis-contract';

function formatNumber(value: number, digits = 3): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(digits);
}

export function reportFilename(trackId: string, format: 'json' | 'markdown'): string {
  const safe = trackId.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 36) || 'track';
  return format === 'json' ? `musaix-track-report-${safe}.json` : `musaix-track-report-${safe}.md`;
}

export function exportReportJson(report: MusaixTrackReport): string {
  const tempo = measuredTempoBpm(report.measurement.metrics.tempo_bpm);
  return `${JSON.stringify({
    product: 'Musaix Pro',
    kind: 'track-analysis-report',
    reportId: report.id,
    trackId: report.trackId,
    title: report.title,
    createdAt: report.createdAt,
    measurement: {
      ...report.measurement,
      metrics: {
        ...report.measurement.metrics,
        tempo_bpm: tempo
      }
    },
    tempo: tempo == null ? 'unavailable' : tempo,
    summary: report.summary
  }, null, 2)}\n`;
}

export function exportReportMarkdown(report: MusaixTrackReport): string {
  const { measurement, summary } = report;
  const { metrics } = measurement;
  const chroma = metrics.chroma_mean.map((value, index) => `${['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][index]} ${formatNumber(value, 4)}`).join(', ');
  const summaryBlock = summary.status === 'ready'
    ? [`## Summary`, '', `_${summary.text.headline}_`, '', summary.text.overview, '', ...summary.text.notes.map(note => `- ${note}`), '', `Provider: ${summary.provider} (${summary.model})`]
    : [`## Summary`, '', `No AI summary is included. ${summary.reason}`];

  return [
    '# Musaix track report',
    '',
    `Title: ${report.title}`,
    `Created: ${report.createdAt}`,
    '',
    '## Measured metrics',
    '',
    'These values come from the Python audio service. They are measurements, not model guesses.',
    '',
    `- Duration: ${formatNumber(measurement.duration_seconds, 2)} s`,
    `- Sample rate: ${measurement.sample_rate} Hz`,
    `- Tempo: ${measuredTempoBpm(metrics.tempo_bpm) == null ? 'Unavailable' : `${formatNumber(metrics.tempo_bpm, 1)} BPM`}`,
    `- RMS mean: ${formatNumber(metrics.rms_mean, 4)}`,
    `- RMS max: ${formatNumber(metrics.rms_max, 4)}`,
    `- Zero-crossing rate mean: ${formatNumber(metrics.zero_crossing_rate_mean, 4)}`,
    `- Spectral centroid mean: ${formatNumber(metrics.spectral_centroid_mean, 1)} Hz`,
    `- Spectral rolloff mean: ${formatNumber(metrics.spectral_rolloff_mean, 1)} Hz`,
    `- Strongest chroma class: ${strongestPitchClass(metrics.chroma_mean)}`,
    `- Chroma mean: ${chroma}`,
    '',
    ...summaryBlock,
    '',
    'LUFS and true peak were not measured in this report.',
    ''
  ].join('\n');
}
