import { z } from "zod";
export const statuses = {
  review: "Needs review",
  retake: "Waiting for photos",
  rejected: "Declined after retake",
  ready: "Awaiting technician",
  assigned: "Travelling",
  on_site: "Repair in progress",
  proof_review: "Verify repair",
  verified: "Repair verified",
};
export const faults = {
  leak: "Water leak",
  no_flow: "No flow",
  broken_fixture: "Broken fixture",
  drainage: "Drainage",
  low_flow: "Low flow",
  other: "Other",
  unknown: "Unknown",
};
export type Status = keyof typeof statuses;
export type Fault = keyof typeof faults;
export type Point = { id: string; name: string; lat: number; lng: number };
export type Role = "admin" | "tech" | "citizen";
export type User = { id: string; role: Role };
export type Member = User & {
  name: string;
  phone: string | null;
  active: boolean;
  worker: boolean;
  lastJob?: string | null;
};
export type Alert = {
  id: string;
  ticketId: string;
  recipient: string;
  kind: string;
  text: string;
  created: string;
  reply: string | null;
};
export type Evidence = {
  id: string;
  kind: "before" | "after";
  round: number;
  created: string;
};
export type Entry = {
  actor: string;
  action: string;
  created: string;
  detail: unknown;
};
export type Ticket = {
  id: string;
  owner: string;
  point: string | null;
  lat: number;
  lng: number;
  accuracy: number | null;
  captured: string;
  created: string;
  status: Status;
  fault: Fault;
  priority: number;
  minutes: number;
  tech: string | null;
  assigned: string | null;
  arrived: string | null;
  deadline: string | null;
  repaired: string | null;
  verified: string | null;
  lastGps: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsOff: boolean;
  gpsWarnings: number;
  misses: number;
  retakes: number;
  round: number;
  version: number;
};
export type Detail = Ticket & { history: Entry[]; evidence: Evidence[] };
export type Insights = {
  total: number;
  open: number;
  verified: number;
  reopened: number;
  failedTasks: number;
  medianMinutes: number | null;
  averageMinutes: number | null;
  byStatus: Record<string, number>;
  byFault: { fault: Fault; count: number; medianMinutes: number | null }[];
};
export const minutes = z.number().int().min(5).max(1440),
  reason = z.string().trim().min(1, "Enter a reason or reply.").max(350);
export const schemas = {
  triage: z.object({
    decision: z.enum(["accept", "invalid", "uncertain"]),
    fault: z.enum(Object.keys(faults) as [Fault, ...Fault[]]),
    priority: z.number().int().min(1).max(3),
    minutes,
    reason,
  }),
  assign: z.object({ tech: z.uuid(), minutes }),
  verify: z.object({ approved: z.boolean(), reason }),
  reply: z.object({ text: reason }),
  member: z
    .object({
      id: z.uuid(),
      role: z.literal("tech"),
      name: z.string().trim().min(1),
      phone: z
        .string()
        .regex(/^\+?\d{7,15}$/)
        .nullable(),
      active: z.boolean(),
      worker: z.boolean(),
    })
    .refine(
      (m) => m.active || !m.worker,
      "Disabled technicians cannot run workers.",
    ),
};
export type Command = {
  [K in keyof typeof schemas]: {
    action: K;
    id: string;
    data: z.infer<(typeof schemas)[K]>;
  };
}[keyof typeof schemas];
export type EventKind = "arrive" | "proof" | "reopen" | "retake";
export interface Repository {
  reports(): Promise<Ticket[]>;
  points(): Promise<Point[]>;
  members(): Promise<Member[]>;
  alerts(): Promise<Alert[]>;
  insights(): Promise<Insights>;
  detail(id: string): Promise<Detail>;
  contact(id: string): Promise<Pick<Member, "id" | "name" | "phone">>;
  qr(id: string): Promise<Blob>;
  media(id: string): Promise<Blob>;
  save(c: Command): Promise<void>;
  subscribe(refresh: () => void): () => void;
  simulate?(id: string, event: EventKind): Promise<void>;
  reset?(): void;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const active = (t: Ticket) =>
  ["assigned", "on_site", "proof_review"].includes(t.status);
export const open = (t: Ticket) => !["rejected", "verified"].includes(t.status);
export const busy = (list: Ticket[], id: string) =>
  list.find((t) => active(t) && t.tech === id);
export const available = (list: Ticket[], members: Member[]) =>
  members.filter((m) => m.role === "tech" && m.active && !busy(list, m.id));
export function locationState(t: Ticket, now = Date.now()) {
  if (!active(t) || !t.tech) return "Inactive";
  if (t.gpsOff) return "GPS OFF";
  if (
    !t.lastGps ||
    !Number.isFinite(t.gpsLat) ||
    !Number.isFinite(t.gpsLng) ||
    !(Date.parse(t.lastGps) >= now - 300000)
  )
    return "Stale";
  return "Live";
}
export const remaining = (t: Ticket, now = Date.now()) =>
  t.status === "on_site" && t.deadline
    ? Math.ceil((Date.parse(t.deadline) - now) / 60000)
    : null;
export function clock(t: Ticket, now = Date.now()) {
  const n = remaining(t, now);
  return n === null
    ? statuses[t.status]
    : n <= 0
      ? Math.abs(n) + " min overdue"
      : n + " min left";
}
export const sortTickets = (a: Ticket, b: Ticket) =>
  b.priority - a.priority || Date.parse(a.created) - Date.parse(b.created);
export const short = (id: string) => id.slice(0, 8).toUpperCase();
export const place = (t: Ticket, points: Point[]) =>
  points.find((p) => p.id === t.point)?.name || t.point || "Street report";
export const filters = {
  all: "All reports",
  open: "Open",
  review: "Needs review",
  ready: "Unassigned",
  urgent: "Urgent",
  overdue: "Overdue",
  proof_review: "Proof review",
  verified: "Verified",
  assigned: "Travelling",
  on_site: "On site",
  retake: "Retake",
  rejected: "Declined",
};
export function match(
  t: Ticket,
  f: string,
  q: string,
  points: Point[],
  members: Member[],
  tech = "",
  now = Date.now(),
) {
  return (
    (!tech || t.tech === tech) &&
    (f === "open"
      ? open(t)
      : f === "urgent"
        ? open(t) && t.priority === 3
        : f === "overdue"
          ? (remaining(t, now) ?? 1) <= 0
          : f === "all" || !f || t.status === f) &&
    [
      t.id,
      place(t, points),
      t.point,
      faults[t.fault],
      t.fault,
      members.find((m) => m.id === t.tech)?.name,
    ]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase())
  );
}
export function duration(t: Ticket) {
  return t.status === "verified" && t.repaired
    ? Math.max(0, (Date.parse(t.repaired) - Date.parse(t.created)) / 60000)
    : null;
}
export const mins = (n: number | null) =>
  n == null ? "No completed repairs" : Math.round(n * 10) / 10 + " min";
export const words = (s: string) =>
  s.replace(/[._-]/g, " ").replace(/^./, (c) => c.toUpperCase());
export function describe(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(describe).join(", ");
  if (typeof value === "object")
    return Object.entries(value)
      .map(([k, v]) => words(k) + " — " + describe(v))
      .join(" · ");
  return String(value);
}
export const readable = (e: Entry) => words(e.action) + " · " + e.actor;
export const priorities = ["", "Low", "Normal", "Urgent"];
export function relative(date: string, now: number) {
  const m = Math.max(0, Math.floor((now - Date.parse(date)) / 60000));
  return m < 1
    ? "Just now"
    : m < 60
      ? m + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : Math.floor(m / 1440) + "d ago";
}
