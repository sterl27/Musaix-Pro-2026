import type { Metadata } from 'next';
import { HeroLanding } from '@/components/landing/hero-landing';

export const metadata: Metadata = {
  title: { absolute: 'Musaix Pro' },
  description: 'Artist-first music production. AI is the instrument, never the hand.',
};

export default function LandingRoute() {
  return <HeroLanding />;
}
