import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { signOut } from '@/lib/auth/actions';
import { GatewayFrame } from '@/components/gateway/shell';
import { ModuleOne, type VersionSummary } from '@/components/gateway/module-one';
import { INTAKE_COLUMNS, type IntakeRow } from '@/lib/intake/fields';
import { createClient } from '@/lib/supabase/server';
import { supabaseEnv } from '@/lib/supabase/env';

export const metadata: Metadata = { title: 'Module One' };
export const dynamic = 'force-dynamic';

export default async function BriefPage() {
  if (!supabaseEnv()) redirect('/sign-in?next=/brief');
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect('/sign-in?next=/brief');
  const email = data.user.email ?? 'Signed in';

  const [intakes, projects] = await Promise.all([
    supabase.from('musaix_intake_module_one').select(INTAKE_COLUMNS).order('created_at', { ascending: false }).limit(50),
    supabase.from('projects').select('id, name').order('updated_at', { ascending: false }).limit(100)
  ]);

  const rows = (intakes.data ?? []) as unknown as IntakeRow[];
  const latest = rows[0] ?? null;
  const history: VersionSummary[] = [];
  // Walk the newest intake's chain back through previous_version_id.
  const byId = new Map(rows.map(row => [row.id, row]));
  let cursor: IntakeRow | undefined = latest ?? undefined;
  while (cursor && history.length < 50) {
    history.push({ id: cursor.id, version: cursor.version, status: cursor.status, submittedAt: cursor.submitted_at, updatedAt: cursor.updated_at });
    cursor = cursor.previous_version_id ? byId.get(cursor.previous_version_id) : undefined;
  }

  return (
    <GatewayFrame
      account={
        <>
          <span className="gw-email">{email}</span>
          <Link href="/brief">Module One</Link>
          <form action={signOut}>
            <button className="gw-text-btn" type="submit">
              Sign out
            </button>
          </form>
        </>
      }
    >
      <ModuleOne
        initialRow={latest}
        projects={(projects.data ?? []) as { id: string; name: string }[]}
        history={history}
        loadError={intakes.error ? 'Your saved brief could not be loaded. Reload before you type, so nothing is overwritten.' : null}
      />
    </GatewayFrame>
  );
}
