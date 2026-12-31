import type { Metadata } from 'next';
import { DeletedNotice } from '@/components/account/deleted-notice';
import { ModernLanding } from '@/components/landing-modern/modern-landing';

export const metadata: Metadata = {
  title: { absolute: 'MUSAIX Pro' },
  description: 'MUSAIX Pro — For musicians, producers, and creators. sterlai.com',
};

export default function LandingRoute() {
  return (
    <>
      <DeletedNotice />
      <ModernLanding />
    </>
  );
}
