import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { waterModels } from "./constellations";
import { formations } from "./waypoints";

interface Scene {
  init(root: HTMLElement): Promise<void>;
  load(done: () => void): void;
  setIntroProgress(progress: number): void;
  setPathProgress(progress: number): void;
  setPathLength(length: number): void;
  moveCameraToPath(progress: number, duration: number): Promise<void>;
  setPathObjectPathPosition(id: string, p: number): void;
  setUIEnabled(enabled: boolean): void;
  pause(): void;
  play(): void;
}

interface SkyWindow extends Window {
  MouseEvent: typeof MouseEvent;
  createSky(objects: unknown[]): Scene;
}

const slots = [
  "impact",
  "low-authority",
  "your-life-your-way",
  "repeatable-solutions",
  "transparency",
  "rational-thinking",
  "high-accountability",
  "personal-growth",
  "benevolence",
  "continuous-feedback",
  "hiring-up",
  "simplicity",
  "prosperity",
];

// Same 60-unit camera path and nine service centers + 0.03 lead as the source.
// The tenth (previously empty) slot holds the Paani Alert drop.
function placeObjects(scene: Scene) {
  scene.setPathLength(60);
  const positions = [...formations.map(({ at }) => at), 0.97, 0.98, 0.99];
  slots.forEach((id, i) => scene.setPathObjectPathPosition(id, positions[i]));
  [6, 10, 14.2].forEach((v, i) =>
    scene.setPathObjectPathPosition("secret-principle-" + (i + 1), v / 18),
  );
}

// Driver adapted from metaversal-solutions' SmoothScroll and UniverseSection.
// The frame owns WebGL and its animation loop. The page alone owns navigation.
export function mountOrbit(
  frame: HTMLIFrameElement,
  brown: boolean,
  onTravel: (progress: number) => void,
  onFailure: () => void,
  navigation: { current: ((progress: number) => void) | null },
) {
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  const section = frame.parentElement!;
  let disposed = false;
  let visible = true;
  let sky: SkyWindow | undefined;
  let scene: Scene | undefined;
  let last = -1;
  let target = 0;
  let current = 0;
  const trigger = ScrollTrigger.create({
    trigger: section,
    start: "top top",
    end: "bottom bottom",
    onUpdate: (self) => {
      target = self.progress;
    },
    onRefresh: (self) => {
      target = self.progress;
    },
  });
  current = target = trigger.progress;
  const lenis = new Lenis({
    autoRaf: false,
    lerp: 0.085,
    smoothWheel: true,
    wheelMultiplier: 1,
    touchMultiplier: 1.4,
  });
  lenis.on("scroll", ScrollTrigger.update);
  navigation.current = (progress) =>
    lenis.scrollTo(
      progress < 0
        ? document.getElementById("karachi")!
        : progress * (section.offsetHeight - innerHeight),
      {
        duration: progress < 0 ? 2.2 : 1.35,
      },
    );
  gsap.ticker.lagSmoothing(0);
  function tick(time: number, deltaMs: number) {
    lenis.raf(time * 1000);
    if (!visible) return;
    const dt = Math.min(deltaMs / 1000, 0.1);
    current += (target - current) * (1 - Math.exp(-9 * dt));
    if (Math.abs(target - current) < 1e-5) current = target;
    if (last === current) return;
    last = current;
    onTravel(current);
    scene?.setPathProgress(current);
  }
  gsap.ticker.add(tick);
  function visibility() {
    if (!scene) return;
    if (visible && !document.hidden) scene.play();
    else scene.pause();
  }
  const observer = new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      visibility();
    },
    { rootMargin: "0px 0px 10% 0px" },
  );
  observer.observe(section);
  function pointer(e: PointerEvent) {
    if (!visible || !sky || !scene) return;
    const doc = sky.document;
    const el = doc.elementFromPoint(e.clientX, e.clientY) ?? doc.body;
    el.dispatchEvent(
      new sky.MouseEvent("mousemove", {
        clientX: e.clientX,
        clientY: e.clientY,
        bubbles: true,
      }),
    );
  }
  const resize = () => scene?.setUIEnabled(innerWidth > 900);
  const timeout = window.setTimeout(onFailure, 16000);
  async function start() {
    if (disposed || !frame.contentWindow) return;
    sky = frame.contentWindow as SkyWindow;
    if (!sky.createSky) return;
    const objects = brown
      ? await (await fetch("/orbit/original.json")).json()
      : waterModels();
    if (disposed) return;
    const renderer = sky.createSky(objects);
    await renderer.init(sky.document.body);
    if (disposed) return;
    await new Promise<void>((resolve) => renderer.load(resolve));
    if (disposed) return;
    scene = renderer;
    resize();
    placeObjects(scene);
    scene.setIntroProgress(1);
    void scene.moveCameraToPath(0.001, 0.5);
    scene.setPathProgress(current);
    visibility();
    clearTimeout(timeout);
    frame.dataset.ready = "true";
    sky.document
      .querySelector("canvas")
      ?.addEventListener("webglcontextlost", onFailure, { once: true });
  }
  const init = () => {
    void start().catch(() => {
      if (!disposed) onFailure();
    });
  };
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", pointer, { passive: true });
  document.addEventListener("visibilitychange", visibility);
  frame.addEventListener("load", init);
  frame.src = "/orbit/index.html";
  document.fonts.ready.then(() => {
    if (!disposed) ScrollTrigger.refresh();
  });
  return () => {
    navigation.current = null;
    disposed = true;
    clearTimeout(timeout);
    frame.removeEventListener("load", init);
    frame.contentDocument
      ?.querySelector("canvas")
      ?.removeEventListener("webglcontextlost", onFailure);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pointermove", pointer);
    window.removeEventListener("resize", resize);
    observer.disconnect();
    gsap.ticker.remove(tick);
    trigger.kill();
    lenis.destroy();
    scene?.pause();
    delete frame.dataset.ready;
    frame.removeAttribute("src");
  };
}
