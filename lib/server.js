// Shared setup for the API routes.

import { getConfig, todayIn } from "./config.js";
import { createPool } from "./db.js";
import { deriveFillUps, fuelBreakdown, summarize } from "./calc.js";
import {
  ensureVehicle,
  getSettings,
  listFillUps,
  NotFoundError,
  ValidationError,
} from "./store.js";

// Cached on globalThis so dev hot reloads reuse one pool.
const cache = (globalThis._throttle ??= { pool: null });

export function getPool() {
  cache.pool ??= createPool(getConfig().databaseUrl);
  return cache.pool;
}

export function settingsDefaults(config) {
  return { tankCapacity: config.defaultTankCapacity, usableLitres: config.defaultUsableLitres };
}

export async function getContext() {
  const config = getConfig();
  const pool = getPool();
  const vehicle = await ensureVehicle(pool, config.ownerId, config.vehicleName);
  return {
    config,
    pool,
    vehicle,
    ownerId: config.ownerId,
    vehicleId: vehicle.id,
    today: todayIn(config.timeZone),
  };
}

// Everything the screens need in one response.
export async function loadOverview(ctx) {
  const [settings, fillUps] = await Promise.all([
    getSettings(ctx.pool, ctx.ownerId, settingsDefaults(ctx.config)),
    listFillUps(ctx.pool, ctx.ownerId, ctx.vehicleId),
  ]);
  const derived = deriveFillUps(fillUps, settings);
  return {
    vehicle: ctx.vehicle,
    today: ctx.today,
    settings,
    fillUps: derived,
    summary: summarize(derived),
    breakdown: fuelBreakdown(derived),
  };
}

export class ApiError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Wraps a route handler so failures always reach the client as JSON.
export function route(handler) {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (err) {
      if (err instanceof ValidationError) {
        return Response.json({ error: err.message, errors: err.errors }, { status: 400 });
      }
      if (err instanceof NotFoundError) return Response.json({ error: err.message }, { status: 404 });
      if (err instanceof ApiError) return Response.json({ error: err.message }, { status: err.status });
      console.error(err);
      return Response.json(
        { error: "Something went wrong. Is PostgreSQL running and DATABASE_URL right?" },
        { status: 500 },
      );
    }
  };
}

// Requiring a JSON content type makes browsers preflight cross-origin writes,
// so a website open in another tab can't post to this local API.
export async function readJson(request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw new ApiError("Content-Type must be application/json", 415);
  }
  try {
    return await request.json();
  } catch {
    throw new ApiError("Request body is not valid JSON");
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function requireUuid(id) {
  if (!UUID_RE.test(id)) throw new NotFoundError("Fill-up not found");
  return id;
}
