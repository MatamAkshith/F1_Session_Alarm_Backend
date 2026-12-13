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
    const record = await (await schedulesCollection()).findOne({ season: year });
    if (!record) return apiError(404, "SEASON_NOT_FOUND", "Season is not published.");
    return Response.json({
      season: year,
      version: record.version,
      last_updated: record.last_updated,
      event_count: record.calendar.events.length,
      session_count: record.calendar.events.reduce((total, event) => total + event.sessions.length, 0),
      verification_status: record.calendar.verification_status,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
