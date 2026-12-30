import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installKino } from "./helpers/fake-kino.mjs";
import { caminoView, roadPlan } from "../src/ui/camino.js";
import { countNodes, depthOf } from "../src/ui/scene.js";
import { ART } from "../src/ui/torneoArt.js";
import { markSeen, setPending } from "../src/vistas.js";
import { checkScreenTree } from "../sdk/screen.mjs";

const load = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url)));
const torneo = load("torneo"), rutas = load("caminos");
const stopOf = (tmdb) => { const [ref, title, year, min, path] = rutas.stops[tmdb]; return { tmdb, ref, title, year, min, poster: "https://image.tmdb.org/t/p/w342" + path }; };
const long = torneo.cartas.find((c) => c.ids.length === 20);
const camino = (n) => {
  const c = n <= 10 ? torneo.cartas[0] : long;
  return { id: c.id, title: c.title, titleEn: c.titleEn, img: c.img, head: c.img, stops: c.ids.slice(0, n).map(stopOf) };
};
const otros = [...torneo.cartas.slice(0, 3), ...torneo.sagas.slice(0, 2), torneo.peleadores[0]];
const phone = { en: false, tv: false, insets: { top: 32, bottom: 0, left: 0, right: 0 } };
const tv = { ...phone, tv: true, insets: { top: 0, bottom: 0, left: 0, right: 0 } };

const all = (n, out = []) => { if (Array.isArray(n)) n.forEach((x) => all(x, out)); else if (n && typeof n === "object") { out.push(n); Object.values(n).forEach((x) => all(x, out)); } return out; };
const events = (t, name) => all(t).filter((n) => n.event === name);
const valid = (t, lang = "es") => {
  assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(t)), lang, null, { apiVersion: 35 }).dropped, []);
  assert.ok(depthOf(t) <= 10);
};

test("celular y TV, 3 a 20 paradas, sin empezar, a la mitad y completo", () => {
  for (const n of [3, 8, 10, 20]) {
    for (const seen of [0, Math.floor(n / 2), n]) {
      installKino();
      const c = camino(n);
      if (seen) markSeen(c.stops[seen - 1].tmdb, c.stops);
      for (const ctx of [phone, tv, { ...phone, en: true }]) {
        const t = caminoView(ctx, c, {}, otros);
        assert.deepEqual([t.type, t.immersive, t.onBack], ["Scaffold", true, "back"]);
        valid(t, ctx.en ? "en" : "es");
        assert.ok(countNodes(t) <= 310, `${n}/${seen} ${ctx.tv}: ${countNodes(t)} nodos`);
        assert.equal(events(t, "cJump").length, n, `${n}/${seen}: una por parada`);
        assert.equal(events(t, "cPlay").length, seen === n ? 0 : 1);
        assert.equal(events(t, "cYes").length, 0);
      }
    }
  }
});

test("los tramos empalman y siguen la serpiente del dibujo", () => {
  for (const n of [3, 8, 10, 20]) {
    for (let anchor = 0; anchor < n; anchor++) {
      const { stops, pieces } = roadPlan(n, anchor);
      assert.equal(pieces.length, n - 1);
      pieces.forEach((p, i) => {
        // La pieza del arte va entre los mismos centros que sus dos paradas.
        assert.deepEqual([ART[p.name].x0, ART[p.name].x1], [stops[i].x, stops[i + 1].x], p.name);
        if (i) assert.equal(ART[pieces[i - 1].name].x1, ART[p.name].x0);
        assert.match(p.name, i < anchor ? /^ROAD_UP_[0-5]$/ : /^ROAD_DN_[0-5]$/);
      });
      assert.equal(stops[anchor].x, 112);
    }
  }
  assert.deepEqual(roadPlan(10, 3).stops.map((s) => s.y), [62, 184, 306, 454, 618, 740, 862, 984, 1106, 1228]);
});

test("en el celular cada visita es otra lista, bajo la barra oculta que le guarda el sitio; la TV va sin ella", () => {
  installKino();
  const t = caminoView({ ...phone, visit: 3 }, camino(5), {}, otros);
  valid(t);
  assert.deepEqual([t.body.type, t.body.key, t.bottomNavigationBar.hidden], ["ListView", "camino-3", true]);
  assert.equal(caminoView(tv, camino(5), {}, otros).bottomNavigationBar, undefined);
});

test("un nombre largo en la parada actual va más chico y más abajo: no pisa el tramo que llega", () => {
  installKino();
  const panelOf = (title) => {
    const c = camino(5);
    c.stops[0] = { ...c.stops[0], title };
    const nodes = all(caminoView(phone, c, {}, otros));
    return { style: nodes.find((n) => n.text === title && n.maxLines === 2).style, top: parseFloat(nodes.find((n) => n.key === "play").positioned.top) };
  };
  const short = panelOf("Rocky"), long = panelOf("Contacto Sangriento");
  assert.deepEqual([short.style, long.style], ["h3", "h4"]);
  assert.ok(long.top > short.top);
});

test("la pregunta sale solo para la parada pendiente de ese camino", () => {
  installKino();
  const c = camino(10);
  markSeen(c.stops[2].tmdb, c.stops);
  for (const [id, stop, asks] of [[c.id, 3, 1], ["otro", 3, 0], [c.id, 4, 0]]) {
    setPending(id, c.stops[stop].tmdb);
    for (const ctx of [phone, tv]) {
      const t = caminoView(ctx, c, {}, otros);
      valid(t);
      assert.deepEqual([events(t, "cYes").length, events(t, "cNo").length, events(t, "cPlay").length], [asks, asks, 1 - asks]);
    }
  }
  setPending(c.id, c.stops[3].tmdb);
  assert.ok(JSON.stringify(caminoView(phone, c, {}, otros)).includes("Sí, ir a la 5"));
  markSeen(c.stops[8].tmdb, c.stops);
  setPending(c.id, c.stops[9].tmdb);
  assert.ok(JSON.stringify(caminoView(phone, c, {}, otros)).includes("Sí, terminé"));
});

test("mientras carga hay cabecera y esqueleto; en la TV el foco entra en Ver y las paradas van en un Row", () => {
  installKino();
  for (const ctx of [phone, tv]) valid(caminoView(ctx, null, {}, []));
  const nodes = all(caminoView(tv, camino(10), {}, otros));
  const focused = nodes.filter((n) => n.autofocus);
  assert.equal(focused.length, 1);
  assert.equal(focused[0].onTap.event, "cPlay");
  const row = nodes.find((n) => n.key === "tv-road-stops");
  assert.equal(row.type, "Row");
  assert.ok(row.children.length === 10 && row.children.every((s) => s.onTap && s.focusData.title && s.focusData.backdrop));
});
