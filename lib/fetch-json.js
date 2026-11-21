// BASE_PATH is inlined at build time (see next.config.mjs), so API calls work
// whether Throttle is served at / or mounted under a sub-path.
export const apiUrl = (path) => `${process.env.BASE_PATH ?? ""}${path}`;

export class RequestError extends Error {
  constructor(message, errors) {
    super(message);
    this.errors = errors ?? {};
  }
}

export async function fetchJson(path, options) {
  const response = await fetch(apiUrl(path), options);
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    throw new RequestError(data?.error ?? `Request failed (${response.status})`, data?.errors);
  }
  return data;
}

export function sendJson(path, method, body) {
  return fetchJson(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
