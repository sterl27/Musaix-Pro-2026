import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeRequestError, logRequestError } from '@/lib/observability/request-error';

const context = { routerKind: 'App Router', routePath: '/auth/callback', routeType: 'route' };

describe('request error logging', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps the route, method and digest but drops the query string', () => {
    const error = Object.assign(new Error('Exchange failed'), { digest: '12345' });
    const report = describeRequestError(error, { path: '/auth/callback?code=secret-code&next=/brief', method: 'GET' }, context);

    expect(report).toEqual({
      level: 'error',
      event: 'request_error',
      message: 'Exchange failed',
      name: 'Error',
      digest: '12345',
      method: 'GET',
      path: '/auth/callback',
      route: '/auth/callback',
      routeType: 'route',
      routerKind: 'App Router'
    });
    expect(JSON.stringify(report)).not.toContain('secret-code');
  });

  it('handles values that are not errors and caps long messages', () => {
    const report = describeRequestError('x'.repeat(2000), { path: '/studio', method: 'GET' }, context);
    expect(report.message).toHaveLength(500);
    expect(report).not.toHaveProperty('name');
    expect(report).not.toHaveProperty('digest');
  });

  it('writes one JSON line to the error log', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logRequestError(new Error('Boom'), { path: '/canvas', method: 'POST' }, context);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(spy.mock.calls[0][0] as string)).toMatchObject({ event: 'request_error', message: 'Boom', path: '/canvas' });
  });
});
