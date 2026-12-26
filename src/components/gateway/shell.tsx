import Link from 'next/link';
import './gateway.css';

export function GatewayFooter() {
  return (
    <footer className="gw-footer">
      <p>Musaix Pro. AI is the instrument, never the hand.</p>
      <nav aria-label="Footer">
        <Link href="/investors#loop">The loop</Link>
        <Link href="/investors#module-one">Module One</Link>
        <Link href="/investors#workbench">Workbench</Link>
        <Link href="/sign-in">Sign in</Link>
        <Link href="/sign-up?next=/brief">Get early access</Link>
        <Link href="/audio">Audio</Link>
        <Link href="/studio">Studio</Link>
        <Link href="/canvas">Canvas</Link>
        <Link href="/research">Research</Link>
        <Link href="/visualizer">Visualizer</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/cockpit">Build status</Link>
      </nav>
    </footer>
  );
}

/** Page body and footer for the gateway pages. The header is the shared site navigation in the root layout. */
export function GatewayFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="gateway">
      <main className="gw-main">
        {children}
      </main>
      <GatewayFooter />
    </div>
  );
}
