import type { Metadata } from 'next';
import { MusaixCanvas } from '@/components/musaix/musaix-canvas';

export const metadata: Metadata = {
  title: 'Canvas',
  description: 'Reference, prompt, project, export. A locked path from a song to a production brief.'
};

export default function CanvasPage() {
  return <MusaixCanvas />;
}
