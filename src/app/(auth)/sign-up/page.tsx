import type { Metadata } from 'next';
import { OAuthButtons, SignUpForm } from '@/components/gateway/auth-forms';
import { LegalNote } from '@/components/gateway/legal-note';
import { safeNext } from '@/lib/auth/paths';

export const metadata: Metadata = { title: 'Get early access', description: 'Create a MUSAIX Pro account with GitHub, X, Google, or email. Module One, your brief, is the first room after you are in.' };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const next = safeNext(params.next, '/brief');
  return (
    <section className="auth-card">
      <p className="gw-kicker">Early access</p>
      <h1>Create your account</h1>
      <p>Continue with GitHub, X or Google, or use email and a password. Module One is waiting once you are in. You write it. Nothing generates it.</p>
      <OAuthButtons next={next} />
      <SignUpForm next={next} />
      <LegalNote />
    </section>
  );
}
