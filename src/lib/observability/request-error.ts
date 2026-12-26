/**
 * One searchable log line for every server error Next.js catches, so a failure
 * in production shows up in Vercel's logs with the route and the error digest
 * the person saw on the error page. Headers and the query string stay out:
 * they can carry cookies, sign-in codes or tokens.
 */
export type RequestErrorReport = {
  level: 'error';
  event: 'request_error';
  message: string;
  name?: string;
  digest?: string;
  method: string;
  path: string;
  route: string;
  routeType: string;
  routerKind: string;
};

type RequestInfo = { path: string; method: string };
type ContextInfo = { routerKind: string; routePath: string; routeType: string };

const MAX_MESSAGE = 500;

export function describeRequestError(error: unknown, request: RequestInfo, context: ContextInfo): RequestErrorReport {
  const message = error instanceof Error ? error.message : String(error);
  const digest =
    typeof error === 'object' && error !== null && 'digest' in error ? String((error as { digest: unknown }).digest) : undefined;
  return {
    level: 'error',
    event: 'request_error',
    message: message.slice(0, MAX_MESSAGE),
    ...(error instanceof Error ? { name: error.name } : {}),
    ...(digest ? { digest } : {}),
    method: request.method,
    path: request.path.split('?')[0].split('#')[0],
    route: context.routePath,
    routeType: context.routeType,
    routerKind: context.routerKind
  };
}

export function logRequestError(error: unknown, request: RequestInfo, context: ContextInfo): void {
  try {
    console.error(JSON.stringify(describeRequestError(error, request, context)));
  } catch {
    // Logging must never become a second failure.
  }
}
