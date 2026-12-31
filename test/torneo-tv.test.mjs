// El Inicio del torneo en la TV (src/ui/torneoTv.js): árbol válido, presupuesto, foco y secciones vacías.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkScreenTree } from "../sdk/screen.mjs";
import { countNodes, depthOf } from "../src/ui/scene.js";

const store = new Map();
globalThis.kino = { lang: "es", config: {}, storage: { get: (k) => store.get(k) ?? null, set: (k, v) => { store.set(k, v); }, remove: (k) => { store.delete(k); } } };
const { torneoTv } = await import("../src/ui/torneoTv.js");

const full = JSON.parse(readFileSync(new URL("./fixtures/torneo.json", import.meta.url)));
const recent = [{ ...full.caps[0], ep: "T2 E9", epEn: "S2 E9" }, full.estrenos[0]];
const team = (name) => ({ name, logo: null });
const matches = [
  { id: "1", date: "2026-12-29T20:45:00Z", short: "NS", elapsed: null, league: "Liga Portugal", home: team("Benfica"), away: team("Sporting CP"), gh: null, ga: null },
  { id: "2", date: "2026-12-29T19:30:00Z", short: "1H", elapsed: 12, league: "", home: team("Everton"), away: team("Manchester City"), gh: 0, ga: 1 },
];
const ctx = { en: false, tv: true, insets: { top: 0, bottom: 0, left: 0, right: 0 }, server: { n: 9, label: "México", flag: "mx" }, recent, matches, video: false };

const all = (n, p, o = []) => {
  if (!n || typeof n !== "object") return o;
  if (!Array.isArray(n) && n.type && p(n)) o.push(n);
  for (const [k, v] of Object.entries(n)) if (k !== "onTap" && k !== "focusData") all(v, p, o);
  return o;
};
const taps = (t) => all(t, (n) => n.onTap);
const byKey = (t, k) => all(t, (n) => n.key === k)[0];

function check(tree) {
  assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(tree)), "es").dropped, []);
  assert.ok(countNodes(tree) <= 590, "nodos " + countNodes(tree));
  assert.ok(depthOf(tree) <= 9, "niveles " + depthOf(tree));
  assert.equal(all(tree, (n) => n.type === "Image" && n.onTap).length, 0);
  assert.equal(all(tree, (n) => n.type === "Image" && !n.aspect && !n.h).length, 0);
  assert.equal(all(tree, (n) => n.autofocus).length, 1);
  assert.equal(all(tree, (n) => n.type === "FloatingActionButton").length, 0);
  for (const n of taps(tree)) {
    assert.ok(n.type === "Stack" || n.type === "Row", "foco en " + n.type);
    assert.ok(n.radius, "sin radius " + n.key);
    assert.deepEqual(n.onTap.ui, [{ focus: n.onTap.ui[0].focus }]);
    // Lo que abre algo vuelve a sí mismo; «Anime» de la barra baja a su fila.
    if (n.onTap.go || n.onTap.event) assert.equal(n.onTap.ui[0].focus, n.key);
    else assert.ok(byKey(tree, n.onTap.ui[0].focus), "destino " + n.onTap.ui[0].focus);
  }
  const keys = all(tree, (n) => n.key).map((n) => n.key);
  assert.equal(new Set(keys).size, keys.length, "claves repetidas");
}

test("con el fixture lleno", () => {
  const t = torneoTv(ctx, full, {});
  check(t);
  assert.equal(t.type, "Scaffold");
  assert.equal(t.immersive, true);
  assert.equal(all(t, (n) => n.autofocus)[0].key, "tv-est-0");
  assert.deepEqual(all(t, (n) => n.focusSlot).map((n) => n.focusSlot).sort(), ["backdrop", "subtitle", "title"]);
  assert.equal(all(t, (n) => n.focusSlot === "subtitle")[0].text, "Nota 8.4, n.º 4 hoy, 2 h 25");
  assert.equal(byKey(t, "tv-estrenos").type, "Row");
  assert.equal(byKey(t, "tv-estrenos").children.length, 10);
  assert.equal(byKey(t, "tv-caras").children.length, 10);
  for (const n of byKey(t, "tv-estrenos").children) assert.ok(n.focusData.backdrop && n.focusData.subtitle);
  assert.equal(byKey(t, "tv-watch").onTap.go.play.ref, full.estrenos[0].ref);
  assert.equal(byKey(t, "tv-nav-server").onTap.event, "tServers");
  assert.equal(byKey(t, "tv-carta-0").onTap.arg, "peleas");
  assert.equal(byKey(t, "tv-album").onTap.event, "tAlbum");
  assert.equal(byKey(t, "tv-more-5").onTap.event, "tMore");
  assert.equal(byKey(t, "tv-more-5").onTap.arg, "Terror");
  assert.equal(byKey(t, "tv-row-more-strip").children.length, 9);
  // el aviso de Kino tapa los letreros: solo las caras lo llevan
  assert.ok(all(t, (n) => n.tooltip).every((n) => n.key.startsWith("tv-pele-")));
  assert.equal(all(t, (n) => n.tooltip).length, 10);
  assert.equal(byKey(t, "tv-row-anime-strip").children.length, 9);
  // texto negro: la carta entera es una caja dorada y el nombre va en una Column sobre su cara
  for (const k of ["tv-carta-0", "tv-carta-1"]) assert.equal(byKey(t, k).background, "primary");
  assert.deepEqual(byKey(t, "tv-carta-0-c").children.map((n) => n.key), ["tv-carta-0-t", "tv-carta-0-s3"]);
  // la primera carta, grande; las demás, blancas
  assert.ok(byKey(t, "tv-carta-0-g"));
  assert.equal(byKey(t, "tv-carta-0-w"), undefined);
  assert.ok(byKey(t, "tv-carta-1-w"));
  assert.equal(all(t, (n) => n.focusSlot === "logo").length, 0);
});

test("la celda elegida (tPick) manda en el fondo y el título, sin marco", () => {
  const t = torneoTv(ctx, full, { tPick: 2 });
  check(t);
  assert.equal(all(t, (n) => n.focusSlot === "title")[0].text, full.estrenos[2].title);
  assert.equal(byKey(t, "tv-watch").onTap.go.play.ref, full.estrenos[2].ref);
  assert.equal(all(t, (n) => /tv-est-.*-m$/.test(n.key)).length, 0);
});

test("cada sección vacía no deja huecos y el árbol sigue bueno", () => {
  const none = {
    estrenos: { estrenos: [] }, cartas: { cartas: [] }, peleadores: { peleadores: [] }, top10: { top10: [] },
    sagas: { sagas: [] }, anime: { anime: null }, caps: { caps: [] }, canales: { canales: [] },
  };
  const section = { estrenos: "tv-estrenos", cartas: "tv-cartas", peleadores: "tv-caras", top10: "tv-row-top", sagas: "tv-row-saga", anime: "tv-row-anime", caps: "tv-row-ep", canales: "tv-row-live" };
  for (const [name, patch] of Object.entries(none)) {
    const t = torneoTv({ ...ctx, matches: name === "canales" ? [] : matches }, { ...full, ...patch }, {});
    if (name === "estrenos") assert.equal(all(t, (n) => n.autofocus).length, 1);
    check(t);
    assert.equal(all(t, (n) => String(n.key).startsWith(section[name])).length, 0, name);
  }
  const bare = torneoTv({ ...ctx, server: null, recent: [], matches: [] }, { ...full, cartas: [], peleadores: [] }, {});
  check(bare);
  assert.ok(byKey(bare, "tv-row-top-row"));
  assert.equal(byKey(bare, "tv-cols"), undefined);
  assert.equal(byKey(bare, "tv-row-seen"), undefined);
});

test("en inglés y con un archivo enorme no se pasa del presupuesto", () => {
  const many = (a, n) => Array.from({ length: n }, (_, i) => ({ ...a[i % a.length], id: a[i % a.length].id + "x" + i }));
  const big = { ...full, cartas: many(full.cartas, 40), sagas: many(full.sagas, 40), caps: many(full.caps, 40), canales: many(full.canales, 40),
    anime: { ...full.anime, items: many(full.anime.items, 40) } };
  const t = torneoTv({ ...ctx, en: true, recent: many(recent, 30) }, big, {});
  check(t);
  assert.equal(byKey(t, "tv-row-saga-strip").children.length, 12);
  assert.equal(all(t, (n) => n.focusSlot === "subtitle")[0].textEn, "Rated 8.4, #4 today, 2 h 25");
});

test("con ficha y focusLogo: la imagen sigue al foco y la línea se vacía; sin la capacidad, texto", () => {
  const data = { ...full, estrenos: full.estrenos.map((e, i) => (i === 9 ? e : { ...e, ficha: { es: `f-${e.tmdb}-es.webp`, en: `f-${e.tmdb}-en.webp` } })) };
  const t = torneoTv({ ...ctx, caps: ["focusLogo"] }, data, {});
  check(t);
  const logo = all(t, (n) => n.focusSlot === "logo")[0];
  assert.match(logo.url, /img\/f-969681-es\.webp$/);
  const [first, , , , , , , , , last] = byKey(t, "tv-estrenos").children;
  assert.equal(first.focusData.logo, logo.url);
  assert.equal(first.focusData.subtitle, "\u200b");
  assert.equal(byKey(t, "tv-watch").focusData.logo, logo.url);
  // el que no tiene ficha sigue con su título y su línea
  assert.equal(last.focusData.logo, undefined);
  assert.equal(last.focusData.subtitle, "Nota 8.2, n.º 20 hoy, 1 h 42");
  const plain = torneoTv(ctx, data, {});
  assert.equal(all(plain, (n) => n.focusSlot === "logo").length, 0);
  assert.equal(byKey(plain, "tv-estrenos").children[0].focusData.logo, undefined);
});

test("al volver, el foco va a lo que abrió el camino, el álbum o los servidores; si ya no está, al primer estreno", () => {
  const start = (back) => all(torneoTv(ctx, full, { back: { main: back } }), (n) => n.autofocus).map((n) => n.onTap);
  for (const [back, event, arg] of [["tPath:" + full.cartas[2].id, "tPath", full.cartas[2].id], ["tPath:" + full.peleadores[3].id, "tPath", full.peleadores[3].id], ["tAlbum", "tAlbum"], ["tServers", "tServers"]]) {
    const [tap, ...others] = start(back);
    assert.deepEqual([tap.event, tap.arg, others.length], [event, arg, 0], back);
  }
  assert.equal(start("tPath:no-esta")[0].go.title.id, full.estrenos[0].id);
});

test("volviendo de «Más secciones», el autofocus queda en la ficha pulsada", () => {
  const t = torneoTv(ctx, full, { back: { main: "tMore:Netflix" } });
  assert.deepEqual(all(t, (n) => n.autofocus).map((n) => n.key), ["tv-more-0"]);
});
