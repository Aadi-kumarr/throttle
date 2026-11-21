// Derived values for fill-ups. Pure functions: no database, no clock.
//
// Every fill-up fills the tank, so the litres bought at fill-up N replace the fuel burned
// riding from fill-up N-1 to N. That makes the first fill-up a starting point only:
// it has no distance, and its litres and spend are left out of the totals.

export const FUEL_TYPES = ["Normal", "XP95", "XP100"];
export const UNSET_FUEL = "Not set";

const DAY_MS = 24 * 60 * 60 * 1000;

// Odometer readings carry at most 2 decimals; rounding removes float noise
// such as 34813.9 - 34513.2 = 300.70000000000437.
const round2 = (n) => Math.round(n * 100) / 100;

// Whole days between two YYYY-MM-DD strings, computed in UTC so DST can't shift it.
export function daysBetween(from, to) {
  const toUtc = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

const byDate = (a, b) => (a.fill_date < b.fill_date ? -1 : a.fill_date > b.fill_date ? 1 : 0);

// Returns the fill-ups oldest first, each with its derived values added.
// Values that can't be worked out (the first fill-up's distance, say) are null.
export function deriveFillUps(fillUps, settings) {
  const sorted = [...fillUps].sort(byDate);
  return sorted.map((row, i) => {
    const price_per_litre = row.amount_inr / row.litres;
    const prev = sorted[i - 1];
    if (!prev) {
      return {
        ...row,
        distance_km: null,
        mileage_kmpl: null,
        price_per_litre,
        days_since_previous: null,
        avg_km_per_day: null,
        cost_per_km: null,
        range_estimate_odometer: null,
      };
    }
    const distance_km = round2(row.odometer_km - prev.odometer_km);
    const days_since_previous = daysBetween(prev.fill_date, row.fill_date);
    const mileage_kmpl = distance_km / row.litres;
    return {
      ...row,
      distance_km,
      mileage_kmpl,
      price_per_litre,
      days_since_previous,
      avg_km_per_day: days_since_previous > 0 ? distance_km / days_since_previous : null,
      // What this refill paid for the distance just ridden.
      cost_per_km: distance_km > 0 ? row.amount_inr / distance_km : null,
      range_estimate_odometer: round2(
        row.odometer_km + mileage_kmpl * settings.usable_litres_for_range,
      ),
    };
  });
}

// Totals across the whole history. Expects the output of deriveFillUps.
export function summarize(derived) {
  const count = derived.length;
  const first = derived[0];
  const latest = derived[count - 1];
  const empty = {
    count,
    total_distance_km: null,
    total_litres: null,
    total_spend_inr: null,
    overall_kmpl: null,
    cost_per_km: null,
    total_days: null,
    avg_km_per_day: null,
    latest: latest ?? null,
  };
  if (count < 2) return empty;

  const rest = derived.slice(1);
  const total_distance_km = round2(latest.odometer_km - first.odometer_km);
  const total_litres = round2(rest.reduce((sum, r) => sum + r.litres, 0));
  const total_spend_inr = round2(rest.reduce((sum, r) => sum + r.amount_inr, 0));
  const total_days = daysBetween(first.fill_date, latest.fill_date);

  return {
    ...empty,
    total_distance_km,
    total_litres,
    total_spend_inr,
    overall_kmpl: total_distance_km / total_litres,
    cost_per_km: total_spend_inr / total_distance_km,
    total_days,
    avg_km_per_day: total_days > 0 ? total_distance_km / total_days : null,
  };
}

// Figures per fuel type.
//
// ₹/L comes from the fill-ups that bought that fuel. Mileage and ₹/km come from the
// riding done on it: the stretch from fill-up N-1 to N burned the fuel bought at N-1,
// so it counts toward N-1's fuel type. Its cost is what fill-up N paid to replace
// that fuel, the same rule as the overall ₹/km, so the groups add up to the total.
// Averages are weighted (total over total), so a short stretch counts for less.
export function fuelBreakdown(derived) {
  const groups = new Map();
  const group = (fuelType) => {
    const key = fuelType ?? UNSET_FUEL;
    if (!groups.has(key)) {
      groups.set(key, { fuel_type: key, count: 0, litresBought: 0, spend: 0, distance: 0, litresBurned: 0, burnedCost: 0 });
    }
    return groups.get(key);
  };

  derived.forEach((row, i) => {
    const own = group(row.fuel_type);
    own.count += 1;
    own.litresBought += row.litres;
    own.spend += row.amount_inr;

    if (i === 0) return;
    const prev = derived[i - 1];
    const burned = group(prev.fuel_type);
    burned.distance += row.distance_km;
    burned.litresBurned += row.litres;
    burned.burnedCost += row.amount_inr;
  });

  const order = [...FUEL_TYPES, UNSET_FUEL];
  return [...groups.values()]
    .sort((a, b) => order.indexOf(a.fuel_type) - order.indexOf(b.fuel_type))
    .map((g) => ({
      fuel_type: g.fuel_type,
      count: g.count,
      avg_price_per_litre: g.litresBought > 0 ? g.spend / g.litresBought : null,
      distance_km: round2(g.distance),
      avg_mileage_kmpl: g.litresBurned > 0 ? g.distance / g.litresBurned : null,
      cost_per_km: g.distance > 0 ? g.burnedCost / g.distance : null,
    }));
}
