import {
  ApiError,
  available,
  open,
  duration,
  schemas,
  type Alert,
  type Command,
  type Detail,
  type EventKind,
  type Fault,
  type Member,
  type Point,
  type Repository,
  type Status,
} from "./domain";
export const sampleId = "00000000-0000-4000-8000-000000000000";
const key = "paani.sample.v2";
const points: Point[] = [
  { id: "WP-001", name: "Gulshan Block 7", lat: 24.922, lng: 67.092 },
  { id: "WP-002", name: "Nazimabad No. 2", lat: 24.914, lng: 67.031 },
  { id: "WP-003", name: "Saddar Market", lat: 24.859, lng: 67.025 },
  { id: "WP-004", name: "Bahadurabad", lat: 24.883, lng: 67.065 },
  { id: "WP-005", name: "Clifton Block 5", lat: 24.819, lng: 67.031 },
  { id: "WP-006", name: "Garden East", lat: 24.883, lng: 67.029 },
  { id: "WP-007", name: "PECHS Block 2", lat: 24.868, lng: 67.056 },
];
export function seed(now = Date.now()) {
  const ago = (m: number) => new Date(now - m * 60000).toISOString();
  const members: Member[] = [
    "Imran Ali",
    "Sara Khan",
    "Danish Ahmed",
    "Hassan Raza",
    "Hina Shah",
  ].map((name, i) => ({
    id: sampleId.slice(0, -1) + (i + 1),
    role: "tech",
    name,
    phone: null,
    active: i !== 4,
    worker: i === 0 || i === 2,
  }));
  members.push({
    id: sampleId.slice(0, -1) + "6",
    name: "Fahad Khan",
    role: "citizen",
    phone: null,
    active: true,
    worker: false,
  });
  function ticket(
    n: number,
    p: number,
    fault: Fault,
    status: Status,
    priority: number,
    age: number,
    tech?: number,
    time?: number,
  ): Detail {
    const point = points[p - 1],
      id = "PA-" + n,
      done = status === "verified",
      proof = done || status === "proof_review",
      site = proof || status === "on_site",
      assigned = tech !== undefined ? ago(age - 5) : null,
      arrived = site ? ago(age - 15) : null,
      repaired = proof ? ago(age - (time || 41)) : null,
      verified = done ? ago(age - (time || 41) - 3) : null,
      lat = point?.lat ?? 24.898,
      lng = point?.lng ?? 67.049;
    const t: Detail = {
      id,
      owner: "Resident",
      point: point?.id || null,
      lat,
      lng,
      accuracy: 12,
      captured: ago(age + 14),
      created: ago(age),
      status,
      fault,
      priority,
      minutes: 45,
      tech: tech === undefined ? null : members[tech].id,
      assigned,
      arrived,
      deadline: site ? ago(age - 60) : null,
      repaired,
      verified,
      lastGps:
        tech === undefined ? null : ago(done ? age - 21 : tech === 2 ? 1 : 18),
      gpsLat: assigned ? lat + 0.003 : null,
      gpsLng: assigned ? lng - 0.005 : null,
      gpsOff: tech === 2 && !done,
      gpsWarnings: tech === 2 && !done ? 3 : 0,
      misses: status === "on_site" ? 3 : 0,
      retakes: 0,
      round: 1,
      version: 1,
      history: [],
      evidence: [],
    };
    const add = (
      created: string | null,
      action: string,
      actor: string,
      detail = "",
    ) => {
      if (created) t.history.push({ created, action, actor, detail });
    };
    add(
      t.created,
      "report_received",
      "Resident",
      "Captured offline 14 minutes earlier.",
    );
    add(assigned, "assigned", "Administrator", members[tech ?? 0].name);
    add(arrived, "arrived", "Technician");
    add(repaired, "proof_submitted", "Technician");
    add(
      verified,
      "verified",
      "Administrator",
      "Replacement visible in repair photo.",
    );
    if (fault === "leak" || fault === "broken_fixture") {
      t.evidence.push({
        id: id + "-before",
        kind: "before",
        round: 1,
        created: t.captured,
      });
      if (repaired)
        t.evidence.push({
          id: id + "-after",
          kind: "after",
          round: 1,
          created: repaired,
        });
    }
    return t;
  }
  const reports = [
    ticket(1048, 1, "leak", "review", 3, 18),
    ticket(1047, 2, "no_flow", "ready", 3, 34),
    ticket(1046, 3, "broken_fixture", "proof_review", 2, 62, 0),
    ticket(1045, 0, "drainage", "review", 2, 75),
    ticket(1044, 4, "leak", "on_site", 3, 96, 1),
    ticket(1043, 5, "low_flow", "assigned", 2, 23, 2),
    ticket(1042, 6, "broken_fixture", "ready", 1, 115),
    ticket(1041, 7, "leak", "verified", 2, 180, 1, 54),
    ticket(1040, 2, "leak", "verified", 2, 350, 0, 78),
    ticket(1039, 5, "broken_fixture", "verified", 1, 702, 1, 43),
    ticket(1038, 4, "broken_fixture", "verified", 1, 1000, 3, 67),
    ticket(1037, 1, "leak", "verified", 2, 1550, 3, 50),
  ];
  const alerts: Alert[] = [];
  function notify(
    n: number,
    kind: string,
    text: string,
    m: number,
    reply: string | null = null,
  ) {
    const t = reports[n],
      created = ago(m);
    alerts.push({
      id: String(alerts.length + 1),
      created,
      kind,
      recipient: sampleId,
      ticketId: t.id,
      text,
      reply,
    });
    t.history.push({ actor: "System", action: kind, created, detail: text });
    if (reply)
      t.history.push({
        actor: "Technician",
        action: "reply",
        created,
        detail: reply,
      });
  }
  notify(
    4,
    "deadline_escalation",
    "Third repair deadline missed. Contact Sara for an update.",
    2,
  );
  notify(
    5,
    "location_escalation",
    "GPS reported off after three reminders and the grace period.",
    3,
  );
  for (let i = 3; i > 0; i--)
    notify(
      5,
      "location_reminder",
      "Restore location sharing. Reminder " + i + " of 3.",
      17 - i * 3,
    );
  notify(
    4,
    "deadline",
    "Second deadline missed.",
    12,
    "Still waiting for the replacement valve. I need 10 more minutes.",
  );
  notify(
    4,
    "deadline",
    "First deadline missed.",
    36,
    "Requesting 24 more minutes for parts.",
  );
  notify(2, "proof_review", "Repair photos are ready to review.", 21);
  notify(7, "completion", "Repair verified.", 123);
  return { members, reports, alerts };
}
type State = ReturnType<typeof seed>;
export function insightsFor(list: Detail[]) {
  const byStatus: Record<string, number> = {};
  for (const t of list) byStatus[t.status] = (byStatus[t.status] || 0) + 1;
  const times = (a: Detail[]) =>
    a
      .map(duration)
      .filter((n) => n !== null)
      .sort((a, b) => a - b);
  function median(a: number[]) {
    return a.length
      ? (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2
      : null;
  }
  const d = times(list);
  return {
    total: list.length,
    open: list.filter(open).length,
    verified: byStatus.verified || 0,
    reopened: list
      .flatMap((t) => t.history)
      .filter((h) => h.action === "reopened").length,
    failedTasks: 0,
    medianMinutes: median(d),
    averageMinutes: d.length ? d.reduce((a, b) => a + b) / d.length : null,
    byStatus,
    byFault: [...new Set(list.map((t) => t.fault))]
      .map((fault) => {
        const a = list.filter((t) => t.fault === fault);
        return { fault, count: a.length, medianMinutes: median(times(a)) };
      })
      .sort((a, b) => b.count - a.count),
  };
}
function find(list: Detail[], id: string) {
  const t = list.find((t) => t.id === id);
  if (!t) throw new ApiError(404, "Sample repair not found.");
  return t;
}
const conflict = () => {
  throw new ApiError(
    409,
    "The repair or technician changed. Review the refreshed information.",
  );
};
export function change(
  s: State,
  c: Command,
  created = new Date().toISOString(),
) {
  schemas[c.action].parse(c.data);
  if (c.action === "member") {
    const old = s.members.find((m) => m.id === c.data.id);
    if (!old || old.role === "admin")
      throw Error("Choose a registered non-admin account.");
    Object.assign(old, schemas.member.parse(c.data));
    return;
  }
  if (c.action === "reply") {
    const a = s.alerts.find((a) => a.id === c.id);
    if (!a || a.reply || a.recipient !== sampleId) return conflict();
    a.reply = c.data.text;
    find(s.reports, a.ticketId).history.push({
      action: "reply",
      actor: "Administrator",
      created,
      detail: a.reply,
    });
    return;
  }
  const t = find(s.reports, c.id);
  let detail = "",
    action: string = c.action;
  if (c.action === "triage") {
    if (t.status !== "review") return conflict();
    const { decision, fault, priority, minutes, reason } = c.data;
    Object.assign(t, { fault, priority, minutes });
    action = decision;
    detail = reason;
    t.status =
      decision === "accept"
        ? "ready"
        : decision === "uncertain"
          ? "review"
          : t.retakes
            ? "rejected"
            : "retake";
  } else if (c.action === "assign") {
    const m = available(s.reports, s.members).find((m) => m.id === c.data.tech);
    if (!m || t.status !== "ready") return conflict();
    Object.assign(t, { ...c.data, status: "assigned", assigned: created });
    detail = m.name;
  } else {
    if (t.status !== "proof_review") return conflict();
    t.status = c.data.approved ? "verified" : "on_site";
    t.verified = c.data.approved ? created : null;
    if (!c.data.approved) {
      t.round++;
      t.repaired = null;
      t.deadline = null;
    }
    action = c.data.approved ? "verified" : "more_proof_requested";
    detail = c.data.reason;
  }
  t.history.push({ actor: "Administrator", action, created, detail });
  t.version++;
}
function read(): State {
  const raw = localStorage.getItem(key);
  if (raw) return JSON.parse(raw);
  const data = seed();
  localStorage.setItem(key, JSON.stringify(data));
  return data;
}
async function write(fn: (s: State) => void) {
  const run = () => {
    const s = read();
    fn(s);
    localStorage.setItem(key, JSON.stringify(s));
  };
  if (navigator.locks) await navigator.locks.request(key, run);
  else run();
}
export const sample: Repository = {
  reports: async () => read().reports,
  points: async () => points,
  members: async () => read().members,
  alerts: async () => read().alerts,
  insights: async () => insightsFor(read().reports),
  detail: async (id) => find(read().reports, id),
  contact: async (id) => {
    const { reports, members } = read();
    const { tech } = find(reports, id);
    const member = members.find((m) => m.id === tech);
    if (!member) throw new ApiError(404, "No technician assigned.");
    return member;
  },
  qr: async (id) => {
    const QR = await import("qrcode");
    const canvas = await QR.toCanvas("paani://point/" + id, { width: 420 });
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error("QR unavailable")))),
    );
  },
  media: async (id) => {
    const t = read().reports.find((t) => t.evidence.some((e) => e.id === id));
    const r = await fetch(
      "/" +
        (t?.fault === "broken_fixture" ? "fixture" : "tap") +
        "-" +
        (id.includes("after") ? "after" : "before") +
        ".webp",
    );
    if (!r.ok) throw Error("Image unavailable");
    return r.blob();
  },
  save: (c) => write((s) => change(s, c)),
  subscribe: (fn) => {
    const on = (e: StorageEvent) => {
      if (e.key === key) fn();
    };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  },
  reset: () => localStorage.setItem(key, JSON.stringify(seed())),
  simulate: (id, event: EventKind) =>
    write((s) => {
      const t = find(s.reports, id),
        created = new Date().toISOString();
      if (event === "arrive" && t.status === "assigned") {
        Object.assign(t, {
          arrived: created,
          status: "on_site",
          gpsLat: t.lat,
          gpsLng: t.lng,
          lastGps: created,
          gpsOff: false,
        });
      } else if (event === "proof" && t.status === "on_site") {
        t.repaired = created;
        t.status = "proof_review";
        t.evidence.push({
          kind: "after",
          round: t.round,
          created,
          id: id + "-after-" + t.round,
        });
        s.alerts.unshift({
          id: crypto.randomUUID(),
          ticketId: id,
          recipient: sampleId,
          kind: "proof_review",
          text: "New photos submitted.",
          created,
          reply: null,
        });
      } else if (event === "reopen" && t.status === "verified") {
        t.round++;
        Object.assign(t, {
          status: "review",
          tech: null,
          assigned: null,
          arrived: null,
          deadline: null,
          repaired: null,
          verified: null,
          lastGps: null,
          gpsLat: null,
          gpsLng: null,
          gpsOff: false,
          misses: 0,
          gpsWarnings: 0,
        });
      } else if (event === "retake" && t.status === "retake") {
        t.status = "review";
        t.retakes++;
        t.round++;
        t.evidence.push({
          id: id + "-before-" + t.round,
          round: t.round,
          created,
          kind: "before",
        });
      } else return conflict();
      t.version++;
      t.history.push({
        created,
        actor:
          event === "reopen" || event === "retake" ? "Resident" : "Technician",
        action: {
          reopen: "reopened",
          arrive: "arrived",
          retake: "photos_retaken",
          proof: "proof_submitted",
        }[event],
        detail: "Sample event",
      });
    }),
};
