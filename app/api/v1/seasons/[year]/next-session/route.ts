import { schedulesCollection } from "@/lib/database";
import { apiError } from "@/lib/http";
import { deviceSnapshot, documentCalendar, validSeason, withDemoEvent } from "@/lib/schedule";

export const runtime = "nodejs";
type Context = { params: Promise<{ year: string }> };

export async function GET(_request: Request, context: Context) {
  const year = validSeason((await context.params).year);
  if (!year) return apiError(422, "INVALID_SEASON", "Invalid season year.");
  try {
    const record = await (await schedulesCollection()).findOne({ season: year });
    if (!record) return apiError(404, "SEASON_NOT_FOUND", "Season is not published.");
    const calendar = withDemoEvent(documentCalendar(record));
    const next = deviceSnapshot(calendar).body.next_session;
    if (!next) return apiError(404, "NO_UPCOMING_CONFIRMED_SESSION", "No upcoming confirmed session is published.");
    const event = calendar.events.find((item) => item.event_id === next.event_id)!;
    const session = event.sessions.find((item) => item.session_id === next.session_id)!;
    return Response.json({ season: year, event, session });
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
