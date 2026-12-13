import { schedulesCollection } from "@/lib/database";
import { apiError } from "@/lib/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ eventId: string }> };

export async function GET(_request: Request, context: Context) {
  const { eventId } = await context.params;
  const season = Number(eventId.slice(0, 4));
  if (!/^\d{4}-/.test(eventId)) return apiError(404, "EVENT_NOT_FOUND", "Event not found.");
  try {
    const record = await (await schedulesCollection()).findOne({ season });
    const event = record?.calendar.events.find((item) => item.event_id === eventId);
    return event ? Response.json({ season, event }) : apiError(404, "EVENT_NOT_FOUND", "Event not found.");
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
