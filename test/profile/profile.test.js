// The side view: which stretches of the path lie inside a volume, and what comes next.
import test from "node:test"; import assert from "node:assert/strict"; import { registerHooks } from "node:module";
registerHooks({ resolve(s, c, next) { return s === "three" ? { url: new URL("../../vendor/three/build/three.module.js", import.meta.url).href, shortCircuit: true } : next(s, c); } });
const { insideAlong, nextAhead } = await import("../../src/profile.js");
const near = (got, want) => { assert.equal(got.length, want.length, JSON.stringify(got)); got.forEach((g, i) => g.forEach((v, k) => assert.ok(Math.abs(v - want[i][k]) < 1e-6, JSON.stringify(got)))); };
const box = [{ x: -100, z: -500 }, { x: 100, z: -500 }, { x: 100, z: -300 }, { x: -100, z: -300 }];

test("a box ahead, behind, around and beside", () => {
  near(insideAlong(box, 0, 0, 0, -1, 1000), [[300, 500]]);
  near(insideAlong(box, 0, 0, 0, 1, 1000), []);
  near(insideAlong(box, 0, -400, 0, -1, 1000), [[0, 100]]);
  near(insideAlong(box, 300, 0, 0, -1, 1000), []);
  near(insideAlong(box, 0, 0, 0, -1, 400), [[300, 400]]);
});
test("the winding of the ring does not matter", () => near(insideAlong([...box].reverse(), 0, 0, 0, -1, 1000), [[300, 500]]));
test("a path through a corner counts it once", () => near(insideAlong([{ x: 0, z: -100 }, { x: 50, z: -150 }, { x: 0, z: -200 }, { x: -50, z: -150 }], 0, 0, 0, -1, 1000), [[100, 200]]));
test("a horseshoe is entered twice", () => near(insideAlong([{ x: -50, z: -100 }, { x: 50, z: -100 }, { x: 50, z: -400 }, { x: -50, z: -400 }, { x: -50, z: -300 }, { x: 20, z: -300 }, { x: 20, z: -200 }, { x: -50, z: -200 }], 0, 0, 0, -1, 1000), [[100, 200], [300, 400]]));

const c = (id, lower, upper) => ({ id, lower, upper });
test("next: the nearest one at this height", () => {
  const A = c("high", 3000, 5000), B = c("low", 0, 1000), C = c("here", 0, 2000);
  assert.deepEqual(nextAhead([{ c: A, from: 100, to: 900 }, { c: B, from: 400, to: 900 }], 500, 0), { c: B, at: 400 });
  assert.equal(nextAhead([{ c: C, from: 0, to: 900 }], 500, 0), null);     // already inside
  assert.equal(nextAhead([{ c: A, from: 100, to: 900 }], 500, 0), null);   // passes under
});
test("next: climbing into a floor, sinking into a ceiling", () => {
  assert.equal(nextAhead([{ c: c("t", 1000, 3000), from: 0, to: 9000 }], 500, 0.1).at, 5000);
  assert.equal(nextAhead([{ c: c("t", 0, 1000), from: 2000, to: 9000 }], 1500, -0.1).at, 5000);
  assert.equal(nextAhead([{ c: c("t", 1000, 3000), from: 0, to: 4000 }], 500, 0.1), null);
});
