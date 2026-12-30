'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="bc-page">
      <div className="bc-page-inner">
        <p className="bc-kicker">Something went wrong</p>
        <h1>This page could not load</h1>
        <p className="bc-lede">Try again, or go back to MUSAIX Pro.</p>
        <div className="bc-actions">
          <Button type="button" className="bc-btn bc-btn-primary" onClick={() => reset()}>
            Try again
          </Button>
          <Button asChild variant="outline" className="bc-btn bc-btn-secondary">
            <Link href="/">Back to MUSAIX Pro</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
