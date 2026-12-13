import { schedulesCollection, testAlarmsCollection } from "@/lib/database";
import { apiError } from "@/lib/http";
import {
  deviceSnapshot,
  documentCalendar,
  etagMatches,
  getScheduledTestAlarm,
  validSeason,
} from "@/lib/schedule";

export const runtime = "nodejs";
type Context = { params: Promise<{ year: string }> };

export async function GET(request: Request, context: Context) {
  const year = validSeason((await context.params).year);
  if (!year) return apiError(422, "INVALID_SEASON", "Invalid season year.");
  try {
    const [record, activeTestAlarm] = await Promise.all([
      (await schedulesCollection()).findOne({ season: year }),
      (await testAlarmsCollection()).findOne({ _id: "active_test_alarm", season: year }),
    ]);
    if (!record) return apiError(404, "SEASON_NOT_FOUND", "Season is not published.");
    const now = new Date();
    const effectiveTestAlarm =
      activeTestAlarm && Date.parse(activeTestAlarm.expires_at_utc) > now.getTime()
        ? activeTestAlarm
        : getScheduledTestAlarm(year, now);
    const snapshot = deviceSnapshot(documentCalendar(record), now, effectiveTestAlarm);
    const headers = { ETag: snapshot.etag, "Cache-Control": "public, max-age=60" };
    if (etagMatches(request.headers.get("if-none-match"), snapshot.etag)) return new Response(null, { status: 304, headers });
    return Response.json(snapshot.body, { headers });
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
