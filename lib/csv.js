// CSV export of fill-ups with their derived values.

const COLUMNS = [
  ["fill_date", (r) => r.fill_date],
  ["odometer_km", (r) => r.odometer_km],
  ["litres", (r) => r.litres],
  ["amount_inr", (r) => r.amount_inr],
  ["fuel_type", (r) => r.fuel_type ?? ""],
  ["distance_km", (r) => r.distance_km],
  ["mileage_kmpl", (r) => r.mileage_kmpl, 2],
  ["price_per_litre", (r) => r.price_per_litre, 2],
  ["days_since_previous", (r) => r.days_since_previous],
  ["avg_km_per_day", (r) => r.avg_km_per_day, 2],
  ["cost_per_km", (r) => r.cost_per_km, 2],
  ["range_estimate_odometer", (r) => r.range_estimate_odometer, 1],
  ["notes", (r) => r.notes ?? ""],
];

function cell(value, decimals) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return decimals === undefined ? String(value) : value.toFixed(decimals);
  const text = String(value);
  // Quote anything with a comma, quote or newline. A leading = + - @ would make
  // spreadsheets run the cell as a formula, so those get a leading apostrophe.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(derived) {
  const lines = [COLUMNS.map(([name]) => name).join(",")];
  for (const row of derived) {
    lines.push(COLUMNS.map(([, get, decimals]) => cell(get(row), decimals)).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}
