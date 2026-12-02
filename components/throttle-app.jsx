"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bike, CircleAlert, Download, Loader2, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AddVehicleDialog,
  DeleteVehicleDialog,
  VehicleMenu,
  VehiclesView,
} from "@/components/vehicle-menu";
import { apiUrl, fetchJson, sendJson, setActiveVehicleId } from "@/lib/fetch-json";
import { formatDate } from "@/lib/format";

// Each tab's code is fetched when the tab is first opened. The chart library comes with
// the dashboard, so it no longer holds up the first paint.
const Skeleton = ({ className }) => <div className={`animate-pulse rounded-xl bg-muted ${className}`} />;
const DashboardView = dynamic(() => import("@/components/dashboard-view").then((m) => m.DashboardView), {
  ssr: false,
  loading: () => <Skeleton className="h-96" />,
});
const FillUpForm = dynamic(() => import("@/components/fill-up-form").then((m) => m.FillUpForm), {
  ssr: false,
  loading: () => <Skeleton className="h-64" />,
});
const HistoryTable = dynamic(() => import("@/components/history-table").then((m) => m.HistoryTable), {
  ssr: false,
  loading: () => <Skeleton className="h-64" />,
});
const SettingsForm = dynamic(() => import("@/components/settings-form").then((m) => m.SettingsForm), {
  ssr: false,
  loading: () => <Skeleton className="h-48" />,
});

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label="Toggle dark mode"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="hidden dark:block" />
      <Moon className="dark:hidden" />
    </Button>
  );
}

// Remembers the last selected vehicle, like Nivesh's nivesh.activeProfileId.
const VEHICLE_KEY = "throttle.activeVehicleId";

function storedVehicleId() {
  try {
    return localStorage.getItem(VEHICLE_KEY);
  } catch {
    return null;
  }
}

function storeVehicleId(id) {
  try {
    localStorage.setItem(VEHICLE_KEY, id);
  } catch {
    // Private windows can block storage; the app still works, it just won't remember.
  }
}

export function ThrottleApp() {
  const [vehicles, setVehicles] = useState([]);
  const [vehicleDefaults, setVehicleDefaults] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const activeRef = useRef(null);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [tab, setTab] = useState("dashboard");
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [deletingVehicle, setDeletingVehicle] = useState(null);

  const reloadVehicles = useCallback(async () => {
    const result = await fetchJson("/api/vehicles", { vehicleId: null });
    setVehicles(result.vehicles);
    setVehicleDefaults(result.defaults);
    return result.vehicles;
  }, []);

  // Loads the active vehicle's fill-ups and figures. A response for a vehicle that is
  // no longer selected is dropped, so nothing shows under the wrong name.
  const refresh = useCallback(async () => {
    const id = activeRef.current;
    if (!id) return;
    try {
      const result = await fetchJson("/api/fill-ups", { vehicleId: id });
      if (activeRef.current !== id) return;
      setData(result);
      setLoadError(null);
    } catch (err) {
      if (activeRef.current !== id) return;
      if (err.status === 404) {
        // Deleted somewhere else: fall back to another vehicle.
        startWith(await reloadVehicles().catch(() => []), null);
      } else {
        setLoadError(err.message);
      }
    }
    // startWith is stable in practice (it only uses refs and setters).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadVehicles]);

  const switchVehicle = useCallback(
    (id) => {
      if (id === activeRef.current) return;
      activeRef.current = id;
      setActiveVehicleId(id);
      storeVehicleId(id);
      setActiveId(id);
      setData(null);
      setLoadError(null);
      setEditing(null);
      refresh();
    },
    [refresh],
  );

  // The preferred vehicle if it still exists, otherwise the oldest one.
  function startWith(list, preferredId) {
    const start = list.find((v) => v.id === preferredId) ?? list[0];
    if (start) switchVehicle(start.id);
    else setLoadError("No vehicles found.");
  }

  useEffect(() => {
    reloadVehicles()
      .then((list) => startWith(list, storedVehicleId()))
      .catch((err) => setLoadError(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(request, message) {
    try {
      const result = await request;
      toast.success(message);
      await Promise.all([refresh(), reloadVehicles()]); // fill-up counts change too
      return result;
    } catch (err) {
      toast.error(err.message);
      throw err;
    }
  }

  async function vehicleCreated(vehicle) {
    await reloadVehicles();
    switchVehicle(vehicle.id);
    toast.success(`Added ${vehicle.name}`);
  }

  async function vehicleDeleted(result) {
    const list = await reloadVehicles();
    if (result.deleted === activeRef.current) startWith(list, null);
    toast.success(`Deleted ${result.name} and ${result.fill_ups_removed} fill-up${result.fill_ups_removed === 1 ? "" : "s"}`);
  }

  const activeVehicle = vehicles.find((v) => v.id === activeId) ?? null;
  const unsetCount = data?.fillUps.filter((r) => r.fuel_type === null).length ?? 0;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bike className="size-6" />
          <h1 className="text-xl font-semibold tracking-tight">Throttle</h1>
          <VehicleMenu
            vehicles={vehicles}
            active={activeVehicle}
            onSwitch={switchVehicle}
            onAdd={() => setAdding(true)}
            onDelete={setDeletingVehicle}
          />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" asChild disabled={!activeId}>
            <a href={apiUrl(`/api/export?vehicle_id=${activeId ?? ""}`)} download>
              <Download />
              Export CSV
            </a>
          </Button>
          <ThemeToggle />
        </div>
      </header>

      {loadError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
          <span>Could not load your fill-ups: {loadError}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      )}

      {unsetCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <span className="flex items-center gap-2">
            <CircleAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            {unsetCount === 1 ? "1 fill-up has" : `${unsetCount} fill-ups have`} no fuel type yet,
            so the fuel breakdown can&apos;t use {unsetCount === 1 ? "it" : "them"}.
          </span>
          {tab !== "history" && (
            <Button size="sm" variant="outline" onClick={() => setTab("history")}>
              Set them in History
            </Button>
          )}
        </div>
      )}

      {!data && !loadError ? (
        <div className="flex h-60 items-center justify-center text-muted-foreground">
          <Loader2 className="animate-spin" />
        </div>
      ) : data ? (
        // Keyed by vehicle: switching remounts the tabs, so forms start fresh.
        <Tabs key={activeId} value={tab} onValueChange={setTab} className="gap-4">
          <TabsList>
            <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
            <TabsTrigger value="add">Add fill-up</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
            <TabsTrigger value="vehicles">Vehicles</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard">
            <DashboardView data={data} />
          </TabsContent>

          <TabsContent value="add">
            <Card className="max-w-2xl">
              <CardHeader>
                <CardTitle>Add a fill-up</CardTitle>
                <CardDescription>
                  Adding to <b className="text-foreground">{data.vehicle.name}</b>. Fill the tank to the
                  top each time so mileage stays accurate.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <FillUpForm
                  fillUps={data.fillUps}
                  today={data.today}
                  submitLabel="Add fill-up"
                  onSubmit={(values) => save(sendJson("/api/fill-ups", "POST", values), "Fill-up added")}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="history">
            <HistoryTable
              fillUps={data.fillUps}
              onEdit={setEditing}
              onDelete={(row) =>
                save(sendJson(`/api/fill-ups/${row.id}`, "DELETE"), "Fill-up deleted").catch(() => {})
              }
            />
          </TabsContent>

          <TabsContent value="vehicles">
            <VehiclesView
              vehicles={vehicles}
              activeId={activeId}
              onSwitch={switchVehicle}
              onAdd={() => setAdding(true)}
              onDelete={setDeletingVehicle}
            />
          </TabsContent>

          <TabsContent value="settings">
            <SettingsForm
              key={data.settings.updated_at}
              vehicleName={data.vehicle.name}
              settings={data.settings}
              onSave={(values) => save(sendJson("/api/settings", "PUT", values), "Settings saved")}
            />
          </TabsContent>
        </Tabs>
      ) : null}

      <AddVehicleDialog
        open={adding}
        onOpenChange={setAdding}
        vehicles={vehicles}
        defaults={vehicleDefaults}
        onCreated={vehicleCreated}
      />
      <DeleteVehicleDialog
        vehicle={deletingVehicle}
        onClose={() => setDeletingVehicle(null)}
        onDeleted={vehicleDeleted}
      />

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit fill-up</DialogTitle>
            <DialogDescription>{editing && formatDate(editing.fill_date)}</DialogDescription>
          </DialogHeader>
          {editing && data && (
            <FillUpForm
              key={editing.id}
              row={editing}
              fillUps={data.fillUps}
              today={data.today}
              submitLabel="Save changes"
              onCancel={() => setEditing(null)}
              onSubmit={async (values) => {
                await save(sendJson(`/api/fill-ups/${editing.id}`, "PUT", values), "Fill-up updated");
                setEditing(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
