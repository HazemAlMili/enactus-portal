import { isAxiosError } from 'axios';

export interface ApiErrorBody {
  message?: string;
  error?: string;
  errors?: { field?: string; message: string }[];
}

// Keep response messages while treating caught exceptions as unknown.
export function apiError(error: unknown): {
  message: string;
  code?: string;
  response?: { status: number; data: ApiErrorBody };
} {
  if (isAxiosError<ApiErrorBody>(error)) {
    // Axios config/request may contain passwords and bearer headers.
    return { message: error.message, code: error.code,
      response: error.response ? { status: error.response.status, data: error.response.data } : undefined };
  }
  return { message: error instanceof Error ? error.message : String(error) };
}
