"use client";

// Vehicles: the header switcher, the Vehicles tab, and the add and delete dialogs.
// Same shape as Nivesh's ProfileMenu: switch, "+ Add vehicle", "Delete current vehicle",
// and a delete that re-checks the count and asks you to type the name.

import { useEffect, useState } from "react";
import { Bike, ChevronDown, Download, Loader2, Plus, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiUrl, fetchJson, sendJson } from "@/lib/fetch-json";
import { formatDate, formatNumber } from "@/lib/format";

const fillUpsText = (n) => `${n} fill-up${n === 1 ? "" : "s"}`;
const ONLY_ONE = "Your only vehicle can't be deleted. Add another first.";

// Same rule as the server: trimmed, inner spaces collapsed, compared ignoring case.
const cleanName = (text) => text.trim().replace(/\s+/g, " ");

export function VehicleMenu({ vehicles, active, onSwitch, onAdd, onDelete }) {
  if (!active) return null;
  const onlyOne = vehicles.length === 1;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="gap-1.5 text-muted-foreground" data-testid="vehicle-trigger">
          <span className="max-w-48 truncate">{active.name}</span>
          <ChevronDown className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>Vehicles</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={active.id} onValueChange={onSwitch}>
          {vehicles.map((v) => (
            <DropdownMenuRadioItem key={v.id} value={v.id}>
              <span className="truncate">{v.name}</span>
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">{v.fill_up_count}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onAdd}>
          <Plus />
          Add vehicle
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          disabled={onlyOne}
          title={onlyOne ? ONLY_ONE : `Delete ${active.name}`}
          onSelect={() => onDelete(active)}
        >
          <Trash2 />
          Delete current vehicle
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function VehiclesView({ vehicles, activeId, onSwitch, onAdd, onDelete }) {
  const onlyOne = vehicles.length === 1;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Vehicles</CardTitle>
        <CardDescription>
          Every figure in Throttle is worked out per vehicle. Pick one to see its fill-ups,
          mileage and costs.
        </CardDescription>
        <CardAction>
          <Button onClick={onAdd}>
            <Plus />
            Add vehicle
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Make and model</TableHead>
              <TableHead>Registration</TableHead>
              <TableHead className="text-right">Tank</TableHead>
              <TableHead className="text-right">Fill-ups</TableHead>
              <TableHead>Added</TableHead>
              <TableHead className="sr-only">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {vehicles.map((v) => (
              <TableRow key={v.id}>
                <TableCell className="font-medium">
                  <span className="flex items-center gap-2">
                    <Bike className="size-4 text-muted-foreground" />
                    {v.name}
                    {v.id === activeId && <Badge variant="secondary">Selected</Badge>}
                  </span>
                </TableCell>
                <TableCell>{v.make_model ?? "—"}</TableCell>
                <TableCell className="font-mono text-xs">{v.registration_number ?? "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{formatNumber(v.tank_capacity_litres, 1)} L</TableCell>
                <TableCell className="text-right tabular-nums">{v.fill_up_count}</TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(v.created_at)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {v.id !== activeId && (
                    <Button variant="outline" size="sm" onClick={() => onSwitch(v.id)}>
                      Select
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${v.name}`}
                    title={onlyOne ? ONLY_ONE : `Delete ${v.name}`}
                    disabled={onlyOne}
                    onClick={() => onDelete(v)}
                  >
                    <Trash2 />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function Field({ id, label, error, hint, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive" role="alert">{error}</p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

export function AddVehicleDialog({ open, onOpenChange, vehicles, defaults, onCreated }) {
  const empty = () => ({
    name: "",
    make_model: "",
    registration_number: "",
    tank_capacity_litres: String(defaults?.tank_capacity_litres ?? ""),
    usable_litres_for_range: String(defaults?.usable_litres_for_range ?? ""),
  });
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Fresh form each time it opens.
  useEffect(() => {
    if (open) {
      setForm(empty());
      setErrors({});
      setSaving(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const clean = cleanName(form.name);
  const taken = vehicles.find((v) => v.name.toLowerCase() === clean.toLowerCase());

  const set = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  async function save(event) {
    event.preventDefault();
    if (!clean || taken) return;
    setSaving(true);
    try {
      const { vehicle } = await sendJson("/api/vehicles", "POST", form, { vehicleId: null });
      await onCreated(vehicle);
      onOpenChange(false);
    } catch (err) {
      setErrors(Object.keys(err.errors ?? {}).length ? err.errors : { form: err.message });
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add vehicle</DialogTitle>
          <DialogDescription>Its fill-ups, mileage and costs are kept apart from your other vehicles.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-4" noValidate>
          <Field
            id="vehicle_name"
            label="Name"
            error={errors.name ?? (taken ? `A vehicle named ${taken.name} already exists.` : null)}
          >
            <Input
              id="vehicle_name"
              value={form.name}
              onChange={set("name")}
              maxLength={60}
              autoFocus
              required
              aria-invalid={!!(errors.name || taken)}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="make_model" label="Make and model (optional)" error={errors.make_model}>
              <Input id="make_model" value={form.make_model} onChange={set("make_model")} maxLength={80} />
            </Field>
            <Field id="registration_number" label="Registration (optional)" error={errors.registration_number}>
              <Input
                id="registration_number"
                value={form.registration_number}
                onChange={set("registration_number")}
                maxLength={20}
                className="uppercase"
                autoComplete="off"
              />
            </Field>
            <Field id="tank_capacity_litres" label="Tank capacity (litres)" error={errors.tank_capacity_litres}>
              <Input
                id="tank_capacity_litres"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                value={form.tank_capacity_litres}
                onChange={set("tank_capacity_litres")}
                aria-invalid={!!errors.tank_capacity_litres}
              />
            </Field>
            <Field
              id="usable_litres_for_range"
              label="Usable litres for range"
              error={errors.usable_litres_for_range}
              hint="Can be changed later in Settings."
            >
              <Input
                id="usable_litres_for_range"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                value={form.usable_litres_for_range}
                onChange={set("usable_litres_for_range")}
                aria-invalid={!!errors.usable_litres_for_range}
              />
            </Field>
          </div>
          {errors.form && <p className="text-sm text-destructive" role="alert">{errors.form}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !clean || !!taken}>
              {saving && <Loader2 className="animate-spin" />}
              {saving ? "Adding…" : "Add vehicle"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// The count shown is fetched fresh when the dialog opens, and sent with the delete;
// the server refuses if it no longer matches, so you only ever confirm a real number.
export function DeleteVehicleDialog({ vehicle, onClose, onDeleted }) {
  const [typed, setTyped] = useState("");
  const [count, setCount] = useState(null);
  const [error, setError] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function loadCount() {
    setCount(null);
    try {
      const { vehicles } = await fetchJson("/api/vehicles", { vehicleId: null });
      const latest = vehicles.find((v) => v.id === vehicle.id);
      if (latest) setCount(latest.fill_up_count);
      else setError("This vehicle was already deleted.");
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    if (!vehicle) return;
    setTyped("");
    setError(null);
    setDeleting(false);
    loadCount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle?.id]);

  async function remove(event) {
    event.preventDefault();
    if (typed !== vehicle.name || count === null) return;
    setDeleting(true);
    setError(null);
    try {
      const result = await sendJson(
        `/api/vehicles/${vehicle.id}?expected_fill_ups=${count}`,
        "DELETE",
        undefined,
        { vehicleId: null },
      );
      await onDeleted(result);
      onClose();
    } catch (err) {
      setError(err.message);
      setDeleting(false);
      if (err.status === 409) loadCount(); // the count changed; show the new one
    }
  }

  return (
    <Dialog open={!!vehicle} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {vehicle && (
          <form onSubmit={remove} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Delete {vehicle.name}?</DialogTitle>
              <DialogDescription>
                The vehicle and all of its fill-ups are deleted. This can&apos;t be undone. Your
                other vehicles aren&apos;t affected.
              </DialogDescription>
            </DialogHeader>
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm" data-testid="delete-count">
              {count === null ? (
                <span className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Counting fill-ups…
                </span>
              ) : (
                <>
                  <b>{fillUpsText(count)}</b> will be removed.
                </>
              )}
            </p>
            {count > 0 && (
              <Button variant="outline" size="sm" className="self-start" asChild>
                <a href={apiUrl(`/api/export?vehicle_id=${vehicle.id}`)} download>
                  <Download />
                  Export its fill-ups as CSV first
                </a>
              </Button>
            )}
            <Field id="confirm_vehicle_name" label={<span>Type <b>{vehicle.name}</b> to confirm</span>}>
              <Input
                id="confirm_vehicle_name"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoFocus
                autoComplete="off"
              />
            </Field>
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={deleting || count === null || typed !== vehicle.name}
              >
                {deleting && <Loader2 className="animate-spin" />}
                {count === null ? "Delete vehicle" : `Delete vehicle and ${fillUpsText(count)}`}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
