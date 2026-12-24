import { formations as waypoints } from "./waypoints";
// Positions along the camera path, in viewport heights after the opening.
export const stops = [1.4, 4.2, 7.1, 9.9, 12.7, 15.6, 18.5, 21.3, 24.1, 27];

function ring(x: number, y: number, r: number) {
  return (
    "M" +
    (x - r) +
    " " +
    y +
    "a" +
    r +
    " " +
    r +
    " 0 1 0 " +
    2 * r +
    " 0a" +
    r +
    " " +
    r +
    " 0 1 0 " +
    -2 * r +
    " 0"
  );
}

function drop(x: number, y: number, r: number) {
  return `M${x} ${y - r * 1.65} C${x - r * 0.31} ${y - r} ${x - r} ${y - r * 0.48} ${x - r} ${y + 0.06 * r} a${r} ${r} 0 0 0 ${r * 2} 0 C${x + r} ${y - r * 0.48} ${x + r * 0.31} ${y - r} ${x} ${y - r * 1.65}Z`;
}

// Guides only. The renderer never strokes or fills these paths. Every point
// drawn on screen has its own depth, colour, brightness and flight path.
const designs = [
  // Bib tap with a cross handle, threaded spout and falling drop.
  [
    "M8 33Q4 33 4 37V62Q4 66 8 66H13V33Z",
    "M13 41H27L34 35H52L59 41H71Q91 41 91 61V64H74V61Q74 56 68 56H59Q43 73 27 56H13",
    "M34 35V30H52V35",
    "M40 30V20H46V30",
    "M39 14Q43 7 47 14L61 12Q68 12 67 18Q66 22 61 21L47 19Q43 24 39 19L25 21Q19 21 19 16Q19 11 25 12Z",
    "M72 64H93V70H72Z",
    drop(82.5, 87, 6.5),
  ],
  // Fractured pipe and water spraying from the break.
  [
    "M3 39H12V73H3Z",
    "M12 43H45L39 51L46 57L40 63L43 69H12",
    "M97 39H88V73H97Z",
    "M88 43H56L51 50L59 56L52 62L56 69H88",
    "M48 37Q43 19 29 27",
    "M53 36Q61 13 75 25",
    "M50 30L50 21",
    drop(50, 13, 3.3),
    drop(48, 85, 6),
    "M26 33L21 36",
    "M77 31L81 35",
  ],
  // Drop above expanding ripples.
  [
    drop(50, 49, 24),
    "M34 51Q35 60 45 64",
    "M24 69C-12 77 11 90 50 90S112 77 76 69",
    "M32 74C10 78 30 83 50 83S90 78 68 74",
  ],
  // Phone camera evidence.
  [
    "M16 27H31L38 16H62L69 27H84Q94 27 94 37V73Q94 83 84 83H16Q6 83 6 73V37Q6 27 16 27Z",
    ring(50, 53, 22),
    ring(50, 53, 14),
    "M42 52Q43 46 49 45",
    ring(81, 39, 3),
    "M13 27V22H24V27",
  ],
  // Reported water point.
  [
    "M50 88C42 76 17 55 17 36A33 33 0 0 1 83 36C83 55 58 76 50 88Z",
    drop(50, 40, 13),
    "M34 82C3 87 23 94 50 94S97 87 66 82",
  ],
  // Raised water tank with legs and cross braces.
  [
    "M14 26L50 6L86 26Z",
    "M19 26V57L35 69H65L81 57V26",
    "M19 57H81",
    "M29 65L23 95H30L36 69",
    "M71 65L77 95H70L64 69",
    "M36 70L70 93",
    "M64 70L30 93",
    drop(50, 43, 8),
  ],
  // Pressure gauge with two pipe fittings.
  [
    ring(50, 42, 34),
    ring(50, 42, 27),
    "M45 76V83H55V76",
    "M9 80H16V96H9Z",
    "M84 80H91V96H84Z",
    "M16 83H84",
    "M16 93H84",
    ring(50, 42, 4),
    "M53 39L65 27",
    "M50 20V24",
    "M28 42H32",
    "M68 42H72",
    "M34 26L37 29",
    "M43 58H57",
  ],
  // Open jaw wrench.
  [
    "M65 9Q51 12 48 25Q46 31 48 39L12 75Q4 84 13 91Q20 97 27 90L63 54C80 59 96 44 91 27L76 42L62 38L58 24L73 9Q69 8 65 9Z",
    ring(20, 83, 4.4),
    "M32 71L53 50",
  ],
  // Repair verified.
  [
    "M50 5Q69 17 87 18V43Q86 76 50 95Q14 76 13 43V18Q31 17 50 5Z",
    "M29 48L44 63L72 35",
    "M29 48L35 42L44 51L66 29L72 35",
  ],
  // Paani Alert wave inside a droplet.
  [
    "M50 4C42 20 15 42 15 60A35 35 0 0 0 85 60C85 42 58 20 50 4Z",
    "M23 58C45 68 52 35 77 54C56 48 48 83 23 58Z",
    "M29 72C49 82 61 53 77 61C73 86 44 94 29 72Z",
  ],
];

type Spark = {
  x: number;
  y: number;
  depth: number;
  spreadX: number;
  spreadY: number;
  energy: number;
  scale: number;
  tint: number;
  beacon: boolean;
};

export function createConstellations(random: () => number) {
  const guide = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const normal = () => random() + random() + random() - 1.5;
  return designs.map((paths, index) => {
    const stars: Spark[] = [];
    for (const d of paths) {
      guide.setAttribute("d", d);
      const length = guide.getTotalLength();
      const knots = Math.max(2, Math.round(length / 6.8));
      const count = knots * 6;
      for (let j = 0; j < count; j++) {
        const node = j % 6 === 0;
        const p = guide.getPointAtLength(
          (length * (j + (node ? 0 : normal() * 0.68))) / count,
        );
        const x = (p.x - 50) / 100,
          y = (p.y - 50) / 100;
        const depth =
          0.037 * Math.sin(x * 8 + index) +
          0.025 * Math.cos(y * 9) +
          normal() * 0.018;
        const beacon = node && random() < 0.16;
        const energy = node ? 1.15 + random() * 0.6 : 0.58 + random() * 0.54;
        stars.push({
          x: x + normal() * 0.004,
          y: y + normal() * 0.004,
          depth,
          spreadX: normal(),
          spreadY: normal(),
          energy,
          scale: beacon
            ? 1.75
            : node
              ? 1.1 + random() * 0.35
              : 0.38 + random() * 0.46,
          tint: random() < 0.42 ? 1 : 0,
          beacon,
        });
        // A fine dust halo with more spatial depth than the bright backbone.
        for (let i = 0; i < 3; i++) {
          const spread = i === 0 ? 0.055 : 0.017;
          stars.push({
            x: x + normal() * spread,
            y: y + normal() * spread,
            depth: depth + normal() * 0.095,
            spreadX: normal(),
            spreadY: normal(),
            energy: 0.14 + random() * 0.5,
            scale: 0.12 + random() * 0.32,
            tint: i === 0 ? 2 : 0,
            beacon: false,
          });
        }
      }
    }
    return { at: stops[index], stars };
  });
}

type Frame = {
  formations: ReturnType<typeof createConstellations>;
  field: {
    sprite: (
      x: number,
      y: number,
      size: number,
      alpha: number,
      source: Uint8ClampedArray,
    ) => void;
    point: (x: number, y: number, intensity: number, brown: boolean) => void;
  };
  flares: Uint8ClampedArray[];
  ratio: number;
  w: number;
  h: number;
  screen: number;
  tiltX: number;
  tiltY: number;
  roll: number;
  fade: (a: number, b: number, x: number) => number;
};

export function drawConstellations({
  formations,
  field,
  flares,
  ratio,
  w,
  h,
  screen,
  tiltX,
  tiltY,
  roll,
  fade,
}: Frame) {
  if (screen < 0.58) return;
  const short = Math.min(w, h);
  const strength = Math.max(0.8, Math.min(1.35, short / (ratio * 750))) * ratio;
  for (let i = 0; i < formations.length; i++) {
    const { at, stars } = formations[i];
    const delta = screen - at;
    if (delta < -2.22 || delta > 1.4) continue;
    const entry = fade(-2.22, -0.56, delta) * fade(0.58, 1.06, screen);
    const exit = fade(0.46, 1.4, delta);
    const alpha = entry * (1 - exit);
    const scatter = (1 - entry) * 0.25 + exit * exit * 0.65;
    const side = waypoints[i].side === "left" ? 1 : -1;
    const portrait = w < h;
    const distance = 1 - delta * 0.57;
    const sweep = Math.sin((screen + 0.4) * 0.72);
    const yaw = delta * 0.26 + tiltX * 0.55;
    const cx =
      w * (portrait ? 0.5 : 0.5 + side * 0.222) +
      short * (side * delta * 0.084 + sweep * 0.036 - tiltX * 0.14);
    const cy =
      h * (portrait ? (waypoints[i].edge === "top" ? 0.71 : 0.29) : 0.5) +
      short * (0.03 * Math.sin(screen * 1.05) - tiltY * 0.16);
    const turn = roll * 0.42 + delta * 0.057;
    const ca = Math.cos(turn),
      sa = Math.sin(turn);
    const sy = Math.sin(yaw),
      cyaw = Math.cos(yaw);
    for (const s of stars) {
      const x = s.x * cyaw + s.depth * sy + s.spreadX * scatter;
      const y = s.y + s.spreadY * scatter;
      const depth = distance + s.depth * cyaw - s.x * sy;
      if (depth < 0.12) continue;
      const scale =
        (portrait
          ? Math.min(w * 0.73, h * 0.43)
          : Math.min(w * 0.43, h * 0.56)) / depth;
      const px = cx + (x * ca - y * sa) * scale;
      const py = cy + (y * ca + x * sa) * scale;
      if (px < -30 || px > w + 30 || py < -30 || py > h + 30) continue;
      const brightness = alpha * s.energy;
      const size = s.scale * strength * Math.min(1.9, 1 / Math.sqrt(depth));
      if (size < 0.45) {
        field.point(px, py, brightness * size * 2, false);
        continue;
      }
      field.sprite(px, py, 12 * size, brightness, flares[s.tint]);
      if (s.beacon) {
        field.sprite(px, py, 36 * size, brightness * 0.28, flares[0]);
        const length = 8 * size;
        for (let r = 1; r < length; r++) {
          const intensity = brightness * 0.85 * (1 - r / length) ** 3;
          field.point(px + r, py, intensity, false);
          field.point(px - r, py, intensity, false);
          field.point(px, py + r, intensity, false);
          field.point(px, py - r, intensity, false);
        }
      }
    }
  }
}

// Build the colored vertex buffers used by the original constellation shader.
// Sample each outline in the same 9.2-unit box as the source mesh builder.
export function waterModels() {
  const guide = document.createElementNS("http://www.w3.org/2000/svg", "path");
  // Keep the silhouettes apart in portrait view without moving the camera.
  const unit = 0.092 * Math.min(1, Math.max(0.62, innerWidth / innerHeight));
  return designs.map((paths, index) => {
    const colors: number[] = [],
      positions: number[] = [],
      indices: number[] = [];
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    let seed = 500 + index;
    const random = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    function vertex(x: number, y: number, z: number, light: number) {
      [x, y, z].forEach((v, i) => {
        min[i] = Math.min(min[i], v);
        max[i] = Math.max(max[i], v);
      });
      colors.push(light, light, light);
      positions.push(x, y, z);
      return positions.length / 3 - 1;
    }
    for (const d of paths) {
      guide.setAttribute("d", d);
      const length = guide.getTotalLength();
      const count = Math.max(1, Math.round((length * unit) / 0.095));
      let from = guide.getPointAtLength(0);
      for (let i = 1; i <= count; i++) {
        const to = guide.getPointAtLength((length * i) / count);
        // The path camera faces the back of the mesh.
        const x = (50 - from.x) * unit,
          y = (50 - from.y) * unit;
        const dx = (from.x - to.x) * unit,
          dy = (from.y - to.y) * unit;
        const z = (random() - 0.5) * 0.6;
        const light = 2.2 * (0.8 + random() * 0.2);
        const width =
          (0.16 + random() * 0.1) / Math.max(0.001, Math.hypot(dx, dy));
        const a = vertex(x, y, z, light),
          b = vertex(x + dx, y + dy, z + (random() - 0.5) * 0.1, light);
        const c = vertex(
          x + dx * 0.5 - dy * width,
          y + dy * 0.5 + dx * width,
          z,
          0,
        );
        const e = vertex(
          x + dx * 0.5 + dy * width * 0.8,
          y + dy * 0.5 - dx * width * 0.8,
          z,
          0,
        );
        indices.push(a, c, b, a, b, e);
        from = to;
      }
    }
    return {
      indices,
      attributes: [
        { name: "aColor", stride: 3, data: colors },
        { name: "aPos", stride: 3, data: positions },
      ],
      bbCenter: min.map((v, k) => (v + max[k]) / 2),
      bbExtents: min.map((v, k) => (max[k] - v) / 2),
    };
  });
}
