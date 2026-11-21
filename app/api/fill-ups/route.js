import { getContext, loadOverview, readJson, route } from "@/lib/server";
import { createFillUp } from "@/lib/store";

export const dynamic = "force-dynamic";

// Fill-ups with derived values, plus summary, fuel breakdown and settings.
export const GET = route(async (request) => Response.json(await loadOverview(await getContext(request))));

export const POST = route(async (request) => {
  const ctx = await getContext(request);
  const fillUp = await createFillUp(ctx.pool, ctx, await readJson(request));
  return Response.json(fillUp, { status: 201 });
});
