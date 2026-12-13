import { schedulesCollection } from "@/lib/database";
import { adminRequired, apiError } from "@/lib/http";
import { validSeason } from "@/lib/schedule";

export const runtime = "nodejs";
type Context = { params: Promise<{ year: string }> };

export async function GET(request: Request, context: Context) {
  const denied = adminRequired(request);
  if (denied) return denied;
  const year = validSeason((await context.params).year);
  if (!year) return apiError(422, "INVALID_SEASON", "Invalid season year.");
  try {
    const record = await (await schedulesCollection()).findOne({ season: year }, { projection: { audit: 1 } });
    if (!record) return apiError(404, "SEASON_NOT_FOUND", "Season is not published.");
    return Response.json({ season: year, entries: [...record.audit].reverse() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
