import { NextResponse } from 'next/server';
import { originFromRequest } from '@/lib/auth/origin';
import { safeNext } from '@/lib/auth/paths';
import { createClient } from '@/lib/supabase/server';
import { supabaseEnv } from '@/lib/supabase/env';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = originFromRequest(request);
  const next = safeNext(url.searchParams.get('next'), '/brief');
  const failed = new URL('/sign-in', origin);
  failed.searchParams.set('error', 'link');
  failed.searchParams.set('next', next);

  if (!supabaseEnv()) {
    failed.searchParams.set('error', 'confirm');
    return NextResponse.redirect(failed);
  }

  // GitHub, X or Google sent the person back without a code: they cancelled, or the provider refused.
  if (url.searchParams.get('error')) {
    failed.searchParams.set('error', 'oauth');
    return NextResponse.redirect(failed);
  }

  const code = url.searchParams.get('code');
  if (!code) return NextResponse.redirect(failed);

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(failed);
  return NextResponse.redirect(new URL(next, origin));
}
