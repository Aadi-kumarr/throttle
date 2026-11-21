import { getContext, readJson, route } from "@/lib/server";
import { updateVehicleSettings, vehicleSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

// Tank figures of the selected vehicle.
export const GET = route(async (request) => Response.json(vehicleSettings((await getContext(request)).vehicle)));

export const PUT = route(async (request) => {
  const ctx = await getContext(request);
  return Response.json(await updateVehicleSettings(ctx.pool, ctx, await readJson(request)));
});
