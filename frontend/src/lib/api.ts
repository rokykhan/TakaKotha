export interface ApiErrorShape {
  message: string;
  errors?: Record<string, string[]>;
  status: number;
  data?: unknown;
}

export class ApiError extends Error implements ApiErrorShape {
  errors?: Record<string, string[]>;
  status: number;
  data?: unknown;

  constructor(message: string, status: number, errors?: Record<string, string[]>, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
    this.data = data;
  }
}

function getCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[2]) : null;
}

let csrfPromise: Promise<void> | null = null;

export async function ensureCsrfCookie(): Promise<void> {
  if (getCookie('XSRF-TOKEN')) return;
  if (!csrfPromise) {
    csrfPromise = fetch('/sanctum/csrf-cookie', {
      credentials: 'include',
    })
      .then(() => undefined)
      .finally(() => {
        csrfPromise = null;
      });
  }
  await csrfPromise;
}

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  idempotencyKey?: string;
};

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  if (isMutation) {
    await ensureCsrfCookie();
  }

  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');

  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const xsrfToken = getCookie('XSRF-TOKEN');
  if (xsrfToken) {
    headers.set('X-XSRF-TOKEN', xsrfToken);
  }

  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  const response = await fetch(`/api/v1${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
    body: isFormData
      ? (options.body as FormData)
      : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : await response.text();

  if (!response.ok) {
    if (
      response.status === 423 &&
      typeof data === 'object' &&
      data &&
      'pin_required' in data &&
      (data as { pin_required?: boolean }).pin_required
    ) {
      window.dispatchEvent(new CustomEvent('aybay:pin-required'));
    }

    const message =
      (typeof data === 'object' && data && 'message' in data && String((data as { message: unknown }).message)) ||
      'অনুরোধটি সম্পন্ন করা যায়নি';
    const errors =
      typeof data === 'object' && data && 'errors' in data
        ? (data as { errors: Record<string, string[]> }).errors
        : undefined;
    throw new ApiError(message, response.status, errors, data);
  }

  return data as T;
}

export function makeIdempotencyKey(): string {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
