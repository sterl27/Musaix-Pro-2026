import type { Metadata } from 'next';
import { OAuthButtons, SignInForm } from '@/components/gateway/auth-forms';
import { linkErrorMessage } from '@/lib/auth/errors';
import { LegalNote } from '@/components/gateway/legal-note';
import { safeNext } from '@/lib/auth/paths';

export const metadata: Metadata = { title: 'Sign in', description: 'Sign in to MUSAIX Pro with GitHub, X, Google, or your email and password.' };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const params = await searchParams;
  const next = safeNext(params.next, '/brief');
  return (
    <section className="auth-card">
      <p className="gw-kicker">Welcome back</p>
      <h1>Sign in</h1>
      <p>Continue with GitHub, X or Google, or use the email and password on your MUSAIX Pro account. Module One is the first room after you are in.</p>
      <OAuthButtons next={next} />
      <SignInForm next={next} initialError={linkErrorMessage(params.error)} />
      <LegalNote />
    </section>
  );
}
