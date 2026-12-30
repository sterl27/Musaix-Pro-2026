import type { Metadata } from 'next';
import { ResearchWorkspace } from '@/components/artist-research/research-workspace';
import { getResearchProviderReport } from '@/lib/artist-research/providers';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Artist research',
  description: 'Look up a public artist record from MusicBrainz, English Wikipedia, or Wikidata, keep your own notes, and download a brief.',
};

export default function ResearchPage() {
  return <ResearchWorkspace providerReport={getResearchProviderReport()} />;
}
