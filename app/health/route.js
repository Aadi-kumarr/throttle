import { getPool } from "@/lib/server";

export const dynamic = "force-dynamic";

// 200 when the app and its database answer, 503 when the database doesn't.
export async function GET() {
  try {
    await getPool().query("select 1");
    return Response.json({ status: "ok", app: "throttle", database: "ok" });
  } catch (err) {
    console.error("health check:", err.message);
    return Response.json(
      { status: "degraded", app: "throttle", database: "unreachable" },
      { status: 503 },
    );
  }
}
