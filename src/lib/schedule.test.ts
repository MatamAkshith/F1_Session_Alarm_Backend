import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildTestAlarmRecord,
  deviceSnapshot,
  PRE_ALERT_SECONDS,
  TEST_PRE_ALERT_SECONDS,
  validateCalendar,
} from "./schedule.ts";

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
  const sample = JSON.parse(readFileSync(new URL("../../data/2027.sample.json", import.meta.url), "utf8"));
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

test("temporary 30-minute test alarm integrates into device snapshot and preserves official calendar", () => {
  const parsed = validateCalendar(calendar, 2027);
  assert.ok(parsed);

  const now = new Date("2029-12-31T00:00:00Z");
  const baseSnapshot = deviceSnapshot(parsed, now);
  assert.equal(baseSnapshot.body.upcoming_sessions.length, 1);
  assert.deepEqual(baseSnapshot.body.alarm_config.pre_alert_seconds, PRE_ALERT_SECONDS);

  const testAlarm = buildTestAlarmRecord(2027, now);
  assert.equal(testAlarm.event_name, "TEST GRAND PRIX");
  assert.equal(testAlarm.session_type, "RACE");
  assert.equal(testAlarm.status, "CONFIRMED");
  assert.equal(testAlarm.start_time_utc, "2029-12-31T00:30:00.000Z");
  assert.equal(testAlarm.expires_at_utc, "2029-12-31T00:45:00.000Z");
  assert.equal(TEST_PRE_ALERT_SECONDS.length, 25);
  assert.ok(TEST_PRE_ALERT_SECONDS.includes(1200));
  assert.ok(TEST_PRE_ALERT_SECONDS.includes(600));
  assert.ok(TEST_PRE_ALERT_SECONDS.includes(300));
  for (let i = 1; i < TEST_PRE_ALERT_SECONDS.length; ++i) {
    assert.ok(TEST_PRE_ALERT_SECONDS[i] < TEST_PRE_ALERT_SECONDS[i - 1]);
  }

  const activeSnapshot = deviceSnapshot(parsed, now, testAlarm);
  assert.notEqual(activeSnapshot.etag, baseSnapshot.etag);
  assert.equal(activeSnapshot.body.next_session?.session_id, testAlarm.session_id);
  assert.equal(activeSnapshot.body.next_session?.event_name, "TEST GRAND PRIX");
  assert.equal(activeSnapshot.body.upcoming_sessions.length, 2);
  assert.equal(activeSnapshot.body.upcoming_sessions[0].session_id, testAlarm.session_id);
  assert.equal(activeSnapshot.body.upcoming_sessions[1].session_id, "2027-test-grand-prix-race");

  // Subsequent activation at a later second produces a distinct session_id
  const laterTestAlarm = buildTestAlarmRecord(2027, new Date(now.getTime() + 1000));
  assert.notEqual(laterTestAlarm.session_id, testAlarm.session_id);
  assert.ok(activeSnapshot.body.alarm_config.pre_alert_seconds.includes(1200));
  assert.ok(activeSnapshot.body.alarm_config.pre_alert_seconds.includes(600));
  assert.ok(activeSnapshot.body.alarm_config.pre_alert_seconds.includes(300));

  // Expired test alarm is excluded and snapshot/ETag revert to normal production state
  const afterExpiry = new Date("2029-12-31T00:46:00Z");
  const expiredSnapshot = deviceSnapshot(parsed, afterExpiry, testAlarm);
  const normalAtExpiry = deviceSnapshot(parsed, afterExpiry, null);
  assert.equal(expiredSnapshot.etag, normalAtExpiry.etag);
  assert.equal(expiredSnapshot.body.upcoming_sessions.length, 1);
  assert.equal(expiredSnapshot.body.next_session?.event_name, "Test Grand Prix");
  assert.deepEqual(expiredSnapshot.body.alarm_config.pre_alert_seconds, PRE_ALERT_SECONDS);

  // Official calendar object remains unmodified
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.events[0].event_id, "2027-test-grand-prix");
});
