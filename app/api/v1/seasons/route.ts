import { schedulesCollection } from "@/lib/database";
import { apiError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    const seasons = await (await schedulesCollection()).distinct("season");
    seasons.sort((a, b) => b - a);
    return Response.json({ seasons }, { headers: { "Cache-Control": "no-cache" } });
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
