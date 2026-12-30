/** Public origin for auth email links. Unknown hosts fall back to production. */
export function originFromHost(host: string | null, proto: string | null): string {
  const value = (host ?? '').split(',')[0]?.trim().toLowerCase() ?? '';
  const local = value.startsWith('localhost') || value.startsWith('127.0.0.1');
  const preview = value.endsWith('.vercel.app');
  const production = value === 'sterlai.com' || value === 'www.sterlai.com';
  if (!local && !preview && !production) return 'https://sterlai.com';
  const scheme = local ? 'http' : proto === 'http' ? 'http' : 'https';
  return `${scheme}://${value}`;
}

/** Public origin of a route-handler request, from the forwarded host, limited to known hosts. */
export function originFromRequest(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
  const proto = request.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
  return originFromHost(host, proto);
}
