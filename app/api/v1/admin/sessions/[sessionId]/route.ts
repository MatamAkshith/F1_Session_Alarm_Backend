import { schedulesCollection } from "@/lib/database";
import { apiError } from "@/lib/http";
import { boundedJson, publishCalendar } from "@/lib/publish";
import { validSeason } from "@/lib/schedule";

export const runtime = "nodejs";
type Context = { params: Promise<{ sessionId: string }> };

export async function PUT(request: Request, context: Context) {
  const { sessionId } = await context.params;
  const season = validSeason(sessionId.slice(0, 4));
  if (!season || !sessionId.startsWith(`${season}-`)) return apiError(422, "INVALID_SESSION", "Invalid session ID.");
  const parsed = await boundedJson(request, 16 * 1024);
  if (parsed instanceof Response) return parsed;
  const { rawBody: raw } = parsed;
  if (!parsed.input || typeof parsed.input !== "object" || Array.isArray(parsed.input)) {
    return apiError(422, "INVALID_SESSION", "Session body must be an object.");
  }
  const update = parsed.input as { session_id?: string; type?: string; start_time_utc?: string | null; status?: string };
  if (update.session_id !== sessionId) return apiError(422, "SESSION_MISMATCH", "Session path does not match its body.");
  try {
    const collection = await schedulesCollection();
    const record = await collection.findOne({ season });
    if (!record) return apiError(404, "SEASON_NOT_FOUND", "Season is not published.");
    const calendar = structuredClone(record.calendar);
    let found = false;
    for (const event of calendar.events) {
      const session = event.sessions.find((item) => item.session_id === sessionId);
      if (session) {
        session.type = update.type!;
        session.start_time_utc = update.start_time_utc!;
        session.status = update.status!;
        found = true;
        break;
      }
    }
    if (!found) return apiError(404, "SESSION_NOT_FOUND", "Session not found.");
    return publishCalendar(request, season, calendar, raw);
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
