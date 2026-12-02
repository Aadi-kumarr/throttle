// BASE_PATH is inlined at build time (see next.config.mjs), so API calls work
// whether Throttle is served at / or mounted under a sub-path.
export const apiUrl = (path) => `${process.env.BASE_PATH ?? ""}${path}`;

// The selected vehicle, sent on every request like Nivesh's X-Profile-Id.
let activeVehicleId = null;

export function setActiveVehicleId(id) {
  activeVehicleId = id;
}

export class RequestError extends Error {
  constructor(message, status, errors) {
    super(message);
    this.status = status;
    this.errors = errors ?? {};
  }
}

// `vehicleId` ties a request to one vehicle instead of whichever is active when it's sent.
export async function fetchJson(path, { vehicleId = activeVehicleId, headers, ...options } = {}) {
  const response = await fetch(apiUrl(path), {
    ...options,
    headers: { ...headers, ...(vehicleId ? { "X-Vehicle-Id": vehicleId } : {}) },
  });
  if (response.status === 401 && typeof window !== "undefined") {
    // Not signed in: go to the hub login (also when this page is inside the hub).
    // Hosted behind the hub, "/" is the hub itself; locally the hub runs on port 4000.
    window.top.location.href =
      process.env.NEXT_PUBLIC_HUB_URL ?? (process.env.BASE_PATH ? "/" : "http://localhost:4000");
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    throw new RequestError(data?.error ?? `Request failed (${response.status})`, response.status, data?.errors);
  }
  return data;
}

export function sendJson(path, method, body, options) {
  return fetchJson(path, {
    ...options,
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
