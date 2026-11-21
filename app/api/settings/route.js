import { getContext, readJson, route, settingsDefaults } from "@/lib/server";
import { getSettings, updateSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const ctx = await getContext();
  return Response.json(await getSettings(ctx.pool, ctx.ownerId, settingsDefaults(ctx.config)));
});

export const PUT = route(async (request) => {
  const ctx = await getContext();
  const body = await readJson(request);
  return Response.json(await updateSettings(ctx.pool, ctx.ownerId, body, settingsDefaults(ctx.config)));
});
