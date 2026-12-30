'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { isLandingRoute, isQuietRoute } from '@/lib/auth/paths';

/** Sparse shared footer for workspace routes. The front door and gateway pages keep their own. */
export function SiteFooter() {
  const pathname = usePathname() || '/';
  if (isLandingRoute(pathname) || isQuietRoute(pathname)) return null;
  return (
    <footer className="bc-footer">
      <div className="bc-footer-inner">
        <p>MUSAIX Pro · sterlai.com</p>
        <nav aria-label="Footer">
          <Link href="/features">Features</Link>
          <Link href="/workflow">Workflow</Link>
          <Link href="/home">Home</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </div>
    </footer>
  );
}
