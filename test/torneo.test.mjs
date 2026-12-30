// El Inicio del torneo que famili publica por servidor (rama `torneo`, sellado v2): leer, validar, guardar y no mezclar.
import test from "node:test";
import assert from "node:assert/strict";
import { installKino, res, kinoError, fresh } from "./helpers/fake-kino.mjs";
import { sealer } from "./helpers/feeds.mjs";
import { keyOf } from "../src/panels.js";
import { CLASSES, SOFT_CAP, jsonSize, usage, put } from "../src/store.js";

const H = 3600000;
let T = Date.UTC(2026, 11, 29, 12, 30);
const realNow = Date.now;
test.beforeEach(() => { T = Date.UTC(2026, 11, 29, 12, 30); Date.now = () => T; });
test.afterEach(() => { Date.now = realNow; });

const servers = [{ url: "http://a.example", username: "u1", password: "p1" }, { url: "http://b.example", username: "u2", password: "p2" }];
const [A, B] = servers.map(keyOf);
const srvs = (idx) => JSON.stringify({ ts: T, list: servers, idx, ok: true, mig: 1, v: 2 });
const REPO = "/xuper-plugin/kino-plugin-vegetatv/torneo/";
const { sealV2, withCrypto } = sealer();

const card = (n, extra = {}) => ({ id: "vod-" + n, ref: "vod:" + n + ":mkv", title: "Peli " + n, kind: "movie", tmdb: n, poster: "https://image.tmdb.org/t/p/w342/" + n + ".jpg", ...extra });
const torneo = (key, extra = {}) => ({
  v: 1, at: T - 2 * H, serverKey: key,
  estrenos: [card(1, { nota: 8, fama: 1, min: 100 })], duelo: [card(2)],
  cartas: [{ id: "torneos", title: "Torneos", titleEn: "Tournaments", img: "t-1.webp", focus: "50%", ids: [10, 11, 12] }],
  estudios: ["torneos"], peleadores: [{ id: "976", name: "Statham", total: 2, ids: [11, 99] }],
  sagas: [{ id: "s1", title: "Saga", titleEn: "Saga", img: "s.webp", ids: [12, 10] }],
  ponte: null, top10: [], anime: null, caps: [], canales: [{ id: "c1", ref: "live:1", title: "Uno" }], ...extra,
});
const stops = { 10: ["vod:10:mkv", "Diez", 1990, 90, "/10.jpg"], 11: ["vod:11:mkv", "Once", 1991, 95, "/11.jpg"], 12: ["vod:12:mkv", "Doce", 1992, 100, "/12.jpg"] };
const COUNTS = { v: 1, at: T, servers: { [A]: { pelis: 100, series: 20, canales: 30, sagas: 5 }, [B]: { pelis: "x" } } };

// files: { "<path>": body | status | Error }
function world(files, { idx = 0, storage = {} } = {}) {
  const routes = [(url) => {
    const path = new URL(url).pathname;
    if (!path.startsWith(REPO)) return undefined;
    const f = files[path.slice(REPO.length)];
    if (f instanceof Error) return f;
    return f === undefined ? res(404) : typeof f === "number" ? res(f) : res(200, f);
  }];
  const w = installKino({ routes, storage: { srvs: srvs(idx), ...storage } });
  withCrypto(w.kino);
  return w;
}
const file = (key, extra) => ({ [`torneo/${key}.v2.enc.json`]: sealV2(torneo(key, extra)), "servidores.json": COUNTS });
const use = (w, idx) => w.store.set("srvs", srvs(idx));

test("baja, valida, guarda y lee; la dirección lleva la hora", async () => {
  const w = world(file(A));
  const tn = await fresh("torneo.js");
  assert.equal(tn.readTorneo(), null);
  assert.equal(tn.torneoStale(), true);
  assert.equal(await tn.refreshTorneo(), true);
  assert.equal(tn.readTorneo().estrenos[0].title, "Peli 1");
  assert.equal(tn.torneoStale(), false);
  assert.ok(w.requests.some((r) => r.url === `https://raw.githubusercontent.com${REPO}torneo/${A}.v2.enc.json?v=${Math.floor(T / H)}`), w.requests[0].url);
  assert.ok(w.store.has("torneo:v2:" + A));
  for (const n of ["t-1.webp", "img/t-1.webp"]) assert.equal(tn.imgUrl(n), `https://raw.githubusercontent.com${REPO}img/t-1.webp`);
  assert.equal(tn.imgUrl("/abc.jpg"), "https://image.tmdb.org/t/p/w780/abc.jpg");
  assert.equal(tn.imgUrl("https://x.example/y.png"), "https://x.example/y.png");
  assert.deepEqual(tn.countsOf(A), { pelis: 100, series: 20, canales: 30, sagas: 5 });
  assert.equal(tn.countsOf(B), null);
  assert.equal(tn.countsOf("nadie"), null);
  const n = w.requests.length;
  assert.equal(await tn.refreshTorneo(), false, "fresco: ni pide");
  assert.equal(w.requests.length, n);
  T += 7 * H;
  assert.equal(tn.torneoStale(), true);
  assert.equal(await tn.refreshTorneo(), false, "lo mismo publicado: no cambió");
});

test("un archivo de otro servidor se rechaza", async () => {
  world({ [`torneo/${A}.v2.enc.json`]: sealV2(torneo(B)) });
  const tn = await fresh("torneo.js");
  assert.equal(await tn.refreshTorneo(), false);
  assert.equal(tn.readTorneo(), null);
});

test("una copia no caduca: vieja se acepta si no hay otra, y una publicación más vieja no la pisa", async () => {
  const w = world(file(A, { at: T - 365 * 24 * H }));
  const tn = await fresh("torneo.js");
  await tn.refreshTorneo();
  assert.ok(tn.readTorneo(), "de hace un año, sin nada mejor");
  T += 365 * 24 * H;
  assert.ok(tn.readTorneo(), "envejece guardada");
  const saved = w.store.get("torneo:v2:" + A);
  const older = world(file(A, { at: 1000, estrenos: [card(60)] }), { storage: { ["torneo:v2:" + A]: saved } });
  const tn2 = await fresh("torneo.js");
  await tn2.refreshTorneo();
  assert.equal(tn2.readTorneo().estrenos[0].id, "vod-1");
  assert.equal(older.store.get("torneo:v2:" + A), saved);
});

test("dañado: null y sin lanzar (archivo, sobre y copia guardada)", async () => {
  for (const body of ["no es json", "{}", sealV2({ v: 9 }), sealV2(torneo(A, { estrenos: "x", cartas: 5 })), 500, kinoError("network", "x")]) {
    world({ [`torneo/${A}.v2.enc.json`]: body, "servidores.json": "nada" });
    const tn = await fresh("torneo.js");
    assert.equal(await tn.refreshTorneo(), false, String(body).slice(0, 20));
    assert.equal(tn.readTorneo(), null);
    assert.equal(tn.countsOf(A), null);
  }
  for (const raw of ["{", "null", "{}", JSON.stringify({ got: T, t: null }), JSON.stringify({ got: T, t: { v: 1 } })]) {
    world({}, { storage: { "torneo:v1": raw } });
    const tn = await fresh("torneo.js");
    assert.equal(tn.readTorneo(), null, raw);
    assert.equal(tn.torneoStale(), true);
  }
});

test("las formas malas vacían su sección; un título sin id, ref, title o póster https se descarta", async () => {
  world(file(A, {
    estrenos: [card(1), card(2, { id: "" }), card(3, { ref: undefined }), card(4, { title: 7 }), card(5, { poster: "http://x/y.jpg" }), null],
    duelo: {}, cartas: [{ id: "a" }, null], peleadores: "no", sagas: [{ id: "s", title: "S", img: "s", ids: "1" }],
    ponte: { saga: "S", estreno: {}, ids: [1], min: 3 }, top10: [card(1)], anime: { page: { es: "a", en: "b" }, items: [card(1)] },
    caps: [card(8, { ep: "T1 E1" })], canales: [{ id: "c" }, { id: "c2", ref: "live:2", title: "Dos" }],
  }));
  const tn = await fresh("torneo.js");
  await tn.refreshTorneo();
  const t = tn.readTorneo();
  assert.deepEqual(t.estrenos.map((c) => c.id), ["vod-1"]);
  for (const k of ["duelo", "cartas", "peleadores", "sagas", "top10", "estudios"].filter((k) => k !== "estudios")) assert.deepEqual(t[k], [], k);
  assert.equal(t.ponte, null);
  assert.equal(t.anime, null);
  assert.equal(t.caps.length, 1);
  assert.deepEqual(t.canales.map((c) => c.id), ["c2"]);
});

test("sin estrenos ni cartas, null", async () => {
  world(file(A, { estrenos: [], cartas: [] }));
  const tn = await fresh("torneo.js");
  await tn.refreshTorneo();
  assert.equal(tn.readTorneo(), null);
});

test("sin red usa la copia guardada", async () => {
  const w = world(file(A));
  await (await fresh("torneo.js")).refreshTorneo();
  const saved = w.store.get("torneo:v2:" + A);
  T += 7 * H;
  world({}, { storage: { ["torneo:v2:" + A]: saved } });
  const tn = await fresh("torneo.js");
  assert.equal(tn.torneoStale(), true);
  assert.equal(await tn.refreshTorneo(), false);
  assert.equal(tn.readTorneo().estrenos[0].id, "vod-1");
});

test("cambiar de servidor no mezcla, ni a mitad de una carga", async () => {
  const w = world({ ...file(A), [`torneo/${B}.v2.enc.json`]: sealV2(torneo(B, { estrenos: [card(50)] })) });
  const tn = await fresh("torneo.js");
  await tn.refreshTorneo();
  use(w, 1);
  assert.equal(tn.readTorneo(), null);
  assert.equal(tn.torneoStale(), true);
  assert.equal(await tn.refreshTorneo(), true);
  assert.equal(tn.readTorneo().estrenos[0].id, "vod-50");
  use(w, 0);
  assert.equal(tn.readTorneo().estrenos[0].id, "vod-1", "una copia por servidor: la suya");
  use(w, 1);
  assert.equal(tn.readTorneo().estrenos[0].id, "vod-50");
  use(w, 0);
  T += 7 * H;
  const slow = tn.refreshTorneo();
  use(w, 1);
  assert.equal(await slow, false);
  assert.equal(tn.readTorneo().estrenos[0].id, "vod-50");
});

test("si la copia no cabe en 48 KB queda solo en memoria", async () => {
  let noise = "";
  for (let i = 0; noise.length < 60000; i++) noise += (Math.imul(i + 1, 2654435761) >>> 0).toString(36); // no se comprime
  const w = world(file(A, { estrenos: Array.from({ length: 10 }, (_, i) => card(i, { title: noise.slice(i * 6000, i * 6000 + 6000) })) }));
  const tn = await fresh("torneo.js");
  assert.equal(await tn.refreshTorneo(), true);
  assert.equal(tn.readTorneo().estrenos.length, 10);
  assert.ok(!w.store.has("torneo:v2:" + A));
});

test("caminoOf junta la carta, el peleador o la saga con las paradas, en el orden de ids", async () => {
  const w = world({ ...file(A), [`caminos/${A}.v2.enc.json`]: sealV2({ v: 1, at: T, serverKey: A, stops }) });
  const tn = await fresh("torneo.js");
  await tn.refreshTorneo();
  assert.equal(tn.caminoOf("torneos"), null, "sin caminos cargados");
  assert.equal(await tn.loadCaminos(), true);
  const n = w.requests.length;
  assert.equal(await tn.loadCaminos(), true);
  assert.equal(w.requests.length, n, "una vez");
  const c = tn.caminoOf("torneos");
  assert.deepEqual([c.id, c.title, c.titleEn, c.img], ["torneos", "Torneos", "Tournaments", `https://raw.githubusercontent.com${REPO}img/t-1.webp`]);
  assert.deepEqual(c.stops.map((s) => s.tmdb), [10, 11, 12]);
  assert.deepEqual(c.stops[0], { id: "vod-10", kind: "movie", tmdb: 10, ref: "vod:10:mkv", title: "Diez", year: 1990, min: 90, poster: "https://image.tmdb.org/t/p/w342/10.jpg" });
  assert.deepEqual(tn.caminoOf("s1").stops.map((s) => s.tmdb), [12, 10]);
  const p = tn.caminoOf("976");
  assert.deepEqual([p.title, p.stops.map((s) => s.tmdb)], ["Statham", [11]], "la parada que falta se salta");
  assert.equal(p.img, null);
  assert.equal(tn.caminoOf("nada"), null);
  use(w, 1);
  assert.equal(tn.caminoOf("torneos"), null);
  assert.equal(await tn.loadCaminos(), false, "B no tiene archivo");
});

test("la lista completa de sagas llega con los caminos; head e img salen como dirección", async () => {
  const full = [
    { id: "s1", title: "Saga", titleEn: "Saga", img: "/c.jpg", head: "/h.jpg", ids: [12, 10] },
    { id: "s2", title: "Otra", img: "/o.jpg", ids: [11] },
    { id: "mala", title: "Sin paradas", ids: "1" }, null,
  ];
  const w = world({
    ...file(A, { peleadores: [{ id: "976", name: "Statham", total: 2, ids: [11], faceG: "p-976-g.webp" }] }),
    [`caminos/${A}.v2.enc.json`]: sealV2({ v: 1, at: T, serverKey: A, stops, sagas: full }),
  });
  const tn = await fresh("torneo.js");
  assert.deepEqual(tn.allSagas(), []);
  await tn.refreshTorneo();
  assert.deepEqual(tn.allSagas().map((s) => s.id), ["s1"], "sin caminos, las del Inicio");
  await tn.loadCaminos();
  assert.deepEqual(tn.allSagas().map((s) => [s.id, s.titleEn]), [["s1", "Saga"], ["s2", "Otra"]]);
  const s1 = tn.caminoOf("s1");
  assert.deepEqual([s1.head, s1.img], ["https://image.tmdb.org/t/p/w780/h.jpg", "https://image.tmdb.org/t/p/w780/c.jpg"]);
  assert.deepEqual([tn.caminoOf("s2").head, tn.caminoOf("s2").stops.map((s) => s.tmdb)], [null, [11]]);
  const p = tn.caminoOf("976");
  assert.deepEqual([p.head, p.img], [null, `https://raw.githubusercontent.com${REPO}img/p-976-g.webp`]);
  use(w, 1);
  assert.deepEqual(tn.allSagas(), []);
});

test("un caminos sin sagas, o con sagas malas, sirve igual", async () => {
  for (const extra of [{}, { sagas: "x" }, { sagas: [{ id: "z" }] }]) {
    world({ ...file(A), [`caminos/${A}.v2.enc.json`]: sealV2({ v: 1, at: T, serverKey: A, stops, ...extra }) });
    const tn = await fresh("torneo.js");
    await tn.refreshTorneo();
    assert.equal(await tn.loadCaminos(), true);
    assert.deepEqual(tn.allSagas().map((s) => s.id), ["s1"]);
    assert.equal(tn.caminoOf("s1").stops.length, 2);
  }
});

test("caminos de otro servidor no sirven", async () => {
  world({ [`caminos/${A}.v2.enc.json`]: sealV2({ v: 1, serverKey: B, stops }) });
  assert.equal(await (await fresh("torneo.js")).loadCaminos(), false);
});

test("guardar el Inicio con el almacenamiento casi lleno no expulsa lo visto hace poco", async () => {
  installKino();
  const fill = (key, kb) => { T += 1000; assert.equal(put(key, "x".repeat(kb * 1024)), true, key); };
  fill("recent:v1", 25); // lo más viejo: lo primero en salir si se pudiera expulsar
  fill("cats:a", 58);
  fill("vinfo:a", 29);
  fill("tmdb:a", 23);
  fill("homeSnap:a", 23);
  fill("avail:v1", 15);
  fill("torneo:v1", 40);
  assert.ok(usage().total <= SOFT_CAP);
  assert.ok(globalThis.kino.storage.get("recent:v1"), "recent:v1 sigue");
});

test("las clases: torneo 48 KB, vistas 12 KB que no se expulsa, homeSnap 24 KB; lo que no se expulsa cabe de sobra", () => {
  assert.equal(CLASSES.torneo.budget, 48 * 1024);
  assert.equal(CLASSES.vistas.budget, 12 * 1024);
  assert.equal(CLASSES.vistas.keep, true);
  assert.equal(CLASSES.homeSnap.budget, 24 * 1024);
  const kept = Object.values(CLASSES).filter((c) => c.keep).reduce((n, c) => n + c.budget, 0);
  assert.ok(kept + CLASSES.torneo.budget + CLASSES.cats.budget < SOFT_CAP);
});
