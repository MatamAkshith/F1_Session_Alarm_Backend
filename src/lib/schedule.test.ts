import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { deviceSnapshot, PRE_ALERT_SECONDS, validateCalendar } from "./schedule.ts";

const calendar = {
  season: 2027,
  source: "manual",
  verification_status: "MANUALLY_VERIFIED",
  events: [{
    event_id: "2027-test-grand-prix",
    round: 1,
    name: "Test Grand Prix",
    country: "Testland",
    circuit: null,
    weekend_type: "standard",
    weekend_start_date: null,
    weekend_end_date: null,
    timezone: "UTC",
    sessions: [
      { session_id: "2027-test-grand-prix-race", type: "RACE", start_time_utc: "2030-01-01T12:00:00Z", status: "CONFIRMED" },
      { session_id: "2027-test-grand-prix-practice-1", type: "PRACTICE_1", start_time_utc: null, status: "TBA" },
    ],
  }],
};

test("repository sample calendar passes the API schedule contract", () => {
  const sample = JSON.parse(readFileSync(new URL("../../../data/2027.sample.json", import.meta.url), "utf8"));
  assert.ok(validateCalendar(sample, 2027));
});

test("device snapshot only exposes future confirmed sessions for local alarms", () => {
  const parsed = validateCalendar(calendar, 2027);
  assert.ok(parsed);
  const snapshot = deviceSnapshot(parsed, new Date("2029-12-31T00:00:00Z"));
  assert.equal(snapshot.body.next_session?.session_id, "2027-test-grand-prix-race");
  assert.deepEqual(snapshot.body.alarm_config.pre_alert_seconds, PRE_ALERT_SECONDS);
  assert.equal(PRE_ALERT_SECONDS.length, 25);
  assert.equal(PRE_ALERT_SECONDS[23], 3600);
  assert.equal(PRE_ALERT_SECONDS[24], 600);
  assert.equal(deviceSnapshot(parsed, new Date("2030-01-02T00:00:00Z")).body.next_session, null);
  assert.equal(validateCalendar({ ...calendar, events: [] }, 2027), null);
});
