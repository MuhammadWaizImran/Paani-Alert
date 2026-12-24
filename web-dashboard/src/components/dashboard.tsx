"use client";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Wrench,
  Map,
  MapPin,
  Users,
  Bot,
  Bell,
  ChartNoAxesColumn,
  Settings,
  LogOut,
  Menu,
  Search,
  ChevronDown,
  Wifi,
  WifiOff,
  FlaskConical,
} from "lucide-react";
import { health } from "@/lib/api";
import { open, sortTickets, short, ApiError } from "@/lib/domain";
import { useSession } from "./session";
import { Modal, Logo, Button } from "./ui";
import { Context, Problem, Time } from "./data";
import { Queue, Overview } from "./queue";
import { DetailView } from "./detail";
import { Roster, Alerts, Points, Preferences, Insights } from "./management";
const pages = [
  ["overview", "Overview", LayoutDashboard],
  ["repairs", "Repairs", Wrench],
  ["map", "Map", Map],
  ["points", "Water points", MapPin],
  ["team", "Technicians", Users],
  ["workers", "AI workers", Bot],
  ["alerts", "Alerts", Bell],
  ["insights", "Insights", ChartNoAxesColumn],
  ["settings", "Settings", Settings],
] as const;
export default function Dashboard() {
  const { account } = useSession();
  return account ? (
    <Workspace key={account.me.id} />
  ) : (
    <div className="empty">Checking admin access…</div>
  );
}
function Workspace() {
  const { account, logout, revision } = useSession(),
    { sample, repo, me, label } = account!;
  const path = usePathname(),
    [, page, id] = path.split("/"),
    router = useRouter();
  const [selected, select] = useState(""),
    [panel, setPanel] = useState(""),
    [now, setNow] = useState(Date.now),
    [full, setFull] = useState(
      () => localStorage.getItem("pa.time") === "full",
    );
  const cache = useQueryClient();
  const reports = useQuery({ queryKey: ["reports"], queryFn: repo.reports }),
    points = useQuery({ queryKey: ["points"], queryFn: repo.points }),
    members = useQuery({ queryKey: ["members"], queryFn: repo.members }),
    alerts = useQuery({ queryKey: ["alerts"], queryFn: repo.alerts }),
    insights = useQuery({ queryKey: ["insights"], queryFn: repo.insights }),
    api = useQuery({ queryKey: ["health"], queryFn: health, enabled: !sample });
  useEffect(() => {
    let resume = 0;
    const refresh = () => {
      if (Date.now() < resume) return;
      const limited = cache
        .getQueryCache()
        .findAll()
        .some(
          (q) =>
            q.state.error instanceof ApiError &&
            q.state.error.status === 429 &&
            Date.now() - q.state.errorUpdatedAt < 60000,
        );
      if (limited) {
        resume = Date.now() + 30000;
        return;
      }
      void cache.invalidateQueries(
        {
          predicate: (q) => !["image", "contact"].includes(String(q.queryKey[0])),
          refetchType: "active",
        },
        { cancelRefetch: false },
      );
    };
    const stop = repo.subscribe(refresh);
    const timer = setInterval(() => setNow(Date.now()), 15000);
    window.addEventListener("online", refresh);
    return () => {
      stop();
      clearInterval(timer);
      window.removeEventListener("online", refresh);
    };
  }, [cache, repo, revision]);
  useEffect(() => {
    select("");
    setPanel("");
  }, [path]);
  const list = [...(reports.data || [])].sort(sortTickets),
    entries = [...(alerts.data || [])].sort((a, b) =>
      b.created.localeCompare(a.created),
    );
  const pending = entries.filter(
    (a) =>
      !a.reply && a.recipient === me.id && !/complet|verified/i.test(a.kind),
  );
  const queries = [reports, points, members, alerts, insights],
    failed = queries.find((q) => q.isError);
  const connection = sample
    ? "Sample workspace"
    : api.isError || failed
      ? "API unavailable"
      : api.data
        ? "API connected"
        : "Connecting…";
  const toggle = () => {
    localStorage.setItem("pa.time", full ? "relative" : "full");
    setFull(!full);
  };
  const title = pages.find((p) => p[0] === page)?.[1];
  const nav = (
    <>
      <Logo href="/overview" />
      <div className="navBody">
        {pages.map(([k, n, Icon], index) => (
          <div key={k} className={index === 8 ? "mt-auto" : ""}>
            {(index === 0 || index === 4) && (
              <h4>{index === 0 ? "Operations" : "Management"}</h4>
            )}
            <Link
              onClick={() => setPanel("")}
              href={"/" + k}
              className={"navLink " + (page === k ? "chosen" : "")}
              aria-current={page === k ? "page" : undefined}
            >
              <Icon />
              {n}
              {k === "repairs" && reports.data && (
                <small>{list.filter(open).length}</small>
              )}
              {k === "alerts" && !!pending.length && (
                <small>{pending.length}</small>
              )}
            </Link>
          </div>
        ))}
      </div>
      <button className="identity row" onClick={() => setPanel("Account")}>
        <span className="avatar">{label.slice(0, 2).toUpperCase()}</span>
        <span className="truncate">
          <b>{label}</b>
          <br />
          Administrator
        </span>
      </button>
    </>
  );
  const search = (
    <form
      className="search row"
      onSubmit={(e) => {
        e.preventDefault();
        setPanel("");
        router.push(
          "/repairs?q=" +
            encodeURIComponent(String(new FormData(e.currentTarget).get("q"))),
        );
      }}
    >
      <Search size={18} />
      <input
        aria-label="Search workspace"
        placeholder="Search reports, points, technicians…"
        name="q"
        required
      />
      <button aria-label="Submit search">↵</button>
    </form>
  );
  const content =
    page === "overview" ? (
      <Overview />
    ) : page === "map" ? (
      <Overview mapOnly />
    ) : page === "repairs" ? (
      id ? (
        <DetailView id={decodeURIComponent(id)} full />
      ) : (
        <Queue />
      )
    ) : page === "team" || page === "workers" ? (
      <Roster workers={page === "workers"} />
    ) : page === "points" ? (
      <Points />
    ) : page === "alerts" ? (
      <Alerts />
    ) : page === "insights" ? (
      <Insights />
    ) : page === "settings" ? (
      <Preferences />
    ) : (
      <Link href="/overview">Page not found · Return to overview</Link>
    );
  return (
    <Context.Provider
      value={{
        repo,
        list,
        points: points.data || [],
        members: members.data || [],
        alerts: entries,
        insights: insights.data,
        now,
        selected,
        select,
        full,
        toggle,
        connection,
      }}
    >
      <div className="shell">
        <aside>{nav}</aside>
        <div className="min-w-0">
          <header className="topbar spread">
            <div className="row">
              <button
                aria-label="Navigation"
                className="iconBtn compact"
                onClick={() => setPanel("Navigation")}
              >
                <Menu />
              </button>
              <b className="crumb">{title}</b>
            </div>
            <div className="row tools">
              <div className="desktopSearch">{search}</div>
              <button
                aria-label="Open search"
                className="iconBtn mobileSearch"
                onClick={() => setPanel("Search")}
              >
                <Search />
              </button>
              <span
                className={
                  "badge " +
                  (sample ? "blue" : failed || api.isError ? "red" : "green")
                }
              >
                {sample ? (
                  <FlaskConical />
                ) : api.isError || failed ? (
                  <WifiOff />
                ) : (
                  <Wifi />
                )}
                {connection}
              </span>
              <button
                className="iconBtn bell"
                aria-label={"Latest alerts, " + pending.length + " pending"}
                onClick={() => setPanel("Latest alerts")}
              >
                <Bell />
                {pending.length > 0 && <i>{pending.length}</i>}
              </button>
              <button
                aria-label="Account"
                className="row"
                onClick={() => setPanel("Account")}
              >
                <span className="avatar">
                  {label.slice(0, 2).toUpperCase()}
                </span>
                <ChevronDown size={15} />
              </button>
            </div>
          </header>
          <main className="workspace stack">
            {failed && (
              <Problem
                error={failed.error}
                stale={!!failed.data}
                retry={() => cache.invalidateQueries()}
              />
            )}
            {page !== "settings" && queries.some((q) => q.isPending) ? (
              <div className="empty">Loading operations…</div>
            ) : page !== "settings" &&
              queries.slice(0, 4).some((q) => q.isError && !q.data) ? (
              <p>
                Workspace data unavailable.{" "}
                <Link className="link" href="/settings">
                  Manage session
                </Link>
              </p>
            ) : (
              content
            )}
          </main>
        </div>
      </div>
      {panel && (
        <Modal title={panel} close={() => setPanel("")}>
          {panel === "Navigation" ? (
            <div className="mobileNav">{nav}</div>
          ) : panel === "Search" ? (
            search
          ) : panel === "Account" ? (
            <div className="stack">
              <strong className="break-all">{label}</strong>
              <p>{connection} · Administrator</p>
              <Link href="/settings" onClick={() => setPanel("")}>
                Settings
              </Link>
              <Button onClick={logout}>
                <LogOut />
                Sign out
              </Button>
            </div>
          ) : (
            <div className="stack">
              {entries.slice(0, 5).map((a) => (
                <Link
                  key={a.id}
                  href={"/repairs/" + a.ticketId}
                  onClick={() => setPanel("")}
                >
                  <b>{short(a.ticketId)}</b> · <Time date={a.created} />
                  <p>{a.text}</p>
                </Link>
              ))}
              {!entries.length && "No recent alerts."}
              <Button asChild>
                <Link href="/alerts" onClick={() => setPanel("")}>
                  All alerts
                </Link>
              </Button>
            </div>
          )}
        </Modal>
      )}
      {selected && (
        <Modal
          title={"Repair · " + short(selected)}
          drawer
          close={() => select("")}
        >
          <DetailView id={selected} />
        </Modal>
      )}
    </Context.Provider>
  );
}
