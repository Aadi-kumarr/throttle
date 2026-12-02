import { getContext, getPool, requireUuid, route } from "@/lib/server";
import { deleteVehicle } from "@/lib/store";

export const dynamic = "force-dynamic";

// DELETE /api/vehicles/:id?expected_fill_ups=N removes the vehicle and its N fill-ups.
// 409 if it's the last vehicle, or if it no longer has exactly N fill-ups.
export const DELETE = route(async (request, { params }) => {
  const { ownerId } = await getContext(request);
  const id = requireUuid((await params).id, "Vehicle not found");
  const expected = new URL(request.url).searchParams.get("expected_fill_ups");
  return Response.json(await deleteVehicle(getPool(), ownerId, id, expected));
});
