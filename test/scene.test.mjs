import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CLEAR, FILL, place, pic, txt, same, scene, press, countNodes, depthOf, lighter } from "../src/ui/scene.js";
import { ART, art } from "../src/ui/torneoArt.js";
import { framed } from "../src/ui/camino.js";
import { checkScreenTree } from "../sdk/screen.mjs";

const load = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url)));

test("place pasa la caja del dibujo a porcentajes, con tope en 100", () => {
  assert.deepEqual(place(146, 186, 140, 100, 412, 520), { left: "35.4369%", top: "35.7692%", width: "33.9806%", height: "19.2308%" });
  assert.equal(place(0, 0, 999, 1, 100, 100).width, "100%");
});

test("scene pone CLEAR primero; press no toca una Image", () => {
  const s = scene("x", 412, 520, []);
  assert.equal(s.children[0].url, CLEAR);
  assert.equal(s.children[0].aspect, "412:520");
  assert.deepEqual(s.maxWidth, { medium: 480, expanded: 480 });
  assert.equal(scene("tv", 960, 424, []).maxWidth, undefined);
  const p = press("p", FILL, "go", [pic(CLEAR, "1:1")]);
  assert.equal(p.type, "Stack");
  assert.equal(p.onTap, "go");
});

test("countNodes y depthOf", () => {
  const tree = { type: "Column", children: [same("a"), { type: "Stack", onTap: { go: { title: { type: "no" } } }, children: [same("b")] }] };
  assert.equal(countNodes(tree), 4);
  assert.equal(depthOf(tree), 3);
});

test("Kino acepta un árbol de ejemplo, también con piezas muy anchas", () => {
  const tree = { type: "Column", key: "l", children: [scene("s", 412, 520, [
    art("BAND_DUEL", "es", { positioned: FILL }),
    art("BAR_7", "es", { positioned: place(16, 40, 250, 10, 412, 520) }),
    art("BTN_GOLD_380", "en", { positioned: place(16, 60, 380, 50, 412, 520) }),
    press("go", place(16, 60, 380, 50, 412, 520), "tAlbum", [txt("Ver", "Watch", { positioned: FILL })]),
  ])] };
  assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(tree)), "es").dropped, []);
  const every = { type: "Column", key: "c", children: Object.keys(ART).map((n) => art(n, "es")) };
  assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(every)), "es").dropped, []);
});

test("fixtures: forma del torneo y cada parada existe en caminos", () => {
  const t = load("torneo"), c = load("caminos");
  assert.equal(c.serverKey, t.serverKey);
  assert.deepEqual([t.estrenos.length, t.duelo.length, t.top10.length, t.anime.items.length], [10, 4, 10, 4]);
  for (const x of [...t.estrenos, ...t.duelo, ...t.top10, ...t.caps]) assert.match(x.ref, /^vod:\d+:mp4$/);
  for (const id of t.estudios) assert.ok(t.cartas.some((k) => k.id === id), id);
  for (const l of [...t.cartas, ...t.peleadores, ...t.sagas, t.ponte]) {
    assert.ok(l.ids.length >= (l === t.ponte ? 1 : 3));
    for (const id of l.ids) assert.equal(c.stops[id]?.length, 5, `${l.id ?? l.saga} ${id}`);
  }
  assert.equal(t.ponte.ids.reduce((a, id) => a + c.stops[id][3], 0), t.ponte.min);
  assert.ok(JSON.stringify(t).length <= 48 * 1024);
});

test("CLEAR es de verdad transparente: su único color tiene alfa 0", () => {
  const png = Buffer.from(CLEAR.split(",")[1], "base64");
  const at = png.indexOf("tRNS");
  assert.equal(png[25], 3, "PNG de paleta");
  assert.ok(at > 0 && png.readUInt32BE(at - 4) >= 1 && png[at + 4] === 0);
});

test("una imagen con su caja entera la llena: con h y sin aspect; si le falta un lado, guarda su proporción", () => {
  for (const positioned of [FILL, place(16, 8, 380, 4, 412, 326), { left: 0, right: 0, top: 4, height: 8 }]) {
    const n = pic("https://x.co/a.png", "1:1", { positioned, w: 16 });
    assert.deepEqual([n.h, "aspect" in n, "w" in n], [16, false, false]);
  }
  assert.equal(pic("https://x.co/a.png", "2:3", { positioned: { left: 0, top: 0, width: 80 } }).aspect, "2:3");
  assert.equal(pic("https://x.co/a.png", "2:3").aspect, "2:3");
  assert.equal(pic("https://x.co/a.png", "16:9", { positioned: FILL, focusSlot: "backdrop" }).aspect, "16:9");
});

test("ninguna vista llena un ListView con children: Kino solo lee items y lo dibuja vacío sin avisar", () => {
  for (const f of ["torneo", "torneoMas", "torneoTv", "camino", "album", "servidores"]) {
    const src = readFileSync(new URL(`../src/ui/${f}.js`, import.meta.url), "utf8");
    assert.ok(!/type: "ListView"[^\]}]*\bchildren:/.test(src), f);
  }
});

test("lo primero que se recorta: capítulos a 4 y sagas a 8", () => {
  const t = lighter({ caps: Array(8).fill(1), sagas: Array(12).fill(2), top10: [3] });
  assert.deepEqual([t.caps.length, t.sagas.length, t.top10.length], [4, 8, 1]);
});

test("el marco de una escena ocupa todo el ancho: sin todo el ancho Kino no la centra acostado ni en tablet", () => {
  const f = framed(scene("x", 412, 200, []));
  assert.deepEqual([f.type, f.fill, f.children[0].alignSelf], ["Column", true, "center"]);
});
