// La segunda mitad del Inicio "El torneo" en el celular: árbol válido, eventos, fechas y presupuesto de nodos.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { installKino, res } from "./helpers/fake-kino.mjs";
import { sealer } from "./helpers/feeds.mjs";
import { countNodes, depthOf } from "../src/ui/scene.js";
import { keyOf } from "../src/panels.js";
import { resetTorneo, refreshTorneo, loadCaminos } from "../src/torneo.js";
import { matchRef } from "../src/football.js";
import { checkScreenTree } from "../sdk/screen.mjs";
import * as mas from "../src/ui/torneoMas.js";
import { duelSection, torneoPhone } from "../src/ui/torneo.js";
import { caminoView } from "../src/ui/camino.js";
import { albumView } from "../src/ui/album.js";
import { servidoresView } from "../src/ui/servidores.js";
import { ART } from "../src/ui/torneoArt.js";

const load = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url)));
const T = load("torneo"), C = load("caminos");
const NAMES = ["storySection", "catchSection", "animeSection", "liveSection", "epSection", "albumSection", "moreSection"];
const match = (n) => ({ id: String(n), date: "2026-12-29T20:45:00.000Z", short: "NS", elapsed: null, league: "Liga Portugal",
  home: { name: "Benfica", logo: "https://img.example.com/a.png" }, away: { name: "Sporting CP", logo: "https://img.example.com/b.png" }, gh: null, ga: null });
const ctx = { en: false, tv: false, insets: {}, server: null, recent: [], matches: [match(1), match(2), match(3), match(4)], video: true };
const vistas = (seen) => JSON.stringify(Object.fromEntries(seen.map((n) => [n, 1])));

/** Kino de mentira; [seen] = ids de TMDB ya vistos. Sin torneo cargado, caminoOf no trae paradas. */
function world(seen = []) {
  installKino({ storage: { "vistas:v1": vistas(seen) } });
  resetTorneo();
}

/** Lo mismo con el Inicio y los caminos del fixture bajados (sellados de verdad). */
async function loaded(seen = [], sagas) {
  const { sealV2, withCrypto } = sealer();
  const server = { url: "http://a.example", username: "u1", password: "p1" };
  const key = keyOf(server), at = Date.now();
  const w = installKino({
    storage: { srvs: JSON.stringify({ ts: at, list: [server], idx: 0, ok: true, mig: 1, v: 2 }), "vistas:v1": vistas(seen) },
    routes: [(url) => (url.includes("/caminos/") ? res(200, sealV2({ ...C, ...(sagas ? { sagas } : {}), serverKey: key, at }))
      : url.includes(".v2.enc.json") ? res(200, sealV2({ ...T, serverKey: key, at })) : undefined)],
  });
  withCrypto(w.kino);
  resetTorneo();
  await refreshTorneo();
  assert.equal(await loadCaminos(), true);
}

// Una columna: el alignSelf de las escenas solo lo lee un Row o una Column.
const tree = (nodes) => ({ type: "Column", key: "page", children: nodes });
const check = (nodes) => checkScreenTree(JSON.parse(JSON.stringify(tree(nodes))), "es", undefined, { apiVersion: 36 }).dropped;
const all = (n, out = []) => {
  if (n && typeof n === "object") { out.push(n); for (const v of Object.values(n)) all(v, out); }
  return out;
};
const events = (nodes, name) => all(nodes).map((n) => n.onTap).filter((t) => t && t.event === name).map((t) => t.arg);
const texts = (nodes) => all(nodes).map((n) => n.text).filter(Boolean);
const fits = (nodes) => {
  assert.deepEqual(check(nodes), []);
  assert.ok(countNodes(nodes) <= 320, String(countNodes(nodes)));
  assert.ok(depthOf(tree(nodes)) <= 10, String(depthOf(tree(nodes))));
};

test("con el fixture lleno: árbol válido, menos de 320 nodos y 10 niveles; vacío: nada", () => {
  world();
  for (const name of NAMES) {
    // Con «Ponte al día», anime va dentro de su escena.
    const nodes = mas[name](ctx, name === "animeSection" ? { ...T, ponte: null } : T, {});
    assert.ok(nodes.length, name);
    assert.deepEqual(check(nodes), [], name);
    assert.deepEqual(mas[name]({ ...ctx, matches: [] }, {}, {}), [], name);
  }
  fits(mas.torneoMas(ctx, T, {}));
});

test("cada evento con su argumento", () => {
  world();
  assert.ok(events(mas.storySection(ctx, T), "tPath").includes("1241"));
  assert.ok(events(mas.storySection(ctx, T), "tPath").includes("9485"));
  assert.deepEqual(events(mas.catchSection(ctx, T), "tAnime"), ["", "peleas", "fantasia", "deportes", "peliculas"]);
  assert.deepEqual(events(mas.liveSection(ctx, T, { tChannel: 0 }), "tChannel"), ["0", "1", "2", "3", "4"]);
  assert.deepEqual(events(mas.liveSection(ctx, T), "go"), [1, 2, 3].map((i) => "match:" + JSON.stringify(matchRef(match(i)))));
  const album = mas.albumSection(ctx, T);
  assert.equal(events(album, "tPath").length, 9);
  assert.equal(events(album, "tPath")[0], T.cartas[7].id);
  assert.equal(all(album).filter((n) => n.onTap?.event === "tAlbum").length, 1);
  assert.ok(texts(album).includes(`Ver las ${T.cartas.length + T.peleadores.length} cartas`));
  assert.deepEqual(events(mas.moreSection(ctx, T), "tMore"), ["Netflix", "HBO Max", "Disney+", "Apple TV+", "En 4K", "Terror", "Comedia", "Para niños", "Todas"]);
});

test("modo historia: la saga a medias, o la primera de 5 partes o más", () => {
  world(T.sagas[1].ids.slice(0, 3));
  assert.ok(texts(mas.storySection(ctx, T)).includes("Llevas 3 de 11."));
  world(T.sagas[0].ids);
  assert.ok(texts(mas.storySection(ctx, T)).includes("La terminaste: 8 de 8."));
  world();
  assert.ok(texts(mas.storySection(ctx, { ...T, sagas: [T.sagas[8], T.sagas[0]] })).includes("8 películas"));
});

test("con los caminos cargados: cadena, minutos que faltan y afiches previos", async () => {
  await loaded(T.sagas[0].ids.slice(0, 3));
  const story = mas.storySection(ctx, T);
  const min = T.sagas[0].ids.slice(3).reduce((a, id) => a + C.stops[id][3], 0);
  assert.ok(texts(story).includes(`Llevas 3 de 8. Te faltan ${Math.floor(min / 60)}\u00a0h\u00a0${min % 60}\u00a0min.`), texts(story).join("|"));
  assert.deepEqual(all(story).map((n) => n.key).filter((k) => /^story-part-/.test(k || "")), [0, 1, 2, 3, 4].map((i) => "story-part-" + i));
  assert.equal(all(mas.catchSection(ctx, T)).filter((n) => /^catch-\d/.test(n.key || "")).length, 2);
  const page = mas.torneoMas(ctx, T, { tChannel: 0 });
  assert.deepEqual(check(page), []);
  // La cadena y los afiches previos suman unos veinte nodos sobre los del fixture sin caminos.
  assert.ok(countNodes(page) <= 340, String(countNodes(page)));
});

test("modo historia: la saga empezada gana aunque no esté entre las del Inicio", async () => {
  const taken = new Set(T.sagas.flatMap((s) => s.ids));
  const ids = Object.keys(C.stops).map(Number).filter((n) => !taken.has(n)).slice(0, 4);
  const hidden = { id: "escondida", title: "Saga escondida", titleEn: "Hidden saga", img: "s.webp", ids };
  await loaded(ids.slice(0, 2), [...T.sagas, hidden]);
  const story = mas.storySection(ctx, T);
  assert.ok(texts(story).includes("Saga escondida"), texts(story).join("|"));
  assert.ok(texts(story).some((t) => t.startsWith("Llevas 2 de 4.")));
});

test("ponte al día con 1, 2 y 4 previas", async () => {
  await loaded();
  for (const [n, start, posters] of [[1, "Una película antes de", 1], [2, "Dos películas antes de", 2], [4, "Cuatro películas antes de", 3]]) {
    const nodes = mas.catchSection(ctx, { ...T, ponte: { ...T.ponte, saga: T.sagas[0].id, ids: T.sagas[0].ids.slice(0, n), min: 322 } });
    assert.deepEqual(check(nodes), []);
    assert.ok(texts(nodes).includes(`${start} Duna: Parte tres. Son 5\u00a0h\u00a022\u00a0min.`), String(n));
    assert.equal(all(nodes).filter((x) => /^catch-\d/.test(x.key || "")).length, posters);
  }
});

test("ponte y anime comparten escena; cada uno solo también sale", () => {
  world();
  assert.deepEqual(mas.animeSection(ctx, T), []);
  const only = mas.animeSection(ctx, { ...T, ponte: null });
  assert.equal(only.length, 1);
  assert.deepEqual(check(only), []);
  const catchOnly = mas.catchSection(ctx, { ...T, anime: null });
  assert.equal(catchOnly[0].children[0].children[0].aspect, "412:326");
  assert.deepEqual(check(catchOnly), []);
});

test("llega el día, a 1, 6 y 9 días, en los dos idiomas", () => {
  world();
  mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 29, 10).getTime() });
  try {
    const caps = (day, month, year) => [{ ...T.caps[0], ep: "T2 E9", next: new Date(year, month, day, 20).toISOString() }];
    const said = (list, en) => all(mas.epSection({ ...ctx, en }, { caps: list })).map((n) => (en ? n.textEn : n.text)).filter((s) => /E10/.test(s || ""));
    assert.deepEqual(said(caps(30, 11, 2026)), ["El E10 llega el miércoles"]);
    assert.deepEqual(said(caps(4, 0, 2027)), ["El E10 llega el lunes"]);
    assert.deepEqual(said(caps(7, 0, 2027)), ["El E10 llega el 7 de enero"]);
    assert.deepEqual(said(caps(4, 0, 2027), true), ["E10 arrives Monday"]);
    assert.deepEqual(said(caps(7, 0, 2027), true), ["E10 arrives January 7"]);
    assert.deepEqual(said([{ ...T.caps[0], ep: "T2 E9", next: null }]), []);
  } finally { mock.timers.reset(); }
});

test("en vivo: el video solo con ctx.video y canal elegido, y nunca más de uno", () => {
  world();
  const videos = (c, state) => all(mas.liveSection(c, T, state)).filter((n) => n.type === "video");
  assert.equal(videos(ctx, {}).length, 0);
  assert.equal(videos({ ...ctx, video: false }, { tChannel: 1 }).length, 0);
  assert.equal(videos(ctx, { tChannel: 99 }).length, 0);
  assert.deepEqual(videos(ctx, { tChannel: "1" }).map((v) => [v.key, v.source]), [["live-video", { ref: "live:2002:ts" }]]);
  assert.deepEqual(check(mas.liveSection(ctx, T, { tChannel: 1 })), []);
});

test("en vivo: la cancha y su botón arrancan el canal marcado; sin video en la pantalla, lo abren completo", () => {
  world();
  const taps = (c, state) => all(mas.liveSection(c, T, state)).filter((n) => ["live-start", "live-go"].includes(n.key)).map((n) => n.onTap);
  assert.deepEqual(taps(ctx, {}), [{ event: "tChannel", arg: "0" }, { event: "tChannel", arg: "0" }]);
  assert.deepEqual(taps(ctx, { tChannel: 1 }), [], "ya está puesto");
  const full = all(mas.liveSection(ctx, T, { tChannel: 1 })).find((n) => n.key === "live-full").onTap;
  assert.deepEqual(taps({ ...ctx, video: false }, { tChannel: 1 }), [full, full]);
  assert.equal(full.go.play.ref, "live:2002:ts~f", "pasar a completa no cuenta como un corte");
});

test("anime con una ficha elegida: fila de afiches en vez de la página", () => {
  world();
  const nodes = mas.catchSection(ctx, T, { tAnime: "fantasia" });
  assert.deepEqual(check(nodes), []);
  assert.ok(!all(nodes).some((n) => n.key === "anime-page"));
  assert.ok(all(nodes).some((n) => n.key === "anime-item-s127532"));
});

test("las imágenes propias en data: son PNG enteros", async () => {
  await loaded();
  const urls = new Set(all(mas.torneoMas(ctx, T, {})).map((n) => n.url).filter((u) => u?.startsWith("data:image/png;base64,")));
  for (const url of urls) {
    const b = Buffer.from(url.split(",")[1], "base64");
    let at = 8, type = "";
    while (at < b.length) {
      const size = b.readUInt32BE(at);
      type = b.toString("latin1", at + 4, at + 8);
      assert.equal(crc32(b.subarray(at + 4, at + 8 + size)) >>> 0, b.readUInt32BE(at + 8 + size), url.slice(-40));
      at += 12 + size;
    }
    assert.equal(type, "IEND", url.slice(-40));
  }
});

// ---------- retoques de aparato ----------

const phone = { ...ctx, insets: { top: 32, bottom: 24 }, server: { n: 9, label: "México", flag: "mx" } };
const page = () => torneoPhone(phone, T, {}, mas.torneoMas(phone, T, {}));
const camino = () => ({ id: "x", title: "X", titleEn: "X", stops: T.cartas[0].ids.map((tmdb) => {
  const [ref, title, year, min, path] = C.stops[tmdb];
  return { tmdb, ref, title, year, min, poster: "https://image.tmdb.org/t/p/w342" + path };
}) });
const lista = { current: 0, items: [{ i: 0, label: "Global", flag: "" }] };

test("celular: ningún tooltip, y todo toque tiene un texto o un alt", async () => {
  await loaded(T.sagas[0].ids.slice(0, 3));
  const trees = [page(), torneoPhone(phone, T, { tAnime: "fantasia", tDuel: { win: 0 } }, mas.torneoMas(phone, T, { tAnime: "fantasia" })),
    caminoView(phone, camino(), {}, T.cartas), ...["temas", "peleadores", "estudios", "sagas"].map((aTab) => albumView(phone, T, { aTab })),
    servidoresView(phone, lista, () => null)];
  for (const node of all(trees)) {
    assert.ok(!node.tooltip && !node.tooltipEn, node.key);
    if (node.onTap || node.onPressed) assert.ok(node.labelText || all(node).some((n) => n.text || n.alt), node.key);
  }
});

test("duelo: las rondas son la pieza de su número", () => {
  world();
  const tick = (next) => all(duelSection(ctx, T, { tDuel: { a: 0, b: 1, next, win: -1 } })).find((n) => n.key === "rounds").url;
  assert.deepEqual([2, 3, 4].map(tick), [1, 2, 3].map((n) => ART[`DUEL_TICKS_${n}`].es));
});

test("modo historia: cada tarjeta son dos nodos, el toque y la imagen dibujada; sin ella, la foto y el nombre", () => {
  world();
  const sagas = T.sagas.map((s, i) => (i % 2 ? s : { ...s, card: { es: `sc-${s.id}-es.webp`, en: `sc-${s.id}-en.webp` } }));
  for (const en of [false, true]) {
    const cards = all(mas.storySection({ ...ctx, en }, { ...T, sagas })).filter((n) => /^saga-/.test(n.key || ""));
    assert.equal(cards.length, 9);
    for (const c of cards) {
      const s = sagas.find((x) => "saga-" + x.id === c.key);
      assert.ok(c.onTap && c.border);
      assert.equal(countNodes(c), s.card ? 2 : 3, c.key);
      const photo = c.children[0];
      assert.equal(photo.alt, s.title);
      assert.ok(photo.url.endsWith(s.card ? s.card[en ? "en" : "es"] : s.img), photo.url);
    }
  }
});

test("ponte al día: solo la foto clara va en negro", () => {
  world();
  const parts = (light) => mas.catchSection(ctx, { ...T, anime: null, ponte: { ...T.ponte, light, min: 613 } });
  const photo = (nodes) => all(nodes).find((n) => n.key === "catch-photo");
  const has = (nodes, name) => all(nodes).some((n) => n.url === ART[name].es);
  const clear = parts(true), dark = parts(false);
  assert.equal(photo(clear).background, "primary");
  assert.ok(has(clear, "L_CATCH"));
  assert.equal(photo(clear).children[0].opacity, undefined);
  assert.equal(photo(dark).background, undefined);
  assert.ok(has(dark, "L_CATCH_W") && !has(dark, "L_CATCH"));
  assert.equal(photo(dark).children[0].opacity, 0.5, "la foto se apaga para que se lea el blanco");
  assert.ok(texts(dark).some((t) => t.includes("10\u00a0h\u00a013\u00a0min")), texts(dark).join("|"));
});

test("álbum del Inicio: nombre a dos líneas en una columna fija y centrada; botón de 380x50", () => {
  world();
  const nodes = all(mas.albumSection(ctx, T));
  const names = nodes.filter((n) => /^album-.*-name$/.test(n.key || ""));
  assert.equal(names.length, 9);
  for (const n of names) assert.deepEqual([n.mainAxisAlignment, n.positioned.height, n.children[0].maxLines], ["center", "33.3333%", 2]);
  assert.equal(nodes.find((n) => n.key === "album-all").positioned.height, `${Math.round((50 / 700) * 1e6) / 1e4}%`);
});

test("al final queda aire para la barra del teléfono", () => {
  installKino();
  const air = (node) => node.children.reduce((a, s) => a + s.h, 0);
  assert.equal(air(page().items.at(-1)), 112);
  for (const t of [caminoView(phone, camino(), {}, []), albumView(phone, T, {}).body.children[1].children[0], servidoresView(phone, lista, () => null).body.children[1]]) {
    assert.equal(air((t.body || t).items.at(-1)), 64);
  }
});

test("la página entera, con caminos, partidos y algo a medias, cabe en los 560 nodos", async () => {
  await loaded(T.sagas[0].ids.slice(0, 3));
  const c = { ...phone, recent: [{ ...T.estrenos[0], id: "s1", ep: "T4 E3" }] };
  const full = { ...T, estrenos: T.estrenos.map((e) => ({ ...e, thumb: "t.webp" })),
    peleadores: T.peleadores.map((p) => ({ ...p, stage: "s.webp", faceV: "v.webp", faceG: "g.webp" })) };
  const whole = torneoPhone(c, full, { tChannel: 1 }, mas.torneoMas(c, full, { tChannel: 1 }));
  assert.ok(countNodes(whole) <= 560, String(countNodes(whole)));
  assert.ok(depthOf(whole) <= 10);
  console.log("página entera", countNodes(whole), "nodos");
});

test("ponte al día: el estreno queda a la derecha del texto, con y sin las previas cargadas", () => {
  world();
  const nodes = all(mas.catchSection(ctx, { ...T, anime: null }));
  assert.equal(nodes.filter((n) => /^catch-\d/.test(n.key || "")).length, 0, "aún sin caminos");
  assert.ok(parseFloat(nodes.find((n) => n.key === "catch-new").positioned.left) > 60);
});
