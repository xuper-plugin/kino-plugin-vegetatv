// «El torneo» siempre: el Inicio es el diseño en cualquier estado, nunca la página clásica. Todo pasa por screen() y las
// vistas de verdad. Raíz del diseño: "torneo" (celular) y "tv-torneo" (TV); "cargando" es la carga y "sin-inicio" el error.
import test from "node:test";
import assert from "node:assert/strict";
import { installKino, res, kinoError, fresh, param } from "./helpers/fake-kino.mjs";
import { sealer } from "./helpers/feeds.mjs";
import { keyOf } from "../src/panels.js";
import { resetTorneo } from "../src/torneo.js";
import { countNodes, depthOf } from "../src/ui/scene.js";
import { filasTorneo, showCategory, showTitle } from "../src/torneoFilas.js";
import { heroSection } from "../src/ui/torneo.js";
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
function world({ file = 404, down = false, chosen = true, storage = {}, rows = 20, content = torneo, full = false, feed = null } = {}) {
  resetTorneo();
  const list = serversOf(++worlds), [A, B] = list.map(keyOf);
  const net = { file, down };
  const routes = [(url) => {
    if (net.down) return kinoError("network", "down");
    const u = new URL(url);
    if (u.hostname === "raw.githubusercontent.com") {
      const m = /\/torneo\/torneo\/([^/.]+)\.v2\.enc\.json$/.exec(u.pathname);
      if (feed && url.includes("/data/home/")) return res(200, sealV2({ v: 1, serverKey: u.pathname.split("/").at(-1).split(".")[0], at: Date.now() - H, lang: "es", langs: ["es"], slides: [], rows: typeof net.feed === "function" ? net.feed(u.pathname.split("/").at(-1).split(".")[0]) : net.feed || feed }));
      if (!m) return res(404);
      if (net.file === 404) return res(404);
      if (net.file === "bad") return res(200, "no abre");
      return res(200, sealV2(content(m[1], net.file === "old" ? { at: Date.now() - 365 * 24 * H } : {})));
    }
    if (full && url.includes("football")) return res(200, { response: Array.from({ length: 6 }, (_, i) => ({ fixture: { id: i + 1, date: new Date().toISOString(), status: { short: "1H", elapsed: 10 } }, teams: { home: { name: "Local " + i }, away: { name: "Visita " + i } }, goals: {}, league: { name: "Liga " + i } })) });
    if (!/\.example$/.test(u.hostname)) return res(404);
    const a = param(url, "action"), h = u.hostname[0];
    if (net.dead === h) return res(403, "no");
    if (!a) return res(200, { user_info: { auth: 1 } });
    if (a === "get_vod_categories" || a === "get_series_categories") {
      const n = a.startsWith("get_vod") ? 7 : CATS - 7;
      return res(200, Array.from({ length: n }, (_, i) => ({ category_id: (a.startsWith("get_vod") ? "1" : "2") + i, category_name: "Fila " + (a.startsWith("get_vod") ? "P" : "S") + i })));
    }
    const cat = param(url, "category_id");
    if ((full || net.live) && a === "get_live_categories") return res(200, [{ category_id: "5", category_name: "Mexico" }]);
    if ((full || net.live) && a === "get_live_streams") return res(200, Array.from({ length: 30 }, (_, i) => ({ stream_id: 500 + i, name: "Canal " + i, category_id: "5" })));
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
  // Volver a abrir en el mismo runtime: Kino empieza con el estado vacío, dibuja y después manda `open`.
  const reopen = async () => { state = {}; };
  return { S, ev, view, settle, reopen, state: () => state };
}

// En la TV lo que abre pasa por `tOpen`, que lleva el `go` en su arg.
const destino = (t) => (t?.event === "tOpen" ? JSON.parse(t.arg)[1] : t?.go) || {};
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
      for (const r of rows) assert.ok(destino(r.children.at(-1).onTap).browse.ref, "Ver más");
    } else {
      const rails = all(v, (n) => n.type === "titleRail" && !n.hidden);
      assert.equal(rails.length, CATS);
      assert.ok(rails.every((r) => r.ref && r.items.length === 20));
    }
    // La primera sección (la portada) abre un título de verdad.
    const tocas = all(v, (n) => !!n.onTap).map((n) => destino(n.onTap));
    const goes = [...all(v, (n) => !!n.go?.title).map((n) => n.go), ...tocas].filter((g) => g.title).map((g) => g.title);
    assert.match(goes[0].ref, /^(vod|series):/);
    // Una carta abre la página de su categoría, no un camino que no existe.
    const browse = [...all(v, (n) => !!n.go?.browse?.ref).map((n) => n.go), ...tocas].filter((g) => g.browse?.ref);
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
    const asked = () => w.requests.filter((r) => r.url.includes("/torneo/torneo/")).length;
    const n = asked();
    // La página de error no tiene tick: Reintentar pide por sí mismo, aunque la vista vuelva a reventar.
    await p.ev("retry", dev);
    assert.ok(keys(await p.view(dev)).has("sin-inicio"));
    assert.equal(asked(), n + 1);
    p.S.VIEWS[name] = real;
    await p.settle(dev);
  });
}

test("la página de filas más llena: países, recientes y partidos, todo dentro de 590 nodos", async () => {
  for (const dev of [PHONE, TVDEV]) {
    const p = await open(world({ full: true }));
    const v = await p.settle(dev);
    design(v, dev, "llena " + dev.device);
    const k = keys(v);
    console.log("filas, caso cargado", dev.device, countNodes(v), "nodos");
    const want = dev.device === "tv" ? ["tv-row-live", "tv-row-more", "tv-row-seen", "tv-match-6"]
      : ["fila-recent", "fila-country", "keep", "live-frame", "match-more-6", "more-frame"];
    // Las filas de la TV van por posición: las dos que la portada no alcanza se reconocen por su letrero.
    if (dev.device === "tv") for (const t of ["Más para seguir viendo", "Canales de tu país"]) assert.ok(all(v, (n) => /^tvRail-fila-\d+-title$/.test(n.key || "") && n.text === t).length, t);
    for (const key of want) assert.ok(k.has(key), `${dev.device}: falta ${key} en ${[...k].filter((x) => /match|fila|tv-row/.test(x))}`);
  }
});

test("primera vez sin red, y la red vuelve: elige solo, sin caer en la lista de servidores", async () => {
  for (const how of ["open", "retry", "hrefresh"]) {
    const w = world({ chosen: false, down: true, storage: { srvs: JSON.stringify({ ts: Date.now(), list: serversOf("off" + how), idx: 0, mig: 1, v: 2 }) } });
    const p = await open(w);
    await p.settle(PHONE);
    w.net.down = false;
    await p.ev(how, PHONE);
    const v = await p.settle(PHONE);
    assert.ok(!keys(v).has("fpPage") && !keys(v).has("sin-inicio"), how + " " + [...keys(v)].slice(0, 8));
    assert.equal(w.kino.storage.get("srvChosen:v1"), "1", how);
  }
});

test("el snapshot guarda la marca de adulto y el torneo armado de él no muestra esos títulos", async () => {
  const items = ["Limpia", "Prohibida"].map((title, i) => ({ id: "vod-" + i, ref: "vod:" + i + ":mp4", title, kind: "movie", poster: poster(i), ...(i ? { adult: true } : {}) }));
  const w = world({ feed: [{ id: "vod-1", title: "Fila", ref: "vod:1", items }] });
  await (await open(w)).settle(PHONE);
  const snap = [...Array(w.kino.storage.keys().length)].map((_, i) => w.kino.storage.keys()[i]).find((k) => k.startsWith("homeSnap:") && k.includes(":home:"));
  assert.equal(JSON.parse(w.kino.storage.get(snap)).rails[0].items[1].adult, true);
  w.net.down = true;
  const again = await open(w);
  const json = JSON.stringify(await again.view(PHONE));
  assert.ok(json.includes("Limpia") && !json.includes("Prohibida"));
});

test("sin títulos para la portada queda la barra: servidor, buscar y menú", () => {
  const out = heroSection({ server: { n: 1, flag: "mx" }, insets: {} }, { estrenos: [] });
  const k = keys(out);
  for (const key of ["server", "search", "menu"]) assert.ok(k.has(key), key);
});

test("la carta elegida: marco inclinado con recorte inclinado, borde recto del mismo grosor con afiche recto", () => {
  const e = { id: "vod-1", ref: "vod:1", title: "Uno", kind: "movie", poster: poster(1) };
  const pick = (x) => all(heroSection({ insets: {} }, { estrenos: [x] }), (n) => n.key === "pick-vod-1")[0];
  const straight = pick(e).children.at(-1);
  assert.deepEqual(straight.border, { width: 4, color: "primary" });
  assert.deepEqual(straight.positioned, pick(e).children[0].positioned, "sobre el afiche");
  assert.equal(pick({ ...e, thumb: "t.webp" }).children.at(-1).type, "Image");
});

test("los adornos de las categorías y el idioma tras la barra no se muestran", () => {
  for (const [raw, shown] of [["▶️ Drama ▶️", "Drama"], ["Netflix ▶️", "Netflix"], ["★★ Terror ★★", "Terror"], ["| Acción |", "Acción"], ["--- Comedia ---", "Comedia"], ["➡ 4K ⬅", "4K"],
    ["Disney+", "Disney+"], ["Marvel (LAT)", "Marvel (LAT)"], ["¡Estrenos!", "¡Estrenos!"], ["Cine 2025", "Cine 2025"], ["▶️▶️", "▶️▶️"]]) {
    assert.equal(showCategory(raw), shown, raw);
  }
  for (const [raw, shown] of [["El niño | Castellano", "El niño"], ["Dune | Latino | 4K", "Dune"], ["Heat ┃ HD", "Heat"], ["Up | Subtitulada", "Up"],
    ["Ella | Él", "Ella | Él"], ["Castellano", "Castellano"], ["Cam", "Cam"], ["| 4K", "| 4K"]]) {
    assert.equal(showTitle(raw), shown, raw);
  }
  const items = [{ id: "vod-1", ref: "vod:1", title: "El niño | Castellano", kind: "movie", poster: poster(1) }];
  const rails = [{ id: "vod-9", title: "▶️ Drama ▶️", ref: "vod:9", items }];
  const d = filasTorneo({ key: "k", rails, slides: [{ id: "vod-1", ref: "vod:1", kind: "movie", title: "El niño | Castellano", image: poster(2) }] });
  assert.deepEqual([d.cartas[0].title, d.filas[0].title, d.estrenos[0].title, d.filas[0].items[0].title], ["Drama", "Drama", "El niño", "El niño"]);
  assert.deepEqual([d.cartas[0].ref, d.filas[0].ref, d.filas[0].items[0].ref], ["vod:9", "vod:9", "vod:1"], "lo que se pide no cambia");
  assert.equal(rails[0].title, "▶️ Drama ▶️");
});

test("TV: las tarjetas de las filas empiezan donde sus títulos, con el mismo margen al final", async () => {
  const v = await (await open(world())).settle(TVDEV);
  const rows = all(v, (n) => /^tvRail-fila-[^_]*-row$/.test(n.key || ""));
  assert.ok(rows.length);
  for (const r of rows) assert.deepEqual(r.padding, { start: 48, end: 48 }, r.key);
});

test("TV: con afiches rectos quedan separados dentro del margen, cada caja sobre el suyo; los inclinados, como estaban", async () => {
  const boxes = async (w) => {
    const v = await (await open(w)).settle(TVDEV);
    const row = all(v, (n) => n.key === "tv-estrenos")[0];
    return { row, pics: all(v, (n) => /^tv-est-.*-i$/.test(n.key || "")).map((n) => n.positioned) };
  };
  const num = (s) => Math.round(parseFloat(s) * 96) / 10; // % del ancho de 960 -> dp
  const straight = await boxes(world());
  assert.equal(straight.row.gap, 8);
  assert.deepEqual([num(straight.row.positioned.left), num(straight.row.positioned.width)], [48, 864]);
  straight.pics.forEach((p, i) => assert.deepEqual([num(p.left), num(p.width)], [Math.round((48 + 87.2 * i) * 10) / 10, 79.2], "afiche " + i));
  const slanted = await boxes(world({ file: "ok", content: (k) => torneo(k, { estrenos: [1, 2].map((n) => ({ ...card(n), thumb: "t.webp" })) }) }));
  assert.equal(slanted.row.gap, undefined);
  assert.deepEqual(slanted.pics.map((p) => [num(p.left), num(p.width)]), [[40, 106], [129, 106]]);
});

test("Reintentar no espera el archivo más de 8 s", async () => {
  const w = world({ file: "ok" });
  const p = await open(w);
  await p.settle(PHONE);
  p.S.VIEWS.torneoPhone = () => { throw new Error("boom"); };
  await p.view(PHONE);
  const n = w.requests.length;
  await p.ev("retry", PHONE);
  const file = w.requests.slice(n).find((r) => r.url.includes("/torneo/torneo/"));
  assert.equal(file.init.timeoutMs, 8000);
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

// Kino guarda el foco por la key: si la lista cambia debajo y la key enfocada desaparece, el foco salta a la barra. Las
// celdas de la TV van por posición. (Lo visto y los partidos no salen de las filas: siguen por su id.)
const stopKeys = (v) => all(v, (n) => !!n.onTap && typeof n.key === "string" && !/^tv-(seen|match)-/.test(n.key)).map((n) => n.key)
  .concat(all(v, (n) => n.type === "titleCard").map((n) => n.key));
const rails = (tag, base) => [1, 2, 3].map((r) => ({ id: `vod-${base + r}`, title: `${tag} ${r}`, ref: `vod:${base + r}`,
  items: Array.from({ length: 12 }, (_, i) => ({ id: `vod-${base + r * 100 + i}`, ref: `vod:${base + r * 100 + i}:mp4`, title: `${tag} ${r}-${i}`, kind: "movie", poster: poster(i), rating: 7 })) }));
const byKey = (v, key) => all(v, (n) => n.key === key)[0];

/** La portada, su ficha al enfocar, el título grande y «Ver ahora» dicen lo mismo que la primera celda. */
function agree(v, tag) {
  const { title } = byKey(v, "tv-estrenos").children[0].focusData;
  assert.ok(title.startsWith(tag), title + " no es de " + tag);
  assert.equal(byKey(v, "tv-title").text, title);
  assert.equal(destino(byKey(v, "tv-watch").onTap).play.title, title);
}

test("TV, página de filas: al llegar las del servidor lo dibujado se queda y cada caja enfocable sigue ahí", async () => {
  const w = world({ feed: rails("El niño", 0) });
  await (await open(w)).settle(TVDEV);
  w.net.feed = rails("Ebenezer", 5000);
  const p = await open(w);
  const before = await p.view(TVDEV);
  agree(before, "El niño "); // lo guardado, al instante
  const after = await p.settle(TVDEV);
  agree(after, "El niño ");
  const now = new Set(stopKeys(after));
  assert.ok(stopKeys(before).length > 40);
  assert.deepEqual(stopKeys(before).filter((k) => !now.has(k)), []);
});

test("TV, página con archivo: al llegar uno más nuevo, cada caja enfocable sigue ahí", async () => {
  const group = (n) => ({ id: "g" + n, title: "Grupo " + n, name: "P" + n, ids: [n] });
  const list = (base) => Array.from({ length: 10 }, (_, i) => card(base + i));
  let base = 100;
  const w = world({ file: "ok", content: (k) => torneo(k, { at: Date.now() - H + base, estrenos: list(base), top10: list(base + 20), caps: list(base + 40),
    cartas: [0, 1, 2].map((i) => group(base + i)), sagas: [0, 1, 2].map((i) => group(base + 10 + i)), peleadores: Array.from({ length: 6 }, (_, i) => group(base + 30 + i)),
    anime: { page: { es: "a", en: "a" }, items: list(base + 60).slice(0, 4), tipos: [] }, canales: list(base + 80).map((c) => ({ ...c, id: "ch" + c.id })) }) });
  const p = await open(w);
  const before = await p.settle(TVDEV);
  agree(before, "Peli 1");
  base = 500;
  await p.ev("hrefresh", TVDEV);
  const after = await p.settle(TVDEV);
  agree(after, "Peli 5");
  const now = new Set(stopKeys(after));
  for (const row of ["tv-est-", "tv-carta-", "tv-pele-", "tv-top-", "tv-anime-", "tv-saga-", "tv-ep-", "tv-ch-"]) assert.ok(stopKeys(before).some((k) => k.startsWith(row)), row);
  assert.deepEqual(stopKeys(before).filter((k) => !now.has(k)), []);
});

// Lo que se ve se queda: con la página abierta, lo que llega después solo llena huecos al final.
function visto(v, dev) {
  if (dev.device === "tv") {
    const de = (re) => all(v, (n) => re.test(n.key || "") && !!n.focusData).map((n) => n.focusData.title);
    return { estrenos: byKey(v, "tv-estrenos").children.map((n) => n.focusData.title), cartas: de(/^tv-carta-\d+$/), top: de(/^tv-top-\d+$/),
      ...Object.fromEntries(all(v, (n) => /^tvRail-fila-\d+-row$/.test(n.key || "")).map((r, i) => ["fila" + i, r.children.filter((n) => !n.key.endsWith("-more")).map((n) => n.item.title)])) };
  }
  return { estrenos: all(v, (n) => /^pick-/.test(n.key || "") && !!n.onTap).map((n) => n.children[0].alt),
    filas: all(v, (n) => n.type === "titleRail" && !n.hidden).map((r) => r.title),
    ...Object.fromEntries(all(v, (n) => n.type === "titleRail" && !n.hidden).map((r, i) => ["fila" + i, r.items.map((c) => c.title)])) };
}
function crecio(antes, ahora, paso) {
  for (const [k, l] of Object.entries(antes)) assert.deepEqual((ahora[k] || []).slice(0, l.length), l, paso + " " + k);
}
const uno = (tag, base, n) => [{ ...rails(tag, base)[0], items: rails(tag, base)[0].items.slice(0, n) }];

for (const dev of [PHONE, TVDEV]) {
  test(`${dev.device}: de lo guardado a las filas del servidor en tres pasos, lo dibujado no cambia de título ni de orden`, async () => {
    const w = world({ feed: uno("Guardada", 0, 6) });
    await (await open(w)).settle(dev);
    w.net.feed = rails("Servidor", 5000);
    const p = await open(w);
    const pasos = [await p.view(dev)];
    await p.ev("open", dev);
    pasos.push(await p.view(dev));
    pasos.push(await p.settle(dev));
    w.net.feed = [...rails("Tarde", 9000), ...rails("Servidor", 5000)];
    await p.ev("hrefresh", dev);
    pasos.push(await p.settle(dev));
    const vistos = pasos.map((v) => visto(v, dev));
    assert.equal(vistos[0].estrenos.length, 6);
    assert.ok(vistos[0].estrenos.every((t) => t.startsWith("Guardada")));
    assert.equal(vistos.at(-1).estrenos.length, 10, "los huecos se llenan");
    vistos.slice(1).forEach((x, i) => crecio(vistos[i], x, "paso " + (i + 1)));
  });

  test(`${dev.device}: las filas del catálogo, una por tick, se añaden al final`, async () => {
    const p = await open(world());
    const vistos = [];
    for (let i = 0; i < 60; i++) {
      const v = await p.view(dev);
      if (!keys(v).has("cargando")) vistos.push(visto(v, dev));
      if (v.every?.event !== "tick") break;
      await p.ev("tick", dev);
    }
    assert.ok(vistos.length >= 3, String(vistos.length));
    vistos.slice(1).forEach((x, i) => crecio(vistos[i], x, "paso " + (i + 1)));
  });

  test(`${dev.device}: cambiar de servidor o de idioma, Reintentar y volver a abrir empiezan de nuevo`, async () => {
    const pick = (p, i) => p.ev("srv.pick", dev, { arg: String(i), route: { name: "servers", params: {} } });
    const casos = {
      servidor: async (p) => { await pick(p, 1); await p.settle(dev); await pick(p, 0); },
      idioma: async (p) => { await p.ev("lang", dev, { value: "en" }); await p.ev("lang", dev, { value: "es" }); },
      reintentar: (p) => p.ev("retry", dev),
      reabrir: (p) => p.reopen(),
    };
    for (const [caso, hacer] of Object.entries(casos)) {
      const w = world({ feed: rails("Antes", 0) });
      const p = await open(w);
      await p.ev("open", dev);
      await p.settle(dev);
      w.net.feed = rails("Nueva", 5000);
      await p.ev("hrefresh", dev);
      assert.ok(visto(await p.view(dev), dev).estrenos[0].startsWith("Antes"), caso + ": abierta, se queda");
      await hacer(p);
      const x = visto(await p.settle(dev), dev);
      assert.ok(x.estrenos.every((t) => t.startsWith("Nueva")), caso + " " + x.estrenos[0]);
    }
  });
}

// Cada apertura, otro orden (una semilla por apertura, ya desde el primer dibujo); el Top 10 es un puesto: no se baraja.
async function con(x, f) {
  const real = Math.random;
  Math.random = () => x;
  try { return await f(); } finally { Math.random = real; }
}
for (const dev of [PHONE, TVDEV]) {
  test(`${dev.device}: cada apertura ordena distinto desde el primer dibujo; el Top 10 no se baraja`, async () => {
    const p = await open(world({ feed: rails("Fija", 0) }));
    await p.ev("open", dev);
    await p.settle(dev);
    const top = (v) => all(v, (n) => /^(tv-)?top-/.test(n.key || "") && !!n.onTap).map((n) => destino(n.onTap).title.title);
    const aperturas = [];
    for (const semilla of [0.1, 0.9]) {
      await p.reopen();
      const primero = await con(semilla, () => p.view(dev));
      await p.ev("open", dev);
      const despues = await p.view(dev);
      assert.deepEqual(visto(despues, dev), visto(primero, dev), "`open` no vuelve a empezar");
      aperturas.push({ ...visto(primero, dev), puesto: top(primero) });
    }
    const [a, b] = aperturas;
    assert.notDeepEqual(a.estrenos, b.estrenos, "estrenos");
    assert.notDeepEqual(dev.device === "tv" ? a.cartas : a.filas, dev.device === "tv" ? b.cartas : b.filas, "filas");
    assert.notDeepEqual(a.fila0, b.fila0, "tarjetas");
    assert.equal(a.puesto.length, 10);
    assert.deepEqual(a.puesto, b.puesto, "Top 10");
  });
}

// Volver a abrir en otra pestaña y pasar a Inicio: la página de la apertura anterior no vuelve.
for (const dev of [PHONE, TVDEV]) {
  test(`${dev.device}: reabrir en Películas y pasar a Inicio empieza de nuevo`, async () => {
    const w = world({ feed: rails("Antes", 0) });
    const p = await open(w);
    await p.ev("open", dev);
    await p.settle(dev);
    await p.ev("tab", dev, { value: "movies" });
    w.net.feed = rails("Nueva", 5000);
    await p.reopen();
    await p.view(dev);
    await p.ev("open", dev);
    await p.ev("hrefresh", dev);
    await p.ev("tab", dev, { value: "home" });
    await p.ev("hrefresh", dev);
    const x = visto(await p.settle(dev), dev);
    assert.ok(x.estrenos.every((t) => t.startsWith("Nueva")), x.estrenos[0]);
  });

  // La cuenta A contesta 403 en el tick de los recientes y el índice pasa a B: nada de A queda en pantalla ni bajo la llave de B.
  test(`${dev.device}: cambio de servidor dentro de un tick, todo lo de la pantalla es del nuevo`, async () => {
    const w = world({ feed: rails("DelA", 0) });
    w.net.feed = (key) => (key === w.B ? rails("DelB", 5000) : rails("DelA", 0));
    w.kino.storage.set("recent:v1", JSON.stringify([{ id: "77", srv: w.A, ext: "mp4" }]));
    w.net.dead = "a";
    const p = await open(w);
    await p.view(dev);
    await p.ev("open", dev);
    const x = visto(await p.settle(dev), dev);
    assert.equal(JSON.parse(w.kino.storage.get("srvs")).idx, 1, "pasó a B");
    for (const [k, l] of Object.entries(x)) assert.ok(l.every((t) => t.includes("DelB")), k + " " + l[0]);
    assert.equal(x.estrenos.length, 10);
  });

  // Lo mismo a mitad de las filas del catálogo: las de A no se guardan como copia de B.
  test(`${dev.device}: cambio de servidor entre filas del catálogo, la copia de B no lleva filas de A`, async () => {
    const w = world();
    const p = await open(w);
    for (let i = 0; i < 10 && !JSON.stringify(await p.view(dev)).includes("a Peli"); i++) await p.ev("tick", dev);
    w.net.dead = "a";
    const json = JSON.stringify(await p.settle(dev));
    assert.equal(JSON.parse(w.kino.storage.get("srvs")).idx, 1, "pasó a B");
    assert.ok(json.includes("b Peli") && !json.includes("a Peli"), "en pantalla");
    const copias = w.kino.storage.keys().filter((k) => k.startsWith("homeSnap:") && k.includes(w.B)).map((k) => w.kino.storage.get(k)).join("");
    assert.ok(!copias.includes("a Peli") && !copias.includes("a Serie"), "en la copia");
  });
}

// El Top 10 llega tarde (la copia guardada no trae notas): se pone arriba y lo que se podía enfocar sigue ahí.
test("tv: cuando llega el Top 10 cada caja enfocable de las filas sigue ahí", async () => {
  const many = (tag) => Array.from({ length: 11 }, (_, r) => ({ ...rails(tag, 0)[0], id: `vod-${r + 1}`, ref: `vod:${r + 1}`, title: `${tag} ${r + 1}`,
    items: Array.from({ length: 20 }, (_, i) => ({ id: `vod-${(r + 1) * 100 + i}`, ref: `vod:${(r + 1) * 100 + i}:mp4`, title: `${tag} ${r + 1}-${i}`, kind: "movie", poster: poster(i), rating: 7 })) }));
  const w = world({ feed: many("Fila"), full: true });
  await (await open(w)).settle(TVDEV);
  const p = await open(w);
  const antes = await con(0.5, () => p.view(TVDEV));
  await p.ev("open", TVDEV);
  const despues = await p.settle(TVDEV);
  assert.ok(!keys(antes).has("tv-row-top") && keys(despues).has("tv-row-top"), "el Top 10 llegó después");
  const now = new Set(stopKeys(despues));
  assert.deepEqual(stopKeys(antes).filter((k) => !now.has(k)), []);
});

// Fuera del tick también cambia de cuenta: una categoría, una búsqueda o el En vivo. Lo pedido se ve y el Inicio es del nuevo.
const PANTALLAS = {
  vcat: { route: { name: "main", params: {} }, pedir: async (p) => { await p.ev("tab", PHONE, { value: "movies" }); await p.ev("vcat", PHONE, { arg: "11" }); }, ve: (h) => h + " Peli 11-" },
  stick: { route: { name: "search", params: {} }, pedir: async (p, route) => { await p.ev("search", PHONE, { value: "Peli", route }); await p.ev("stick", PHONE, { route }); }, ve: (h) => h + " Peli " },
  ltick: { route: { name: "live", params: {} }, pedir: async (p, route) => { await p.ev("go", PHONE, { arg: "live" }); await p.ev("ltick", PHONE, { route }); }, ve: () => "Canal " },
};
/** Dibuja la ruta y atiende sus temporizadores hasta que no quede ninguno corto. */
async function asentar(p, route) {
  for (let i = 0; i < 40; i++) {
    const v = await p.S.screen({ state: p.state(), route, lang: "es", ...PHONE });
    if (!v.every || v.every.ms > 5000) return JSON.stringify(v);
    await p.ev(v.every.event, PHONE, { route });
  }
  throw new Error("no se asienta");
}
for (const [nombre, caso] of Object.entries(PANTALLAS)) {
  for (const cambia of [true, false]) {
    test(`${nombre}: ${cambia ? "la cuenta pasa de A a B al pedirlo" : "sin cambio de cuenta nada se pide dos veces"}`, async () => {
      const w = world({ feed: rails("DelA", 0) });
      w.net.feed = (key) => (key === w.B ? rails("DelB", 5000) : rails("DelA", 0));
      const p = await open(w);
      await p.ev("open", PHONE);
      await p.settle(PHONE);
      const n = w.requests.length;
      w.net.live = true; // el En vivo con canales solo desde aquí: así el Inicio no lo deja ya en memoria
      if (cambia) w.net.dead = "a";
      await caso.pedir(p, caso.route);
      const json = await asentar(p, caso.route);
      assert.equal(JSON.parse(w.kino.storage.get("srvs")).idx, cambia ? 1 : 0);
      assert.ok(json.includes(caso.ve(cambia ? "b" : "a")), "lo pedido se ve");
      const pedidas = w.requests.slice(n).map((r) => r.url).filter((u) => /\.example/.test(u) && (cambia ? new URL(u).hostname.startsWith("b") : true));
      assert.deepEqual(pedidas.filter((u, i) => pedidas.indexOf(u) !== i), [], "nada dos veces");
      if (!cambia) return;
      await p.ev("tab", PHONE, { value: "home" });
      const x = visto(await p.settle(PHONE), PHONE);
      for (const [k, l] of Object.entries(x)) assert.ok(l.every((t) => t.includes("DelB")), k + " " + l[0]);
      assert.equal(x.estrenos.length, 10);
    });
  }
}

// Al volver de lo que se abrió el foco queda en lo pulsado. Kino no avisa al plugin de un `go` suyo y al volver enfoca el
// `autofocus`: en la TV lo que abre pasa por un evento que lo anota y devuelve ese mismo `go`.
const lleno = () => {
  const group = (n) => ({ id: "g" + n, title: "Grupo " + n, name: "P" + n, ids: [n] });
  const list = (base) => Array.from({ length: 10 }, (_, i) => card(base + i));
  return world({ file: "ok", full: true, content: (k) => torneo(k, { estrenos: list(100), top10: list(120), caps: list(140),
    cartas: [0, 1, 2].map((i) => group(100 + i)), sagas: [0, 1, 2].map((i) => group(110 + i)), peleadores: Array.from({ length: 6 }, (_, i) => group(130 + i)),
    anime: { page: { es: "a", en: "a" }, items: list(160).slice(0, 4), tipos: [] }, canales: list(180).map((c) => ({ ...c, id: "ch" + c.id })) }) });
};
const celdas = (v) => all(v, (n) => !!n.onTap && !!n.key && !n.hidden);
const enfocadas = (v) => all(v, (n) => n.autofocus === true).map((n) => n.key);
const DE_PESTANA = /^tv-(nav-(home|movies|series|live|anime)|more-)/; // cambian de pestaña o no abren nada: no hay vuelta

for (const [pagina, mundo, familias] of [
  ["de las filas", () => world({ feed: rails("Fila", 0), full: true }), ["tv-watch", "tv-info", "tv-est", "tv-carta", "tv-top", "tvRail-fila", "tv-ch", "tv-match", "tv-seen", "tv-nav-search", "tv-nav-menu", "tv-nav-server"]],
  ["con archivo", lleno, ["tv-watch", "tv-info", "tv-est", "tv-carta", "tv-album", "tv-pele", "tv-top", "tv-saga", "tv-anime", "tv-ep", "tv-ch"]],
]) {
  test(`TV, página ${pagina}: al volver, el primer foco está solo en lo que se pulsó`, async () => {
    const p = await open(mundo());
    await p.ev("open", TVDEV);
    const inicio = await p.settle(TVDEV);
    const deHoy = enfocadas(inicio);
    assert.deepEqual(deHoy, ["tv-est-0"]);
    const pulsables = celdas(inicio).filter((n) => !DE_PESTANA.test(n.key));
    for (const f of familias) assert.ok(pulsables.some((n) => n.key.startsWith(f)), f);
    assert.deepEqual(all(inicio, (n) => !n.hidden && n.type === "titleCard" && !n.onTap).map((n) => n.key), [], "ninguna tarjeta abre por su cuenta");
    for (const n of pulsables) {
      assert.ok(!n.onTap.go, n.key + " abre sin avisar al plugin");
      const out = await p.ev(n.onTap.event, TVDEV, { arg: n.onTap.arg });
      if (n.onTap.event === "tOpen") assert.ok(out.go.title || out.go.play || out.go.browse, n.key + " abre lo suyo");
      const v = await p.view(TVDEV);
      assert.deepEqual(enfocadas(v), [n.key], n.key);
      assert.ok(countNodes(v) <= 590, String(countNodes(v)));
    }
    await p.reopen();
    assert.deepEqual(enfocadas(await p.view(TVDEV)), deHoy, "otra apertura, como siempre");
  });
}

test("TV: si lo pulsado ya no está, el foco va donde hoy; cambiar de pestaña lo olvida", async () => {
  const w = world({ feed: rails("Antes", 0) });
  const p = await open(w);
  await p.ev("open", TVDEV);
  const v = await p.settle(TVDEV);
  const carta = celdas(v).find((n) => n.key === "tvRail-fila-1-2");
  await p.ev("tOpen", TVDEV, { arg: carta.onTap.arg });
  assert.deepEqual(enfocadas(await p.view(TVDEV)), [carta.key]);
  await p.ev("tab", TVDEV, { value: "movies" });
  await p.ev("tab", TVDEV, { value: "home" });
  assert.deepEqual(enfocadas(await p.view(TVDEV)), ["tv-est-0"]);
  await p.ev("tOpen", TVDEV, { arg: carta.onTap.arg });
  w.net.feed = rails("Nueva", 5000);
  await p.ev("hrefresh", TVDEV);
  await p.ev("retry", TVDEV);
  assert.deepEqual(enfocadas(await p.settle(TVDEV)), ["tv-est-0"]);
});
