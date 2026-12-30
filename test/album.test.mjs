import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installKino } from "./helpers/fake-kino.mjs";
import { albumView } from "../src/ui/album.js";
import { SOLID } from "../src/ui/camino.js";
import { countNodes, depthOf } from "../src/ui/scene.js";
import { markSeen } from "../src/vistas.js";
import { checkScreenTree } from "../sdk/screen.mjs";

const torneo = JSON.parse(readFileSync(new URL("./fixtures/torneo.json", import.meta.url)));
const phone = { en: false, tv: false, insets: { top: 32, bottom: 0, left: 0, right: 0 } };
const tv = { ...phone, tv: true };
const all = (n, out = []) => { if (Array.isArray(n)) n.forEach((x) => all(x, out)); else if (n && typeof n === "object") { out.push(n); Object.values(n).forEach((x) => all(x, out)); } return out; };
const events = (t, name) => all(t).filter((n) => n.event === name).map((n) => n.arg);
const valid = (t) => {
  assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(t)), "es", null, { apiVersion: 35 }).dropped, []);
  assert.ok(depthOf(t) <= 10 && countNodes(t) <= 560, `${countNodes(t)} nodos`);
};
const studios = new Set(torneo.estudios);

test("las cuatro pestañas, celular y TV", () => {
  installKino();
  const want = { temas: torneo.cartas.filter((c) => !studios.has(c.id)), peleadores: torneo.peleadores,
    estudios: torneo.cartas.filter((c) => studios.has(c.id)), sagas: torneo.sagas };
  for (const ctx of [phone, tv]) {
    for (const [aTab, list] of Object.entries(want)) {
      const t = albumView(ctx, torneo, { aTab });
      assert.deepEqual([t.type, t.immersive, t.onBack], ["Scaffold", true, "back"]);
      valid(t);
      assert.deepEqual(events(t, "tPath"), list.map((c) => String(c.id)));
      assert.deepEqual(events(t, "aTab"), ["temas", "peleadores", "estudios", "sagas"]);
    }
  }
  const nodes = all(albumView(tv, torneo, {}));
  assert.equal(nodes.filter((n) => n.autofocus).length, 1);
  const row = nodes.find((n) => String(n.key).startsWith("al-row-"));
  assert.equal(row.type, "Row");
  assert.equal(row.children.length, 6);
});

test("pestaña vacía no sale; la carta completa es dorada; con 90 sagas salen 60", () => {
  installKino();
  const t = albumView(phone, { ...torneo, peleadores: [], estudios: [] }, { aTab: "peleadores" });
  valid(t);
  assert.deepEqual(events(t, "aTab"), ["temas", "sagas"]);
  assert.equal(events(t, "tPath")[0], String(torneo.cartas[0].id), "cae en la primera que hay");
  valid(albumView(phone, { ...torneo, cartas: [], peleadores: [], sagas: [] }, {}));

  const c = torneo.cartas[0];
  const bg = () => all(albumView(phone, torneo, {})).find((n) => n.key === `al-${c.id}`).children[0].url;
  assert.equal(bg(), SOLID.deep);
  c.ids.forEach((id) => markSeen(id));
  assert.equal(bg(), SOLID.gold);

  const big = { ...torneo, sagas: Array.from({ length: 90 }, (_, i) => ({ ...torneo.sagas[0], id: "s" + i })) };
  for (const ctx of [phone, tv]) {
    const v = albumView(ctx, big, { aTab: "sagas" });
    valid(v);
    assert.equal(events(v, "tPath").length, 60);
  }
});

// Kino solo guarda el sitio de una lista que cuelga de una Column (o del Scaffold), no de un Stack.
test("en el celular el álbum guarda su sitio: su lista va en una Column, con una key por visita", () => {
  installKino();
  const t = albumView({ ...phone, visit: 2 }, torneo, {});
  valid(t);
  const frame = t.body.children.at(-1);
  assert.deepEqual([frame.type, frame.children[0].type, frame.children[0].key, t.bottomNavigationBar.hidden], ["Column", "ListView", "al-list-2", true]);
  assert.equal(albumView(tv, torneo, {}).bottomNavigationBar, undefined);
});

test("en la TV, al volver de un camino el foco va a su carta", () => {
  const start = (state) => all(albumView(tv, torneo, state)).filter((n) => n.autofocus).map((n) => n.key);
  const temas = torneo.cartas.filter((c) => !torneo.estudios.includes(c.id));
  assert.deepEqual(start({ back: { album: "tPath:" + temas[7].id } }), ["al-" + temas[7].id]);
  assert.deepEqual(start({}), ["al-" + temas[0].id]);
});
