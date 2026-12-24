import test from "node:test";
import assert from "node:assert/strict";
import {
  locationState,
  available,
  schemas,
  remaining,
  sortTickets,
  match,
  duration,
  ApiError,
} from "../src/lib/domain";
import { seed, change, insightsFor } from "../src/lib/sample";
import { Live } from "../src/lib/api";
test("open jobs exclude completed durations, medians use accepted proof, not approval", () => {
  const s = seed(),
    i = insightsFor(s.reports);
  assert.equal(i.verified, 5);
  assert.equal(i.open, 7);
  assert.equal(i.medianMinutes, 54);
  assert.equal(duration(s.reports[2]), null);
  assert.equal(insightsFor([]).medianMinutes, null);
  change(s, {
    id: s.reports[2].id,
    action: "verify",
    data: { approved: true, reason: "New handle visible" },
  });
  assert.equal(insightsFor(s.reports).verified, 6);
  assert.equal(duration(s.reports[2]), 41);
});
test("proof review stays busy and duplicate dispatch is rejected", () => {
  const s = seed(),
    [m] = available(s.reports, s.members);
  assert.equal(m.name, "Hassan Raza");
  const data = { tech: m.id, minutes: 30 };
  change(s, { action: "assign", id: s.reports[1].id, data });
  assert.deepEqual(available(s.reports, s.members), []);
  assert.throws(
    () => change(s, { action: "assign", id: s.reports[6].id, data }),
    ApiError,
  );
  const t = s.reports[2],
    previous = t.tech;
  change(s, {
    action: "verify",
    id: t.id,
    data: { approved: false, reason: "Please show the handle" },
  });
  assert.equal(t.tech, previous);
  assert.equal(t.status, "on_site");
  assert.equal(t.round, 2);
});
test("uncertainty stays in review and a retake precedes rejection", () => {
  const s = seed(),
    t = s.reports[0];
  const decide = (decision: "invalid" | "uncertain") =>
    change(s, {
      action: "triage",
      id: t.id,
      data: {
        decision,
        fault: "unknown",
        priority: 1,
        minutes: 60,
        reason: "Need another angle",
      },
    });
  decide("uncertain");
  assert.equal(t.status, "review");
  decide("invalid");
  assert.equal(t.status, "retake");
  Object.assign(t, { retakes: 1, status: "review" });
  decide("invalid");
  assert.equal(t.status, "rejected");
});
test("GPS OFF, missing fixes, stale data, valid zero coordinates and server timers", () => {
  const now = Date.now(),
    s = seed(now),
    t = s.reports[5];
  assert.equal(locationState(t, now), "GPS OFF");
  t.gpsOff = false;
  t.gpsLat = 0;
  t.gpsLng = 0;
  assert.equal(locationState(t, now), "Live");
  assert.equal(locationState(t, now + 360000), "Stale");
  t.lastGps = null;
  assert.equal(locationState(t, now), "Stale");
  assert.equal(remaining(t, now), null);
  assert.equal(remaining(s.reports[4], now), -36);
});
test("priority sorting and search", () => {
  const s = seed();
  assert.equal([...s.reports].sort(sortTickets)[0].id, "PA-1044");
  assert.ok(match(s.reports[4], "overdue", "sara", [], s.members));
  assert.ok(match(s.reports[0], "review", "WP-001", [], s.members));
});
test("payload constraints strip extra fields and prevent worker activation on disabled staff", () => {
  const m = seed().members[0];
  assert.ok(!("lastJob" in schemas.member.parse({ ...m, lastJob: "private" })));
  assert.throws(() => schemas.member.parse({ ...m, role: "admin" }));
  assert.throws(() => schemas.member.parse({ ...m, active: false }));
  assert.throws(() => schemas.assign.parse({ tech: m.id, minutes: 2 }));
  assert.throws(() => schemas.reply.parse({ text: "a".repeat(351) }));
});
test("401 refresh is attempted only once, 403 denies and service failure does not produce sample data", async () => {
  const original = global.fetch;
  Object.defineProperty(globalThis, "window", {
    value: { location: { hostname: "localhost" } },
    configurable: true,
  });
  let refresh = 0,
    expired = 0,
    calls = 0;
  const client = new Live(
    () => "test-only",
    async () => {
      refresh++;
      return true;
    },
    (code) => {
      expired = code;
    },
  );
  try {
    global.fetch = async () => {
      calls++;
      return new Response(null, { status: 401 });
    };
    await assert.rejects(client.reports(), ApiError);
    assert.equal(calls, 2);
    assert.equal(refresh, 1);
    assert.equal(expired, 401);
    global.fetch = async () => new Response(null, { status: 403 });
    await assert.rejects(client.me(), ApiError);
    assert.equal(expired, 403);
    global.fetch = async () => {
      throw Error("Offline");
    };
    await assert.rejects(client.reports(), /Offline/);
  } finally {
    global.fetch = original;
    Reflect.deleteProperty(globalThis, "window");
  }
});
