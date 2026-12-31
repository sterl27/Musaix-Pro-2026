import type { Metadata } from 'next';
import { AccountPanel } from '@/components/account/account-panel';
import { signedInUser } from '@/lib/google/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Account',
  description: 'Manage your MUSAIX Pro account: connect or disconnect Google Drive, or delete your account.',
  robots: { index: false, follow: false }
};

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ drive?: string }> }) {
  const [user, params] = await Promise.all([signedInUser(), searchParams]);
  return (
    <main className="bc-page">
      <div className="bc-page-inner">
        <p className="bc-kicker">MUSAIX Pro</p>
        <h1>Account</h1>
        <p className="bc-lede">Connect or disconnect Google Drive, or delete your account.</p>
        <div className="mt-8">
          <AccountPanel signedIn={Boolean(user)} driveNotice={params.drive} />
        </div>
      </div>
    </main>
  );
}
