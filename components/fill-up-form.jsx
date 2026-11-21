"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FUEL_TYPES } from "@/lib/calc";
import { formatDate, formatINR, formatNumber } from "@/lib/format";

const UNSET = "unset"; // Radix Select can't use "" as a value.

function emptyForm(today) {
  return { fill_date: today, fuel_type: UNSET, odometer_km: "", litres: "", amount_inr: "", notes: "" };
}

function fromRow(row) {
  return {
    fill_date: row.fill_date,
    fuel_type: row.fuel_type ?? UNSET,
    odometer_km: String(row.odometer_km),
    litres: String(row.litres),
    amount_inr: String(row.amount_inr),
    notes: row.notes ?? "",
  };
}

function Field({ id, label, error, hint, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive" id={`${id}-error`}>{error}</p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

// Add and edit form. `fillUps` (oldest first) drives the live preview against the
// previous fill-up; `row` is the fill-up being edited, if any.
export function FillUpForm({ row, fillUps, today, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => (row ? fromRow(row) : emptyForm(today)));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const set = (field) => (event) => {
    const value = event?.target ? event.target.value : event;
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const odometer = Number(form.odometer_km);
  const litres = Number(form.litres);
  const amount = Number(form.amount_inr);
  const pricePerLitre = litres > 0 && amount > 0 ? amount / litres : null;

  const previous = fillUps
    .filter((r) => r.id !== row?.id && r.fill_date < form.fill_date)
    .at(-1);
  const distance = previous && form.odometer_km !== "" ? odometer - previous.odometer_km : null;
  const mileage = distance > 0 && litres > 0 ? distance / litres : null;

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await onSubmit({
        ...form,
        fuel_type: form.fuel_type === UNSET ? null : form.fuel_type,
      });
      if (!row) setForm((current) => ({ ...emptyForm(today), fuel_type: current.fuel_type }));
    } catch (err) {
      setErrors(err.errors ?? {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="fill_date" label="Date" error={errors.fill_date}>
          <Input
            id="fill_date"
            type="date"
            max={today}
            required
            value={form.fill_date}
            onChange={set("fill_date")}
            aria-invalid={!!errors.fill_date}
          />
        </Field>
        <Field id="fuel_type" label="Fuel type" error={errors.fuel_type}>
          <Select value={form.fuel_type} onValueChange={set("fuel_type")}>
            <SelectTrigger id="fuel_type" className="w-full" aria-invalid={!!errors.fuel_type}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNSET}>Not set</SelectItem>
              {FUEL_TYPES.map((type) => (
                <SelectItem key={type} value={type}>{type}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field
          id="odometer_km"
          label="Odometer (km)"
          error={errors.odometer_km}
          hint={previous ? `Last: ${formatNumber(previous.odometer_km, 1)} km on ${formatDate(previous.fill_date)}` : null}
        >
          <Input
            id="odometer_km"
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0"
            required
            value={form.odometer_km}
            onChange={set("odometer_km")}
            aria-invalid={!!errors.odometer_km}
          />
        </Field>
        <Field id="litres" label="Litres" error={errors.litres}>
          <Input
            id="litres"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            required
            value={form.litres}
            onChange={set("litres")}
            aria-invalid={!!errors.litres}
          />
        </Field>
        <Field id="amount_inr" label="Amount (₹)" error={errors.amount_inr}>
          <Input
            id="amount_inr"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            required
            value={form.amount_inr}
            onChange={set("amount_inr")}
            aria-invalid={!!errors.amount_inr}
          />
        </Field>
        <div className="grid grid-cols-3 gap-2 self-end rounded-lg bg-muted px-3 py-2 text-sm" aria-live="polite">
          <div>
            <div className="text-xs text-muted-foreground">₹/L</div>
            <div className="font-medium tabular-nums">{pricePerLitre ? formatINR(pricePerLitre) : "—"}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Distance</div>
            <div className="font-medium tabular-nums">{distance > 0 ? `${formatNumber(distance, 1)} km` : "—"}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Mileage</div>
            <div className="font-medium tabular-nums">{mileage ? `${formatNumber(mileage)} km/L` : "—"}</div>
          </div>
        </div>
      </div>
      <Field id="notes" label="Notes (optional)" error={errors.notes}>
        <Textarea id="notes" rows={2} value={form.notes} onChange={set("notes")} />
      </Field>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
