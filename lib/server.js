// Shared setup for the API routes.

import { getConfig, todayIn } from "./config.js";
import { createPool } from "./db.js";
import { deriveFillUps, fuelBreakdown, summarize } from "./calc.js";
import {
  ConflictError,
  ensureVehicle,
  getVehicle,
  listFillUps,
  NotFoundError,
  ValidationError,
  vehicleSettings,
} from "./store.js";

// The selected vehicle, as Nivesh sends X-Profile-Id. Plain links (the CSV export)
// can't set headers, so ?vehicle_id= works too.
export const VEHICLE_HEADER = "X-Vehicle-Id";

// Cached on globalThis so dev hot reloads reuse one pool.
const cache = (globalThis._throttle ??= { pool: null });

export function getPool() {
  cache.pool ??= createPool(getConfig().databaseUrl);
  return cache.pool;
}

export function vehicleDefaults(config) {
  return {
    name: config.vehicleName,
    tankCapacity: config.defaultTankCapacity,
    usableLitres: config.defaultUsableLitres,
  };
}

// Everything a per-vehicle route needs. With no vehicle named, that's the owner's
// oldest one (created on first run). A named vehicle that doesn't exist is a 404 rather
// than a fallback, so a write can never land on a vehicle the user didn't pick.
export async function getContext(request) {
  const config = getConfig();
  const pool = getPool();
  const requested =
    request?.headers.get(VEHICLE_HEADER) ||
    (request ? new URL(request.url).searchParams.get("vehicle_id") : null);
  const vehicle = requested
    ? await getVehicle(pool, config.ownerId, requireUuid(requested, "Vehicle not found"))
    : await ensureVehicle(pool, config.ownerId, vehicleDefaults(config));
  return {
    config,
    pool,
    vehicle,
    ownerId: config.ownerId,
    vehicleId: vehicle.id,
    today: todayIn(config.timeZone),
  };
}

// Everything the screens need for one vehicle, in one response. Every figure is
// worked out from this vehicle's fill-ups only.
export async function loadOverview(ctx) {
  const settings = vehicleSettings(ctx.vehicle);
  const fillUps = await listFillUps(ctx.pool, ctx.ownerId, ctx.vehicleId);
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
      if (err instanceof ConflictError) return Response.json({ error: err.message }, { status: 409 });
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

export function requireUuid(id, message = "Fill-up not found") {
  if (!UUID_RE.test(id)) throw new NotFoundError(message);
  return id;
}
