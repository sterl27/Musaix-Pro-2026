import type { Metadata } from 'next';
import { StudioLanding } from '@/components/landing3d/studio-landing';

export const metadata: Metadata = {
  title: { absolute: 'Musaix Pro' },
  description: 'Artist-first music production. AI is the instrument, never the hand.',
};

/** Structured data so search engines can describe the product. Static, with nothing user-supplied in it. */
const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Musaix Pro',
  url: 'https://sterlai.com',
  applicationCategory: 'MultimediaApplication',
  operatingSystem: 'Web browser',
  description: 'Artist-first music production. AI is the instrument, never the hand.',
};

/** The front door. A Signal (components/landing/hero-landing) is kept in the code but no longer routed. */
export default function LandingRoute() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <StudioLanding />
    </>
  );
}
