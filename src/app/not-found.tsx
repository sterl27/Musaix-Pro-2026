import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Page not found', description: 'This page could not be found on MUSAIX Pro.' };

export default function NotFound() {
  return (
    <main className="bc-page">
      <div className="bc-page-inner">
        <p className="bc-kicker">404</p>
        <h1>Page not found</h1>
        <p className="bc-lede">This page could not be found.</p>
        <div className="bc-actions">
          <Button asChild className="bc-btn bc-btn-primary">
            <Link href="/">Back to MUSAIX Pro</Link>
          </Button>
          <Button asChild variant="outline" className="bc-btn bc-btn-secondary">
            <Link href="/home">Go to Home</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
