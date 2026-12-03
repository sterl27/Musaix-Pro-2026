import type { Metadata } from 'next';
import { OrbLanding } from '@/components/landing/orb-landing';

export const metadata: Metadata = {
  title: 'Front door B',
  robots: { index: false, follow: false },
};

export default function LandingConceptB() {
  return <OrbLanding />;
}
