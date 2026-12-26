import type { SupabaseClient } from '@supabase/supabase-js';

let pending: Promise<SupabaseClient> | null = null;

/**
 * Loads the browser Supabase client on demand, so supabase-js stays out of the
 * JavaScript every page downloads before it can respond. The shared shell (nav,
 * global player) only needs auth state after the page is interactive.
 */
export function loadBrowserClient(): Promise<SupabaseClient> {
  pending ??= import('./client').then(({ createClient }) => createClient()).catch(error => {
    pending = null;
    throw error;
  });
  return pending;
}
