import { getConfig } from "@/lib/config";
import { getContext, getPool, readJson, requireUser, route, vehicleDefaults } from "@/lib/server";
import { createVehicle, ensureVehicle, listVehicles } from "@/lib/store";

export const dynamic = "force-dynamic";

// Every vehicle, oldest first, with its fill-up count, plus the starting tank figures
// for the add form.
export const GET = route(async (request) => {
  // getContext also hands the first account its pre-login vehicles before listing them.
  const { ownerId } = await getContext(request);
  const config = getConfig();
  const pool = getPool();
  const defaults = vehicleDefaults(config);
  await ensureVehicle(pool, ownerId, defaults); // first run: creates the default vehicle
  return Response.json({
    vehicles: await listVehicles(pool, ownerId),
    defaults: {
      tank_capacity_litres: defaults.tankCapacity,
      usable_litres_for_range: Math.min(defaults.usableLitres, defaults.tankCapacity),
    },
  });
});

export const POST = route(async (request) => {
  const { ownerId } = await getContext(request);
  const config = getConfig();
  const body = await readJson(request);
  const vehicle = await createVehicle(getPool(), ownerId, body, vehicleDefaults(config));
  return Response.json({ vehicle }, { status: 201 });
});
