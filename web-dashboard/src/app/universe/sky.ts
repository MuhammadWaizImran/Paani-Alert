import {
  createConstellations,
  drawConstellations,
  stops,
} from "./constellations";
// All distances, including the camera and the specks of dust, are in world units.
const travel = 270,
  far = 65;
const { sin, cos, pow } = Math;
function seeded(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function surface(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return canvas.getContext("2d")!;
}
function smooth(v: number) {
  return v * v * (3 - 2 * v);
}
function fade(a: number, b: number, x: number) {
  return smooth(Math.min(1, Math.max(0, (x - a) / (b - a))));
}

// Turbulence bent by a second, longer wavelength field. The same dust texture
// can be viewed at different depths, orientations and stages of the flight.
function gas(brown: boolean) {
  const random = seeded(7357);
  const grid = Float32Array.from({ length: 65536 }, () => random() - 0.5);
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      a = smooth(x - i),
      b = smooth(y - j);
    const k = i + j * 256;
    return (
      (1 - b) * ((1 - a) * grid[k & 65535] + a * grid[(k + 1) & 65535]) +
      b * ((1 - a) * grid[(k + 256) & 65535] + a * grid[(k + 257) & 65535])
    );
  }
  function fractal(x: number, y: number, octaves: number) {
    let sum = 0,
      amp = 1;
    for (let i = 0; i < octaves; i++) {
      sum += noise(x, y) * amp;
      const next = x * 1.62 - y * 1.28 + 17.1;
      y = y * 1.62 + x * 1.28;
      x = next;
      amp *= 0.575;
    }
    return sum;
  }
  const size = 512,
    ctx = surface(size),
    pixels = ctx.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = (i / size - 0.5) * 2,
        v = (j / size - 0.5) * 2;
      const d = u * u + v * v;
      if (d > 1) continue;
      const warp = fractal(u * 2.8 + 36, v * 2.8, 4);
      const x = u * 5 + warp * 0.84,
        y = v * 5 + fractal(13 + u * 3, v * 3, 4) * 1.15;
      const a = fractal(x + 7, y + 22, 8),
        b = fractal(x * 2 + 8, y * 2 - 9, 6);
      const cloud = pow(Math.max(0, 0.55 + a * 0.73 + b * 0.28), 2);
      const ridge = Math.exp(-Math.abs(a + 0.19 * b) * 10);
      const rift = Math.exp(-Math.abs(warp * 0.52 + v + 0.12 * b) * 10);
      const heat =
        pow(1 - d, 2) * (0.21 + cloud + 0.34 * ridge) * (0.97 - 0.74 * rift);
      const tint = fade(-0.4, 0.4, warp + b * 0.55);
      const k = (j * size + i) * 4;
      pixels.data[k] = heat * (brown ? 98 + 26 * tint : 20 + 21 * tint);
      pixels.data[k + 1] = heat * (brown ? 42 + 31 * tint : 54 + 50 * tint);
      pixels.data[k + 2] = heat * (brown ? 34 + 40 * tint : 144 + 20 * tint);
      pixels.data[k + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return ctx.canvas;
}

function light(color: string, blur: boolean) {
  const ctx = surface(64);
  const lamp = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  lamp.addColorStop(0, blur ? color : "#ffffff");
  lamp.addColorStop(0.085, blur ? color + "ef" : "#ffffff");
  lamp.addColorStop(0.16, blur ? color + "d0" : color + "b0");
  lamp.addColorStop(0.31, color + (blur ? "86" : "36"));
  lamp.addColorStop(0.56, color + (blur ? "32" : "0c"));
  lamp.addColorStop(1, color + "00");
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, 64, 64);
  return ctx.canvas;
}
function grain() {
  const ctx = surface(256),
    pixels = ctx.createImageData(256, 256),
    random = seeded(205);
  for (let k = 0; k < pixels.data.length; k += 4) {
    const n = random();
    pixels.data[k] =
      pixels.data[k + 1] =
      pixels.data[k + 2] =
        n > 0.5 ? 255 : 0;
    pixels.data[k + 3] = Math.round(n > 0.5 ? 22 * (n - 0.5) : 100 * (0.5 - n));
  }
  ctx.putImageData(pixels, 0, 0);
  return ctx.canvas;
}

function pathX(z: number) {
  return 3.1 * sin(z * 0.085) + 1.95 * sin(z * 0.146);
}
function pathY(z: number) {
  return 2.35 * sin(0.099 * z + 0.5) + 1.1 * sin(0.189 * z);
}
type Star = {
  x: number;
  y: number;
  z: number;
  size: number;
  alpha: number;
  tint: number;
  dust: boolean;
};
type Cloud = {
  x: number;
  y: number;
  z: number;
  size: number;
  tilt: number;
  strength: number;
  stretch: number;
};

function createSpace() {
  const random = seeded(748235);
  const signed = () => random() * 2 - 1;
  const normal = () => signed() + signed() + signed();
  const stars: Star[] = [],
    clouds: Cloud[] = [];
  function add(
    x: number,
    y: number,
    z: number,
    size: number,
    alpha: number,
    dust = false,
  ) {
    stars.push({ x, y, z, size, alpha, tint: Math.floor(random() * 3), dust });
  }
  for (let z = 0; z < travel + far; z += 1) {
    const x = pathX(z),
      y = pathY(z);
    for (let i = 0; i < 105; i++) {
      const flare = random();
      add(
        x + signed() * 38,
        y + signed() * 24,
        z + random(),
        0.022 + pow(flare, 5) * 0.125,
        0.16 + 0.84 * random(),
      );
    }
    for (let i = 0; i < 7; i++)
      add(
        x + signed() * 8,
        y + signed() * 6,
        z + random(),
        0.055 + random() * 0.14,
        0.08 + random() * 0.24,
        true,
      );
    if (z % 8 === 0) {
      const tilt = sin(z * 0.135) * 1.4 + z * 0.031;
      clouds.push({
        x: x + signed() * 14,
        y: y + signed() * 8,
        z: z + 4,
        size: 27 + random() * 29,
        tilt,
        strength: 0.31 + random() * 0.55,
        stretch: 0.38 + random() * 0.66,
      });
    }
  }
  // Each region has a tapered arm of interstellar dust.
  // These pass to alternating sides of the camera path as it bends.
  for (let i = 0; i < 13; i++) {
    const z = 25 + i * 24,
      x = pathX(z - 16) + (i % 2 ? -1 : 1) * (3 + random() * 6),
      y = pathY(z - 16) + signed() * 4;
    const tilt = 0.44 + signed() * 1.45;
    clouds.push({ x, y, z, size: 35, tilt, strength: 0.85, stretch: 0.41 });
    for (let j = 0; j < 950; j++) {
      const along = normal() * 6,
        across = normal() * 1.15 + 0.82 * sin(along * 0.54);
      add(
        x + along * cos(tilt) - across * sin(tilt),
        y + along * sin(tilt) + across * cos(tilt),
        z + normal() * 2.4 + along * 0.65,
        0.012 + random() * 0.05,
        0.14 + random() * 0.52,
      );
    }
  }
  stars.sort((a, b) => a.z - b.z);
  return { stars, clouds };
}

// Batch the projected particles into one additive surface. Thousands of
// canvas draw calls per frame are particularly costly on integrated GPUs.
function kernel(canvas: HTMLCanvasElement) {
  const pixels = canvas.getContext("2d")!.getImageData(0, 0, 64, 64).data;
  for (let k = 0; k < pixels.length; k += 4) {
    const alpha = pixels[k + 3] / 255;
    pixels[k] *= alpha;
    pixels[k + 1] *= alpha;
    pixels[k + 2] *= alpha;
  }
  return pixels;
}

function particles() {
  const layer = surface(1);
  let buffer: ImageData,
    pixels: Uint8ClampedArray,
    width = 0,
    height = 0;
  function clear(w: number, h: number) {
    if (w !== width || h !== height) {
      width = layer.canvas.width = w;
      height = layer.canvas.height = h;
      buffer = layer.createImageData(w, h);
      pixels = buffer.data;
    }
    new Uint32Array(pixels.buffer).fill(0xff000000);
  }
  function splat(k: number, a: number, r: number, g: number, b: number) {
    pixels[k] += r * a;
    pixels[k + 1] += g * a;
    pixels[k + 2] += b * a;
  }
  function point(x: number, y: number, intensity: number, brown: boolean) {
    if (x < 0 || y < 0 || x >= width - 1 || y >= height - 1) return;
    const ix = x | 0,
      iy = y | 0,
      dx = x - ix,
      dy = y - iy,
      offset = (iy * width + ix) * 4;
    const r = brown ? 255 : 176,
      g = brown ? 229 : 240,
      b = brown ? 191 : 255;
    splat(offset, intensity * (1 - dx) * (1 - dy), r, g, b);
    splat(offset + 4, intensity * dx * (1 - dy), r, g, b);
    splat(offset + width * 4, intensity * (1 - dx) * dy, r, g, b);
    splat(offset + width * 4 + 4, intensity * dx * dy, r, g, b);
  }
  function sprite(
    x: number,
    y: number,
    size: number,
    alpha: number,
    source: Uint8ClampedArray,
  ) {
    const left = x - size * 0.5,
      top = y - size * 0.5,
      step = 64 / size;
    const x0 = Math.max(0, Math.ceil(left)),
      x1 = Math.min(width, Math.ceil(left + size));
    const y0 = Math.max(0, Math.ceil(top)),
      y1 = Math.min(height, Math.ceil(top + size));
    for (let j = y0; j < y1; j++) {
      const row = (((j - top) * step) | 0) * 64;
      let k = (j * width + x0) * 4;
      for (let i = x0; i < x1; i++, k += 4) {
        const index = (row + (((i - left) * step) | 0)) * 4;
        if (source[index + 3])
          splat(k, alpha, source[index], source[index + 1], source[index + 2]);
      }
    }
  }
  function paint(ctx: CanvasRenderingContext2D) {
    layer.putImageData(buffer, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(layer.canvas, 0, 0);
    ctx.globalCompositeOperation = "source-over";
  }
  return { clear, point, sprite, paint };
}

export function mountSky(
  canvas: HTMLCanvasElement,
  brown: boolean,
  onTravel?: (screens: number) => void,
) {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const palette = brown
    ? ["#ff9e59", "#ffe5bf", "#ffc380"]
    : ["#58aeff", "#b0f0ff", "#778eff"];
  const flares = palette.map((color) => kernel(light(color, false))),
    bokeh = palette.map((color) => kernel(light(color, true)));
  canvas.parentElement?.style.setProperty(
    "--grain",
    "url(" + grain().toDataURL() + ")",
  );
  const fog = surface(1);
  const field = particles();
  const formations = createConstellations(seeded(29538));
  const { stars, clouds } = createSpace();
  const texture = gas(brown);
  let w = 0,
    h = 0,
    focal = 0,
    ratio = 1,
    request = 0,
    last = 0;
  let position = 0,
    target = 0,
    tiltX = 0,
    tiltY = 0,
    aimX = 0,
    aimY = 0;
  function draw() {
    onTravel?.(position * 27);
    const z = position * travel;
    const x = pathX(z) + tiltX,
      y = pathY(z) + tiltY;
    const roll = sin(z * 0.059) * 0.14;
    const pivotX = w / 2 + (pathX(z + 9) - pathX(z)) * focal * -0.018;
    const pivotY = h / 2 + (pathY(z + 9) - pathY(z)) * focal * -0.018;
    const opening = 1 - fade(0, 0.072, position);
    // The cloud pass is soft by design. Sample it at lower resolution during
    // travel and keep the small, sharp particles at display resolution.
    const layer = Math.abs(target - position) > 0.00004 ? fog : ctx;
    layer.save();
    layer.scale(layer.canvas.width / w, layer.canvas.height / h);
    layer.fillStyle = brown ? "#100704" : "#010515";
    layer.fillRect(0, 0, w, h);
    if (opening > 0) {
      layer.globalAlpha = opening;
      layer.fillStyle = brown ? "#230f09" : "#05132a";
      layer.fillRect(0, 0, w, h);
      layer.globalAlpha = 1;
    }
    layer.translate(pivotX, pivotY);
    layer.rotate(roll);
    layer.globalCompositeOperation = "lighter";
    for (const c of clouds) {
      const depth = c.z - z;
      if (depth < 4 || depth > far) continue;
      const scale = focal / depth,
        diameter = c.size * scale;
      layer.save();
      layer.globalAlpha =
        c.strength *
        fade(4, 18, depth) *
        fade(far, 33, depth) *
        (brown ? 0.34 : 0.61) *
        (1 - opening * (brown ? 0.58 : 0.18));
      layer.translate((c.x - x) * scale, (c.y - y) * scale);
      layer.rotate(c.tilt);
      layer.drawImage(
        texture,
        -diameter / 2,
        (-diameter * c.stretch) / 2,
        diameter,
        diameter * c.stretch,
      );
      layer.restore();
    }
    layer.restore();
    if (layer === fog) ctx.drawImage(fog.canvas, 0, 0, w, h);
    field.clear(w, h);
    const ca = cos(roll),
      sa = sin(roll);

    const margin = 45 * ratio;

    let start = 0,
      end = stars.length;
    while (start < end) {
      const mid = (start + end) >>> 1;
      if (stars[mid].z < z + 0.55) start = mid + 1;
      else end = mid;
    }
    for (let i = start; i < stars.length; i++) {
      const s = stars[i],
        depth = s.z - z;
      if (depth > far) break;
      if (depth < 0.55) continue;
      const scale = focal / depth;
      const dx = s.x - x,
        dy = s.y - y;
      const sx = (dx * ca - dy * sa) * scale,
        sy = (dx * sa + dy * ca) * scale;
      if (
        sx < -pivotX - margin ||
        sx > w - pivotX + margin ||
        sy < -pivotY - margin ||
        sy > h - pivotY + margin
      )
        continue;
      const size = s.size * scale;
      const alpha =
        s.alpha *
        fade(far, 28, depth) *
        fade(0.55, 3, depth) *
        (1 - opening * (brown ? 0.79 : 0.4)) *
        0.85;
      if (alpha < 0.025) continue;
      const px = sx + pivotX - 0.5,
        py = sy + pivotY - 0.5;
      if (size < 1.45 * ratio && !s.dust) {
        const dot = Math.max(ratio * 0.74, size);
        field.point(
          px,
          py,
          alpha *
            Math.min(0.92, (size / ratio) * 0.82) *
            Math.min(1.7, dot * dot),
          brown,
        );
      } else {
        const soft = s.dust ? 1 : fade(8 * ratio, 17 * ratio, size);
        if (soft < 1)
          field.sprite(
            px,
            py,
            Math.min(90 * ratio, Math.max(7 * ratio, size * 5.2)),
            alpha * (1 - soft),
            flares[s.tint],
          );
        if (soft > 0)
          field.sprite(
            px,
            py,
            Math.min(90 * ratio, Math.max(7 * ratio, size * 2.1)),
            alpha * soft * 0.62,
            bokeh[s.tint],
          );
      }
    }
    if (!brown)
      drawConstellations({
        formations,
        field,
        flares,
        ratio,
        w,
        h,
        screen: position * 27,
        tiltX,
        tiltY,
        roll,
        fade,
      });
    field.paint(ctx);
  }
  function update(time: number) {
    request = 0;
    const dt = last ? Math.max(1, Math.min(64, time - last)) : 16;
    last = time;
    const k = 1 - Math.exp(-dt / 128);
    position += (target - position) * k;
    tiltX += (aimX - tiltX) * k;
    tiltY += (aimY - tiltY) * k;
    if (Math.abs(target - position) < 0.000002) position = target;
    if (Math.abs(aimX - tiltX) + Math.abs(aimY - tiltY) <= 0.001) {
      tiltX = aimX;
      tiltY = aimY;
    }
    draw();
    if (
      position !== target ||
      Math.abs(aimX - tiltX) + Math.abs(aimY - tiltY) > 0.001
    )
      wake();
  }
  function wake() {
    if (!request) request = requestAnimationFrame(update);
  }
  function scroll() {
    const range = canvas.parentElement!.offsetHeight - innerHeight;
    target =
      range <= 0
        ? 0
        : Math.min(
            1,
            Math.max(
              0,
              Math.min(window.scrollY, canvas.parentElement!.offsetHeight) /
                range,
            ),
          );
    if (reduced.matches) {
      // Keep each constellation accessible without the moving camera.
      const screens = target * 27;
      const stop = [0, ...stops].reduce((a, b) =>
        Math.abs(b - screens) < Math.abs(a - screens) ? b : a,
      );
      target = position = stop / 27;
    }
    wake();
  }
  function resize() {
    ratio = Math.min(
      devicePixelRatio || 1,
      1.8,
      Math.sqrt(2200000 / (innerWidth * innerHeight)),
    );
    w = canvas.width = Math.round(innerWidth * ratio);
    h = canvas.height = Math.round(innerHeight * ratio);
    focal = Math.min(h * 0.95, w * 1.11);
    const fogScale = Math.min(1, Math.sqrt(158000 / (w * h)));
    fog.canvas.width = Math.ceil(w * fogScale);
    fog.canvas.height = Math.ceil(h * fogScale);
    scroll();
    position = target;
    draw();
  }
  function move(e: PointerEvent) {
    if (reduced.matches || e.pointerType !== "mouse") return;
    aimX = (e.clientX / innerWidth - 0.5) * 0.31;
    aimY = (e.clientY / innerHeight - 0.5) * 0.23;
    wake();
  }
  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("scroll", scroll, { passive: true });
  window.addEventListener("pointermove", move, { passive: true });
  reduced.addEventListener("change", resize);
  return () => {
    cancelAnimationFrame(request);
    window.removeEventListener("resize", resize);
    window.removeEventListener("scroll", scroll);
    window.removeEventListener("pointermove", move);
    reduced.removeEventListener("change", resize);
  };
}
