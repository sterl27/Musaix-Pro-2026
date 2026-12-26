import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { StatusPage } from '@/components/site/status-page';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };

export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="This page isn't here."
      actions={
        <Button asChild size="lg">
          <Link href="/studio">Open Studio</Link>
        </Button>
      }
    >
      <p>The link may be old, or the room may have moved. Studio, Audio, Canvas, Research and Visualizer are all a click away.</p>
    </StatusPage>
  );
}
