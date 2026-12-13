import { schedulesCollection } from "@/lib/database";
import { adminRequired, apiError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const denied = adminRequired(request);
  if (denied) return denied;
  try {
    const seasons = await (await schedulesCollection()).distinct("season");
    seasons.sort((a, b) => b - a);
    return Response.json({ seasons, synthetic_seasons: [] }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
