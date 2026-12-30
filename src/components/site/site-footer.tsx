'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { isLandingRoute, isQuietRoute } from '@/lib/auth/paths';
import { FOOTER_LINKS } from './footer-links';

/** Sparse shared footer for workspace routes. The front door and gateway pages keep their own. */
export function SiteFooter() {
  const pathname = usePathname() || '/';
  // Quiet routes draw the same links through GatewayFooter, and cockpit adds it below.
  if (isLandingRoute(pathname) || isQuietRoute(pathname)) return null;
  return (
    <footer className="bc-footer">
      <div className="bc-footer-inner">
        <p>MUSAIX Pro · sterlai.com</p>
        <nav aria-label="Footer">
          {FOOTER_LINKS.map(link => (
            <Link key={link.href} href={link.href}>{link.name}</Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
