import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildTestAlarmRecord,
  DEMO_END_UTC,
  DEMO_EVENT_ID,
  DEMO_SESSION_ID,
  DEMO_START_UTC,
  deviceSnapshot,
  getScheduledTestAlarm,
  PRE_ALERT_SECONDS,
  SCHEDULED_TEST_ACTIVE_FROM_UTC,
  SCHEDULED_TEST_EXPIRES_AT_UTC,
  SCHEDULED_TEST_START_UTC,
  TEST_PRE_ALERT_SECONDS,
  validateCalendar,
  withDemoEvent,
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

test("temporary 2026-12-18 21:30 IST demo session replaces old session and expires after start", () => {
  const parsed = validateCalendar(calendar, 2027);
  assert.ok(parsed);

  const enriched = withDemoEvent(parsed);
  assert.equal(enriched.events.length, 2);
  const demo = enriched.events.find((e) => e.event_id === DEMO_EVENT_ID);
  assert.ok(demo);
  assert.equal(demo.name, "Demo Grand Prix");
  assert.equal(demo.round, 99);
  assert.equal(demo.timezone, "Asia/Kolkata");
  assert.equal(demo.sessions.length, 1);
  assert.equal(demo.sessions[0].session_id, "DEMO-F1-20261218-2130");
  assert.equal(demo.sessions[0].type, "PRACTICE_1");
  assert.equal(demo.sessions[0].status, "CONFIRMED");
  assert.equal(demo.sessions[0].start_time_utc, "2026-12-18T16:00:00Z");
  assert.equal((demo.sessions[0] as { end_time_utc?: string }).end_time_utc, "2026-12-18T16:15:00Z");
  assert.equal(
    enriched.events.some((e) => e.sessions.some((s) => s.session_id === "DEMO-F1-20261218-2100")),
    false,
  );

  // Before 21:30 IST (16:00:00Z): demo session is selected as next_session
  const beforeStart = new Date("2026-12-18T15:45:00Z");
  const snap = deviceSnapshot(parsed, beforeStart);
  assert.equal(snap.body.next_session?.session_id, DEMO_SESSION_ID);
  assert.equal(snap.body.next_session?.event_id, DEMO_EVENT_ID);
  assert.equal(snap.body.next_session?.round, 99);
  assert.equal(snap.body.next_session?.start_time_utc, DEMO_START_UTC);
  assert.equal(snap.body.upcoming_sessions.length, 2);
  assert.equal(snap.body.upcoming_sessions[1].session_id, "2027-test-grand-prix-race");

  // After 21:30 IST (16:00:00Z): demo session is no longer selected as upcoming
  const afterStart = new Date("2026-12-18T16:00:01Z");
  const snapAfter = deviceSnapshot(parsed, afterStart);
  assert.equal(snapAfter.body.next_session?.session_id, "2027-test-grand-prix-race");
  assert.equal(snapAfter.body.upcoming_sessions.length, 1);
  assert.notEqual(snapAfter.etag, snap.etag);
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

test("one-time scheduled 3:50 AM IST test alarm activates, updates ETag, and expires automatically", () => {
  const parsed = validateCalendar(calendar, 2027);
  assert.ok(parsed);

  // 1. Before scheduled activation window (includes active 2026-12-18 demo session)
  const before = new Date("2026-12-13T21:49:59Z");
  assert.equal(getScheduledTestAlarm(2027, before), null);
  const snapBefore = deviceSnapshot(parsed, before, getScheduledTestAlarm(2027, before));
  assert.equal(snapBefore.body.upcoming_sessions.length, 2);
  assert.equal(snapBefore.body.next_session?.session_id, DEMO_SESSION_ID);
  assert.deepEqual(snapBefore.body.alarm_config.pre_alert_seconds, PRE_ALERT_SECONDS);

  // 2. Active window: T-10m (22:10:00Z), T-5m (22:15:00Z), T=0 (22:20:00Z), and immediately after T=0 (22:21:00Z)
  for (const iso of [
    "2026-12-13T22:10:00Z",
    "2026-12-13T22:15:00Z",
    "2026-12-13T22:20:00Z",
    "2026-12-13T22:21:00Z",
  ]) {
    const t = new Date(iso);
    const scheduled = getScheduledTestAlarm(2027, t);
    assert.ok(scheduled, iso);
    assert.equal(scheduled.created_at_utc, SCHEDULED_TEST_ACTIVE_FROM_UTC);
    assert.equal(scheduled.start_time_utc, SCHEDULED_TEST_START_UTC);
    assert.equal(scheduled.expires_at_utc, SCHEDULED_TEST_EXPIRES_AT_UTC);
    assert.equal(scheduled.session_id, "2027-test-grand-prix-20261213t222000z-race");

    const snap = deviceSnapshot(parsed, t, scheduled);
    assert.notEqual(snap.etag, snapBefore.etag);
    assert.equal(snap.body.upcoming_sessions.length, 3);
    assert.equal(snap.body.next_session?.session_id, "2027-test-grand-prix-20261213t222000z-race");
    assert.equal(snap.body.next_session?.event_name, "TEST GRAND PRIX");
    assert.equal(snap.body.next_session?.start_time_utc, "2026-12-13T22:20:00Z");
    assert.equal(snap.body.alarm_config.pre_alert_seconds.length, 25);
    assert.ok(snap.body.alarm_config.pre_alert_seconds.includes(1200));
    assert.ok(snap.body.alarm_config.pre_alert_seconds.includes(600));
    assert.ok(snap.body.alarm_config.pre_alert_seconds.includes(300));
  }

  // Other seasons do not receive the 2027 test alarm
  assert.equal(getScheduledTestAlarm(2028, new Date("2026-12-13T22:10:00Z")), null);

  // 3. After expiry (22:35:00Z), test session disappears and ETag + alarm_config revert
  const afterExpiry = new Date("2026-12-13T22:35:00Z");
  assert.equal(getScheduledTestAlarm(2027, afterExpiry), null);
  const snapAfterExpiry = deviceSnapshot(parsed, afterExpiry, getScheduledTestAlarm(2027, afterExpiry));
  assert.equal(snapAfterExpiry.body.upcoming_sessions.length, 2);
  assert.equal(snapAfterExpiry.body.next_session?.session_id, DEMO_SESSION_ID);
  assert.deepEqual(snapAfterExpiry.body.alarm_config.pre_alert_seconds, PRE_ALERT_SECONDS);
  assert.equal(snapAfterExpiry.etag, snapBefore.etag);

  // 4. Official calendar remains unmodified
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.events[0].event_id, "2027-test-grand-prix");
});
