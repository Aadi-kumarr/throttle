import { getConfig } from "@/lib/config";
import { getPool, readJson, route, vehicleDefaults } from "@/lib/server";
import { createVehicle, ensureVehicle, listVehicles } from "@/lib/store";

export const dynamic = "force-dynamic";

// Every vehicle, oldest first, with its fill-up count, plus the starting tank figures
// for the add form.
export const GET = route(async () => {
  const config = getConfig();
  const pool = getPool();
  const defaults = vehicleDefaults(config);
  await ensureVehicle(pool, config.ownerId, defaults); // first run: creates the default vehicle
  return Response.json({
    vehicles: await listVehicles(pool, config.ownerId),
    defaults: {
      tank_capacity_litres: defaults.tankCapacity,
      usable_litres_for_range: Math.min(defaults.usableLitres, defaults.tankCapacity),
    },
  });
});

export const POST = route(async (request) => {
  const config = getConfig();
  const body = await readJson(request);
  const vehicle = await createVehicle(getPool(), config.ownerId, body, vehicleDefaults(config));
  return Response.json({ vehicle }, { status: 201 });
});
