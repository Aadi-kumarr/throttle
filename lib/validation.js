// Input validation. Pure functions: the caller passes in today's date and the
// fill-ups already saved, so every rule can be tested without a database.

import { FUEL_TYPES } from "./calc.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value) {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// Accepts numbers or numeric strings from a form; returns NaN for anything else.
function toNumber(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value.trim());
  return NaN;
}

// Checks the shape of one fill-up from a request body.
// Returns { value } when valid, otherwise { errors: { field: message } }.
export function parseFillUpInput(body, { today }) {
  const errors = {};
  const input = body && typeof body === "object" ? body : {};

  const fill_date = input.fill_date;
  if (!isRealDate(fill_date)) errors.fill_date = "Enter a date as YYYY-MM-DD.";
  else if (fill_date > today) errors.fill_date = "The date can't be in the future.";

  const odometer_km = toNumber(input.odometer_km);
  if (!Number.isFinite(odometer_km) || odometer_km < 0) {
    errors.odometer_km = "Enter the odometer reading in km.";
  }

  const litres = toNumber(input.litres);
  if (!Number.isFinite(litres) || litres <= 0) errors.litres = "Litres must be more than 0.";

  const amount_inr = toNumber(input.amount_inr);
  if (!Number.isFinite(amount_inr) || amount_inr <= 0) {
    errors.amount_inr = "Amount must be more than 0.";
  }

  let fuel_type = input.fuel_type;
  if (fuel_type === "" || fuel_type === undefined) fuel_type = null;
  if (fuel_type !== null && !FUEL_TYPES.includes(fuel_type)) {
    errors.fuel_type = `Fuel type must be one of ${FUEL_TYPES.join(", ")}, or left unset.`;
  }

  let notes = input.notes ?? null;
  if (notes !== null && typeof notes !== "string") errors.notes = "Notes must be text.";
  else if (notes !== null) notes = notes.trim() || null;

  if (Object.keys(errors).length) return { errors };
  return { value: { fill_date, odometer_km, litres, amount_inr, fuel_type, notes } };
}

// Checks one fill-up against the vehicle's other fill-ups.
// `others` must not include the fill-up being edited.
export function checkAgainstHistory(value, others) {
  const errors = {};

  if (others.some((row) => row.fill_date === value.fill_date)) {
    errors.fill_date = `There is already a fill-up on ${value.fill_date}.`;
  }

  // Readings must rise with the date, so the new one has to sit between its neighbours.
  const before = others.filter((row) => row.fill_date < value.fill_date);
  const after = others.filter((row) => row.fill_date > value.fill_date);
  const prev = before.reduce((a, b) => (!a || b.fill_date > a.fill_date ? b : a), null);
  const next = after.reduce((a, b) => (!a || b.fill_date < a.fill_date ? b : a), null);

  if (prev && !(value.odometer_km > prev.odometer_km)) {
    errors.odometer_km = `Must be more than ${prev.odometer_km} km, the reading on ${prev.fill_date}.`;
  } else if (next && !(value.odometer_km < next.odometer_km)) {
    errors.odometer_km = `Must be less than ${next.odometer_km} km, the reading on ${next.fill_date}.`;
  }

  return Object.keys(errors).length ? { errors } : {};
}

export function parseSettingsInput(body) {
  const errors = {};
  const input = body && typeof body === "object" ? body : {};

  const tank_capacity_litres = toNumber(input.tank_capacity_litres);
  if (!Number.isFinite(tank_capacity_litres) || tank_capacity_litres <= 0) {
    errors.tank_capacity_litres = "Tank capacity must be more than 0.";
  }
  const usable_litres_for_range = toNumber(input.usable_litres_for_range);
  if (!Number.isFinite(usable_litres_for_range) || usable_litres_for_range <= 0) {
    errors.usable_litres_for_range = "Usable litres must be more than 0.";
  } else if (
    !errors.tank_capacity_litres && // no point comparing with a tank size that is itself wrong
    usable_litres_for_range > tank_capacity_litres
  ) {
    errors.usable_litres_for_range = "Usable litres can't be more than the tank holds.";
  }

  if (Object.keys(errors).length) return { errors };
  return { value: { tank_capacity_litres, usable_litres_for_range } };
}

export const VEHICLE_NAME_MAX = 60;
export const MAKE_MODEL_MAX = 80;
const REGISTRATION_RE = /^[A-Z0-9][A-Z0-9 -]{0,19}$/;

// Trims and collapses inner spaces; names are unique per owner ignoring case.
export const cleanName = (text) => text.trim().replace(/\s+/g, " ");

function optionalText(input, field, errors, label, max, transform = (s) => s) {
  const raw = input[field];
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") {
    errors[field] = `${label} must be text.`;
    return null;
  }
  const text = transform(cleanName(raw));
  if (!text) return null;
  if (text.length > max) errors[field] = `${label} can be at most ${max} characters.`;
  return text;
}

// A new vehicle. Tank figures are optional and fall back to `defaults`
// ({ tankCapacity, usableLitres } from the config).
export function parseVehicleInput(body, defaults) {
  const errors = {};
  const input = body && typeof body === "object" ? body : {};

  let name = null;
  if (typeof input.name !== "string" || !cleanName(input.name)) {
    errors.name = "Enter a name for the vehicle.";
  } else {
    name = cleanName(input.name);
    if (name.length > VEHICLE_NAME_MAX) errors.name = `Name can be at most ${VEHICLE_NAME_MAX} characters.`;
  }

  const make_model = optionalText(input, "make_model", errors, "Make and model", MAKE_MODEL_MAX);
  const registration_number = optionalText(
    input, "registration_number", errors, "Registration number", 20, (s) => s.toUpperCase(),
  );
  if (registration_number && !errors.registration_number && !REGISTRATION_RE.test(registration_number)) {
    errors.registration_number = "Use letters, digits, spaces and dashes only.";
  }

  const blank = (v) => v === undefined || v === null || v === "";
  const tankRaw = blank(input.tank_capacity_litres) ? defaults.tankCapacity : input.tank_capacity_litres;
  const tankNumber = toNumber(tankRaw);
  const tank = parseSettingsInput({
    tank_capacity_litres: tankRaw,
    // Left blank: the default, capped to this tank (when the tank itself is valid).
    usable_litres_for_range: blank(input.usable_litres_for_range)
      ? tankNumber > 0 ? Math.min(defaults.usableLitres, tankNumber) : defaults.usableLitres
      : input.usable_litres_for_range,
  });
  Object.assign(errors, tank.errors);

  if (Object.keys(errors).length) return { errors };
  return { value: { name, make_model, registration_number, ...tank.value } };
}

// How many fill-ups the user was told a vehicle delete would remove.
export function parseExpectedCount(raw) {
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) {
    return { errors: { expected_fill_ups: "Confirm how many fill-ups will be deleted." } };
  }
  return { value: Number(raw) };
}
