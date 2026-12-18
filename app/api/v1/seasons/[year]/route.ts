import { schedulesCollection } from "@/lib/database";
import { apiError, noCacheHeaders } from "@/lib/http";
import { documentCalendar, etagMatches, getDemoEvent20261218, validSeason, withDemoEvent } from "@/lib/schedule";

export const runtime = "nodejs";
type Context = { params: Promise<{ year: string }> };

export async function GET(request: Request, context: Context) {
  const year = validSeason((await context.params).year);
  if (!year) return apiError(422, "INVALID_SEASON", "Invalid season year.");
  try {
    const record = await (await schedulesCollection()).findOne({ season: year });
    if (!record) return apiError(404, "SEASON_NOT_FOUND", "Season is not published.");
    const demo = getDemoEvent20261218(year);
    const etag = demo ? `"${record.version}-demo-20261218-2130"` : `"${record.version}"`;
    if (etagMatches(request.headers.get("if-none-match"), etag)) return new Response(null, { status: 304, headers: noCacheHeaders(etag) });
    const calendar = withDemoEvent(documentCalendar(record));
    return Response.json(calendar, { headers: noCacheHeaders(etag) });
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
