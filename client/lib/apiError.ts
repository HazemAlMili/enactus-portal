import { isAxiosError } from 'axios';

export interface ApiErrorBody {
  message?: string;
  error?: string;
  errors?: { field?: string; message: string }[];
  code?: string;
  traceId?: string;
  operationKey?: string;
  retryable?: boolean;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const networkCodes = new Set(['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT', 'ERR_BAD_REQUEST', 'ERR_BAD_RESPONSE', 'ERR_CANCELED']);
function clientMessage(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (/bearer\s|postgres(?:ql)?:\/\/|authorization\s*[:=]|password\s*[:=]|api[_-]?key\s*[:=]|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./i.test(value)) return 'The request was rejected.';
  return value.slice(0, 500);
}

// Never return Axios config/request, provider bodies or unknown server failures.
export function apiError(error: unknown): {
  message: string;
  code?: string;
  response?: { status: number; data: ApiErrorBody };
} {
  if (isAxiosError<ApiErrorBody>(error)) {
    const code = error.code && networkCodes.has(error.code) ? error.code : undefined;
    if (!error.response) return { message: 'Unable to reach the server. Please try again.', code };
    const status = error.response.status, raw = error.response.data;
    const data: ApiErrorBody = {};
    if (raw && typeof raw === 'object') {
      if (raw.traceId && typeof raw.traceId === 'string' && uuid.test(raw.traceId)) data.traceId = raw.traceId;
      if (raw.operationKey && typeof raw.operationKey === 'string' && uuid.test(raw.operationKey)) data.operationKey = raw.operationKey;
      if (raw.retryable === true) data.retryable = true;
      if (['RECRUITMENT_INCOMPLETE', 'RECRUITMENT_FAILED', 'RECRUITMENT_VALIDATION', 'OBSERVATION_ONLY', 'INTERNAL_ERROR'].includes(raw.code || '')) data.code = raw.code;
      if (status < 500) {
        data.message = clientMessage(raw.message); data.error = clientMessage(raw.error);
        if (Array.isArray(raw.errors)) data.errors = raw.errors.slice(0, 20).map(item => ({
          field: typeof item?.field === 'string' && /^[a-zA-Z0-9_.]{1,80}$/.test(item.field) ? item.field : undefined,
          message: clientMessage(item?.message) || 'Invalid input.',
        }));
      }
    }
    if (status >= 500) {
      data.message = 'The request could not be completed. Please try again.';
      data.error = data.code === 'RECRUITMENT_INCOMPLETE'
        ? 'Recruitment incomplete. Retry the same operation; account identity is retained.' : data.message;
    }
    return { message: data.error || data.message || 'The request failed.', code, response: { status, data } };
  }
  return { message: 'An unexpected request error occurred. Please try again.' };
}
