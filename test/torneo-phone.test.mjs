import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installKino } from "./helpers/fake-kino.mjs";
import { checkScreenTree } from "../sdk/screen.mjs";
import { countNodes, depthOf } from "../src/ui/scene.js";
import { heroSection, colsSection, keepSection, duelSection, fightSection, topSection, torneoPhone } from "../src/ui/torneo.js";
import { markSeen } from "../src/vistas.js";

installKino();
const raw = JSON.parse(readFileSync(new URL("./fixtures/torneo.json", import.meta.url)));
// El fixture, con las imágenes de famili que pone el generador.
const full = {
  ...raw,
  estrenos: raw.estrenos.map((e) => ({ ...e, thumb: `t-${e.tmdb}.webp` })),
  peleadores: raw.peleadores.map((p) => ({ ...p, stage: `p-${p.id}-s.webp`, faceV: `p-${p.id}-v.webp`, faceG: `p-${p.id}-g.webp` })),
};
const ctx = {
  en: false, tv: false, insets: { top: 32, bottom: 0, left: 0, right: 0 }, server: { n: 9, label: "México", flag: "mx" },
  recent: [{ ...raw.estrenos[0], id: "s1", kind: "series", ep: "T4 E3", epEn: "S4 E3" }], matches: [], video: false,
};
const SECTIONS = { heroSection, colsSection, keepSection, duelSection, fightSection, topSection };

const check = (tree) => checkScreenTree(JSON.parse(JSON.stringify(tree)), "es").dropped;
const dropped = (nodes) => check({ type: "ListView", key: "t", items: nodes });
const walk = (n, out = []) => {
  if (Array.isArray(n)) n.forEach((x) => walk(x, out));
  else if (n && typeof n === "object") { if (n.type) out.push(n); Object.values(n).forEach((x) => walk(x, out)); }
  return out;
};
const byKey = (nodes, key) => walk(nodes).find((n) => n.key === key);
const texts = (nodes) => walk(nodes).filter((n) => n.type === "Text").map((n) => n.text);
const events = (nodes, name) => walk(nodes).map((n) => n.onTap).filter((t) => t?.event === name).map((t) => t.arg);

test("cada sección llena pasa por Kino sin quejas; la página no pasa de 260 nodos ni de 10 niveles", () => {
  for (const [name, f] of Object.entries(SECTIONS)) {
    for (const data of [full, raw]) {
      const nodes = f(ctx, data, {});
      assert.ok(nodes.length > 0, name);
      assert.deepEqual(dropped(nodes), [], name);
    }
  }
  const page = torneoPhone(ctx, full, {}, [{ type: "Text", key: "mas", text: "x" }]);
  assert.deepEqual(check(page), []);
  assert.equal(page.items.at(-2).key, "mas");
  const sizes = Object.fromEntries(Object.entries(SECTIONS).map(([n, f]) => [n, countNodes(f(ctx, full, {}))]));
  console.log("nodos", sizes, "página", countNodes(page));
  assert.ok(countNodes(page) <= 260, String(countNodes(page)));
  assert.ok(depthOf(page) <= 10);
});

test("sin datos, cada sección devuelve [], la portada su barra, y el aviso del servidor sigue a la vista", () => {
  const empty = { estrenos: [], cartas: [], duelo: [], peleadores: [], top10: [] };
  const bare = { ...ctx, recent: [] };
  for (const [name, f] of Object.entries(SECTIONS)) if (name !== "heroSection") assert.deepEqual(f(bare, empty, {}), [], name);
  const page = torneoPhone(bare, empty, {});
  assert.ok(byKey(page, "server"));
  assert.deepEqual(check(page), []);
});

test("portada: eventos, abrir y reproducir, barras, celdas y servidor", () => {
  const hero = heroSection(ctx, full, { tPick: 1 });
  assert.deepEqual(events(hero, "tPick"), ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
  assert.deepEqual(events(hero, "tServers"), [undefined]);
  const e = full.estrenos[1], c = { ref: e.ref, kind: e.kind, id: e.id, title: e.title };
  assert.deepEqual(byKey(hero, "hero-play").onTap, { go: { play: c } });
  assert.deepEqual(byKey(hero, "hero-info").onTap, { go: { title: c } });
  for (const t of [e.title, "7.6", "n.º 1", "2\u00a0h\u00a039", "Servidor 9"]) assert.ok(texts(hero).includes(t), t);
  assert.ok(walk(hero).some((n) => n.url === "https://flagcdn.com/w80/mx.png"));
  assert.equal(byKey(hero, "pick-" + e.id).children[0].opacity, undefined);
  assert.equal(byKey(hero, "pick-" + full.estrenos[0].id).children[0].opacity, 0.82);
  assert.equal(byKey(heroSection({ ...ctx, server: null }, full, {}), "server"), undefined);
  assert.notEqual(byKey(heroSection({ ...ctx, insets: { top: 0 } }, full, {}), "server").positioned.top, byKey(hero, "server").positioned.top);
});

test("el mazo: frente abre el camino, los lados traen la carta y da vueltas", () => {
  const n = full.cartas.length;
  const last = colsSection(ctx, full, { tCard: n - 1 });
  const front = byKey(last, "card-" + full.cartas[n - 1].id);
  assert.deepEqual(front.onTap, { event: "tPath", arg: full.cartas[n - 1].id });
  assert.deepEqual(events(last, "tCard").sort(), ["0", String(n - 2)].sort());
  assert.deepEqual([front.onSwipeLeft.arg, front.onSwipeRight.arg], ["0", String(n - 2)]);
  assert.ok(front.animate);
  assert.deepEqual(events(last, "tAlbum"), [undefined]);
  assert.ok(texts(last).includes(`Ver las ${n + full.peleadores.length}`));
  assert.ok(texts(last).includes("20 películas"));
  full.cartas[0].ids.slice(0, 3).forEach((id) => markSeen(id));
  assert.ok(texts(colsSection(ctx, full, {})).includes("Llevas 3 de 10"));
});

test("el duelo termina tras 3 toques y se puede repetir", () => {
  let s = { a: 0, b: 1, next: 2, win: -1 };
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(events(duelSection(ctx, full, { tDuel: s }), "tDuel"), ["a", "b"]);
    s = s.next > 3 ? { ...s, win: s.a } : { ...s, b: s.next, next: s.next + 1 };
  }
  const end = duelSection(ctx, full, { tDuel: s });
  assert.deepEqual(events(end, "tDuel"), []);
  assert.deepEqual(events(end, "tDuelAgain"), [undefined]);
  assert.ok(texts(end).includes(`Ganó ${full.duelo[0].title}`));
  assert.equal(byKey(end, "champ-play").onTap.go.play.ref, full.duelo[0].ref);
  assert.deepEqual(dropped(end), []);
});

test("peleadores y top 10", () => {
  const fight = fightSection(ctx, full, { tFight: 2 });
  assert.deepEqual(events(fight, "tFight"), full.peleadores.map((_, i) => String(i)));
  assert.deepEqual(events(fight, "tPath"), [full.peleadores[2].id]);
  assert.ok(walk(fight).some((n) => (n.url || "").endsWith(`p-${full.peleadores[2].id}-g.webp`)));
  const opened = walk(topSection(ctx, full)).map((n) => n.onTap?.go?.title?.id).filter(Boolean);
  assert.deepEqual(opened, [1, 0, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => full.top10[i].id));
});

test("servidor chico y títulos largos: ni roturas ni huecos", () => {
  const long = "Un título larguísimo que no cabe en ninguna parte de la pantalla de un teléfono angosto";
  const small = {
    ...full,
    estrenos: full.estrenos.slice(0, 6).map((e) => ({ ...e, title: long })),
    duelo: full.duelo.map((e) => ({ ...e, title: long })),
    cartas: full.cartas.slice(0, 2),
    peleadores: [],
    top10: [],
  };
  for (const f of [colsSection, fightSection, topSection]) assert.deepEqual(f(ctx, small, {}), []);
  for (const state of [{ tPick: 9 }, { tDuel: { win: 3 } }]) assert.deepEqual(check(torneoPhone(ctx, small, state)), []);
  const three = colsSection(ctx, { ...full, cartas: full.cartas.slice(0, 3).map((c) => ({ ...c, title: long, titleEn: long })) }, {});
  assert.deepEqual(dropped(three), []);
});

test("la portada usa el afiche sin texto si famili lo encontró", () => {
  const url = (over) => byKey(heroSection(ctx, { ...full, estrenos: [{ ...full.estrenos[0], ...over }, ...full.estrenos.slice(1)] }, {}), "hero-art").url;
  assert.equal(url({ art: "/limpio.jpg" }), "https://image.tmdb.org/t/p/w780/limpio.jpg");
  assert.match(url({}), /^https:\/\/image\.tmdb\.org\/t\/p\/w780\//);
});

test("duelo: los dos textos de la derecha se alinean a la derecha (en una Column, textAlign pide fill)", () => {
  const right = walk(duelSection(ctx, full, {})).filter((n) => n.type === "Text" && n.textAlign === "end");
  assert.equal(right.length, 2);
  assert.ok(right.every((n) => n.fill === true));
});
