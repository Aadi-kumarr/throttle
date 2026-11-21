"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SettingsForm({ vehicleName, settings, onSave }) {
  const [form, setForm] = useState({
    tank_capacity_litres: String(settings.tank_capacity_litres),
    usable_litres_for_range: String(settings.usable_litres_for_range),
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const set = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await onSave(form);
    } catch (err) {
      setErrors(err.errors ?? {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Settings for {vehicleName}</CardTitle>
        <CardDescription>
          The range estimate is the odometer reading at which the usable litres would run out,
          at the latest fill-up&apos;s mileage. These belong to this vehicle only; each vehicle
          has its own.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {[
            ["tank_capacity_litres", "Tank capacity (litres)"],
            ["usable_litres_for_range", "Usable litres for range"],
          ].map(([field, label]) => (
            <div key={field} className="flex flex-col gap-1.5">
              <Label htmlFor={field}>{label}</Label>
              <Input
                id={field}
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                value={form[field]}
                onChange={set(field)}
                aria-invalid={!!errors[field]}
              />
              {errors[field] && <p className="text-xs text-destructive">{errors[field]}</p>}
            </div>
          ))}
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              Save settings
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
