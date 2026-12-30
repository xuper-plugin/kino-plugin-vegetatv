// «El torneo» siempre: el Inicio es el diseño en cualquier estado, nunca la página clásica. Todo pasa por screen() y las
// vistas de verdad. Raíz del diseño: "torneo" (celular) y "tv-torneo" (TV); "cargando" es la carga y "sin-inicio" el error.
import test from "node:test";
import assert from "node:assert/strict";
import { installKino, res, kinoError, fresh, param } from "./helpers/fake-kino.mjs";
import { sealer } from "./helpers/feeds.mjs";
import { keyOf } from "../src/panels.js";
import { resetTorneo } from "../src/torneo.js";
import { countNodes, depthOf } from "../src/ui/scene.js";
import { filasTorneo } from "../src/torneoFilas.js";
import { checkScreenTree } from "../sdk/screen.mjs";

const H = 3600000;
// El catálogo recuerda las listas por cuenta entre mundos: cada mundo tiene las suyas.
let worlds = 0;
const serversOf = (n) => [{ url: "http://a.example", username: "u" + n, password: "p1", name: "🇲🇽" }, { url: "http://b.example", username: "v" + n, password: "p2", name: "🇪🇸" }];
const { sealV2, withCrypto } = sealer();
const poster = (n) => "https://image.tmdb.org/t/p/w342/" + n + ".jpg";
const card = (n) => ({ id: "vod-" + n, ref: "vod:" + n + ":mkv", title: "Peli " + n, kind: "movie", tmdb: n, poster: poster(n) });
const torneo = (key, extra = {}) => ({
  v: 1, at: Date.now() - H, serverKey: key, estrenos: [{ ...card(1), title: "Del archivo " + key }], duelo: [],
  cartas: [{ id: "torneos", title: "Torneos", titleEn: "T", img: "t.webp", ids: [10] }],
  estudios: [], peleadores: [], sagas: [], ponte: null, top10: [], anime: null, caps: [], canales: [], ...extra,
});

const PHONE = { device: "phone", caps: ["immersive"], insets: { top: 24 } };
const OLD_PHONE = { device: "phone", caps: [] };
const TVDEV = { device: "tv", caps: ["focusDetails"] };
const OLD_TV = { device: "tv", caps: [] };
const CATS = 11;

// net.file: "ok" | 404 | "bad" (a file that does not open) | "old" (a year); net.down: no network at all.
function world({ file = 404, down = false, chosen = true, storage = {}, rows = 20, content = torneo, full = false } = {}) {
  resetTorneo();
  const list = serversOf(++worlds), [A, B] = list.map(keyOf);
  const net = { file, down };
  const routes = [(url) => {
    if (net.down) return kinoError("network", "down");
    const u = new URL(url);
    if (u.hostname === "raw.githubusercontent.com") {
      const m = /\/torneo\/torneo\/([^/.]+)\.v2\.enc\.json$/.exec(u.pathname);
      if (!m) return res(404);
      if (net.file === 404) return res(404);
      if (net.file === "bad") return res(200, "no abre");
      return res(200, sealV2(content(m[1], net.file === "old" ? { at: Date.now() - 365 * 24 * H } : {})));
    }
    if (full && url.includes("football")) return res(200, { response: Array.from({ length: 6 }, (_, i) => ({ fixture: { id: i + 1, date: new Date().toISOString(), status: { short: "1H", elapsed: 10 } }, teams: { home: { name: "Local " + i }, away: { name: "Visita " + i } }, goals: {}, league: { name: "Liga " + i } })) });
    if (!/\.example$/.test(u.hostname)) return res(404);
    const a = param(url, "action"), h = u.hostname[0];
    if (!a) return res(200, { user_info: { auth: 1 } });
    if (a === "get_vod_categories" || a === "get_series_categories") {
      const n = a.startsWith("get_vod") ? 7 : CATS - 7;
      return res(200, Array.from({ length: n }, (_, i) => ({ category_id: (a.startsWith("get_vod") ? "1" : "2") + i, category_name: "Fila " + (a.startsWith("get_vod") ? "P" : "S") + i })));
    }
    const cat = param(url, "category_id");
    if (full && a === "get_live_categories") return res(200, [{ category_id: "5", category_name: "Mexico" }]);
    if (full && a === "get_live_streams") return res(200, Array.from({ length: 30 }, (_, i) => ({ stream_id: 500 + i, name: "Canal " + i, category_id: "5" })));
    if (a === "get_vod_streams") return res(200, Array.from({ length: rows }, (_, i) => ({ stream_id: Number(cat) * 100 + i, name: `${h} Peli ${cat}-${i}`, category_id: cat, container_extension: "mp4", stream_icon: poster(i), rating: String(5 + (i % 5)), added: String(1000 - i) })));
    if (a === "get_series") return res(200, Array.from({ length: rows }, (_, i) => ({ series_id: Number(cat) * 100 + i, name: `${h} Serie ${cat}-${i}`, cover: poster(i), rating: "7" })));
    return res(200, []);
  }];
  const config = full ? { homeCountry: "MX" } : {};
  const recent = full ? { "recent:v1": JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ id: String(i), srv: A, ext: "mp4", card: { id: "vod-r" + i, ref: `vod:r${i}:mp4`, title: "Vista " + i, kind: "movie", poster: poster(i) } }))) } : {};
  const w = installKino({ routes, config, storage: { ...recent,
    ...(chosen ? { srvs: JSON.stringify({ ts: Date.now(), list, idx: 0, ok: true, okAt: Date.now(), mig: 1, v: 2, chosen: A }), "srvChosen:v1": "1" } : {}),
    tgConfig: JSON.stringify({ at: 0, cfg: null, failAt: Date.now() }), ...storage,
  } });
  withCrypto(w.kino);
  w.kino.screen = { widgets: ["video"] };
  return { ...w, net, A, B };
}

async function open(w) {
  const S = await fresh("screen.js");
  let state = {};
  const ev = async (name, dev, extra = {}) => {
    const out = await S.screenEvent({ name, state, route: { name: "main", params: {} }, lang: "es", ...dev, ...extra });
    state = { ...state, ...(out && out.state) };
    return out;
  };
  const view = (dev) => S.screen({ state, route: { name: "main", params: {} }, lang: "es", ...dev });
  const settle = async (dev) => {
    for (let i = 0; i < 60; i++) {
      const v = await view(dev);
      if (v.every?.event !== "tick") return v;
      await ev("tick", dev);
    }
    throw new Error("never settled");
  };
  return { S, ev, view, settle, state: () => state };
}

const all = (n, p, out = []) => { if (!n || typeof n !== "object") return out; if (p(n)) out.push(n); Object.values(n).forEach((v) => all(v, p, out)); return out; };
const keys = (v) => new Set(all(v, (n) => typeof n.key === "string").map((n) => n.key));
const rootOf = (dev) => (dev.device === "tv" ? "tv-torneo" : "torneo");

/** El diseño, sin nada que Kino descarte, en los dos idiomas y dentro de 590 nodos. */
function design(v, dev, what) {
  assert.equal(v.type, "Scaffold", what);
  assert.equal(v.body.key, rootOf(dev), what);
  for (const lang of ["es", "en"]) assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(v)), lang, undefined, { apiVersion: 36 }).dropped, [], what + " " + lang);
  assert.ok(countNodes(v) <= 590, what + " " + countNodes(v));
  assert.ok(depthOf(v) <= 10, what + " depth " + depthOf(v));
  if (dev.device === "tv") assert.equal(all(v, (n) => n.autofocus === true).length, 1, what + ": un autofocus");
}

for (const dev of [PHONE, TVDEV, OLD_PHONE, OLD_TV]) {
  const on = dev.device + (dev.caps.length ? "" : " sin capacidad");

  test(`${on}: primera vez y con servidor elegido, desde el primer instante es el diseño cargando`, async () => {
    for (const chosen of [false, true]) {
      const p = await open(world({ chosen }));
      const v = await p.view(dev);
      design(v, dev, `${on} cargando chosen=${chosen}`);
      assert.ok(keys(v).has("cargando"), "bloques grises");
      assert.equal(v.every.event, "tick");
    }
  });

  test(`${on}: sin archivo (404) el diseño se arma con las filas, y cada fila sigue ahí`, async () => {
    const w = world();
    const p = await open(w);
    const v = await p.settle(dev);
    design(v, dev, on + " filas");
    const k = keys(v);
    assert.ok(!k.has("cargando") && !k.has("sin-inicio"));
    if (dev.device === "tv") {
      const rows = all(v, (n) => /^tvRail-fila-[^_]*-row$/.test(n.key || ""));
      assert.equal(rows.length, CATS);
      for (const r of rows) assert.ok(r.children.at(-1).onTap.go.browse.ref, "Ver más");
    } else {
      const rails = all(v, (n) => n.type === "titleRail" && !n.hidden);
      assert.equal(rails.length, CATS);
      assert.ok(rails.every((r) => r.ref && r.items.length === 20));
    }
    // La primera sección (la portada) abre un título de verdad.
    const goes = all(v, (n) => !!n.go?.title).map((n) => n.go.title);
    assert.match(goes[0].ref, /^(vod|series):/);
    // Una carta abre la página de su categoría, no un camino que no existe.
    const browse = all(v, (n) => !!n.go?.browse?.ref);
    assert.ok(browse.length >= 1);
    assert.equal(all(v, (n) => n.event === "tPath" || n.event === "tAlbum").length, 0);
    const before = w.requests.filter((r) => /\.example/.test(r.url)).length;
    await p.view(dev);
    assert.equal(w.requests.filter((r) => /\.example/.test(r.url)).length, before, "dibujar no pide nada");
  });

  test(`${on}: sin red, o con un archivo que no abre y sin catálogo, el diseño con su frase y Reintentar`, async () => {
    for (const file of [404, "bad"]) {
      const w = world({ file, down: true });
      const p = await open(w);
      const v = await p.settle(dev);
      design(v, dev, on + " error " + file);
      assert.ok(keys(v).has("sin-inicio"));
      assert.equal(v.every.event, "hrefresh");
      assert.ok(v.every.ms <= 5 * 60 * 1000, "a los pocos minutos");
      assert.equal(all(v, (n) => n.event === "retry").length, 1);
      // Reintentar vuelve a preguntar
      w.net.down = false;
      w.net.file = "ok";
      await p.ev("retry", dev);
      assert.ok(JSON.stringify(await p.settle(dev)).includes("Del archivo"), "llegó");
    }
  });

  test(`${on}: un archivo de hace un año se dibuja`, async () => {
    const w = world({ file: "old" });
    const v = await (await open(w)).settle(dev);
    design(v, dev, on + " viejo");
    assert.ok(JSON.stringify(v).includes("Del archivo " + w.A));
  });

  test(`${on}: la vista revienta: página de error del diseño, y Reintentar pide de nuevo`, async () => {
    const w = world({ file: "ok" });
    const p = await open(w);
    await p.settle(dev);
    const name = dev.device === "tv" ? "torneoTv" : "torneoPhone";
    const real = p.S.VIEWS[name];
    p.S.VIEWS[name] = () => { throw new Error("boom"); };
    const v = await p.view(dev);
    design(v, dev, on + " reventada");
    assert.ok(keys(v).has("sin-inicio"));
    p.S.VIEWS[name] = real;
    const asked = () => w.requests.filter((r) => r.url.includes("/torneo/torneo/")).length;
    const n = asked();
    await p.ev("retry", dev);
    await p.settle(dev);
    assert.equal(asked(), n + 1);
  });
}

test("la página de filas más llena: países, recientes y partidos, todo dentro de 590 nodos", async () => {
  for (const dev of [PHONE, TVDEV]) {
    const p = await open(world({ full: true }));
    const v = await p.settle(dev);
    design(v, dev, "llena " + dev.device);
    const k = keys(v);
    console.log("filas, caso cargado", dev.device, countNodes(v), "nodos");
    const want = dev.device === "tv" ? [...["recent", "country"].map((r) => "tvRail-fila-" + r), "tv-row-live", "tv-row-more", "tv-row-seen", "tv-match-6"]
      : ["fila-recent", "fila-country", "keep", "live-frame", "match-more-6", "more-frame"];
    for (const key of want) assert.ok(k.has(key), `${dev.device}: falta ${key} en ${[...k].filter((x) => /match|fila|tv-row/.test(x))}`);
  }
});

test("un archivo que no llegó se vuelve a pedir al abrir la página y a los minutos, y al llegar reemplaza a las filas", async () => {
  for (const how of ["open", "hrefresh"]) {
    const w = world();
    const p = await open(w);
    await p.settle(PHONE);
    w.net.file = "ok";
    await p.ev(how, PHONE);
    assert.ok(JSON.stringify(await p.settle(PHONE)).includes("Del archivo"), how);
  }
});

test("una copia de hace un año sigue puesta sin red, y uno más viejo o roto no la reemplaza", async () => {
  const at = Date.now() - 365 * 24 * H;
  for (const [file, down] of [[404, true], ["bad", false], [404, false], ["old", false]]) {
    const w = world({ file, down, content: (k) => torneo(k, { at: at - H, estrenos: [{ ...card(2), title: "Más viejo" }] }) });
    w.kino.storage.set("torneo:v1", JSON.stringify({ got: at, t: torneo(w.A, { at }) })); // como la guardaba la 0.3.2
    const p = await open(w);
    await p.settle(PHONE);
    await p.ev("hrefresh", PHONE);
    const v = await p.view(PHONE);
    assert.ok(JSON.stringify(v).includes("Del archivo " + w.A) && !JSON.stringify(v).includes("Más viejo"), String(file));
  }
});

test("cambiar de servidor muestra la copia vieja de ese servidor al instante; sin copia, la carga", async () => {
  const w = world({ file: "ok" });
  const p = await open(w);
  await p.settle(PHONE);
  const pick = (i) => p.ev("srv.pick", PHONE, { arg: String(i), route: { name: "servers", params: {} } });
  await pick(1);
  const loading = await p.view(PHONE);
  design(loading, PHONE, "cambio sin copia");
  assert.ok(keys(loading).has("cargando"));
  await p.settle(PHONE);
  w.net.down = true;
  for (const [i, key] of [[0, w.A], [1, w.B]]) {
    w.net.down = false;
    await pick(i);
    w.net.down = true;
    assert.ok(JSON.stringify(await p.view(PHONE)).includes("Del archivo " + key), "copia de " + i);
  }
  // y después de reiniciar el runtime, también
  const again = await open(w);
  resetTorneo();
  assert.ok(JSON.stringify(await again.view(PHONE)).includes("Del archivo " + w.B));
});

test("las filas dan los datos del torneo: solo lo que se puede llenar", () => {
  const items = (kind, n, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `${kind}-${from + i}`, ref: `${kind}:${from + i}`, title: "T" + (from + i), kind: kind === "vod" ? "movie" : "series", poster: poster(i), rating: 6 + (i % 4), runtimeMinutes: 100, ids: { tmdb: from + i + 1 } }));
  const rails = [{ id: "vod-1", title: "Uno", ref: "vod:1", items: items("vod", 8) }, { id: "series-2", title: "Dos", ref: "series:2", items: items("series", 8) }, { id: "vod-3", title: "Adultos", ref: "vod:3:a", items: [{ ...items("vod", 1, 50)[0], adult: true }] }];
  const slides = [{ id: "vod-0", ref: "vod:0", kind: "movie", title: "T0", image: "https://img.test/w.jpg" }];
  const d = filasTorneo({ key: "k", slides, rails });
  assert.equal(d.estrenos[0].art, "https://img.test/w.jpg");
  assert.deepEqual([d.estrenos[0].nota, d.estrenos[0].min, d.estrenos[0].fama], [6, 100, undefined]);
  assert.equal(d.estrenos.length, 10);
  assert.equal(d.top10.length, 10);
  assert.deepEqual(d.filas.map((f) => f.id), ["fila-vod-1", "fila-series-2"], "lo adulto no entra");
  assert.deepEqual(d.cartas.map((c) => c.ref), ["vod:1", "series:2"]);
  assert.deepEqual([d.duelo, d.peleadores, d.sagas, d.caps, d.anime, d.ponte], [[], [], [], [], null, null]);
  assert.equal(filasTorneo({ key: "k", slides: [], rails: [{ ...rails[0], items: items("vod", 4) }] }).top10.length, 0);
  assert.equal(filasTorneo({ key: "k", slides: [], rails: [] }), null);
  const extra = filasTorneo({ key: "k", rails, recent: items("vod", 12, 100), country: items("vod", 12, 200).map((c) => ({ ...c, kind: "live" })) });
  assert.deepEqual([extra.filas[0], extra.filas.at(-1)].map((f) => [f.id, f.items.length]), [["fila-recent", 7], ["fila-country", 12]]);
  assert.equal(extra.canales.length, 12);
});
