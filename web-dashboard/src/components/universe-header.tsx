"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Pause,
  Play,
  ChevronDown,
} from "lucide-react";
import { useSession } from "./session";
import { Logo } from "./ui";
import { samples } from "@/lib/api";
import { mountOrbit } from "@/app/universe/orbit";
import { FormationCards, syncCards } from "@/app/universe/formation-cards";
import { centers } from "@/app/universe/waypoints";
import { stops } from "@/app/universe/constellations";
import { WaterStory } from "./water-story";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/poppins/latin-400.css";
import "@fontsource/poppins/latin-600.css";
import "@fontsource/poppins/latin-700.css";
import styles from "@/app/universe/universe.module.css";

const issues = ["water leaks", "broken taps", "burst pipes", "blocked drains"];
const fallbackCenters = stops.map((stop) => stop / 27);

export function UniverseHeader({
  standalone = false,
}: {
  standalone?: boolean;
}) {
  const { account, loading, start, message } = useSession();
  const [paused, setPaused] = useState(false);
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const entering = useRef(false);
  useEffect(() => {
    if (account?.sample && entering.current && standalone)
      router.push("/overview");
  }, [account, standalone, router]);
  const surface = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const reel = useRef<HTMLSpanElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const navigation = useRef<((progress: number) => void) | null>(null);
  function navigate(index: number) {
    const points = surface.current?.hidden ? centers : fallbackCenters;
    const progress = points[index] ?? -1;
    if (navigation.current) navigation.current(progress);
    else if (index < 0) document.getElementById("karachi")?.scrollIntoView();
    else
      window.scrollTo({
        top:
          (surface.current!.parentElement!.offsetHeight - innerHeight) *
          progress,
        behavior: "instant",
      });
  }
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [backgroundOnly, setBackgroundOnly] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const brown = standalone && params.get("tone") === "brown";
    setBackgroundOnly(
      standalone && (brown || params.get("background") === "only"),
    );
    const canvas = surface.current!;
    const viewport = frame.current!;
    const cards = Array.from(layer.current!.querySelectorAll("article"));
    viewport.dataset.tone = brown ? "brown" : "blue";
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    function update(distance: number) {
      if (!layer.current?.hidden)
        syncCards(cards, distance, canvas.hidden ? centers : fallbackCenters);
      const hero = stage.current;
      if (!hero) return;
      const p = Math.min(1, distance / 0.025);
      const overlay = hero.parentElement!;
      if (overlay.style.getPropertyValue("--shade") === String(1 - p)) return;
      hero.style.setProperty("--progress", String(p));
      overlay.style.setProperty("--shade", String(1 - p));
      if (!overlay.inert && p >= 0.995) setOpen(false);
      overlay.inert = p >= 0.995;
    }
    let cleanup: (() => void) | undefined;
    let generation = 0;
    async function fallback() {
      const current = ++generation;
      cleanup?.();
      const { mountSky } = await import("@/app/universe/sky");
      if (current !== generation) return;
      canvas.hidden = false;
      cleanup = mountSky(canvas, brown, (d) => update(d / 27));
    }
    function mount() {
      ++generation;
      cleanup?.();
      cleanup = undefined;
      canvas.hidden = true;
      canvas.parentElement?.style.removeProperty("--grain");
      if (motion.matches) {
        void fallback();
        return;
      }
      cleanup = mountOrbit(
        viewport,
        brown,
        update,
        () => void fallback(),
        navigation,
      );
    }
    mount();
    motion.addEventListener("change", mount);
    return () => {
      ++generation;
      motion.removeEventListener("change", mount);
      cleanup?.();
    };
  }, [standalone]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  function toggleAnimation() {
    const animation = reel.current?.getAnimations()[0];
    if (!paused && animation && typeof animation.currentTime === "number") {
      // A pause in the transition should leave a complete phrase visible.
      const period = 1750;
      animation.currentTime =
        Math.floor((animation.currentTime + period * 0.22) / period) * period;
    }
    setPaused(!paused);
  }
  function enterSample() {
    setOpen(false);
    entering.current = true;
    void start("sample");
  }
  const admin = "/dashboard";
  const canSample = samples && !account;
  return (
    <>
      <header
        id="top"
        className={styles.scene + " " + styles.flight}
        aria-label="Paani Alert"
      >
        <canvas ref={surface} aria-hidden="true" hidden />
        <svg
          width="0"
          height="0"
          aria-hidden="true"
          style={{ position: "absolute" }}
        >
          <filter id="ocean" colorInterpolationFilters="sRGB">
            <feColorMatrix
              type="matrix"
              values="0.08 0 0.88 0 0  0.45 0.64 0 0 0  1.32 0 -0.12 0 0  0 0 0 1 0"
            />
          </filter>
        </svg>
        <iframe
          ref={frame}
          className={styles.orbit}
          tabIndex={-1}
          aria-hidden="true"
          title="Universe"
        />

        <div hidden={backgroundOnly} className={styles.overlay}>
          <div className={styles.shade} aria-hidden="true" />
          <div className={styles.navbar}>
            <Logo href="#top" />
            <a className={styles.try} href="#demo">
              Try a report <ArrowUpRight size={16} />
            </a>
            <div
              ref={menu}
              className={styles.menu}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
              }}
            >
              <button
                type="button"
                ref={button}
                className={styles.menuButton}
                aria-expanded={open}
                aria-controls="universe-links"
                onClick={() => setOpen(!open)}
              >
                {open ? "Close" : "Menu"}
                <span aria-hidden="true">
                  <i />
                  <i />
                </span>
              </button>
              <nav
                hidden={!open}
                id="universe-links"
                aria-label="Main navigation"
                className={styles.links}
              >
                <a href="#karachi" onClick={() => setOpen(false)}>
                  The Karachi pilot <ArrowRight />
                </a>
                <a href="#demo" onClick={() => setOpen(false)}>
                  Try a report <ArrowRight />
                </a>
                <a href="#proof" onClick={() => setOpen(false)}>
                  Compare repairs <ArrowRight />
                </a>
                <a href="#questions" onClick={() => setOpen(false)}>
                  Questions <ArrowRight />
                </a>
                <a href="/Paani-Alert.apk" download onClick={() => setOpen(false)}>
                  Android pilot APK <ArrowRight />
                </a>
                <Link href={admin} onClick={() => setOpen(false)}>
                  {account ? "Admin dashboard" : "Admin sign in"}{" "}
                  <ArrowUpRight />
                </Link>
                {canSample && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={enterSample}
                  >
                    Explore sample workspace <ArrowRight />
                  </button>
                )}
                <button
                  type="button"
                  className={styles.playback}
                  onClick={toggleAnimation}
                >
                  {paused ? (
                    <>
                      Play headline <Play />
                    </>
                  ) : (
                    <>
                      Pause headline <Pause />
                    </>
                  )}
                </button>
              </nav>
            </div>
          </div>
          <div className={styles.stage} ref={stage}>
            <div className={styles.copy}>
              <div className={styles.kicker}>
                <span className={styles.pulse} aria-hidden="true" />
                <span className={styles.kickerText}>
                  Paani Alert · Karachi, Pakistan
                </span>
              </div>
              <h1 aria-label="Report water leaks, broken taps, burst pipes and blocked drains even without mobile data.">
                <span aria-hidden="true" className={styles.lead}>
                  Report
                </span>
                <span aria-hidden="true" className={styles.window}>
                  <span ref={reel} className={styles.reel} data-paused={paused}>
                    {[...issues, issues[0]].map((issue, n) => (
                      <span key={n} data-word={issue} />
                    ))}
                  </span>
                </span>
                <span aria-hidden="true" className={styles.tail}>
                  even without mobile data.
                </span>
              </h1>
              <p>
                Take a photo where the problem is. Paani Alert saves the
                location and sends your report when you reconnect. Follow the
                repair and see what changed.
              </p>
              <div className={styles.actions}>
                <Link href={admin} className={styles.primary}>
                  <span>Open admin dashboard</span>
                  <ArrowUpRight
                    size={18}
                    strokeWidth={2.2}
                    aria-hidden="true"
                  />
                </Link>
                {canSample ? (
                  <button
                    className={styles.secondary}
                    type="button"
                    disabled={loading}
                    onClick={enterSample}
                  >
                    <span>Explore sample workspace</span>
                    <ArrowRight
                      size={18}
                      strokeWidth={2.2}
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <a href="#flight" className={styles.secondary}>
                    Explore the universe{" "}
                    <ArrowRight size={18} strokeWidth={2.2} />
                  </a>
                )}
              </div>
              {message && (
                <div role="alert" className={styles.warning}>
                  {message}
                </div>
              )}
              <a
                className={styles.scroll}
                href="#flight"
                aria-label="Travel through the universe"
              >
                <span>Scroll</span>
                <ChevronDown size={16} strokeWidth={2.2} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
        <FormationCards
          ref={layer}
          hidden={backgroundOnly}
          navigate={navigate}
        />
        <div
          id="flight"
          className={styles.destination}
          style={{ top: `calc(${centers[0] * 100}% - ${centers[0] * 100}vh)` }}
        />
      </header>
      {!backgroundOnly && (
        <WaterStory
          admin={admin}
          onSample={canSample ? enterSample : undefined}
          loading={loading}
          message={message}
        />
      )}
    </>
  );
}
