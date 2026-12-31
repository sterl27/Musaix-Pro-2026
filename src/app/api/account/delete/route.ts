import { NextResponse } from 'next/server';
import { AccountDeletionError, adminClient, deleteAccount } from '@/lib/account/delete-account';
import { originFromRequest } from '@/lib/auth/origin';
import { signedInUser } from '@/lib/google/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Deletes the signed-in user's account and everything the app stores for it. Requires { confirm: "DELETE" }. */
export async function POST(request: Request) {
  // Browsers send Origin on POST. Refuse a request started from another site.
  const origin = request.headers.get('origin');
  if (origin && origin !== originFromRequest(request)) {
    return NextResponse.json({ error: 'This request did not come from MUSAIX Pro.' }, { status: 403 });
  }

  const user = await signedInUser();
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });

  let confirm = '';
  try {
    const body = (await request.json()) as { confirm?: unknown };
    confirm = typeof body?.confirm === 'string' ? body.confirm : '';
  } catch {
    confirm = '';
  }
  if (confirm !== 'DELETE') {
    return NextResponse.json({ error: 'Type DELETE to confirm account deletion.' }, { status: 400 });
  }

  const admin = adminClient();
  if (!admin) {
    return NextResponse.json(
      { error: 'Account deletion is not set up on this deployment yet. Your account was not changed. Contact [CONTACT EMAIL] to ask for deletion.' },
      { status: 503 }
    );
  }

  try {
    await deleteAccount(user, admin);
  } catch (error) {
    const status = error instanceof AccountDeletionError ? error.status : 500;
    const message = error instanceof AccountDeletionError ? error.message : 'Could not delete your account. Try again in a moment.';
    return NextResponse.json({ error: message }, { status });
  }

  await user.supabase.auth.signOut().catch(() => undefined);
  return NextResponse.json({ deleted: true, redirect: '/?account=deleted' });
}
