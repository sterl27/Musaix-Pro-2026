import Link from 'next/link';

/** Privacy Policy and Terms links shown on the sign-in and sign-up pages. */
export function LegalNote() {
  return (
    <p className="auth-note auth-legal">
      Read the <Link href="/privacy">Privacy Policy</Link> and <Link href="/terms">Terms of Service</Link>.
    </p>
  );
}
