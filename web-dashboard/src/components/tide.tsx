import { useEffect, useRef } from "react";
import s from "./water-story.module.css";

// Layered travelling waves. Sample the same surface for the lines and point highlights.
export function Tide({ paused }: { paused: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      last = 0,
      visible = false,
      phase = 0,
      width = 0,
      height = 0,
      aim = 0,
      drift = 0;
    function draw() {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      const count = width < 600 ? 46 : 72;
      const step = width / 165;
      const TAU = Math.PI * 2;
      drift += (aim - drift) * 0.04;
      for (let row = 0; row < count; row++) {
        const z = row / count,
          offset = z * 3.5 + phase;
        ctx.beginPath();
        for (let i = 0; i <= 165; i++) {
          const x = i / 165;
          const wave =
            Math.sin(x * TAU * 1.25 - offset) * 0.55 +
            Math.cos(x * TAU * 1.7 + z * 4 + phase * 0.61) * 0.35 +
            Math.sin(x * TAU * 3.1 + offset * 0.7) * 0.1;
          const y =
            height *
            (0.68 +
              z * 0.3 +
              (0.1 + Math.abs(x - 0.5) * 0.3) * wave +
              drift * 0.065 * Math.sin(6 * x + 2 * z));
          ctx.lineTo(i * step, y);
          if ((i + row * 7) % 13 === 0 && row % 2 === 0) {
            ctx.fillStyle =
              "rgba(132,230,255," +
              (0.32 + 0.27 * Math.cos(offset + x * 15)) +
              ")";
            ctx.fillRect(i * step, y, 1 + z, 1 + z);
          }
        }
        ctx.strokeStyle =
          "hsla(" +
          (192 + z * 29) +
          ",98%," +
          (63 - z * 13) +
          "%," +
          (0.19 + 0.11 * Math.sin(z * 9 + phase)) +
          ")";
        ctx.lineWidth = 0.8 + z * 0.6;
        ctx.stroke();
      }
    }
    function animate(t: number) {
      if (t - last >= 32) {
        phase += Math.min(50, t - last) * 0.00045;
        last = t;
        draw();
      }
      frame = requestAnimationFrame(animate);
    }
    function refresh() {
      cancelAnimationFrame(frame);
      const dpr = Math.min(devicePixelRatio, 1.5);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
      if (visible && !paused && !reduced.matches && !document.hidden)
        frame = requestAnimationFrame(animate);
    }
    function pointer(e: PointerEvent) {
      aim = e.clientX / innerWidth - 0.5;
    }
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    });
    const ro = new ResizeObserver(refresh);
    io.observe(canvas);
    ro.observe(canvas);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pointermove", pointer, { passive: true });
    reduced.addEventListener("change", refresh);
    return () => {
      io.disconnect();
      ro.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pointermove", pointer);
      reduced.removeEventListener("change", refresh);
    };
  }, [paused]);
  return <canvas ref={ref} aria-hidden="true" className={s.tide} />;
}
