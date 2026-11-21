import { getContext, readJson, requireUuid, route } from "@/lib/server";
import { deleteFillUp, updateFillUp } from "@/lib/store";

export const dynamic = "force-dynamic";

export const PUT = route(async (request, { params }) => {
  const id = requireUuid((await params).id);
  const ctx = await getContext(request);
  return Response.json(await updateFillUp(ctx.pool, ctx, id, await readJson(request)));
});

export const DELETE = route(async (request, { params }) => {
  const id = requireUuid((await params).id);
  const ctx = await getContext(request);
  await deleteFillUp(ctx.pool, ctx, id);
  return new Response(null, { status: 204 });
});
