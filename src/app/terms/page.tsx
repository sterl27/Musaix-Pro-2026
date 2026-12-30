import type { Metadata } from 'next';
import Link from 'next/link';
import { GatewayFrame } from '@/components/gateway/shell';

export const metadata: Metadata = { title: 'Terms of Service', description: 'The terms for using MUSAIX Pro during early access.' };

export default function TermsPage() {
  return (
    <GatewayFrame>
      <article className="brief-head legal-doc">
        <p className="gw-kicker">Effective December 30, 2026</p>
        <h1>Terms of Service</h1>
        <p>These terms apply when you use MUSAIX Pro (sterlai.com). By using the site or creating an account, you agree to them.</p>

        <h2>Early access</h2>
        <p>
          MUSAIX Pro is in early access. Features can change, and some rooms or connections may be unavailable on a given
          deployment.
        </p>

        <h2>Your work</h2>
        <p>
          You keep what you write. Module One is your brief, and the product does not generate it for you. AI features are tools
          that work on material you provide.
        </p>

        <h2>Your account</h2>
        <p>
          You are responsible for keeping your sign-in details safe and for activity under your account. Tell us if you think
          someone else has used your account.
        </p>

        <h2>Uploads and connected services</h2>
        <ul>
          <li>Only upload music and other material you have the rights to use.</li>
          <li>Saving to your private library is a choice. Tracks you only open locally stay on your device.</li>
          <li>
            If you connect Google Drive, the app works only with files in its own folder or files you open with it. You can
            disconnect it at any time.
          </li>
          <li>Links to outside sites and services are provided for convenience, and those services have their own terms.</li>
        </ul>

        <h2>Acceptable use</h2>
        <p>
          Do not use MUSAIX Pro to break the law, to infringe someone else&apos;s rights, or to interfere with the site or other
          people&apos;s accounts.
        </p>

        <h2>Privacy</h2>
        <p>
          The <Link href="/privacy">Privacy Policy</Link> explains what the site collects and where it goes.
        </p>

        <h2>Contact</h2>
        <p>Questions about these terms can be sent to [CONTACT EMAIL].</p>
      </article>
    </GatewayFrame>
  );
}
