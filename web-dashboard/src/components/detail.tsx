import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  ArrowUpRight,
  Phone,
  ZoomIn,
  ZoomOut,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { motion } from "motion/react";
import {
  available,
  clock,
  describe,
  duration,
  locationState,
  mins,
  place,
  short,
  priorities,
  statuses,
  faults,
  readable,
  type Detail,
  type Ticket,
  type EventKind,
  type Fault,
  type Evidence,
} from "@/lib/domain";
import { Asset, Time, useData, useAction, Feedback, Problem } from "./data";
import { Button, Empty, Modal } from "./ui";
import { Priority, Status } from "./queue";
function Review({ t }: { t: Detail }) {
  const { members, list, repo } = useData(),
    state = useAction();
  const free = available(list, members);
  const [decision, setDecision] = useState("accept"),
    [approve, setApprove] = useState("yes");
  const options: Partial<Record<Ticket["status"], [EventKind, string]>> = {
    assigned: ["arrive", "Technician arrives"],
    on_site: ["proof", "Technician submits proof"],
    verified: ["reopen", "Resident · Still broken"],
    retake: ["retake", "Resident retakes photos"],
  };
  const event = options[t.status],
    review = t.status === "review",
    ready = t.status === "ready",
    proof = t.status === "proof_review";
  return (
    <div className="stack">
      {review || ready || proof ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              v = (key: string) => String(f.get(key)),
              reason = v("reason"),
              minutes = Number(f.get("minutes")),
              id = t.id;
            if (ready)
              state.mutate({
                id,
                action: "assign",
                data: { tech: v("tech"), minutes },
              });
            if (review)
              state.mutate({
                id,
                action: "triage",
                data: {
                  decision: decision as "accept" | "invalid" | "uncertain",
                  fault: v("fault") as Fault,
                  priority: Number(f.get("priority")),
                  minutes,
                  reason,
                },
              });
            if (proof)
              state.mutate({
                id,
                action: "verify",
                data: { approved: approve === "yes", reason },
              });
          }}
        >
          <h3>
            {ready
              ? "Assign a technician"
              : proof
                ? "Review repair evidence"
                : "Review report"}
          </h3>
          <div className="fields">
            {review && (
              <>
                <label>
                  Fault
                  <select name="fault" defaultValue={t.fault}>
                    {Object.entries(faults).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Priority
                  <select name="priority" defaultValue={t.priority}>
                    {priorities.slice(1).map((v, i) => (
                      <option key={v} value={i + 1}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {ready && (
              <label>
                Available technician
                <select required name="tech" defaultValue="">
                  <option value="">Choose technician</option>
                  {free.map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!proof && (
              <label>
                Estimated minutes
                <input
                  required
                  type="number"
                  name="minutes"
                  min={5}
                  max={1440}
                  defaultValue={t.minutes || 60}
                />
              </label>
            )}
            {review && (
              <label>
                Decision
                <select
                  value={decision}
                  onChange={(e) => setDecision(e.target.value)}
                >
                  <option value="accept">Accept</option>
                  <option value="invalid">
                    {t.retakes ? "Decline after retake" : "Request retake"}
                  </option>
                  <option value="uncertain">Flag uncertain</option>
                </select>
              </label>
            )}
          </div>
          {review && decision === "invalid" && (
            <p className="notice">
              {t.retakes
                ? "This second invalid submission will be declined."
                : "The first invalid submission requests new photos. A second invalid submission will be declined."}
            </p>
          )}
          {proof && (
            <label>
              Decision
              <select
                value={approve}
                onChange={(e) => setApprove(e.target.value)}
              >
                <option value="yes">Approve repair</option>
                <option value="no">Request more proof</option>
              </select>
            </label>
          )}
          {proof && approve === "no" && (
            <p>
              The technician keeps this job. Explain which photos are needed.
            </p>
          )}
          {!ready && (
            <label>
              Decision reason
              <textarea
                required
                name="reason"
                rows={2}
                maxLength={350}
                placeholder="Describe what you can see or what needs checking."
              />
            </label>
          )}
          {ready && !free.length && (
            <p className="notice">
              No technicians available. Check the roster or wait for an active
              repair to close.
            </p>
          )}
          <div className="actionFooter">
            <Button
              type="submit"
              disabled={state.isPending || (ready && !free.length)}
            >
              {ready
                ? "Assign technician"
                : proof
                  ? approve === "yes"
                    ? "Approve repair"
                    : "Request more proof"
                  : decision === "accept"
                    ? "Accept report"
                    : decision === "uncertain"
                      ? "Keep in review"
                      : t.retakes
                        ? "Decline report"
                        : "Request retake"}
            </Button>
          </div>
        </form>
      ) : (
        <p>
          {t.status === "verified" ? (
            <>
              Verified · {mins(duration(t))}. Only the resident can reopen this
              repair.
            </>
          ) : ["retake", "rejected"].includes(t.status) ? (
            <>
              {statuses[t.status]} · {describe(t.history.at(-1)?.detail)}
            </>
          ) : t.status === "assigned" ? (
            "Waiting for confirmed arrival. The repair timer has not started."
          ) : (
            "Monitor progress and technician replies."
          )}
        </p>
      )}
      {repo.simulate && event && (
        <Button
          variant="outline"
          disabled={state.isPending}
          onClick={() => state.mutate(() => repo.simulate!(t.id, event[0]))}
        >
          Sample event · {event[1]}
        </Button>
      )}
      <Feedback state={state} />
    </div>
  );
}
export function Technician({ t }: { t: Ticket }) {
  const { members, repo, now } = useData(),
    m = members.find((m) => m.id === t.tech);
  const contact = useQuery({
    queryKey: ["contact", t.id, t.tech],
    queryFn: () => repo.contact(t.id),
    enabled: !!t.tech,
  });
  if (!t.tech) return <p>Unassigned</p>;
  const phone = contact.data?.phone;
  return (
    <div className="stack">
      <div className="spread flex-wrap">
        <h3>{contact.data?.name || m?.name || "Technician"}</h3>
        <b>{clock(t, now)}</b>
      </div>
      {contact.error ? (
        <Problem error={contact.error} retry={contact.refetch} />
      ) : phone ? (
        <a className="link row" href={"tel:" + phone}>
          <Phone size={15} />
          {phone}
        </a>
      ) : (
        <small>
          {contact.isPending ? "Checking contact…" : "No phone on record"}
        </small>
      )}
      <div>
        <p>
          Assigned · <Time date={t.assigned} exact />
        </p>
        <p>
          Arrived · <Time date={t.arrived} exact />
        </p>
        <p>
          Deadline · <Time date={t.deadline} exact />
        </p>
      </div>
      <div>
        <b>{locationState(t, now)}</b> · Last fix{" "}
        <Time date={t.lastGps} exact />
        {t.lastGps && t.gpsLat != null && t.gpsLng != null && (
          <p>
            {t.gpsLat}, {t.gpsLng}
          </p>
        )}
        <p>
          {t.gpsWarnings} GPS warnings · {t.misses} missed deadlines
        </p>
      </div>
    </div>
  );
}
function Gallery({ t }: { t: Detail }) {
  const [view, set] = useState<number | null>(null),
    [zoom, toggle] = useState(false);
  const photos = [...t.evidence].sort(
    (a, b) => b.round - a.round || a.created.localeCompare(b.created),
  );
  const rounds = [...new Set(photos.map((e) => e.round))];
  const move = (step: number) => {
    toggle(false);
    set((v) =>
      v === null ? null : (v + step + photos.length) % photos.length,
    );
  };
  useEffect(() => {
    if (view === null) return;
    function key(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "ArrowRight") move(1);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function thumb(e: Evidence) {
    return (
      <Asset
        key={e.id}
        id={e.id}
        alt={e.kind + " photo, round " + e.round}
        zoom={() => {
          set(photos.indexOf(e));
          toggle(false);
        }}
      />
    );
  }
  const photo = view === null ? null : photos[view];
  return (
    <section className="panel pad stack">
      <h2>Repair evidence</h2>
      {useData().repo.simulate && photos.length > 0 && (
        <small>Generated sample photos for rehearsal</small>
      )}
      {!photos.length && <Empty>No photos available</Empty>}
      {rounds.map((r, i) => {
        const before = photos.filter(
            (e) => e.kind === "before" && e.round <= r,
          ),
          after = photos.filter((e) => e.kind === "after" && e.round === r);
        return (
          <div className="stack" key={r}>
            <small>
              {!i ? "Latest evidence" : "Earlier evidence"} · Round {r}
            </small>
            <div className="compare">
              <div>
                <b>Before</b>
                {before.filter((e) => e.round === before[0]?.round).map(thumb)}
              </div>
              <div>
                <b>After</b>
                {after.length ? (
                  after.map(thumb)
                ) : (
                  <Empty>Awaiting repair photos</Empty>
                )}
              </div>
            </div>
          </div>
        );
      })}
      {photo && (
        <Modal
          wide
          title={photo.kind + " · Round " + photo.round}
          close={() => set(null)}
        >
          <div className={"lightbox " + (zoom ? "zoomed" : "")}>
            <Asset key={photo.id} id={photo.id} alt={photo.kind + " photo"} />
          </div>
          <div className="spread mt-3">
            <Button
              variant="outline"
              aria-label="Previous photo"
              disabled={photos.length < 2}
              onClick={() => move(-1)}
            >
              <ArrowLeft />
            </Button>
            <Button variant="outline" onClick={() => toggle(!zoom)}>
              {zoom ? <ZoomOut /> : <ZoomIn />}Zoom
            </Button>
            <Button
              variant="outline"
              aria-label="Next photo"
              disabled={photos.length < 2}
              onClick={() => move(1)}
            >
              <ArrowRight />
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
export function DetailView({
  id,
  full = false,
}: {
  id: string;
  full?: boolean;
}) {
  const { repo, points, alerts } = useData(),
    query = useQuery({
      queryKey: ["detail", id],
      queryFn: () => repo.detail(id),
    });
  const t = query.data;
  const panel = useRef<HTMLElement>(null);
  const error = (
    <Problem error={query.error} retry={query.refetch} stale={!!t} />
  );
  if (!t) return query.isError ? error : <Empty>Loading repair…</Empty>;
  const history = [...t.history].sort((a, b) =>
    a.created.localeCompare(b.created),
  );
  const model = history
    .filter(
      (e) =>
        /gemini/i.test(e.actor + " " + e.action + " " + describe(e.detail)) &&
        !/outage|fail|error|unavailable/i.test(
          e.action + " " + describe(e.detail),
        ) &&
        /fault|analysis|suggest|triage|classif/i.test(
          e.action + " " + describe(e.detail),
        ),
    )
    .at(-1);
  const notices = alerts.filter((a) => a.ticketId === id);
  return (
    <div className="stack detail">
      {error}
      <div className="spread flex-wrap">
        <div>
          <h1>{faults[t.fault]}</h1>
          <p>
            {place(t, points)} · {short(t.id)}
          </p>
        </div>
        {full ? (
          <Link className="link" href="/repairs">
            All repairs
          </Link>
        ) : (
          <Link className="link row" href={"/repairs/" + id}>
            Full page <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
      <motion.div
        key={t.status}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="row flex-wrap"
      >
        <Priority t={t} />
        <Status t={t} />
        <small>{t.minutes} min estimate</small>
      </motion.div>
      <div className={full ? "duo detailGrid" : "stack"}>
        <div className="panel pad stack">
          <h3>Incident location</h3>
          <div>
            {t.point || "Street report"} · {t.lat}, {t.lng}{" "}
            {t.accuracy != null && "± " + t.accuracy + " m"}
          </div>
          <div>
            <p>
              Captured · <Time date={t.captured} exact />
            </p>
            <p>
              Received · <Time date={t.created} exact />
            </p>
          </div>
          <hr />
          <h3>{model ? "Gemini suggestion" : "Manual review"}</h3>
          {model ? (
            <p>
              {readable(model)} · {describe(model.detail)}
            </p>
          ) : (
            <p>
              No model result available. Confirm the visible fault or flag
              unclear evidence for investigation.
            </p>
          )}
        </div>
        <section ref={panel} className="panel pad reviewSection">
          <Review key={t.status + t.version} t={t} />
        </section>
      </div>
      <Gallery t={t} />
      {["review", "ready", "proof_review"].includes(t.status) && (
        <div className="quickReview">
          <Button
            onClick={() => {
              panel.current?.scrollIntoView({ block: "center" });
              panel.current
                ?.querySelector("select")
                ?.focus({ preventScroll: true });
            }}
          >
            {t.status === "ready"
              ? "Choose technician"
              : t.status === "proof_review"
                ? "Review evidence"
                : "Review report"}
          </Button>
        </div>
      )}
      {t.tech && (
        <div className="panel pad">
          <Technician t={t} />
        </div>
      )}
      {notices.length > 0 && (
        <section className="panel pad stack">
          <Link className="link" href={"/alerts?ticket=" + id}>
            Related alerts and replies ↗
          </Link>
          {notices.map((a) => (
            <div key={a.id}>
              <Time date={a.created} exact /> · {a.text}
              {a.reply && <p>Reply · {a.reply}</p>}
            </div>
          ))}
        </section>
      )}
      <section className="panel pad stack">
        <h2>Repair history</h2>
        {history.map((e, i) => (
          <div key={i} className="event">
            <b>{readable(e)}</b>
            <p>{describe(e.detail)}</p>
            <small>
              <Time date={e.created} exact />
            </small>
          </div>
        ))}
        {!history.length && "No history available."}
      </section>
    </div>
  );
}
