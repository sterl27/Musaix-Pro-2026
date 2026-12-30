import { createClient } from '@/lib/supabase/server';
import { supabaseEnv } from '@/lib/supabase/env';
import type { SupabaseClient, User } from '@supabase/supabase-js';

export async function signedInAudioUser(): Promise<{ client: SupabaseClient; user: User } | null> {
  if (!supabaseEnv()) return null;
  try {
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    if (error || !data.user || data.user.is_anonymous) return null;
    return { client, user: data.user };
  } catch {
    return null;
  }
}

export function unauthorized() {
  return Response.json({ error: 'Sign in required.' }, { status: 401 });
}
