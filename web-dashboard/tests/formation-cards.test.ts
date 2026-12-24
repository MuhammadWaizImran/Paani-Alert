import { test } from "node:test";
import assert from "node:assert/strict";
import { stops } from "../src/app/universe/constellations";
import { cardProgress, centers, formations } from "../src/app/universe/waypoints";

for (const [mode, points] of [
  ["WebGL", centers],
  ["Canvas", stops.map((stop) => stop / 27)],
] as const) {
  test(`${mode} shows a single matching card at each formation and keeps the header clear`, () => {
    const active = (progress: number) =>
      points.flatMap((_, index) =>
        Math.abs(cardProgress(progress, index, points)) < 1 - 1e-8 ? [index] : [],
      );
    assert.equal(points.length, formations.length);
    assert.deepEqual(active(0), []);
    for (let i = 0; i < points.length; i++) {
      assert.deepEqual(active(points[i]), [i]);
      assert.equal(cardProgress(points[i], i, points), 0);
    }
    for (let step = 0; step <= 1000; step++) {
      assert.ok(active(step / 1000).length <= 1);
    }
    assert.deepEqual(active(1), [formations.length - 1]);
  });
}
