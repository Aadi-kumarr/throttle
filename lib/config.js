// All settings come from environment variables (see .env.example).

const DEFAULT_OWNER_ID = "00000000-0000-0000-0000-000000000001";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function positiveNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number`);
  return value;
}

export function getConfig() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set (see .env.example)");

  const ownerId = process.env.OWNER_ID || DEFAULT_OWNER_ID;
  if (!UUID_RE.test(ownerId)) throw new Error("OWNER_ID must be a UUID");

  return {
    databaseUrl,
    ownerId,
    vehicleName: process.env.VEHICLE_NAME || "Royal Enfield",
    timeZone: process.env.APP_TIMEZONE || "Asia/Kolkata",
    defaultTankCapacity: positiveNumber("DEFAULT_TANK_CAPACITY_LITRES", 13),
    defaultUsableLitres: positiveNumber("DEFAULT_USABLE_LITRES_FOR_RANGE", 13),
  };
}

// Today's calendar date in the app's timezone, as YYYY-MM-DD.
export function todayIn(timeZone, now = new Date()) {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
}

// Normalises BASE_PATH to "" or "/something" with no trailing slash.
export function normaliseBasePath(raw) {
  const trimmed = (raw ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}
