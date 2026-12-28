import type { Metadata } from 'next';
import { ModernLanding } from '@/components/landing-modern/modern-landing';

export const metadata: Metadata = {
  title: { absolute: 'MUSAIX Pro' },
  description: 'MUSAIX Pro — For musicians, producers, and creators. sterlai.com',
};

/**
 * The front door. The Cinematic Studio / Black & Champagne landing.
 * The 3D studio (components/landing3d) and A Signal (components/landing) are kept in the code but no longer routed.
 */
export default function LandingRoute() {
  return <ModernLanding />;
}
