"use client";

import { CalendarDays, Fuel, Gauge, IndianRupee, MapPin, Route, Wallet } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatDayMonth, formatINR, formatNumber } from "@/lib/format";

const AXIS_PROPS = {
  axisLine: false,
  tickLine: false,
  tick: { fill: "var(--chart-text)", fontSize: 12 },
};

function StatCard({ title, value, detail, icon: Icon }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          {title}
          <Icon className="size-4" />
        </div>
        <div className="truncate text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
        {detail && <div className="text-xs text-muted-foreground">{detail}</div>}
      </CardContent>
    </Card>
  );
}

function TooltipBox({ active, payload, label, unit, format }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="mb-1 font-medium">{formatDate(label)}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-muted-foreground">{unit}</span>
        <span className="tabular-nums">{format(payload[0].value)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-muted-foreground">Fuel</span>
        <span>{row.fuel_type ?? "Not set"}</span>
      </div>
    </div>
  );
}

function TrendChart({ title, description, data, dataKey, color, unit, format, average }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length < 2 ? (
          <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
            Needs at least two fill-ups
          </div>
        ) : (
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                <XAxis dataKey="fill_date" tickFormatter={formatDayMonth} {...AXIS_PROPS} />
                <YAxis width={44} domain={["auto", "auto"]} tickFormatter={(v) => formatNumber(v, 1)} {...AXIS_PROPS} />
                {average != null && (
                  <ReferenceLine
                    y={average}
                    stroke="var(--chart-axis)"
                    strokeDasharray="4 4"
                    label={{ value: `avg ${format(average)}`, position: "insideTopRight", fill: "var(--chart-text)", fontSize: 11 }}
                  />
                )}
                <Tooltip content={<TooltipBox unit={unit} format={format} />} />
                <Line
                  type="monotone"
                  dataKey={dataKey}
                  stroke={color}
                  strokeWidth={2}
                  dot={{ r: 3, fill: color, strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FuelBreakdown({ breakdown }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>By fuel type</CardTitle>
        <CardDescription>
          ₹/L is what each fuel cost at the pump. Mileage and ₹/km come from the riding done on
          it, which shows up at the next fill-up.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {breakdown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No fill-ups yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fuel</TableHead>
                <TableHead className="text-right">Fill-ups</TableHead>
                <TableHead className="text-right">Avg km/L</TableHead>
                <TableHead className="text-right">Avg ₹/L</TableHead>
                <TableHead className="text-right">₹/km</TableHead>
                <TableHead className="text-right">km ridden</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {breakdown.map((g) => (
                <TableRow key={g.fuel_type}>
                  <TableCell className={g.fuel_type === "Not set" ? "text-amber-700 dark:text-amber-400" : "font-medium"}>
                    {g.fuel_type}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{g.count}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(g.avg_mileage_kmpl)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(g.avg_price_per_litre)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(g.cost_per_km)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(g.distance_km, 1)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export function DashboardView({ data }) {
  const { summary: s, fillUps, breakdown, settings } = data;
  const latest = s.latest;
  const trend = fillUps.slice(1);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Overall mileage"
          value={s.overall_kmpl ? `${formatNumber(s.overall_kmpl)} km/L` : "—"}
          detail={latest?.mileage_kmpl ? `Latest ${formatNumber(latest.mileage_kmpl)} km/L` : null}
          icon={Gauge}
        />
        <StatCard
          title="Cost per km"
          value={s.cost_per_km ? formatINR(s.cost_per_km) : "—"}
          detail={latest?.price_per_litre ? `Latest ${formatINR(latest.price_per_litre)}/L` : null}
          icon={IndianRupee}
        />
        <StatCard
          title="Total distance"
          value={s.total_distance_km != null ? `${formatNumber(s.total_distance_km, 1)} km` : "—"}
          detail={s.total_days ? `over ${s.total_days} days` : null}
          icon={Route}
        />
        <StatCard
          title="Average per day"
          value={s.avg_km_per_day ? `${formatNumber(s.avg_km_per_day, 1)} km` : "—"}
          icon={CalendarDays}
        />
        <StatCard
          title="Total spend"
          value={formatINR(s.total_spend_inr)}
          detail="Leaves out the first fill-up"
          icon={Wallet}
        />
        <StatCard
          title="Total litres"
          value={s.total_litres != null ? `${formatNumber(s.total_litres)} L` : "—"}
          detail="Leaves out the first fill-up"
          icon={Fuel}
        />
        <StatCard
          title="Range estimate"
          value={latest?.range_estimate_odometer ? `${formatNumber(latest.range_estimate_odometer, 0)} km` : "—"}
          detail={`Odometer when ${formatNumber(settings.usable_litres_for_range, 1)} L runs out at the latest mileage`}
          icon={MapPin}
        />
        <StatCard
          title="Fill-ups"
          value={s.count}
          detail={latest ? `Last on ${formatDate(latest.fill_date)}` : null}
          icon={CalendarDays}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TrendChart
          title="Mileage"
          description="km/L at each fill-up"
          data={trend}
          dataKey="mileage_kmpl"
          color="var(--series-1)"
          unit="km/L"
          format={(v) => formatNumber(v)}
          average={s.overall_kmpl}
        />
        <TrendChart
          title="Cost per km"
          description="What each refill paid for the distance just ridden"
          data={trend}
          dataKey="cost_per_km"
          color="var(--series-2)"
          unit="₹/km"
          format={(v) => `₹${formatNumber(v)}`}
          average={s.cost_per_km}
        />
      </div>

      <FuelBreakdown breakdown={breakdown} />
    </div>
  );
}
