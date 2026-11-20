import { randomUUID } from 'node:crypto';
import type { Response } from 'express';

// Never serialize the exception, request, SQL message or provider response body.
const networkCodes = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ERR_NETWORK', 'ERR_BAD_RESPONSE', 'UND_ERR_CONNECT_TIMEOUT']);
export function reportError(event: string, error: unknown, stage?: string): string {
  const traceId = randomUUID();
  let code: string | undefined, status: number | undefined;
  try {
    if (error && typeof error === 'object') {
      const value = error as { code?: unknown; status?: unknown };
      if (typeof value.code === 'string' && (/^[0-9A-Z]{5}$/.test(value.code) || /^PGRST[0-9]{3}$/.test(value.code) || networkCodes.has(value.code))) code = value.code;
      if (typeof value.status === 'number' && Number.isInteger(value.status) && value.status >= 400 && value.status <= 599) status = value.status;
    }
  } catch { /* An exception's getters must not break failure handling. */ }
  console.error('Application operation failed', { event, traceId, ...(stage ? { stage } : {}), ...(code ? { code } : {}), ...(status ? { status } : {}) });
  return traceId;
}

export function internalError(res: Response, event: string, error: unknown, message = 'Server Error') {
  const traceId = reportError(event, error);
  return res.status(500).json({ message, error: 'The request could not be completed. Please retry.', code: 'INTERNAL_ERROR', traceId });
}
