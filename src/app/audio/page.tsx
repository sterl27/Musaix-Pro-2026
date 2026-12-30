import type { Metadata } from 'next';
import { AudioWorkspace } from '@/components/audio/audio-workspace';

export const metadata: Metadata = {
  title: 'Audio',
  description: 'Drop one song, save it to your private library, measure it, read the summary, and export the report.'
};

export default function AudioPage() { return <AudioWorkspace/>; }
