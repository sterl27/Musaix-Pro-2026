import { parseMeasurement, type MusaixAnalysisMeasurement } from './analysis-contract';

export class AudioApiError extends Error {
  constructor(message: string, readonly status = 503) {
    super(message);
    this.name = 'AudioApiError';
  }
}

export function audioApiUrl(env: Record<string, string | undefined> = process.env): string | null {
  const configured = env.MUSAIX_AUDIO_API_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  if (env.NODE_ENV !== 'production') return 'http://127.0.0.1:8080';
  return null;
}

function measurementContentType(filename: string, blobType: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.ogg') || lower.endsWith('.oga')) return 'audio/ogg';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.webm')) return 'audio/webm';
  if (blobType === 'audio/mpeg' || blobType === 'audio/wav' || blobType === 'audio/x-wav') return blobType;
  return blobType;
}

export function workerApiKey(env: Record<string, string | undefined> = process.env): string | null {
  const key = env.MUSAIX_AUDIO_API_KEY?.trim();
  return key || null;
}

export function measurementRejectionMessage(detail: string): string {
  if (detail.includes('12 minutes')) return 'The audio is longer than 12 minutes.';
  if (detail.includes('decode') || detail.includes('decodable')) return 'The audio file could not be decoded.';
  if (detail.includes('memory limit')) return 'The audio file is too large to measure.';
  if (detail.includes('250 MB')) return 'The audio upload exceeds the 250 MB limit.';
  return 'The audio file was rejected by the measurement service.';
}

export const DEFAULT_MEASURE_TIMEOUT_MS = 110_000;
export const MIN_MEASURE_TIMEOUT_MS = 1_000;

export function measurementTimeoutMs(timeoutMs?: number): number {
  if (timeoutMs === undefined) return DEFAULT_MEASURE_TIMEOUT_MS;
  return Math.max(1, Math.min(DEFAULT_MEASURE_TIMEOUT_MS, Math.floor(timeoutMs)));
}

export async function measureAudioFile(
  file: Blob,
  filename: string,
  options: { url?: string | null; fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<MusaixAnalysisMeasurement> {
  const url = options.url === undefined ? audioApiUrl() : options.url;
  if (!url) {
    throw new AudioApiError('Audio measurement is not configured. Set MUSAIX_AUDIO_API_URL to the Python audio service.');
  }
  if (options.timeoutMs !== undefined && options.timeoutMs < MIN_MEASURE_TIMEOUT_MS) {
    throw new AudioApiError('The request ran out of time before measurement could start. No metrics were invented.', 504);
  }
  const workerKey = workerApiKey();
  if (!workerKey) {
    throw new AudioApiError('Audio measurement is not configured. Set MUSAIX_AUDIO_API_KEY for the Python audio service.');
  }

  // Storage downloads often arrive untyped or as application/octet-stream.
  // The Python service rejects those types, so send the type that matches the stored file.
  const typed = new Blob([file], { type: measurementContentType(filename, file.type) });
  const body = new FormData();
  body.append('file', typed, filename);

  let response: Response;
  try {
    response = await (options.fetchImpl ?? fetch)(`${url}/analyze`, {
      method: 'POST',
      body,
      headers: { Authorization: `Bearer ${workerKey}` },
      signal: AbortSignal.timeout(measurementTimeoutMs(options.timeoutMs))
    });
  } catch {
    throw new AudioApiError('The audio measurement service did not answer. No metrics were invented.');
  }

  if (response.status === 401 || response.status === 403) {
    throw new AudioApiError('The audio measurement service rejected the request. No metrics were invented.', 503);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    if (response.status === 400 || response.status === 413 || response.status === 415) {
      throw new AudioApiError(measurementRejectionMessage(detail), response.status);
    }
    if (response.status === 504) {
      throw new AudioApiError('The audio measurement service ran out of time. No metrics were invented.', 504);
    }
    throw new AudioApiError('The audio measurement service failed. No metrics were invented.', 502);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AudioApiError('The audio measurement service returned a response that is not JSON.', 502);
  }

  const measurement = parseMeasurement(payload);
  if (!measurement) {
    throw new AudioApiError('The audio measurement service returned metrics in an unexpected shape.', 502);
  }
  return measurement;
}
