import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  QrCode,
  Printer,
  LogOut,
  UserPlus,
  Settings,
  RotateCcw,
} from "lucide-react";
import { motion } from "motion/react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  available,
  busy,
  clock,
  locationState,
  short,
  open,
  words,
  mins,
  faults,
  statuses,
  readable,
  describe,
  type Status,
  type Alert,
  type Member,
  type Point,
} from "@/lib/domain";
import { Asset, Feedback, Time, useData, useAction, Problem } from "./data";
import { Item } from "./queue";
import { Technician } from "./detail";
import { Modal, Empty, Button } from "./ui";
import { useSession } from "./session";
function PointCard({ point: p }: { point: Point }) {
  const { list, select, repo } = useData(),
    [show, toggle] = useState(false);
  const reports = list.filter((t) => t.point === p.id),
    last = reports
      .filter((t) => t.verified)
      .sort((a, b) => b.verified!.localeCompare(a.verified!))[0];
  return (
    <article className="panel pad stack">
      <div className="spread">
        <h2>{p.name}</h2>
        <span className="badge blue">{p.id}</span>
      </div>
      <div>
        <p>
          Karachi · {p.lat}, {p.lng}
        </p>
        <p>{reports.filter(open).length} open reports</p>
        <small>
          Last verified repair ·{" "}
          {last ? <Time date={last.verified} exact /> : "None recorded"}
        </small>
      </div>
      <div className="row flex-wrap mt-auto">
        <Button onClick={() => toggle(true)}>
          <QrCode />
          View QR
        </Button>
        <Button variant="outline" onClick={() => toggle(true)}>
          Reports ({reports.length})
        </Button>
      </div>
      {show && (
        <Modal title={p.name} close={() => toggle(false)}>
          <div className="stack printable">
            <h2>{p.id} · Karachi</h2>
            {repo.simulate && <small>Sample workspace</small>}
            <Asset qr id={p.id} alt={"QR for " + p.name} />
            <p>
              Scan with the Paani Alert Android app to report a problem at this
              water point.
            </p>
            <Button onClick={() => window.print()}>
              <Printer />
              Print QR sheet
            </Button>
            <div className="noPrint stack">
              <h3>Related reports</h3>
              {reports.map((t) => (
                <button
                  key={t.id}
                  className="link text-left"
                  onClick={() => {
                    toggle(false);
                    select(t.id);
                  }}
                >
                  {short(t.id)} · {faults[t.fault]} · {statuses[t.status]}
                </button>
              ))}
              {!reports.length && "No reports yet."}
            </div>
          </div>
        </Modal>
      )}
    </article>
  );
}
export function Points() {
  const { points } = useData(),
    params = useSearchParams(),
    [q, set] = useState(params.get("q") || "");
  const rows = points.filter((p) =>
    (p.id + " " + p.name).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <h1>Water points</h1>
      <input
        className="max-w-md"
        type="search"
        aria-label="Search points"
        placeholder="Search name or point code"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <div className="gridCards">
        {rows.map((p) => (
          <PointCard key={p.id} point={p} />
        ))}
      </div>
      {!rows.length && <Empty>No matching water points</Empty>}
    </>
  );
}
function Toggle({ member: m }: { member: Member }) {
  const [confirm, set] = useState(false),
    action = useAction();
  const save = () => {
    action.mutate({
      action: "member",
      id: m.id,
      data: {
        id: m.id,
        name: m.name,
        role: "tech",
        phone: m.phone,
        active: m.active,
        worker: !m.worker,
      },
    });
    set(false);
  };
  return (
    <div>
      <div className="spread">
        <b>AI worker</b>
        <button
          role="switch"
          aria-label={"Automatic assignment for " + m.name}
          aria-checked={m.worker}
          disabled={action.isPending || !m.active}
          className="switch"
          onClick={() => (m.worker ? save() : set(true))}
        >
          {m.worker ? "On" : "Off"}
        </button>
      </div>
      <Feedback state={action} />
      {confirm && (
        <Modal title="Enable automatic assignment?" close={() => set(false)}>
          <div className="stack">
            <p>
              Allow the server to assign eligible reports to {m.name} from the
              shared queue when available. Sample mode only changes the switch.
            </p>
            <Button onClick={save}>Enable worker</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Promote({ close }: { close: () => void }) {
  const { members } = useData(),
    action = useAction();
  const candidates = members.filter((m) => m.role === "citizen");
  return (
    <Modal title="Promote registered member" close={close}>
      {!candidates.length ? (
        <Empty>No eligible registered members found.</Empty>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              m = candidates.find((m) => m.id === f.get("id"));
            if (m)
              action.mutate(
                {
                  action: "member",
                  id: m.id,
                  data: {
                    id: m.id,
                    role: "tech",
                    name: m.name,
                    active: m.active,
                    phone: m.phone,
                    worker: false,
                  },
                },
                { onSuccess: close },
              );
          }}
        >
          <label>
            Existing account
            <select name="id" required defaultValue="">
              <option value="">Choose a member</option>
              {candidates.map((m) => (
                <option value={m.id} key={m.id}>
                  {m.name} · {m.id}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" disabled={action.isPending}>
            Promote to technician
          </Button>
          <Feedback state={action} />
        </form>
      )}
    </Modal>
  );
}
export function Roster({ workers }: { workers: boolean }) {
  const { list, members, select, now } = useData(),
    [promote, set] = useState(false);
  const techs = members.filter(
      (m) => m.role === "tech" && (!workers || m.worker),
    ),
    queue = list.filter((t) => t.status === "ready");
  return (
    <>
      <div className="spread flex-wrap">
        <h1>{workers ? "AI workers" : "Technicians"}</h1>
        {workers ? (
          <Button asChild variant="outline">
            <Link href="/team">
              <Settings />
              Manage workers
            </Link>
          </Button>
        ) : (
          <Button onClick={() => set(true)}>
            <UserPlus />
            Promote registered member
          </Button>
        )}
      </div>
      <p>
        {workers
          ? "Automatic dispatch uses the shared queue. Urgent repairs come first, then the oldest reports."
          : available(list, members).length +
            " available · " +
            techs.length +
            " technicians"}
      </p>
      <div className="gridCards">
        {techs.map((m) => {
          const job = busy(list, m.id);
          return (
            <article key={m.id} className="panel pad stack">
              <div className="spread">
                <h2>{m.name}</h2>
                <span
                  className={
                    "badge " + (!m.active ? "neutral" : job ? "amber" : "green")
                  }
                >
                  {!m.active ? "Disabled" : job ? "Busy" : "Available"}
                </span>
              </div>
              {m.phone && (
                <a href={"tel:" + m.phone} className="link">
                  {m.phone}
                </a>
              )}
              {job ? (
                <div>
                  <button
                    className="link text-left"
                    onClick={() => select(job.id)}
                  >
                    {short(job.id)} · {faults[job.fault]} ↗
                  </button>
                  <p>{clock(job, now)}</p>
                  <p>
                    {locationState(job, now)} ·{" "}
                    <Time date={job.lastGps} exact />
                  </p>
                  <small>
                    {job.gpsWarnings} warnings · {job.misses} missed deadlines
                  </small>
                </div>
              ) : (
                <span>
                  {m.worker ? "Waiting for eligible work" : "No active repair"}
                </span>
              )}
              <div className="mt-auto">
                <hr className="mb-4" />
                <Toggle member={m} />
              </div>
            </article>
          );
        })}
      </div>
      {!techs.length && (
        <Empty>
          {workers
            ? "Manual dispatch mode. Enable workers in Technicians."
            : "No technicians registered."}
        </Empty>
      )}
      {workers && (
        <section className="panel">
          <h2 className="panelHead">Shared queue · {queue.length}</h2>
          {queue.map((t) => (
            <Item key={t.id} t={t} />
          ))}
          {!queue.length && <Empty>No reports awaiting assignment.</Empty>}
        </section>
      )}
      {promote && <Promote close={() => set(false)} />}
    </>
  );
}
function AlertCard({ a }: { a: Alert }) {
  const { repo, list, alerts } = useData(),
    { account } = useSession(),
    mutation = useAction(),
    [expanded, set] = useState(false);
  const own = account?.me.id === a.recipient;
  const report = list.find((t) => t.id === a.ticketId);
  const detail = useQuery({
    queryKey: ["detail", a.ticketId],
    queryFn: () => repo.detail(a.ticketId),
    enabled: expanded,
  });
  return (
    <motion.article
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="panel pad stack"
    >
      <div className="spread flex-wrap">
        <div className="row flex-wrap">
          <span
            className={"badge " + (/escalat/i.test(a.kind) ? "red" : "blue")}
          >
            {words(a.kind)}
          </span>
          <Link className="link" href={"/repairs/" + a.ticketId}>
            {short(a.ticketId)} ↗
          </Link>
        </div>
        <small>
          <Time date={a.created} exact />
        </small>
      </div>
      <p>{a.text}</p>
      {a.reply && <p>Reply · {a.reply}</p>}
      <button className="link text-left" onClick={() => set(!expanded)}>
        {expanded ? "Hide details" : "View assignment and warnings"}
      </button>
      {expanded && (
        <div className="stack">
          {report && <Technician t={report} />}
          <Problem error={detail.error} retry={detail.refetch} />
          {detail.data?.history
            .filter((e) =>
              /remind|warn|gps|miss|delay|reply|extend|extension|escalat|respond/i.test(
                e.action,
              ),
            )
            .map((e, n) => (
              <div key={n}>
                <b>{readable(e)}</b> · <Time date={e.created} exact />
                <p>{describe(e.detail)}</p>
              </div>
            ))}
          {alerts
            .filter((b) => b.ticketId === a.ticketId)
            .map((b) => (
              <div key={b.id}>
                <small>
                  <Time date={b.created} exact />
                </small>{" "}
                · {b.text}
                {b.reply && <p>Reply · {b.reply}</p>}
              </div>
            ))}
        </div>
      )}
      {own && !a.reply && (
        <form
          className="row flex-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate({
              action: "reply",
              id: a.id,
              data: {
                text: String(new FormData(e.currentTarget).get("reply")),
              },
            });
          }}
        >
          <input
            className="flex-1"
            aria-label="Reply text"
            name="reply"
            placeholder="Write a reply"
            required
            maxLength={350}
          />
          <Button disabled={mutation.isPending} type="submit">
            Send reply
          </Button>
        </form>
      )}
      <Feedback state={mutation} />
    </motion.article>
  );
}
export function Alerts() {
  const { alerts } = useData(),
    id = useSearchParams().get("ticket"),
    rows = alerts.filter((a) => !id || a.ticketId === id);
  return (
    <>
      <div className="spread">
        <h1>Alerts</h1>
        {id && (
          <Link href="/alerts" className="link">
            Show all alerts
          </Link>
        )}
      </div>
      {rows.map((a) => (
        <AlertCard key={a.id} a={a} />
      ))}
      {!rows.length && <Empty>No alerts</Empty>}
    </>
  );
}
export function FaultTable() {
  const { insights } = useData();
  if (!insights) return <Empty>Insights unavailable</Empty>;
  return insights.byFault.length ? (
    <table>
      <thead>
        <tr>
          <th>Fault</th>
          <th>Reports</th>
          <th>Median time</th>
        </tr>
      </thead>
      <tbody>
        {[...insights.byFault]
          .sort((a, b) => b.count - a.count)
          .map((f) => (
            <tr key={f.fault}>
              <td>{faults[f.fault]}</td>
              <td>{f.count}</td>
              <td>{mins(f.medianMinutes)}</td>
            </tr>
          ))}
      </tbody>
    </table>
  ) : (
    <Empty>No reported faults</Empty>
  );
}
export function Insights() {
  const { insights: i } = useData();
  if (!i) return <Empty>Insights unavailable</Empty>;
  const data = [...i.byFault]
    .sort((a, b) => b.count - a.count)
    .map((f) => ({ ...f, name: faults[f.fault] }));
  return (
    <>
      <h1>Insights</h1>
      <div className="metrics">
        {Object.entries({
          "Total reports": i.total,
          "Active reports": i.open,
          "Verified repairs": i.verified,
          "Reopen events": i.reopened,
          "Median time": mins(i.medianMinutes),
          "Average time": mins(i.averageMinutes),
          "Failed background tasks": i.failedTasks,
        }).map(([k, v]) => (
          <div className="panel pad" key={k}>
            {k}
            <h2>{v}</h2>
          </div>
        ))}
      </div>
      <p>
        Repair time runs from server receipt to final accepted proof. Only
        completed repairs count. Each reopening is a separate event.
      </p>
      <div className="duo">
        <section className="panel pad stack">
          <h2>Faults by report count</h2>
          {data.length > 0 && (
            <ResponsiveContainer
              width="100%"
              height={Math.max(150, data.length * 48)}
            >
              <BarChart layout="vertical" data={data}>
                <XAxis type="number" allowDecimals={false} />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={106}
                  fontSize={12}
                />
                <Tooltip />
                <Bar
                  dataKey="count"
                  fill="#075fcb"
                  radius={[0, 5, 5, 0]}
                  barSize={20}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
          <FaultTable />
        </section>
        <section className="panel pad stack">
          <h2>Status breakdown</h2>
          <table>
            <thead>
              <tr>
                <th>Status</th>
                <th>Reports</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(i.byStatus).map(([k, v]) => (
                <tr key={k}>
                  <td>{statuses[k as Status] || words(k)}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
export function Preferences() {
  const { logout, account } = useSession(),
    { repo, full, toggle, connection } = useData(),
    cache = useQueryClient(),
    [confirm, set] = useState(false);
  return (
    <>
      <h1>Settings</h1>
      <section className="panel pad stack max-w-2xl">
        <h2>Session</h2>
        <p className="break-all">{account?.label} · Administrator</p>
        <p>{connection}</p>
        <hr />
        <h2>Preferences</h2>
        <p>Language · English</p>
        <label>
          Time display · Asia/Karachi
          <select value={full ? "full" : "relative"} onChange={toggle}>
            <option value="relative">Relative time</option>
            <option value="full">Date and time</option>
          </select>
        </label>
        {repo.reset && (
          <>
            <p>
              Sample records and generated repair photos are for rehearsal only.
              Worker switches do not dispatch real technicians.
            </p>
            <Button variant="outline" onClick={() => set(true)}>
              <RotateCcw />
              Reset sample workspace
            </Button>
          </>
        )}
        <Button onClick={logout}>
          <LogOut />
          Sign out
        </Button>
      </section>
      {confirm && (
        <Modal title="Reset sample data?" close={() => set(false)}>
          <div className="stack">
            <p>This replaces sample changes in all tabs on this device.</p>
            <Button
              onClick={() => {
                repo.reset?.();
                void cache.invalidateQueries();
                set(false);
              }}
            >
              Reset sample data
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
