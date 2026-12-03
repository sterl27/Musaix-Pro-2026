import type { Metadata } from 'next';
import { HostLanding } from '@/components/landing/host-landing';

export const metadata: Metadata = {
  title: 'Front door C',
  robots: { index: false, follow: false },
};

export default function LandingConceptC() {
  return <HostLanding />;
}
