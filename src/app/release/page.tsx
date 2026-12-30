import type { Metadata } from 'next';
import { ReleaseAgent } from '@/components/release/release-agent';
import '@/components/release/release.css';

export const metadata: Metadata = {
  title: 'Release agent · Musaix Pro',
  robots: { index: false, follow: false },
};

export default function ReleasePage() {
  return <ReleaseAgent />;
}
