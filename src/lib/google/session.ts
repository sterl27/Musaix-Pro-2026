import { supabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';

export type SignedInUser = { id: string; supabase: Awaited<ReturnType<typeof createClient>> };

/** The signed-in, non-guest user with their session-scoped Supabase client, or null. */
export async function signedInUser(): Promise<SignedInUser | null> {
  if (!supabaseEnv()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user || data.user.is_anonymous) return null;
    return { id: data.user.id, supabase };
  } catch {
    return null;
  }
}
