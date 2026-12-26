/**
 * A cheap check that a deployment is up and which commit it runs, for uptime
 * monitors and post-deploy smoke tests. It reports no configuration or secrets.
 */
export const dynamic = 'force-dynamic';

export function GET() {
  const commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null;
  return Response.json({ status: 'ok', commit }, { headers: { 'Cache-Control': 'no-store' } });
}
