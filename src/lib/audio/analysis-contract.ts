export const ANALYSIS_SKILL = 'musaix-librosa-core-loop';
export const ANALYSIS_REPORT_VERSION = '1.0.0';
export const AUDIO_BUCKET = 'musaix-audio';
export const MAX_ANALYSIS_BYTES = 100 * 1024 * 1024;

export const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export type MusaixAudioMetrics = {
  rms_mean: number;
  rms_max: number;
  zero_crossing_rate_mean: number;
  spectral_centroid_mean: number;
  spectral_rolloff_mean: number;
  tempo_bpm: number;
  chroma_mean: number[];
};

export type MusaixAnalysisMeasurement = {
  filename: string;
  sample_rate: number;
  duration_seconds: number;
  metrics: MusaixAudioMetrics;
};

export type MusaixAnalysisSummary = {
  headline: string;
  overview: string;
  notes: string[];
};

export type MusaixSummaryState =
  | { status: 'ready'; provider: string; model: string; text: MusaixAnalysisSummary }
  | { status: 'unavailable'; reason: string };

export type MusaixTrackReport = {
  id: string;
  trackId: string;
  title: string;
  createdAt: string;
  measurement: MusaixAnalysisMeasurement;
  summary: MusaixSummaryState;
};

const METRIC_KEYS = [
  'rms_mean',
  'rms_max',
  'zero_crossing_rate_mean',
  'spectral_centroid_mean',
  'spectral_rolloff_mean',
  'tempo_bpm'
] as const;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function parseMeasurement(value: unknown): MusaixAnalysisMeasurement | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.filename !== 'string' || !record.filename.trim()) return null;
  if (!isFiniteNumber(record.sample_rate) || record.sample_rate <= 0) return null;
  if (!isFiniteNumber(record.duration_seconds) || record.duration_seconds <= 0) return null;
  if (!record.metrics || typeof record.metrics !== 'object' || Array.isArray(record.metrics)) return null;
  const metrics = record.metrics as Record<string, unknown>;
  for (const key of METRIC_KEYS) {
    if (!isFiniteNumber(metrics[key])) return null;
  }
  if (!Array.isArray(metrics.chroma_mean) || metrics.chroma_mean.length !== 12) return null;
  if (!metrics.chroma_mean.every(isFiniteNumber)) return null;
  return {
    filename: record.filename,
    sample_rate: record.sample_rate,
    duration_seconds: record.duration_seconds,
    metrics: {
      rms_mean: metrics.rms_mean as number,
      rms_max: metrics.rms_max as number,
      zero_crossing_rate_mean: metrics.zero_crossing_rate_mean as number,
      spectral_centroid_mean: metrics.spectral_centroid_mean as number,
      spectral_rolloff_mean: metrics.spectral_rolloff_mean as number,
      tempo_bpm: metrics.tempo_bpm as number,
      chroma_mean: metrics.chroma_mean as number[]
    }
  };
}

export function parseSummary(value: unknown): MusaixAnalysisSummary | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.headline !== 'string' || !record.headline.trim()) return null;
  if (typeof record.overview !== 'string' || !record.overview.trim()) return null;
  if (!Array.isArray(record.notes) || record.notes.length < 1 || record.notes.length > 6) return null;
  const notes = record.notes.filter((note): note is string => typeof note === 'string' && note.trim().length > 0);
  if (notes.length !== record.notes.length) return null;
  return {
    headline: record.headline.trim(),
    overview: record.overview.trim(),
    notes: notes.map(note => note.trim())
  };
}

export const STORED_AUDIO_EXTENSIONS = ['wav', 'mp3', 'm4a', 'aac', 'ogg', 'flac', 'webm'] as const;

export function storedAudioFilename(audioPath: string, title: string): string | null {
  const extension = audioPath.split('.').pop()?.toLowerCase() ?? '';
  if (!STORED_AUDIO_EXTENSIONS.includes(extension as (typeof STORED_AUDIO_EXTENSIONS)[number])) return null;
  const base = (title || 'track').trim() || 'track';
  return `${base}.${extension}`;
}

export function measuredTempoBpm(tempo: number): number | null {
  return tempo > 0 ? tempo : null;
}

export function strongestPitchClass(chroma: number[]): string {
  if (!chroma.some(value => value > 0)) return 'Unavailable';
  let best = 0;
  for (let i = 1; i < chroma.length; i += 1) {
    if (chroma[i] > chroma[best]) best = i;
  }
  return PITCH_CLASSES[best] ?? 'Unavailable';
}

export function ownedAudioPath(path: string | null | undefined, userId: string): path is string {
  if (!path || !userId) return false;
  if (!path.startsWith(`${userId}/`)) return false;
  return !path.split('/').some(part => part === '..' || part === '.' || part === '');
}
