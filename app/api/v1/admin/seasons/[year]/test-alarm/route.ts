import { testAlarmsCollection } from "@/lib/database";
import { adminRequired, apiError } from "@/lib/http";
import { buildTestAlarmRecord, validSeason } from "@/lib/schedule";

export const runtime = "nodejs";
type Context = { params: Promise<{ year: string }> };

export async function GET(request: Request, context: Context) {
  const denied = adminRequired(request);
  if (denied) return denied;
  const year = validSeason((await context.params).year);
  if (!year) return apiError(422, "INVALID_SEASON", "Invalid season year.");
  try {
    const doc = await (await testAlarmsCollection()).findOne({ _id: "active_test_alarm", season: year });
    const active = Boolean(doc && Date.parse(doc.expires_at_utc) > Date.now());
    return Response.json(
      { active, test_alarm: active ? doc : null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}

export async function POST(request: Request, context: Context) {
  const denied = adminRequired(request);
  if (denied) return denied;
  const year = validSeason((await context.params).year);
  if (!year) return apiError(422, "INVALID_SEASON", "Invalid season year.");
  try {
    const now = new Date();
    const record = buildTestAlarmRecord(year, now);
    await (await testAlarmsCollection()).replaceOne({ _id: record._id }, record, { upsert: true });

    const startMs = Date.parse(record.start_time_utc);
    return Response.json(
      {
        active: true,
        test_alarm: record,
        reminder_triggers_utc: {
          t_minus_20m: new Date(startMs - 1200 * 1000).toISOString(),
          t_minus_10m: new Date(startMs - 600 * 1000).toISOString(),
          t_minus_5m: new Date(startMs - 300 * 1000).toISOString(),
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}

export async function DELETE(request: Request, context: Context) {
  const denied = adminRequired(request);
  if (denied) return denied;
  const year = validSeason((await context.params).year);
  if (!year) return apiError(422, "INVALID_SEASON", "Invalid season year.");
  try {
    const result = await (await testAlarmsCollection()).deleteOne({ _id: "active_test_alarm", season: year });
    return Response.json(
      { active: false, deleted: result.deletedCount > 0 },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}
