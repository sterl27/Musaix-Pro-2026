import type { Metadata } from 'next';
import { LyricMapRoom } from '@/components/lyric-map/lyric-map-room';

export const metadata: Metadata = {
  title: 'Lyric Map',
  description: 'Paste a verse or import one public Suno song and see its rhymes as a map. Nothing is uploaded and nothing is saved on a server.',
};

export default function LyricMapPage() {
  return <LyricMapRoom />;
}
