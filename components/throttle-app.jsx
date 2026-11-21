"use client";

import { useCallback, useEffect, useState } from "react";
import { Bike, CircleAlert, Download, Loader2, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";

import { DashboardView } from "@/components/dashboard-view";
import { FillUpForm } from "@/components/fill-up-form";
import { HistoryTable } from "@/components/history-table";
import { SettingsForm } from "@/components/settings-form";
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
import { apiUrl, fetchJson, sendJson } from "@/lib/fetch-json";
import { formatDate } from "@/lib/format";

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

export function ThrottleApp() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [tab, setTab] = useState("dashboard");
  const [editing, setEditing] = useState(null);

  const refresh = useCallback(async () => {
    try {
      setData(await fetchJson("/api/fill-ups"));
      setLoadError(null);
    } catch (err) {
      setLoadError(err.message);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function save(request, message) {
    try {
      const result = await request;
      toast.success(message);
      await refresh();
      return result;
    } catch (err) {
      toast.error(err.message);
      throw err;
    }
  }

  const unsetCount = data?.fillUps.filter((r) => r.fuel_type === null).length ?? 0;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bike className="size-6" />
          <h1 className="text-xl font-semibold tracking-tight">Throttle</h1>
          {data && <span className="text-sm text-muted-foreground">{data.vehicle.name}</span>}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" asChild>
            <a href={apiUrl("/api/export")} download>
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
        <Tabs value={tab} onValueChange={setTab} className="gap-4">
          <TabsList>
            <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
            <TabsTrigger value="add">Add fill-up</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard">
            <DashboardView data={data} />
          </TabsContent>

          <TabsContent value="add">
            <Card className="max-w-2xl">
              <CardHeader>
                <CardTitle>Add a fill-up</CardTitle>
                <CardDescription>Fill the tank to the top each time so mileage stays accurate.</CardDescription>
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

          <TabsContent value="settings">
            <SettingsForm
              key={data.settings.updated_at}
              settings={data.settings}
              onSave={(values) => save(sendJson("/api/settings", "PUT", values), "Settings saved")}
            />
          </TabsContent>
        </Tabs>
      ) : null}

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
