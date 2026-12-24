"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpRight,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  MapPin,
  Plus,
  ChevronDown,
  Play,
  Pause,
} from "lucide-react";
import { TicketDemo } from "./ticket-demo";
import { Tide } from "./tide";
import s from "./water-story.module.css";

const questions = [
  [
    "Can I send a report without mobile data?",
    "Sign in once while you’re online. Then the Android app can save a new report on your phone without a connection. It tries to upload when you reconnect. Look for “Received” to know the team has it.",
  ],
  [
    "What if the water point has no QR code?",
    "Take a new photo at the site. The app records the location at capture time, so the team can find the spot even if you reconnect somewhere else. Street reports don’t guarantee a municipal visit.",
  ],
  [
    "Who sees my location?",
    "The maintenance team uses the location attached to your report to find the fault. Your movements after taking the photo aren’t needed. The public demo uses sample photos and a neighbourhood name.",
  ],
  [
    "What counts as a verified repair?",
    "A reviewer checks the technician’s new photos against the original report and can request more evidence. Verification covers the visible repair. It doesn’t certify water quality.",
  ],
  [
    "What if the problem comes back?",
    "Open the original ticket and choose “Still broken”. The team can review it again with the earlier photos, decisions and repair history intact.",
  ],
  [
    "Is Paani Alert available across Karachi?",
    "Paani Alert is designed for a proposed pilot at selected community water points in Karachi. Citywide service and response times aren’t guaranteed. The demo on this page doesn’t send a real report.",
  ],
];

function Karachi() {
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = scene.current!;
    const layer = document.getElementById("formation-layer")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let last = -1;
    function draw() {
      const rect = element.getBoundingClientRect();
      const progress = reduce.matches
        ? rect.top < innerHeight * 0.45
          ? 1
          : 0
        : Math.max(
            0,
            Math.min(1, -rect.top / Math.max(1, rect.height - innerHeight)),
          );
      if (last === progress) return;
      last = progress;
      const t = Math.min(1, progress * 1.35);
      const circle = t * t * (3 - 2 * t);
      element.style.setProperty("--radius", circle * 76 + "vmax");
      element.style.setProperty(
        "--arrive",
        String(Math.min(1, Math.max(0, (progress - 0.34) * 2.15))),
      );
      element.style.setProperty(
        "--rings",
        String(Math.min(1, progress * 10, Math.max(0, 1.6 - t * 2))),
      );
      layer.inert = progress > 0.08;
      layer.style.opacity = String(Math.max(0, 1 - progress * 5));
      element.inert = progress < 0.45;
    }
    draw();
    window.addEventListener("scroll", draw, { passive: true });
    window.addEventListener("resize", draw);
    reduce.addEventListener("change", draw);
    return () => {
      window.removeEventListener("scroll", draw);
      window.removeEventListener("resize", draw);
      reduce.removeEventListener("change", draw);
    };
  }, []);
  return (
    <div className={s.descent} ref={scene}>
      <div className={s.landing}>
        <div className={s.halo} aria-hidden="true" />
        <div className={s.city}>
          <Image
            unoptimized
            loading="eager"
            fill
            src="/karachi.webp"
            alt="Illustration of a public tap on a sunny Karachi street near Mazar-e-Quaid"
          />
          <div className={s.cityText}>
            <div className={s.eyebrow}>
              <MapPin size={15} /> Karachi, Pakistan
            </div>
            <h2>
              One city.
              <br />
              One tap <br />
              at a time<span>.</span>
            </h2>
            <p>
              Imagine the tap on your street won’t stop running. Who gets your
              report? And how do you know the leak is fixed?
            </p>
            <a href="#demo" className={s.primary}>
              Try a sample report <ArrowDown size={18} />
            </a>
          </div>
          <span className={s.pilot}>Proposed community water point pilot</span>
        </div>
      </div>
      <div id="karachi" className={s.arrival} />
    </div>
  );
}

function Questions() {
  return (
    <section className={s.questions} id="questions">
      <div className={s.wrap}>
        <div data-enter>
          <div className={s.eyebrow}>Questions &amp; answers</div>
          <h2>
            Good to <br />
            know<span>.</span>
          </h2>
        </div>
        <div className={s.faq} data-enter>
          {questions.map(([q, a]) => (
            <details key={q} name="water-questions">
              <summary>
                {q}
                <Plus size={21} aria-hidden />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

type Props = {
  admin: string;
  onSample?: () => void;
  loading: boolean;
  message?: string | null;
};
export function WaterStory({ admin, onSample, loading, message }: Props) {
  const story = useRef<HTMLDivElement>(null);
  const [paused, pause] = useState(false);
  const [expanded, expand] = useState(false);
  const adminLabel = admin === "/overview" ? "Open dashboard" : "Admin sign in";
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries)
          if (isIntersecting) {
            target.setAttribute("data-enter", "in");
            observer.unobserve(target);
          }
      },
      { rootMargin: "0px 0px -5% 0px" },
    );
    story
      .current!.querySelectorAll("[data-enter]")
      .forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={story} className={s.story} data-paused={paused}>
      <Karachi />
      <div className={s.contents}>
        <nav
          className={s.nav}
          aria-label="Paani Alert guide"
          onKeyDown={(e) => {
            if (e.key === "Escape") expand(false);
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) expand(false);
          }}
        >
          <a className={s.brand} href="#top" onClick={() => expand(false)}>
            <Image unoptimized width={25} height={31} alt="" src="/icon.svg" />
            Paani Alert
          </a>
          <button
            className={s.smallNav}
            type="button"
            onClick={() => expand(!expanded)}
            aria-expanded={expanded}
            aria-controls="water-links"
          >
            Explore <ChevronDown size={16} />
          </button>
          <div
            className={s.routes}
            data-open={expanded}
            id="water-links"
            onClick={() => expand(false)}
          >
            <a href="#demo">Try a report</a>
            <a href="#proof">Repair photos</a>
            <a href="#questions">FAQ</a>
            <a href="#teams">For teams</a>
          </div>
          <Link className={s.admin} href={admin}>
            {adminLabel}
            <ArrowUpRight size={16} />
          </Link>
        </nav>
        <TicketDemo />
        <Questions />
        <footer className={s.footer} id="teams">
          <Tide paused={paused} />
          <div className={s.invite} data-enter>
            <div className={s.eyebrow}>For maintenance teams</div>
            <h2>
              Keep the water
              <br />
              <em>flowing.</em>
            </h2>
            <p>
              Review a leak in Gulshan, assign the repair and check the photos
              in the dashboard.
            </p>
            <div className={s.footerButtons}>
              <a className={s.primary} href="/Paani-Alert.apk" download>
                Android pilot APK <ArrowRight size={18} />
              </a>
              {onSample && (
                <button
                  className={s.primary}
                  disabled={loading}
                  onClick={onSample}
                >
                  Try the sample dashboard <ArrowRight size={18} />
                </button>
              )}
              <Link className={s.outline} href={admin}>
                {adminLabel}
                <ArrowUpRight size={18} />
              </Link>
            </div>
            {message && <p role="alert">{message}</p>}
          </div>
          <div className={s.footline}>
            <a className={s.brand} href="#top">
              <Image
                unoptimized
                width={25}
                height={31}
                alt=""
                src="/icon.svg"
              />
              Paani Alert
            </a>
            <span>Karachi · Proposed pilot</span>
            <button
              type="button"
              title={paused ? "Play waves" : "Pause waves"}
              aria-label={paused ? "Play waves" : "Pause waves"}
              onClick={() => pause(!paused)}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
            <a href="#top">
              Back to top <ArrowUp size={16} />
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
