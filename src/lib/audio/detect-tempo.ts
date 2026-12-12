import { estimateTempo, type TempoEstimate } from '@/lib/two-track/analyze';

type DecodingContext = { decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer> };
type ContextFactory = () => DecodingContext | null;

/** An offline context decodes without starting audio output, so no user gesture or speaker is needed. */
const defaultContext: ContextFactory = () => {
  const Offline = typeof window === 'undefined' ? undefined : (window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext);
  return Offline ? new Offline(1, 1, 44100) : null;
};

/**
 * Decodes an audio file in the browser and estimates its tempo with the two-track studio's detector.
 * Returns null when the browser cannot decode the file or the song is too short or too even to find a beat.
 */
export async function detectTempo(file: Blob, createContext: ContextFactory = defaultContext): Promise<TempoEstimate | null> {
  const context = createContext();
  if (!context) return null;
  try {
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    return estimateTempo(buffer);
  } catch {
    return null;
  }
}
