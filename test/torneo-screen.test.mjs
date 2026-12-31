// El Inicio "El torneo" conectado al plugin: cuándo se usa, qué carga, qué reciben las vistas y qué hace cada evento.
// Las vistas se reemplazan por espías (VIEWS): aquí no se prueba su dibujo.
import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { installKino, res, kinoError, fresh, param } from "./helpers/fake-kino.mjs";
import { sealer } from "./helpers/feeds.mjs";
import { keyOf } from "../src/panels.js";
import { resetTorneo } from "../src/torneo.js";
import { isSeen, pending } from "../src/vistas.js";
import { countNodes, depthOf } from "../src/ui/scene.js";
import { checkScreenTree, checkScreenAnswer } from "../sdk/screen.mjs";

const servers = [{ url: "http://a.example", username: "u1", password: "p1", name: "🇲🇽" }, { url: "http://b.example", username: "u2", password: "p2", name: "🇪🇸" }];
const [A, B] = servers.map(keyOf);
const { sealV2, withCrypto } = sealer();
const card = (n, extra = {}) => ({ id: "vod-" + n, ref: "vod:" + n + ":mkv", title: "Peli " + n, kind: "movie", tmdb: n, poster: "https://image.tmdb.org/t/p/w342/" + n + ".jpg", ...extra });
const torneo = (key) => ({
  v: 1, at: Date.now() - 3600000, serverKey: key,
  estrenos: [card(1)], duelo: [card(2), card(3), card(4), card(5)],
  cartas: [{ id: "torneos", title: "Torneos " + key, titleEn: "T", img: "t.webp", ids: [10, 11, 12] }, { id: "robos", title: "Robos", img: "r.webp", ids: [11] }],
  estudios: [], peleadores: [{ id: "976", name: "Statham", ids: [11] }], sagas: [], ponte: null, top10: [], anime: null, caps: [], canales: [],
});
const stops = { 10: ["vod:10:mkv", "Diez", 1990, 90, "/10.jpg"], 11: ["vod:11:mkv", "Once", 1991, 95, "/11.jpg"], 12: ["vod:12:mkv", "Doce", 1992, 100, "/12.jpg"] };

const PHONE = { device: "phone", caps: ["immersive"], insets: { top: 24 }, lang: "es" };
const TVDEV = { device: "tv", caps: ["focusDetails"], lang: "es" };
const CONFIG = "kino-assets/main/config.json";

// files: { "torneo/<key>": bool, caminos: bool }; cats: category names of the panel; gone: stream ids the panel lost
// The catalog keeps the categories per server across worlds: every world has the same ones.
const CATS = ["Netflix", "Terror", "Infantil"];
async function world({ has, caminos = true, gone = [], idx = 0, telegram = false, onTorneo, torneo: content = torneo, stops: paradas = stops, list = servers } = {}) {
  resetTorneo();
  has = has || list.map(keyOf);
  const net = { caminos, down: null }; // what a test changes while it runs
  const routes = [(url) => {
    const u = new URL(url);
    if (u.hostname === "raw.githubusercontent.com") {
      if (url.includes(CONFIG)) return telegram ? res(200, { telegram: { enabled: true, welcome: false, button: true, welcomeVersion: 1, url: "https://t.me/x", imageTv: "https://a.co/t.jpg", imagePhone: "https://a.co/p.jpg", exclude: [] } }) : res(404);
      const m = /\/torneo\/(torneo|caminos)\/([^/.]+)\.v2\.enc\.json$/.exec(u.pathname);
      if (m && m[1] === "torneo") { if (onTorneo) onTorneo(); return has.includes(m[2]) ? res(200, sealV2(content(m[2]))) : res(404); }
      if (m) return net.caminos ? res(200, sealV2({ v: 1, serverKey: m[2], stops: paradas })) : res(503);
      return res(404);
    }
    if (!/\.example$/.test(u.hostname)) return undefined;
    if (u.hostname === net.down) return kinoError("network", "down");
    const a = param(url, "action");
    if (!a) return res(200, { user_info: { auth: 1 } });
    if (a.endsWith("_categories")) return res(200, CATS.map((n, i) => ({ category_id: String(900 + i), category_name: n })));
    if (a === "get_vod_info") { const id = param(url, "vod_id"); return res(200, gone.includes(id) ? { info: [], movie_data: [] } : { info: {}, movie_data: { stream_id: Number(id), name: "Peli " + id, container_extension: "mkv" } }); }
    return res(200, [{ stream_id: 7, series_id: 7, name: "Algo" }]);
  }];
  const w = installKino({ routes, storage: {
    srvs: JSON.stringify({ ts: Date.now(), list, idx, ok: true, okAt: Date.now(), mig: 1, v: 2, chosen: keyOf(list[idx]) }), "srvChosen:v1": "1",
    ...(telegram ? {} : { tgConfig: JSON.stringify({ at: 0, cfg: null, failAt: Date.now() }) }),
  } });
  withCrypto(w.kino);
  w.kino.screen = { widgets: ["video"] };
  const S = await fresh("screen.js");
  const seen = {};
  for (const name of Object.keys(S.VIEWS)) {
    S.VIEWS[name] = (...args) => {
      seen[name] = args;
      if (name === "torneoMas") return [{ type: "Text", key: "mas", text: "x", textEn: "x" }];
      if (name === "torneoPhone") return { type: "ListView", key: "page", items: args[3] };
      return { type: "Scaffold", body: { type: "Text", key: name, text: "x", textEn: "x" } };
    };
  }
  let state = {};
  const ev = async (name, extra = {}, dev = PHONE) => {
    const out = await S.screenEvent({ name, state, route: { name: "main", params: {} }, ...dev, ...extra });
    state = { ...state, ...(out && out.state) };
    return out;
  };
  const view = (dev = PHONE, route = { name: "main", params: {} }) => S.screen({ state, route, ...dev });
  const load = async (dev = PHONE) => {
    for (let i = 0; i < 20; i++) {
      const v = await view(dev);
      if (v.every?.event !== "tick") return v;
      await ev("tick", {}, dev);
    }
    throw new Error("never loaded");
  };
  const panel = () => w.requests.filter((r) => /\.example/.test(r.url));
  return { ...w, S, seen, ev, view, load, panel, net, state: () => state };
}
const path = (id = "torneos") => ({ name: "path", params: { id } });

test("con torneo el Inicio del celular no pide nada al servidor IPTV y las vistas reciben lo suyo", async () => {
  const w = await world();
  await w.ev("tick");
  await w.view();
  assert.ok(w.seen.torneoPhone, "pintado");
  assert.equal(w.panel().length, 0, w.panel().map((r) => r.url).join("\n"));
  const v = await w.load();
  assert.ok(!w.requests.some((r) => r.url.includes("/data/home/")), "sin hfeed");
  assert.equal(v.type, "Scaffold");
  assert.equal(v.immersive, true);
  assert.deepEqual(v.every, { ms: 30 * 60 * 1000, event: "hrefresh" });
  assert.equal(v.body.key, "page");
  assert.doesNotMatch(JSON.stringify(v), /menuSheet/);
  const [ctx, data] = w.seen.torneoPhone;
  assert.deepEqual(ctx.server, { n: 1, label: "México", flag: "mx" });
  assert.equal(ctx.tv, false);
  assert.equal(ctx.en, false);
  assert.equal(ctx.video, true);
  assert.deepEqual(ctx.caps, ["immersive"]);
  assert.equal(ctx.insets.top, 24);
  assert.ok(Array.isArray(ctx.recent) && Array.isArray(ctx.matches));
  assert.equal(data.serverKey, A);
  assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(v)), "es", undefined, { apiVersion: 36 }).dropped, []);
  // con copia guardada se pinta al instante, sin red
  const again = await fresh("screen.js");
  resetTorneo();
  again.VIEWS.torneoPhone = () => ({ type: "ListView", key: "saved", items: [] });
  const n = w.requests.length;
  const s = await again.screen({ state: {}, route: { name: "main", params: {} }, ...PHONE });
  assert.equal(s.body.key, "saved");
  assert.equal(w.requests.length, n);
});

test("sin torneo (404), el diseño con las filas; sin las capacidades, el diseño igual", async () => {
  const w = await world({ has: [] });
  const v = await w.load();
  assert.equal(v.body.key, "page");
  assert.ok(w.seen.torneoPhone[1].filas.length, "armado con las filas");
  assert.equal(w.requests.filter((r) => r.url.includes("/torneo/torneo/")).length, 1, "se intenta una vez");
  const old = await world();
  assert.equal((await old.load({ device: "phone", caps: [], lang: "es" })).body.key, "page");
  assert.equal((await old.load({ device: "tv", caps: [], lang: "es" })).body.key, "torneoTv");
});

test("TV: torneoTv sin botón de Telegram; el celular sí lo lleva", async () => {
  const w = await world({ telegram: true });
  await w.ev("open", {}, TVDEV);
  const tv = await w.load(TVDEV);
  assert.equal(tv.body.key, "torneoTv");
  assert.equal(tv.floatingActionButton, undefined);
  assert.equal(w.seen.torneoTv[0].tv, true);
  await w.ev("open");
  assert.equal((await w.load()).floatingActionButton.key, "tgFab");
});

test("cambio de servidor a mitad de carga: no se pinta lo del otro", async () => {
  let w;
  w = await world({ has: [A], onTorneo: () => { const st = JSON.parse(w.store.get("srvs")); w.store.set("srvs", JSON.stringify({ ...st, idx: 1 })); } });
  await w.ev("tick");
  await w.view();
  assert.equal(w.seen.torneoPhone, undefined);
});

test("presupuesto de nodos: se quitan secciones del final", async () => {
  const w = await world();
  await w.load();
  w.S.VIEWS.torneoMas = () => Array.from({ length: 10 }, (_, i) => ({ type: "Column", key: "s" + i, children: Array.from({ length: 79 }, (_, j) => ({ type: "Text", key: `s${i}-${j}`, text: "x", textEn: "x" })) }));
  const v = await w.view();
  assert.ok(countNodes(v) <= 590, String(countNodes(v)));
  assert.deepEqual(v.body.items.map((n) => n.key), ["s0", "s1", "s2", "s3", "s4", "s5", "s6"]);
});

test("eventos de solo estado y el duelo", async () => {
  const w = await world();
  await w.load();
  for (const [name, arg, key, want] of [["tPick", "3", "tPick", 3], ["tCard", "2", "tCard", 2], ["tFight", "1", "tFight", 1], ["tChannel", "0", "tChannel", 0], ["tAnime", "s95479", "tAnime", "s95479"], ["aTab", "sagas", "aTab", "sagas"]]) {
    const out = await w.ev(name, { arg });
    assert.deepEqual(out, { state: { [key]: want } }, name);
  }
  await w.ev("tDuel", { arg: "a" });
  assert.deepEqual(w.state().tDuel, { a: 0, b: 2, next: 3, win: -1 });
  await w.ev("tDuel", { arg: "b" });
  assert.deepEqual(w.state().tDuel, { a: 3, b: 2, next: 4, win: -1 });
  await w.ev("tDuel", { arg: "a" });
  assert.equal(w.state().tDuel.win, 3);
  assert.equal(await w.ev("tDuel", { arg: "a" }), null);
  await w.ev("tDuelAgain");
  assert.deepEqual(w.state().tDuel, { a: 0, b: 1, next: 2, win: -1 });
});

test("rutas y menú", async () => {
  const w = await world();
  await w.load();
  assert.deepEqual((await w.ev("tPath", { arg: "torneos" })).route, { push: "path", params: { id: "torneos", v: 1 } });
  assert.deepEqual((await w.ev("tAlbum")).route, { push: "album", params: { v: 2 } });
  assert.deepEqual((await w.ev("tServers")).route, { push: "servers" });
  // lo que abrió cada ruta, por la ruta donde estaba: al volver, la TV pone ahí el foco
  assert.deepEqual((await w.ev("tPath", { arg: "torneos" })).state.back, { main: "tPath:torneos" });
  assert.deepEqual((await w.ev("tPath", { arg: "x", route: { name: "album" }, state: { back: { main: "tAlbum" } } })).state.back, { main: "tAlbum", album: "tPath:x" });
  const menu = await w.ev("tMenu");
  assert.deepEqual(menu.menu.items.map((i) => [i.onTap.event, i.onTap.arg]), [["tab", "home"], ["tab", "movies"], ["tab", "series"], ["tab", "live"], ["tServers", undefined], [undefined, undefined], ["go", "settings"]]);
  assert.deepEqual(menu.menu.items[5].onTap, { go: { addShortcut: true } }, "directo, sin pasar por el plugin");
  assert.equal(menu.menu.items[0].icon, "check");
  assert.ok(menu.menu.items.every((i) => i.label && i.labelEn && i.icon));
  assert.deepEqual(checkScreenAnswer(menu, "es", { apiVersion: 36 }).dropped, []);
  assert.equal((await w.ev("openSearch")).route.push, "search");
  await w.view(PHONE, { name: "servers", params: {} });
  const [ctx, list, countsFor] = w.seen.servidoresView;
  assert.equal(ctx.server.n, 1);
  assert.equal(list.items.length, 2);
  assert.equal(countsFor(list.items[0]), null);
});

test("acceso directo: la ventana sale una sola vez, en el celular, y sus botones no pasan por el plugin", async () => {
  const w = await world();
  const out = await w.ev("open");
  assert.deepEqual(checkScreenAnswer(JSON.parse(JSON.stringify(out)), "es", { apiVersion: 36 }).dropped, []);
  assert.equal(out.dialog.title, "Agrega Vegeta TV a tu pantalla de inicio");
  // Una respuesta llega detrás de lo que esté cargando y Kino la descarta a los 5 s: por eso el botón va directo.
  const taps = [];
  JSON.stringify(out.dialog, (k, x) => { if (k === "onTap") taps.push(x); return x; });
  assert.deepEqual(taps.map((t) => [t.event, t.go]), [[undefined, { addShortcut: true }], [undefined, undefined]]);
  // Los dos cierran: abrir una ventana declarada quita la de la respuesta. Tiene que estar en lo que se dibuja debajo.
  const off = taps[0].ui[0].open;
  for (const t of taps) assert.deepEqual(t.ui, [{ open: off }, { close: off }]);
  const v = await w.load();
  assert.equal(v.body.items.at(-1).key, off);
  assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(v)), "es", undefined, { apiVersion: 36 }).dropped, []);

  assert.equal((await w.ev("open")).dialog, undefined, "ya se ofreció");
  const again = await fresh("screen.js");
  assert.equal((await again.screenEvent({ name: "open", state: {}, route: { name: "main", params: {} }, ...PHONE })).dialog, undefined, "tampoco al volver otro día");
});

test("acceso directo: ni en la TV, ni sin servidor, ni con un enlace, ni con la bienvenida de Telegram; y ahí no se gasta", async () => {
  const w = await world();
  assert.equal((await w.ev("open", {}, TVDEV)).dialog, undefined);
  assert.equal((await w.ev("open", { route: { name: "main", params: {}, args: { tab: "live" } } })).dialog, undefined);
  w.store.delete("srvChosen:v1");
  const srvs = w.store.get("srvs");
  w.store.delete("srvs");
  assert.equal((await (await fresh("screen.js")).screenEvent({ name: "open", state: {}, route: { name: "main", params: {} }, ...PHONE })).dialog, undefined);
  w.store.set("srvs", srvs);
  w.store.set("srvChosen:v1", "1");
  const cfg = { enabled: true, welcome: true, button: true, welcomeVersion: 1, url: "https://t.me/x", imageTv: "https://a.co/t.jpg", imagePhone: "https://a.co/p.jpg", exclude: [] };
  w.store.set("tgConfig", JSON.stringify({ at: Date.now(), cfg }));
  const tg = await w.ev("open");
  assert.equal(tg.state.tg.welcome, true);
  assert.equal(tg.dialog, undefined);
  await w.ev("tgJoin", { arg: "close" });
  assert.ok((await w.ev("open")).dialog, "a la siguiente sí");
});

test("acceso directo: también con el Inicio armado de las filas, en la ventana y en su menú", async () => {
  const w = await world({ has: [] });
  const out = await w.ev("open");
  assert.ok(out.dialog);
  for (const v of [await w.view(), await w.load()]) {
    const keys = [];
    JSON.stringify(v, (k, x) => { if (k === "key") keys.push(x); return x; });
    assert.ok(keys.includes("pin-off"), v.body.key);
  }
  assert.ok((await w.ev("tMenu")).menu.items.some((i) => i.onTap.go?.addShortcut));
});

test("ruta path: con caminos en memoria, y sin ellos (timer, aviso y reintentar)", async () => {
  const w = await world();
  await w.load();
  await w.view(PHONE, path());
  const [, camino, , otros] = w.seen.caminoView;
  assert.equal(camino.id, "torneos");
  assert.deepEqual(camino.stops.map((s) => s.tmdb), [10, 11, 12]);
  assert.deepEqual(otros.map((g) => g.id), ["torneos", "robos"]);
  await w.view(PHONE, { name: "album", params: {} });
  assert.equal(w.seen.albumView[1].serverKey, A);
  assert.ok(Array.isArray(w.seen.albumView[1].sagas));

  const bad = await world({ caminos: false });
  await bad.load();
  for (const route of [path(), { name: "album", params: {} }]) {
    await bad.ev("tPath", { arg: "torneos" });
    const wait = await bad.view(PHONE, route);
    assert.equal(wait.every.event, "tCaminos");
    await bad.ev("tCaminos", { route });
    const failed = await bad.view(PHONE, route);
    assert.equal(failed.every, undefined);
    assert.equal(failed.body.children[0].action.onTap, "tRetryCaminos");
    await bad.ev("tRetryCaminos", { route });
    assert.equal((await bad.view(PHONE, route)).every.event, "tCaminos");
  }
  assert.equal(bad.seen.caminoView, undefined);
});

// Kino guarda el sitio de una lista por su key, y solo bajo una barra inferior. Sin ella el camino abría a la altura del Inicio.
test("cada lista tiene su sitio: el Inicio el suyo, y cada visita a un camino o al álbum uno nuevo", async () => {
  const w = await world();
  const home = await w.load();
  assert.equal(home.bottomNavigationBar.hidden, true);
  const [first, album, again] = [await w.ev("tPath", { arg: "torneos" }), await w.ev("tAlbum"), await w.ev("tPath", { arg: "torneos" })].map((r) => r.route);
  for (const route of [first, album, again]) {
    await w.view(PHONE, { name: route.push, params: route.params });
    assert.equal(w.seen[route.push === "path" ? "caminoView" : "albumView"][0].visit, route.params.v);
  }
  assert.equal(new Set([first, album, again].map((r) => r.params.v)).size, 3);
  assert.equal((await w.load(TVDEV)).bottomNavigationBar, undefined);
});

test("cPlay, cYes, cNo y cJump", async () => {
  const w = await world({ gone: ["12"] });
  await w.load();
  const route = path();
  const play = await w.ev("cPlay", { arg: "10", route });
  assert.deepEqual(play.go, { play: { ref: "vod:10:mkv", kind: "movie", id: "vod-10", title: "Diez" } });
  assert.deepEqual(pending(), { id: "torneos", tmdb: 10 });
  assert.ok(play.state.n > 0, "redibuja ya: al cerrar el reproductor Kino no pide otro árbol");
  await w.ev("cNo", { route });
  assert.equal(pending(), null);
  assert.equal(isSeen(10), false);
  await w.ev("cPlay", { arg: "10", route });
  await w.ev("cYes", { arg: "10", route });
  assert.equal(isSeen(10), true);
  assert.equal(pending(), null);
  await w.ev("cJump", { arg: "12", route });
  assert.deepEqual([10, 11, 12].map(isSeen), [true, true, false]);
  await w.ev("cJump", { arg: "11", route });
  assert.deepEqual([10, 11, 12].map(isSeen), [true, false, false]);
  // el servidor ya la quitó: aviso, nada en espera y nada visto
  const gone = await w.ev("cPlay", { arg: "12", route });
  assert.equal(gone.go, undefined);
  assert.match(gone.toast.text, /ya no está/);
  assert.equal(pending(), null);
  assert.equal(isSeen(12), false);
});

test("srv.pick desde servers vuelve sin hoja; fuera de ahí, como hoy; srv.next cambia y vuelve", async () => {
  const w = await world();
  await w.load();
  const route = { name: "servers", params: {} };
  const out = await w.ev("srv.pick", { arg: "1", route });
  assert.deepEqual(out.route, { pop: true });
  assert.equal(out.sheet, undefined);
  assert.equal(out.toast.role, "success");
  assert.match(out.toast.text, /servidor 2/);
  assert.doesNotMatch(out.toast.text, /https?:|\.\w{2,}|:\d+/, "el aviso no enseña la dirección");
  await w.load();
  assert.equal(w.seen.torneoPhone[1].serverKey, B);
  const sheet = await w.ev("srv.pick", { arg: "0" });
  assert.ok(sheet.sheet && !sheet.route);
  const next = await w.ev("srv.next", { route });
  assert.deepEqual(next.route, { pop: true });
  assert.equal(JSON.parse(w.store.get("srvs")).idx, 1);
});

test("tMore con y sin categoría", async () => {
  const w = await world();
  await w.load();
  for (const [name, tab] of [["Netflix", "series"], ["Terror", "movies"], ["Para niños", "movies"]]) {
    const out = await w.ev("tMore", { arg: name });
    assert.equal(out.state.tab, tab, name);
    assert.ok(out.state.cat, name);
    assert.equal(out.toast, undefined, name);
  }
  const none = await w.ev("tMore", { arg: "HBO Max" });
  assert.equal(none.state.tab, "series");
  assert.equal(none.state.cat, null);
  assert.match(none.toast.text, /categoría/);
  const all = await w.ev("tMore", { arg: "Todas" });
  assert.deepEqual([all.state.tab, all.state.cat, all.toast], ["movies", null, undefined]);
});

test("hrefresh vuelve a bajar el torneo aunque la copia esté fresca", async () => {
  const w = await world();
  await w.load();
  const n = () => w.requests.filter((r) => r.url.includes("/torneo/torneo/")).length;
  const before = n();
  await w.ev("hrefresh");
  assert.equal(n(), before + 1);
});

test("caso cargado: celular (con Telegram) y TV caben en 590 nodos sin perder ninguna sección", async () => {
  const load = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url)));
  const T = load("torneo"), C = load("caminos");
  const many = (a, n) => Array.from({ length: n }, (_, i) => ({ ...a[i % a.length], id: a[i % a.length].id + (i < a.length ? "" : "x" + i) }));
  const long = T.cartas.find((c) => c.ids.length === 20);
  const data = { ...T, serverKey: A, at: Date.now(),
    estrenos: T.estrenos.map((e) => ({ ...e, thumb: "t.webp" })),
    cartas: [long, ...T.cartas.filter((c) => c !== long)],
    peleadores: T.peleadores.map((p) => ({ ...p, stage: "s.webp", faceV: "v.webp", faceG: "g.webp" })),
    sagas: many(T.sagas, 12).map((s) => ({ ...s, card: { es: "es.webp", en: "en.webp" } })),
    caps: many(T.caps, 8), canales: many(T.canales, 8) };
  const recent = many(T.top10, 5).map((c) => ({ ...c, ep: "T1 E2" }));
  const team = (name) => ({ name, logo: "https://x.co/a.png" });
  const matches = [0, 1, 2].map((id) => ({ id, league: "Liga", short: "NS", elapsed: null, home: team("Real Madrid"), away: team("Blackburn Rovers"), date: "2026-12-29T20:00:00Z" }));
  for (const device of [PHONE, TVDEV]) {
    const w = await world({ telegram: true, torneo: () => data, stops: C.stops });
    await w.ev("open", {}, device);
    await w.load(device);
    await w.ev("tCaminos", {}, device);
    const real = (await fresh("screen.js")).VIEWS;
    for (const name of ["torneoPhone", "torneoMas", "torneoTv"]) w.S.VIEWS[name] = (ctx, ...rest) => real[name]({ ...ctx, recent, matches, video: true }, ...rest);
    const v = await w.view(device);
    const n = countNodes(v), keys = new Set();
    JSON.stringify(v, (k, x) => { if (k === "key") keys.add(x); return x; });
    console.log("caso cargado", device.device, n, "nodos");
    assert.ok(n <= 590, `${device.device}: ${n}`);
    assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(v)), "es", undefined, { apiVersion: 36 }).dropped, []);
    assert.ok(depthOf(v) <= 10);
    const want = device === PHONE
      ? ["tgFab", "hero-frame", "cols-frame", "keep", "duel-frame", "fight-frame", "top-rest", "story-frame", "sagas", "catch-frame", "live-frame", "matches-frame", "eps", "album-frame", "more-frame", "end"]
      : ["tv-cols", "tv-row-seen", "tv-row-top", "tv-row-saga", "tv-row-anime", "tv-row-ep", "tv-row-live", "tv-row-more"];
    for (const key of want) assert.ok(keys.has(key), `${device.device}: falta ${key}`);
    // Un `go` solo lleva ref, id y nombre: Kino saca el año y el id de TMDB de la tarjeta con ese ref (aquí, una fila que no se ve).
    const goes = [], cards = titleCards(v);
    JSON.stringify(v, (k, x) => { const g = k === "go" && (x.title || x.play); if (g && g.kind !== "live") goes.push(g); return x; });
    assert.ok(goes.length > 20, String(goes.length));
    assert.deepEqual(goes.filter((g) => !cards.some((c) => c.ref === g.ref && c.kind === g.kind && c.id === g.id)), [], `${device.device}: títulos sin ficha`);
    assert.deepEqual(cards.filter((c) => !(c.ids && c.ids.tmdb)).map((c) => c.title), []);
  }
});

/** Las fichas que Kino usa para completar lo que se abre: una sola fila, escondida. */
function titleCards(v) {
  const rails = [];
  JSON.stringify(v, (k, x) => { if (x && x.type === "titleRail") rails.push(x); return x; });
  assert.deepEqual(rails.map((r) => r.hidden), [true]);
  return rails[0].items;
}

test("el camino le da a Kino el año y el id de TMDB de cada parada: dos películas con el mismo nombre no se confunden", async () => {
  const w = await world();
  await w.load();
  w.S.VIEWS.caminoView = (await fresh("screen.js")).VIEWS.caminoView;
  await w.ev("tCaminos", { route: path() });
  const cards = titleCards(await w.S.screen({ state: {}, route: path(), ...PHONE }));
  assert.deepEqual(cards.map((c) => [c.id, c.kind, c.year, c.ids.tmdb]), [["vod-10", "movie", "1990", 10], ["vod-11", "movie", cards[1].year, 11], ["vod-12", "movie", cards[2].year, 12]]);
  const play = await w.ev("cPlay", { arg: "10", route: path() });
  assert.deepEqual([play.go.play.ref, play.go.play.id], [cards[0].ref, cards[0].id], "lo que reproduce es esa misma tarjeta");
});

// ---- lo que encontró la revisión ----

// Servers of their own for a test: the catalog keeps lists per server across worlds.
const own = (tag, ...flags) => flags.map((flag, i) => ({ url: `http://${tag}${i}.example`, username: "u", password: "p" + i, name: flag }));

// Kino closes an idle runtime: fresh modules, only the storage left. The path the person was on is still on screen.
async function restarted(w) {
  resetTorneo();
  const S = await fresh("screen.js");
  const seen = [];
  S.VIEWS.caminoView = (...args) => { seen.push(args); return { type: "Scaffold", body: { type: "Text", key: "camino", text: "x", textEn: "x" } }; };
  let state = {};
  const ev = async (name, arg) => {
    const out = await S.screenEvent({ name, arg, state, route: path(), ...PHONE });
    state = { ...state, ...(out && out.state) };
    return out;
  };
  return { seen, ev, view: () => S.screen({ state, route: path(), ...PHONE }), w };
}

test("camino abierto y runtime nuevo: cPlay y cJump cargan los caminos", async () => {
  const w = await world();
  await w.load();
  const play = await (await restarted(w)).ev("cPlay", "10");
  assert.equal(play.go.play.id, "vod-10");
  assert.deepEqual(pending(), { id: "torneos", tmdb: 10 });
  await (await restarted(w)).ev("cJump", "12");
  assert.deepEqual([10, 11, 12].map(isSeen), [true, true, false]);

  w.net.caminos = false;
  const r = await restarted(w);
  const out = await r.ev("cPlay", "12");
  assert.deepEqual(Object.keys(out), ["state"]);
  assert.equal((await r.view()).every.event, "tCaminos");
  await r.ev("tCaminos");
  assert.equal((await r.view()).body.children[0].action.onTap, "tRetryCaminos");
});

test("un camino sin paradas sale como que no está, no cargando para siempre", async () => {
  const w = await world({ stops: {} });
  await w.load();
  await w.ev("tCaminos");
  const v = await w.view(PHONE, path());
  assert.equal(w.seen.caminoView, undefined);
  assert.equal(v.every, undefined);
  assert.equal(v.body.children[0].key, "noPath");
});

test("cPlay pregunta solo al servidor activo: caído, reproduce sin cambiar de servidor", async () => {
  const list = own("activo", "🇲🇽", "🇲🇽");
  const w = await world({ list, gone: ["12"] });
  await w.load();
  await w.ev("tCaminos");
  w.net.down = "activo0.example";
  const n = w.requests.length;
  const play = await w.ev("cPlay", { route: path(), arg: "10" });
  assert.equal(play.go.play.id, "vod-10");
  assert.equal(JSON.parse(w.store.get("srvs")).idx, 0);
  const hosts = w.requests.slice(n).map((r) => new URL(r.url).hostname);
  assert.deepEqual(hosts, ["activo0.example"]);
  await w.ev("cNo");
  w.net.down = null;
  const gone = await w.ev("cPlay", { route: path(), arg: "12" });
  assert.equal(gone.go, undefined);
  assert.match(gone.toast.text, /ya no está/);
  assert.equal(pending(), null);
});

test("el menú y la hoja de servidores: tServers, y ninguna dirección en pantalla", async () => {
  const w = await world({ list: own("hoja", "🇲🇽", "🇪🇸", "") });
  await w.load();
  const menu = await w.ev("tMenu");
  assert.ok(menu.menu.items.some((i) => i.onTap.event === "tServers"));
  const { sheet } = await w.ev("openServers");
  const texts = [];
  JSON.stringify(sheet, (k, v) => { if (/^(title|subtitle|text|label)(En)?$/.test(k) && typeof v === "string") texts.push(v); return v; });
  assert.ok(texts.includes("México, servidor 1"), texts.join("|"));
  assert.ok(texts.includes("Servidor 3"), texts.join("|"));
  for (const t of texts) assert.doesNotMatch(t, /example|https?:|:\d/);
});

test("srv.pick desde la hoja olvida lo elegido y nombra el servidor que quedó", async () => {
  const w = await world({ list: own("quedo", "🇲🇽", "🇪🇸", "🇪🇸") });
  await w.load();
  await w.ev("tChannel", { arg: "2" });
  await w.ev("tDuel", { arg: "a" });
  w.net.down = "quedo1.example";
  const out = await w.ev("srv.pick", { arg: "1" });
  assert.ok(out.sheet);
  assert.match(out.toast.text, /España, servidor 3/);
  assert.equal(w.state().tChannel, -1);
  assert.deepEqual(w.state().tDuel, { a: 0, b: 1, next: 2, win: -1 });
  const first = await w.ev("srv.first", { arg: "1" });
  assert.match(first.toast.text, /España, servidor 3/);
});

test("al cambiar de servidor se olvidan las categorías abiertas del anterior", async () => {
  const w = await world({ list: own("cats", "🇲🇽", "🇪🇸") });
  await w.load();
  await w.ev("tab", { value: "movies" });
  await w.ev("vcat", { arg: "900" });
  await w.ev("srv.pick", { arg: "1" });
  const asked = () => w.requests.filter((r) => r.url.includes("cats1.example") && r.url.includes("get_vod_streams")).length;
  assert.equal(asked(), 0);
  await w.ev("vcat", { arg: "900" });
  assert.equal(asked(), 1, "la categoría se pide al servidor nuevo");
});

test("un camino como primera pantalla, sin Inicio guardado: baja lo que le falta en vez de quedarse en error", async () => {
  const w = await world();
  const wait = await w.view(PHONE, path());
  assert.equal(wait.every.event, "tCaminos");
  const out = await w.ev("tCaminos", { route: path() });
  assert.equal(out.state.cfail, null);
  await w.view(PHONE, path());
  assert.deepEqual(w.seen.caminoView[1].stops.map((s) => s.tmdb), [10, 11, 12]);
});

test("seguir viendo: dos películas con el mismo nombre son dos si TMDB lo dice; la misma, una", async () => {
  const w = await world();
  const seen = (n, title, tmdb) => ({ id: String(n), srv: A, ext: "mp4", card: { id: "vod-" + n, ref: `vod:${n}:mp4`, title, kind: "movie", ...(tmdb ? { ids: { tmdb } } : {}) } });
  w.kino.storage.set("recent:v1", JSON.stringify([
    seen(1, "Karate Kid", 1885), seen(2, "Karate Kid", 38575), seen(3, "Karate Kid", 1885), // otra copia de la primera
    seen(4, "Rocky"), seen(5, "Rocky", 1366), // sin id no se sabe: se queda la última vista
  ]));
  await w.load();
  assert.deepEqual(w.seen.torneoPhone[0].recent.map((c) => c.id), ["vod-1", "vod-2", "vod-4"]);
});

test("Atrás en una sección abierta desde el Inicio vuelve al Inicio (celular y TV)", async () => {
  for (const dev of [PHONE, TVDEV, { device: "phone", caps: [], lang: "es" }]) {
    const w = await world();
    await w.load(dev);
    const stored = w.store.get("browseTab");
    await w.ev("tMore", { arg: "Netflix" }, dev);
    assert.equal(w.store.get("browseTab"), stored, "la pestaña guardada no cambia");
    const page = await w.view(dev);
    assert.equal(page.onBack, "toHome");
    assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(page)), "es", undefined, { apiVersion: 35 }).dropped, []);
    assert.ok(countNodes(page) < 600);
    await w.ev("vcat", { arg: "all" }, dev);
    assert.equal((await w.view(dev)).onBack, "toHome", "elegir categoría lo conserva");
    await w.ev("openSearch", {}, dev); // otra ruta abierta desde la sección pisa back.main
    const home = await w.ev("toHome", {}, dev);
    assert.deepEqual([home.state.tab, home.state.cat, home.state.from, home.state.back.main], ["home", null, null, "tMore:Netflix"]);
    await w.ev("tMore", { arg: "Netflix" }, dev);
    await w.ev("tab", { arg: "movies" }, dev);
    assert.equal((await w.view(dev)).onBack, undefined);
    await w.ev("tab", { arg: "series" }, dev);
    assert.equal((await w.view(dev)).onBack, undefined);
  }
});
