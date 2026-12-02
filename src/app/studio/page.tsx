import { JetBrains_Mono } from 'next/font/google';
import { TwoTrackStudio } from '@/components/two-track/two-track-studio';
import './studio.css';

const mono = JetBrains_Mono({ subsets: ['latin'], display: 'swap' });

export default function StudioPage() {
  return <main className={`studio-console ${mono.className}`}><TwoTrackStudio /></main>;
}
