import Link from 'next/link';
import { FOOTER_LINKS } from '@/components/site/footer-links';
import './gateway.css';

export function GatewayFooter() {
  return (
    <footer className="gw-footer">
      <p>MUSAIX Pro · sterlai.com</p>
      <nav aria-label="Footer">
        {FOOTER_LINKS.map(link => (
          <Link key={link.href} href={link.href}>{link.name}</Link>
        ))}
      </nav>
    </footer>
  );
}

/** Page body and footer for the gateway pages. The header is the shared site navigation in the root layout. */
export function GatewayFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="gateway">
      <div className="gw-main">
        {children}
      </div>
      <GatewayFooter />
    </div>
  );
}
