const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const DASH = "—";

export const formatINR = (amount) => (amount == null ? DASH : inr.format(amount));

export function formatNumber(value, decimals = 2) {
  if (value == null || !Number.isFinite(value)) return DASH;
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

// Fill dates are calendar days, so they're formatted from the string itself;
// going through Date would shift them by timezone.
export function formatDate(iso) {
  const [year, month, day] = iso.slice(0, 10).split("-");
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function formatDayMonth(iso) {
  const [, month, day] = iso.slice(0, 10).split("-");
  return `${day} ${MONTHS[month - 1]}`;
}
