// The access token lives only in memory. The refresh token is an http only cookie.
let accessToken = null;
let refreshing = null;
let onSessionEnd = () => {};

export const setSessionEndHandler = (handler) => {
  onSessionEnd = handler;
};
export const setAccessToken = (token) => {
  accessToken = token;
};

// Used by the live connection, which authenticates with the same token.
export const currentToken = () => accessToken;

export class ApiError extends Error {
  constructor(status, error = {}) {
    super(error.message || 'Request failed');
    this.status = status;
    this.code = error.code;
    this.details = error.details;
  }
}

async function send(method, path, body, { file, blob, headers } = {}) {
  let res;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'school-crm',
        ...headers,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(file && { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: file ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
  } catch {
    throw new ApiError(0, { message: 'Cannot reach the server. Check your connection.' });
  }
  if (res.ok && blob) return { blob: await res.blob(), disposition: res.headers.get('content-disposition') ?? '' };
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error);
  return data;
}

// A refresh token may be used once, so only one refresh can run at a time, across tabs too.
export function refreshSession() {
  refreshing ??= (async () => {
    const run = async () => {
      const data = await send('POST', '/auth/refresh');
      accessToken = data.accessToken;
    };
    await (navigator.locks ? navigator.locks.request('school-crm-refresh', run) : run());
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function request(method, path, body, options) {
  try {
    return await send(method, path, body, options);
  } catch (err) {
    if (err.status !== 401 || !accessToken || !['TOKEN_EXPIRED', 'SESSION_ENDED'].includes(err.code)) throw err;
    try {
      await refreshSession();
    } catch (refreshError) {
      if (refreshError.status === 401) {
        accessToken = null;
        onSessionEnd();
      }
      throw refreshError;
    }
    return send(method, path, body, options);
  }
}

const withQuery = (path, params) => {
  const query = new URLSearchParams(Object.entries(params ?? {}).filter(([, v]) => v !== '' && v != null));
  return query.size ? `${path}?${query}` : path;
};

export const api = {
  get: (path, params) => request('GET', withQuery(path, params)),
  put: (path, body) => request('PUT', path, body),
  upload: (path, file, method = 'POST') => request(method, path, undefined, { file }),
  blob: async (path) => (await request('GET', path, undefined, { blob: true })).blob,
  // Downloads go through fetch so the access token stays in a header, never in a URL.
  download: async (path, params, fallbackName = 'download') => {
    const { blob, disposition } = await request('GET', withQuery(path, params), undefined, { blob: true });
    const encoded = /filename\*=UTF-8''([^;]+)/.exec(disposition)?.[1];
    const plain = /filename="([^"]+)"/.exec(disposition)?.[1];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = encoded ? decodeURIComponent(encoded) : plain ?? fallbackName;
    link.click();
    URL.revokeObjectURL(link.href);
  },
  post: (path, body = {}, options) => request('POST', path, body, options),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path),
};
