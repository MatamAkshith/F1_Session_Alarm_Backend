import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Calendar, Event, SeasonDocument, Session, TestAlarmDocument } from "./database";

export const PRE_ALERT_SECONDS = Array.from({ length: 24 }, (_, index) => 86400 - index * 3600).concat(600);

// Keeps 25 strictly descending entries for ESP32 firmware compatibility (PARSER_PREALARM_COUNT = 25)
// while adding 1200s (20m) and 300s (5m) alongside 600s (10m) during an active temporary test.
export const TEST_PRE_ALERT_SECONDS = Array.from({ length: 22 }, (_, index) => 79200 - index * 3600).concat([1200, 600, 300]);

export const DEMO_SESSION_SEASON = 2027;
export const DEMO_EVENT_ID = "2026-demo";
export const DEMO_SESSION_ID = "DEMO-F1-20261218-2100";
export const DEMO_START_UTC = "2026-12-18T15:30:00Z"; // 2026-12-18 21:00 IST
export const DEMO_END_UTC = "2026-12-18T16:00:00Z";   // 2026-12-18 21:30 IST

export type DemoEvent = Event & {
  sessions: (Session & { end_time_utc?: string | null })[];
};

export function getDemoEvent20261218(season: number): DemoEvent | null {
  if (season !== DEMO_SESSION_SEASON) return null;
  return {
    event_id: DEMO_EVENT_ID,
    round: 99,
    name: "Demo Grand Prix",
    country: "India",
    circuit: "Demo Circuit",
    weekend_type: "standard",
    weekend_start_date: "2026-12-18",
    weekend_end_date: "2026-12-18",
    timezone: "Asia/Kolkata",
    sessions: [
      {
        session_id: DEMO_SESSION_ID,
        type: "PRACTICE_1",
        start_time_utc: DEMO_START_UTC,
        end_time_utc: DEMO_END_UTC,
        status: "CONFIRMED",
      },
    ],
  };
}

export function withDemoEvent(calendar: Calendar): Calendar {
  const demo = getDemoEvent20261218(calendar.season);
  if (!demo) return calendar;
  if (calendar.events.some((event) => event.event_id === demo.event_id)) return calendar;
  return {
    ...calendar,
    events: [...calendar.events, demo],
  };
}

export const SCHEDULED_TEST_SEASON = 2027;
export const SCHEDULED_TEST_ACTIVE_FROM_UTC = "2026-12-13T21:50:00Z";
export const SCHEDULED_TEST_START_UTC = "2026-12-13T22:20:00Z"; // 2026-12-14 03:50:00 IST
export const SCHEDULED_TEST_EXPIRES_AT_UTC = "2026-12-13T22:35:00Z";

export function getScheduledTestAlarm(season: number, now = new Date()): TestAlarmDocument | null {
  if (season !== SCHEDULED_TEST_SEASON) return null;
  const nowMs = now.getTime();
  const activeFromMs = Date.parse(SCHEDULED_TEST_ACTIVE_FROM_UTC);
  const expiresMs = Date.parse(SCHEDULED_TEST_EXPIRES_AT_UTC);
  if (nowMs < activeFromMs || nowMs >= expiresMs) return null;

  const eventId = "2027-test-grand-prix-20261213t222000z";
  return {
    _id: "scheduled_test_alarm_20261213t222000z",
    season,
    event_id: eventId,
    session_id: `${eventId}-race`,
    event_name: "TEST GRAND PRIX",
    session_type: "RACE",
    country: "Test",
    circuit: "Test Circuit",
    timezone: "UTC",
    weekend_type: "standard",
    status: "CONFIRMED",
    created_at_utc: SCHEDULED_TEST_ACTIVE_FROM_UTC,
    start_time_utc: SCHEDULED_TEST_START_UTC,
    expires_at_utc: SCHEDULED_TEST_EXPIRES_AT_UTC,
    pre_alert_seconds: TEST_PRE_ALERT_SECONDS,
  };
}

export function buildTestAlarmRecord(season: number, now = new Date()): TestAlarmDocument {
  const createdAt = now.toISOString();
  const epochSec = Math.floor(now.getTime() / 1000);
  const startMs = now.getTime() + 30 * 60 * 1000;
  const expiresMs = startMs + 15 * 60 * 1000;
  const eventId = `${season}-test-grand-prix-${epochSec}`;
  return {
    _id: "active_test_alarm",
    season,
    event_id: eventId,
    session_id: `${eventId}-race`,
    event_name: "TEST GRAND PRIX",
    session_type: "RACE",
    country: "Test",
    circuit: "Test Circuit",
    timezone: "UTC",
    weekend_type: "standard",
    status: "CONFIRMED",
    created_at_utc: createdAt,
    start_time_utc: new Date(startMs).toISOString(),
    expires_at_utc: new Date(expiresMs).toISOString(),
    pre_alert_seconds: TEST_PRE_ALERT_SECONDS,
  };
}

const date = z.string().regex(/^\d{4}-\d\d-\d\d$/)
  .refine((value) => Number(value.slice(0, 4)) > 0 && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value);
const timestamp = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/)
  .refine((value) => date.safeParse(value.slice(0, 10)).success && Number.isFinite(Date.parse(value)) &&
    Number(value.slice(11, 13)) <= 23 && Number(value.slice(14, 16)) <= 59 && Number(value.slice(17, 19)) <= 59);

const sessionSchema = z.object({
  session_id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,99}$/),
  type: z.enum(["PRACTICE_1", "PRACTICE_2", "PRACTICE_3", "SPRINT_QUALIFYING", "SPRINT", "QUALIFYING", "RACE"]),
  start_time_utc: timestamp.nullable(),
  status: z.enum(["CONFIRMED", "TBA", "CANCELLED", "RESCHEDULED", "COMPLETED"]),
}).strict().refine((session) =>
  !(["CONFIRMED", "RESCHEDULED", "COMPLETED"].includes(session.status) && session.start_time_utc === null) &&
  !(session.status === "TBA" && session.start_time_utc !== null),
);

const eventSchema = z.object({
  event_id: z.string().regex(/^\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*$/),
  round: z.number().int().min(1).max(30),
  name: z.string().trim().min(1).max(120),
  country: z.string().trim().min(1).max(80),
  circuit: z.string().max(120).nullable().optional(),
  weekend_type: z.enum(["standard", "sprint", "TBA"]),
  weekend_start_date: date.nullable().optional(),
  weekend_end_date: date.nullable().optional(),
  timezone: z.string().min(1).max(64).refine((value) => {
    try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
  }),
  sessions: z.array(sessionSchema).max(20),
}).strict().refine((event) =>
  (event.weekend_start_date == null) === (event.weekend_end_date == null) &&
  (!event.weekend_start_date || event.weekend_end_date! >= event.weekend_start_date) &&
  event.sessions.every((session) => session.session_id.startsWith(`${event.event_id}-`)) &&
  new Set(event.sessions.map(({ session_id }) => session_id)).size === event.sessions.length,
);

const calendarSchema = z.object({
  season: z.number().int().min(2024).max(2100),
  version: z.number().int().positive().optional(),
  last_updated: timestamp.optional(),
  source: z.string().min(1).max(300),
  verification_status: z.enum(["OFFICIAL", "THIRD_PARTY", "MANUALLY_VERIFIED", "SYNTHETIC"]),
  events: z.array(eventSchema).min(1).max(30),
}).strict().refine((calendar) => {
  const eventIds = calendar.events.map(({ event_id }) => event_id);
  const rounds = calendar.events.map(({ round }) => round);
  const sessionIds = calendar.events.flatMap((event) => event.sessions.map(({ session_id }) => session_id));
  return calendar.events.every((event) => event.event_id.startsWith(`${calendar.season}-`)) &&
    new Set(eventIds).size === eventIds.length && new Set(rounds).size === rounds.length &&
    new Set(sessionIds).size === sessionIds.length;
});

export function validateCalendar(input: unknown, season: number): Calendar | null {
  const result = calendarSchema.safeParse(input);
  if (!result.success || result.data.season !== season) return null;
  return {
    ...result.data,
    version: result.data.version ?? 1,
    last_updated: result.data.last_updated ?? new Date().toISOString(),
    events: result.data.events.map((event) => ({
      ...event,
      circuit: event.circuit ?? null,
      weekend_start_date: event.weekend_start_date ?? null,
      weekend_end_date: event.weekend_end_date ?? null,
    })),
  };
}

export function validSeason(value: string): number | null {
  if (!/^\d{4}$/.test(value)) return null;
  const season = Number(value);
  return season >= 2024 && season <= 2100 ? season : null;
}

export function isAdmin(request: Request): boolean {
  const expected = process.env.ADMIN_API_TOKEN ?? "";
  const supplied = /^Bearer (.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  const suppliedBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  if (!expected || suppliedBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(suppliedBytes, expectedBytes);
}

export function etagMatches(header: string | null, etag: string): boolean {
  return (header ?? "").split(",").some((candidate) => {
    const value = candidate.trim().replace(/^W\//, "");
    return value === "*" || value === etag;
  });
}

export function deviceSnapshot(
  calendar: Calendar,
  now = new Date(),
  activeTestAlarm: TestAlarmDocument | null = null,
) {
  const activeCalendar = withDemoEvent(calendar);
  const upcoming: { ms: number; event: Event; session: Session & { end_time_utc?: string | null } }[] = [];
  for (const event of activeCalendar.events) {
    for (const session of event.sessions) {
      const s = session as Session & { end_time_utc?: string | null };
      const ms = s.start_time_utc ? Date.parse(s.start_time_utc) : NaN;
      const endMs = s.end_time_utc ? Date.parse(s.end_time_utc) : NaN;
      const isFutureOrActiveDemo =
        ms > now.getTime() || (Number.isFinite(endMs) && endMs > now.getTime());
      if (isFutureOrActiveDemo && ["CONFIRMED", "RESCHEDULED"].includes(s.status)) {
        upcoming.push({ ms, event, session: s });
      }
    }
  }

  const testActive = Boolean(
    activeTestAlarm &&
    activeTestAlarm.season === calendar.season &&
    Date.parse(activeTestAlarm.expires_at_utc) > now.getTime(),
  );

  if (testActive && activeTestAlarm) {
    const testMs = Date.parse(activeTestAlarm.start_time_utc);
    const testSession: Session = {
        session_id: activeTestAlarm.session_id,
        type: activeTestAlarm.session_type,
        start_time_utc: activeTestAlarm.start_time_utc,
        status: activeTestAlarm.status,
      };
      const testEvent: Event = {
        event_id: activeTestAlarm.event_id,
        round: 0,
        name: activeTestAlarm.event_name,
        country: activeTestAlarm.country,
        circuit: activeTestAlarm.circuit,
        weekend_type: activeTestAlarm.weekend_type,
        weekend_start_date: activeTestAlarm.start_time_utc.slice(0, 10),
        weekend_end_date: activeTestAlarm.start_time_utc.slice(0, 10),
        timezone: activeTestAlarm.timezone,
        sessions: [testSession],
      };
      upcoming.push({ ms: testMs, event: testEvent, session: testSession });
  }

  upcoming.sort((a, b) => a.ms - b.ms || a.session.session_id.localeCompare(b.session.session_id));
  const upcomingSessions = upcoming.map(({ event, session }) => ({
    session_id: session.session_id,
    event_id: event.event_id,
    round: event.round,
    event_name: event.name,
    country: event.country,
    circuit: event.circuit,
    timezone: event.timezone,
    weekend_type: event.weekend_type,
    type: session.type,
    start_time_utc: session.start_time_utc,
    ...(session.end_time_utc ? { end_time_utc: session.end_time_utc } : {}),
    status: session.status,
  }));
  const preAlertSeconds =
    testActive && activeTestAlarm ? activeTestAlarm.pre_alert_seconds : PRE_ALERT_SECONDS;
  const serverTime = now.toISOString();
  const fingerprint = createHash("sha256").update(`${calendar.version}:${preAlertSeconds.join(",")}:${upcomingSessions.map((session) => `${session.session_id}@${session.start_time_utc}:${session.status}`).join("|")}`).digest("hex").slice(0, 12);
  return {
    etag: `"${calendar.version}-${fingerprint}"`,
    body: {
      schema_version: 1,
      season: calendar.season,
      schedule_version: calendar.version,
      verification_status: calendar.verification_status,
      generated_at_utc: serverTime,
      server_time_utc: serverTime,
      poll_interval_seconds: 3600,
      alarm_config: {
        pre_alert_seconds: preAlertSeconds,
        session_start_seconds: 0,
        eligible_statuses: ["CONFIRMED", "RESCHEDULED"],
        excluded_statuses: ["TBA", "CANCELLED", "COMPLETED"],
      },
      next_session: upcomingSessions[0] ?? null,
      upcoming_sessions: upcomingSessions,
    },
  };
}

export function documentCalendar(document: SeasonDocument): Calendar {
  return { ...document.calendar, version: document.version, last_updated: document.last_updated };
}
