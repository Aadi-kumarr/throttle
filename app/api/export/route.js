import { toCsv } from "@/lib/csv";
import { getContext, loadOverview, route } from "@/lib/server";

export const dynamic = "force-dynamic";

// CSV of one vehicle's fill-ups: /api/export?vehicle_id=<id>.
export const GET = route(async (request) => {
  const ctx = await getContext(request);
  const { fillUps } = await loadOverview(ctx);
  const slug = ctx.vehicle.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "vehicle";
  return new Response(toCsv(fillUps), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="throttle-${slug}-${ctx.today}.csv"`,
    },
  });
});
