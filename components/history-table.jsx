"use client";

import { useState } from "react";
import { CircleAlert, Pencil, Trash2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatINR, formatNumber } from "@/lib/format";

const NUM = "text-right tabular-nums";

export function HistoryTable({ fillUps, onEdit, onDelete }) {
  const [deleting, setDeleting] = useState(null);
  const newestFirst = [...fillUps].reverse();
  const unset = fillUps.filter((r) => r.fuel_type === null).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>History</CardTitle>
        <CardDescription>
          {fillUps.length} fill-ups, newest first. Distance, mileage and ₹/km compare each fill-up
          with the one before it.
          {unset > 0 && ` ${unset} still need a fuel type.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {fillUps.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No fill-ups yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Fuel</TableHead>
                <TableHead className="text-right">Odometer</TableHead>
                <TableHead className="text-right">Distance</TableHead>
                <TableHead className="text-right">Litres</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">₹/L</TableHead>
                <TableHead className="text-right">km/L</TableHead>
                <TableHead className="text-right">Days</TableHead>
                <TableHead className="text-right">km/day</TableHead>
                <TableHead className="text-right">₹/km</TableHead>
                <TableHead className="text-right" title="Odometer reading when the usable litres would run out">
                  Range to
                </TableHead>
                <TableHead className="sr-only">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {newestFirst.map((row) => (
                <TableRow key={row.id} className={row.fuel_type === null ? "bg-amber-500/5" : undefined}>
                  <TableCell className="whitespace-nowrap">
                    {formatDate(row.fill_date)}
                    {row.notes && <div className="max-w-48 truncate text-xs text-muted-foreground" title={row.notes}>{row.notes}</div>}
                  </TableCell>
                  <TableCell>
                    {row.fuel_type ? (
                      <Badge variant="secondary">{row.fuel_type}</Badge>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onEdit(row)}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-700 hover:bg-amber-500/20 dark:text-amber-400"
                      >
                        <CircleAlert className="size-3" />
                        Set fuel
                      </button>
                    )}
                  </TableCell>
                  <TableCell className={NUM}>{formatNumber(row.odometer_km, 1)}</TableCell>
                  <TableCell className={NUM}>{formatNumber(row.distance_km, 1)}</TableCell>
                  <TableCell className={NUM}>{formatNumber(row.litres)}</TableCell>
                  <TableCell className={NUM}>{formatINR(row.amount_inr)}</TableCell>
                  <TableCell className={NUM}>{formatNumber(row.price_per_litre)}</TableCell>
                  <TableCell className={`${NUM} font-medium`}>{formatNumber(row.mileage_kmpl)}</TableCell>
                  <TableCell className={NUM}>{row.days_since_previous ?? "—"}</TableCell>
                  <TableCell className={NUM}>{formatNumber(row.avg_km_per_day, 1)}</TableCell>
                  <TableCell className={NUM}>{formatNumber(row.cost_per_km)}</TableCell>
                  <TableCell className={NUM}>{formatNumber(row.range_estimate_odometer, 0)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button variant="ghost" size="icon" aria-label={`Edit ${row.fill_date}`} onClick={() => onEdit(row)}>
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Delete ${row.fill_date}`} onClick={() => setDeleting(row)}>
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this fill-up?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting &&
                `${formatDate(deleting.fill_date)}: ${formatNumber(deleting.litres)} L for ${formatINR(deleting.amount_inr)}. `}
              The next fill-up's distance and mileage will be measured from the one before it instead.
              This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                onDelete(deleting);
                setDeleting(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
