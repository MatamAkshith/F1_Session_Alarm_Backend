import { schedulesCollection } from "@/lib/database";
import { adminRequired, apiError } from "@/lib/http";
import { validSeason } from "@/lib/schedule";

export const runtime = "nodejs";
type Context = { params: Promise<{ year: string }> };

export async function GET(request: Request, context: Context) {
  const denied = adminRequired(request);
  if (denied) return denied;
  const season = validSeason((await context.params).year);
  if (!season) return apiError(422, "INVALID_SEASON", "Invalid season year.");
  try {
    const exists = await (await schedulesCollection()).findOne({ season }, { projection: { _id: 1 } });
    if (!exists) return apiError(404, "SEASON_NOT_FOUND", "Season is not published.");
    return Response.json({ season, directory_pending: false, pending_operations: 0, retry_attempts: 0, last_failure: null, listed: true });
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
