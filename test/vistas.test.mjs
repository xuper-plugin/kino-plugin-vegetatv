import test from "node:test";
import assert from "node:assert/strict";
import { installKino, fresh } from "./helpers/fake-kino.mjs";
import { classOf, put, usage, CLASSES } from "../src/store.js";

const D = 86400000;
let T = Date.UTC(2026, 11, 29, 12);
const realNow = Date.now;
test.beforeEach(() => { T = Date.UTC(2026, 11, 29, 12); Date.now = () => T; });
test.afterEach(() => { Date.now = realNow; });

const stops = [10, 11, 12, 13].map((tmdb, i) => ({ tmdb, min: 100 + i }));

test("marcar, desmarcar hacia adelante y el avance", async () => {
  installKino();
  const v = await fresh("vistas.js");
  assert.equal(classOf("vistas:v1"), "vistas");
  assert.equal(v.isSeen(10), false);
  v.markSeen(12);
  assert.deepEqual([v.isSeen(12), v.isSeen(10)], [true, false], "sin lista, solo esa");
  v.markSeen(12, stops);
  assert.deepEqual([10, 11, 12, 13].map(v.isSeen), [true, true, true, false]);
  assert.deepEqual(v.progressOf(stops), { seen: 3, total: 4, now: stops[3], left: 103, done: false });
  v.unmarkFrom(stops, 11);
  assert.deepEqual([10, 11, 12, 13].map(v.isSeen), [true, false, false, false]);
  assert.deepEqual(v.progressOf(stops), { seen: 1, total: 4, now: stops[1], left: 306, done: false });
  v.markSeen(13, stops);
  assert.deepEqual(v.progressOf(stops), { seen: 4, total: 4, now: null, left: 0, done: true });
  v.unmarkFrom(stops, 10);
  v.markSeen(12);
  assert.equal(v.progressOf(stops).left, 100 + 101 + 103, "una posterior ya vista no cuenta");
  assert.equal(v.progressOf([]).done, false);
});

test("la 601.ª vista expulsa la más antigua, y las 600 caben en su clase", async () => {
  const { store } = installKino();
  const v = await fresh("vistas.js");
  for (let i = 0; i < 601; i++) { T += D; v.markSeen(1600000 - i); }
  assert.equal(v.isSeen(1600000), false, "la primera");
  assert.equal(v.isSeen(1599999), true);
  assert.equal(v.isSeen(1599400), true);
  assert.equal(Object.keys(JSON.parse(store.get("vistas:v1"))).length, 600);
  v.setPending("torneos", 1599400);
  assert.ok(usage().byClass.vistas <= CLASSES.vistas.budget);
  assert.equal(Object.keys(JSON.parse(store.get("vistas:v1"))).length, 600);
  v.markSeen(5);
  assert.equal(v.isSeen(5), true, "la nueva no es la que sale, aunque sea del mismo día");
});

test("el avance es el mismo en dos servidores y sobrevive al relleno de otras clases", async () => {
  const { store } = installKino({ storage: { srvs: JSON.stringify({ idx: 0, list: [] }) } });
  const v = await fresh("vistas.js");
  v.markSeen(10);
  store.set("srvs", JSON.stringify({ idx: 1, list: [] }));
  assert.equal((await fresh("vistas.js")).isSeen(10), true);
  for (let i = 0; i < 30; i++) put("cats:vod:s" + i, "x".repeat(20000));
  assert.ok(store.has("vistas:v1"));
});

test("pendiente: se guarda y caduca a las 24 h", async () => {
  installKino();
  const v = await fresh("vistas.js");
  assert.equal(v.pending(), null);
  v.setPending("torneos", 11);
  assert.deepEqual(v.pending(), { id: "torneos", tmdb: 11 });
  v.clearPending();
  assert.equal(v.pending(), null);
  v.setPending("torneos", 11);
  T += 25 * 3600000;
  assert.equal(v.pending(), null);
});

test("lo dañado no lanza", async () => {
  installKino({ storage: { "vistas:v1": "[", "vistas:p": "{" } });
  const v = await fresh("vistas.js");
  assert.equal(v.isSeen(1), false);
  assert.equal(v.pending(), null);
  v.markSeen(1);
  assert.equal(v.isSeen(1), true);
});
