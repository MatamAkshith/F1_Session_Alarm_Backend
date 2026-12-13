import { schedulesCollection } from "@/lib/database";
import { apiError } from "@/lib/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ sessionId: string }> };

export async function GET(_request: Request, context: Context) {
  const { sessionId } = await context.params;
  const season = Number(sessionId.slice(0, 4));
  if (!/^\d{4}-/.test(sessionId)) return apiError(404, "SESSION_NOT_FOUND", "Session not found.");
  try {
    const record = await (await schedulesCollection()).findOne({ season });
    for (const event of record?.calendar.events ?? []) {
      const session = event.sessions.find((item) => item.session_id === sessionId);
      if (session) return Response.json({ season, event, session });
    }
    return apiError(404, "SESSION_NOT_FOUND", "Session not found.");
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
