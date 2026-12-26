import type { Instrumentation } from 'next';
import { logRequestError } from '@/lib/observability/request-error';

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  logRequestError(error, request, context);
};
