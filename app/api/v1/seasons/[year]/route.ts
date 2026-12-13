import { schedulesCollection } from "@/lib/database";
import { apiError, noCacheHeaders } from "@/lib/http";
import { etagMatches, validSeason } from "@/lib/schedule";

export const runtime = "nodejs";
type Context = { params: Promise<{ year: string }> };

export async function GET(request: Request, context: Context) {
  const year = validSeason((await context.params).year);
  if (!year) return apiError(422, "INVALID_SEASON", "Invalid season year.");
  try {
    const record = await (await schedulesCollection()).findOne({ season: year });
    if (!record) return apiError(404, "SEASON_NOT_FOUND", "Season is not published.");
    const etag = `"${record.version}"`;
    if (etagMatches(request.headers.get("if-none-match"), etag)) return new Response(null, { status: 304, headers: noCacheHeaders(etag) });
    return Response.json({ ...record.calendar, version: record.version, last_updated: record.last_updated }, { headers: noCacheHeaders(etag) });
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
