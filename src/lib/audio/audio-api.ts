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
  if (blobType === 'audio/mpeg' || blobType === 'audio/wav' || blobType === 'audio/x-wav') return blobType;
  return blobType;
}

export async function measureAudioFile(
  file: Blob,
  filename: string,
  options: { url?: string | null; fetchImpl?: typeof fetch } = {}
): Promise<MusaixAnalysisMeasurement> {
  const url = options.url === undefined ? audioApiUrl() : options.url;
  if (!url) {
    throw new AudioApiError('Audio measurement is not configured. Set MUSAIX_AUDIO_API_URL to the Python audio service.');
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
      signal: AbortSignal.timeout(110_000)
    });
  } catch {
    throw new AudioApiError('The audio measurement service did not answer. No metrics were invented.');
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    if (response.status === 400 || response.status === 413 || response.status === 415) {
      throw new AudioApiError(detail.includes('decode') ? 'The audio file could not be decoded.' : 'The audio file was rejected by the measurement service.', response.status);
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
