import { toCsv } from "@/lib/csv";
import { getContext, loadOverview, route } from "@/lib/server";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const ctx = await getContext();
  const { fillUps } = await loadOverview(ctx);
  return new Response(toCsv(fillUps), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="throttle-fill-ups-${ctx.today}.csv"`,
    },
  });
});
