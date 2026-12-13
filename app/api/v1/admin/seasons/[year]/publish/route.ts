import { parseAndPublish } from "@/lib/publish";
import { validSeason } from "@/lib/schedule";
import { apiError } from "@/lib/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ year: string }> };

export async function POST(request: Request, context: Context) {
  const season = validSeason((await context.params).year);
  if (!season) return apiError(422, "INVALID_SEASON", "Invalid season year.");
  return parseAndPublish(request, season);
}
