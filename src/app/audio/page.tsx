import type { Metadata } from 'next';
import { AudioWorkspace } from '@/components/audio/audio-workspace';

export const metadata: Metadata = {
  title: 'Audio',
  description: 'Drop one song and keep it playing through Studio and Canvas. Nothing uploads until you choose to save it.'
};
export default function AudioPage() { return <AudioWorkspace/>; }
