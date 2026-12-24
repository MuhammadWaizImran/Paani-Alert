import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  ClipboardList,
  UserRoundPlus,
  Images,
  CircleCheck,
  Maximize2,
  MapPin,
  SlidersHorizontal,
} from "lucide-react";
import { useData, Time } from "./data";
import { Button, Empty } from "./ui";
import {
  filters,
  match,
  place,
  short,
  priorities,
  statuses,
  faults,
  clock,
  open,
  remaining,
  type Ticket,
} from "@/lib/domain";
import { FaultTable } from "./management";
const Geo = dynamic(() => import("./geo"), {
  ssr: false,
  loading: () => <Empty>Opening map…</Empty>,
});
export function Priority({ t }: { t: Ticket }) {
  return (
    <span className={"badge " + ["", "neutral", "amber", "red"][t.priority]}>
      {priorities[t.priority]}
    </span>
  );
}
export function Status({ t }: { t: Ticket }) {
  const { now } = useData();
  return (
    <span
      className={
        "badge " +
        ((remaining(t, now) ?? 1) <= 0
          ? "red"
          : t.status === "verified"
            ? "green"
            : t.status === "ready" || t.status === "review"
              ? "amber"
              : "blue")
      }
    >
      {clock(t, now)}
    </span>
  );
}
function Metrics() {
  const { list, insights } = useData();
  const stats = [
    ["Open reports", "open", ClipboardList, "blue"],
    ["Unassigned", "ready", UserRoundPlus, "amber"],
    ["Proof review", "proof_review", Images, "purple"],
    ["Verified repairs", "verified", CircleCheck, "green"],
  ] as const;
  return (
    <div className="metrics">
      {stats.map(([name, f, Icon, c]) => (
        <Link href={"/repairs?filter=" + f} key={f} className="panel row">
          <span className={"metricIcon " + c}>
            <Icon size={23} />
          </span>
          <div>
            <span>{name}</span>
            <div className="row">
              <strong>
                {
                  list.filter((t) => (f === "open" ? open(t) : t.status === f))
                    .length
                }
              </strong>
              {f === "verified" && insights?.medianMinutes != null && (
                <small>{Math.round(insights.medianMinutes)} min median</small>
              )}
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
export function Item({ t }: { t: Ticket }) {
  const { select, points, members, now } = useData();
  const tech = members.find((m) => m.id === t.tech);
  return (
    <button className="ticket" onClick={() => select(t.id)}>
      <span className="grow min-w-0">
        <span className="spread">
          <b>{faults[t.fault]}</b>
          <Priority t={t} />
        </span>
        <span className="row place">
          <MapPin size={14} />
          {place(t, points)}
          {!t.point && " · " + t.lat.toFixed(3) + ", " + t.lng.toFixed(3)}
        </span>
        <span className="spread">
          <small>
            {short(t.id)} · <Time date={t.created} />
          </small>
          <span className="next">{clock(t, now)}</span>
        </span>
        {tech && <small>{tech.name}</small>}
      </span>
      <ChevronRight size={17} />
    </button>
  );
}
function TechFilter({
  value,
  change,
}: {
  value: string;
  change: (s: string) => void;
}) {
  const { members } = useData();
  return (
    <select
      aria-label="Filter technician"
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      <option value="">All technicians</option>
      {members
        .filter((m) => m.role === "tech")
        .map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
    </select>
  );
}
function NoJobs() {
  return (
    <Empty>
      No matching reports.
      <br />
      <Link href="/points" className="link">
        View water points & QR codes
      </Link>
    </Empty>
  );
}
export function Overview({ mapOnly = false }: { mapOnly?: boolean }) {
  const { list, points, members, now, alerts, select } = useData();
  const [filter, set] = useState("open"),
    [tech, setTech] = useState(""),
    [show, toggle] = useState(false);
  const rows = list.filter((t) =>
    match(t, filter, "", points, members, tech, now),
  );
  const overdue = list.filter((t) => (remaining(t, now) ?? 1) <= 0).length;
  return (
    <>
      <div className="spread flex-wrap">
        <h1>{mapOnly ? "Operations map" : "Operations overview"}</h1>
        <div className="row">
          <span className="muted">
            Karachi ·{" "}
            {new Date(now).toLocaleTimeString("en-GB", {
              timeZone: "Asia/Karachi",
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            PKT
          </span>
          {!!overdue && (
            <Link href="/repairs?filter=overdue" className="badge red">
              {overdue} overdue
            </Link>
          )}
        </div>
      </div>
      {!mapOnly && <Metrics />}
      <div className={"operations " + (mapOnly ? "bigMap" : "")}>
        <section className="panel mapPanel">
          <div className="panelHead spread">
            <h2>Karachi map</h2>
            {!mapOnly && (
              <Link href="/map" className="row link">
                <Maximize2 size={15} />
                Full map
              </Link>
            )}
          </div>
          <Geo rows={rows} />
        </section>
        <section className="panel queuePanel">
          <div className="panelHead spread">
            <h2>
              Action queue <small>({rows.length})</small>
            </h2>
            <Link className="link row" href="/repairs">
              View all <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="filters row">
            <select
              aria-label="Filter action queue"
              value={filter}
              onChange={(e) => set(e.target.value)}
            >
              {Object.entries(filters).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <button
              aria-label="Filter by technician"
              aria-expanded={show}
              className="iconBtn outlineBtn"
              onClick={() => {
                toggle(!show);
                setTech("");
              }}
            >
              <SlidersHorizontal />
            </button>
            {show && <TechFilter value={tech} change={setTech} />}
          </div>
          <div className="scrollList">
            {rows.map((t) => (
              <Item key={t.id} t={t} />
            ))}
            {!rows.length && <NoJobs />}
          </div>
        </section>
      </div>
      {!mapOnly && (
        <div className="duo">
          <section className="panel pad">
            <div className="spread mb-3">
              <h2>Frequent faults</h2>
              <Link href="/insights" className="link">
                Insights
              </Link>
            </div>
            <FaultTable />
          </section>
          <section className="panel pad">
            <div className="spread mb-3">
              <h2>Recent activity</h2>
              <Link href="/alerts" className="link">
                All alerts
              </Link>
            </div>
            {alerts.slice(0, 4).map((a) => (
              <button
                className="activity"
                key={a.id}
                onClick={() => select(a.ticketId)}
              >
                <small>
                  {short(a.ticketId)} · <Time date={a.created} />
                </small>
                <br />
                {a.text}
              </button>
            ))}
            {!alerts.length && <Empty>No recent alerts</Empty>}
          </section>
        </div>
      )}
    </>
  );
}
export function Queue() {
  const { list, points, members, select, now } = useData(),
    query = useSearchParams();
  const q = query.get("q") || "",
    filter = query.get("filter") || "all",
    tech = query.get("tech") || "";
  function edit(key: string, value: string) {
    const next = new URLSearchParams(query);
    if (value) next.set(key, value);
    else next.delete(key);
    window.history.replaceState(null, "", "/repairs?" + next);
  }
  const rows = list.filter((t) =>
    match(t, filter, q, points, members, tech, now),
  );
  return (
    <>
      <h1>
        Repairs <small>{rows.length} reports</small>
      </h1>
      <section className="panel">
        <div className="tableFilters row flex-wrap">
          <input
            type="search"
            aria-label="Search repairs"
            placeholder="Search reports, faults or places"
            value={q}
            onChange={(e) => edit("q", e.target.value)}
          />
          <select
            aria-label="Filter status"
            value={filter}
            onChange={(e) => edit("filter", e.target.value)}
          >
            {Object.entries(filters).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
          <TechFilter value={tech} change={(v) => edit("tech", v)} />
          <Link href="/repairs" className="link">
            Clear
          </Link>
        </div>
        <div className="tableDesktop">
          <table>
            <thead>
              <tr>
                {[
                  "Report / location",
                  "Fault",
                  "Priority",
                  "Status",
                  "Technician",
                  "Received",
                  "Action",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td>
                    <Link className="link" href={"/repairs/" + t.id}>
                      {short(t.id)}
                    </Link>
                    <br />
                    {place(t, points)}
                    <br />
                    <small>
                      {t.point || t.lat.toFixed(4) + ", " + t.lng.toFixed(4)}
                    </small>
                  </td>
                  <td>{faults[t.fault]}</td>
                  <td>
                    <Priority t={t} />
                  </td>
                  <td>
                    <Status t={t} />
                    {t.status === "on_site" && <p>{statuses[t.status]}</p>}
                  </td>
                  <td>{members.find((m) => m.id === t.tech)?.name || "—"}</td>
                  <td>
                    <Time date={t.created} />
                  </td>
                  <td>
                    <Button variant="outline" onClick={() => select(t.id)}>
                      {t.status === "review"
                        ? "Review"
                        : t.status === "ready"
                          ? "Assign"
                          : t.status === "proof_review"
                            ? "Verify"
                            : "View"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="tableMobile">
          {rows.map((t) => (
            <Item key={t.id} t={t} />
          ))}
        </div>
        {!rows.length && <NoJobs />}
      </section>
    </>
  );
}
