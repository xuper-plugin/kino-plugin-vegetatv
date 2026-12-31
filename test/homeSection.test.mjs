// La ruta `live` abierta desde fuera del plugin: llega ya buscada, por sus argumentos.
import test from "node:test";
import assert from "node:assert/strict";
import { installKino, res, param, fresh } from "./helpers/fake-kino.mjs";

const all = (n, ok, out = []) => {
  if (n && typeof n === "object") { if (ok(n)) out.push(n); for (const v of Object.values(n)) all(v, ok, out); }
  return out;
};

// ---- la ruta live abierta desde fuera ----

const ROUTE = { name: "live", params: {}, args: { lq: "Premier" } };
async function liveRoute(route) {
  const list = [{ url: "http://a.example", username: "u", password: "p", name: "🇲🇽" }];
  const w = installKino({
    storage: { srvs: JSON.stringify({ ts: Date.now(), list, idx: 0, ok: true, okAt: Date.now(), mig: 1, v: 2 }) },
    routes: [(url) => {
      const action = param(url, "action");
      if (action === "get_live_categories") return res(200, [{ category_id: "5", category_name: "Deportes" }]);
      if (action === "get_live_streams") return res(200, ["Premier 1", "Otro canal"].map((name, i) => ({ stream_id: 50 + i, name, category_id: "5" })));
      return res(200, { user_info: { auth: 1 } });
    }],
  });
  const S = await fresh("screen.js");
  let state = {};
  const view = () => S.screen({ state, route, device: "phone", lang: "es" });
  const ev = async (name, extra = {}) => {
    const out = await S.screenEvent({ name, state, route, device: "phone", lang: "es", ...extra });
    for (const [k, v] of Object.entries((out && out.state) || {})) { if (v === null) delete state[k]; else state[k] = v; } // como Kino
    return out;
  };
  return { ...w, view, ev };
}
const box = (tree) => all(tree, (x) => x.type === "TextField")[0].value;
const channels = (tree) => all(tree, (x) => x.type === "titleGrid").flatMap((x) => x.items.map((i) => i.title));

test("la ruta live abre buscada con lo que traen sus args, desde el primer dibujo", async () => {
  const p = await liveRoute(ROUTE);
  const first = await p.view();
  assert.equal(box(first), "Premier");
  assert.equal(first.every.event, "ltick");
  await p.ev("open");
  await p.ev("ltick");
  assert.deepEqual(channels(await p.view()), ["Premier 1"]);
});

test("borrar esa búsqueda no la trae de vuelta: quedan los canales de la categoría", async () => {
  const p = await liveRoute(ROUTE);
  await p.ev("ltick");
  await p.ev("lsearch", { value: "" });
  for (let i = 0; i < 3 && (await p.view()).every; i++) await p.ev("ltick");
  const tree = await p.view();
  assert.equal(box(tree), "");
  assert.deepEqual(channels(tree), ["Premier 1", "Otro canal"]);
});

test("Atrás desde esa ruta, que es la primera, cierra la pantalla; desde una apilada vuelve a la anterior", async () => {
  assert.deepEqual(await (await liveRoute(ROUTE)).ev("back"), { close: true });
  assert.deepEqual((await (await liveRoute({ name: "live", params: {} })).ev("back")).route, { pop: true });
});
