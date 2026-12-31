// «Hoy en vivo», la sección del Inicio del celular, y a dónde lleva tocar un partido: la ruta `live` ya buscada.
// Los partidos son una respuesta real del servicio (fixtures/partidos.json), con el reloj puesto en ese día.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installKino, res, param, fresh } from "./helpers/fake-kino.mjs";
import { depthOf } from "../src/ui/scene.js";

process.env.TZ = "America/Bogota";
const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
const at = (hour, minute = 0) => new Date(2026, 11, 31, hour, minute).getTime();
const { homeSection } = await fresh("homeSection.js");

test.beforeEach(() => mock.timers.enable({ apis: ["Date"], now: at(9) }));
test.afterEach(() => mock.timers.reset());

const vs = (home) => (x) => x.teams.home.name === home;
/** La respuesta grabada con [cambios] sobre los partidos que cumplen [cuales]. */
const service = (cuales = () => false, cambios = {}) => ({ response: read("./fixtures/partidos.json").response.map((x) => (cuales(x) ? { ...x, ...cambios } : x)) });
const LIVE = { fixture: { id: "1", date: "2026-12-31T13:00Z", status: { short: "2H", elapsed: 77 } }, goals: { home: 5, away: 6 } };
const kinoWith = (body, storage) => installKino({ routes: [() => (body ? res(200, body) : undefined)], storage });
const all = (n, ok, out = []) => {
  if (n && typeof n === "object") { if (ok(n)) out.push(n); for (const v of Object.values(n)) all(v, ok, out); }
  return out;
};
const cards = (answer) => answer.root.children[0].children;
const texts = (n) => all(n, (x) => x.type === "Text").map((x) => x.text);

test("en vivo primero y después por jugar; cada tarjeta dice la liga, quién juega y cuándo, sin marcador ni minuto", async () => {
  kinoWith(service(vs("Fulham"), LIVE));
  const [live, next, ...rest] = cards(await homeSection());
  assert.deepEqual(texts(live), ["English Premier League", "F", "EN VIVO", "A", "Fulham", "Arsenal"]);
  assert.deepEqual(texts(next), ["Taca de Portugal", "F", "06:00", "E", "Felgueiras 1932", "Estrela"]);
  assert.ok(rest.length > 5);
  for (const c of [next, ...rest]) assert.equal(texts(c).filter((t) => /^\d\d:\d\d$/.test(t)).length, 1, texts(c).join("|"));
  assert.deepEqual(all(live, (x) => x.type === "Image").map((x) => [x.url, x.alt, x.altEn]),
    [["https://img.example/370.png", "Escudo de Fulham", "Fulham crest"], ["https://img.example/359.png", "Escudo de Arsenal", "Arsenal crest"]]);
  assert.equal(all(live, (x) => x.text === "EN VIVO")[0].textEn, "LIVE");
});

test("sin partidos hoy no hay sección", async () => {
  kinoWith({ response: service().response.filter((x) => x.fixture.status.short !== "NS") }); // quedan los terminados y uno cancelado
  assert.equal(await homeSection(), null);
});

test("si el servicio falla sirve lo guardado hasta una hora; más viejo, o sin nada, lanza y Kino deja lo que había", async () => {
  const kept = kinoWith(service());
  await homeSection();
  const storage = Object.fromEntries(kept.store);
  for (const broken of [null, { error: "quota" }]) {
    mock.timers.setTime(at(9, 40));
    kinoWith(broken, storage);
    assert.equal(cards(await homeSection()).length, 10);
    mock.timers.setTime(at(10, 1));
    await assert.rejects(homeSection());
    kinoWith(broken);
    await assert.rejects(homeSection());
  }
});

test("sin escudo, o con uno que no es https, sale la inicial en un círculo", async () => {
  const body = service();
  body.response.find(vs("León")).teams.home.logo = "http://img.example/228.png";
  kinoWith(body);
  const shown = cards(await homeSection());
  const crests = (home) => all(shown.find((c) => texts(c).includes(home)), (x) => x.type === "Image");
  const [none, real] = crests("Felgueiras 1932");
  assert.deepEqual([none.url, none.radius, texts(none)], [undefined, "full", ["F"]]);
  assert.deepEqual([real.url, real.radius, texts(real)], ["https://img.example/21610.png", undefined, ["E"]], "la inicial queda por si el escudo no carga");
  assert.deepEqual([crests("León")[0].url, crests("León")[0].radius], [undefined, "full"], "http");
});

test("diez como mucho, y con los diez en vivo cabe en los límites de Kino", async () => {
  kinoWith(service(() => true, LIVE));
  const answer = await homeSection();
  assert.equal(cards(answer).length, 10);
  const nodes = all(answer.root, (x) => x.type && x.type !== "gradient").length;
  assert.ok(nodes <= 150, String(nodes));
  assert.ok(depthOf(answer.root) <= 8, String(depthOf(answer.root)));
  assert.ok(all(answer.root, (x) => x.type === "Image").length <= 24);
});

test("sirve 15 minutos con uno en vivo o a menos de una hora; si no, 60", async () => {
  const ttl = async (body, now) => { mock.timers.setTime(now); kinoWith(body); return (await homeSection()).ttlMinutes; };
  const only = (home) => ({ response: service().response.filter(vs(home)) });
  assert.equal(await ttl(only("León"), at(13, 30)), 60, "a hora y media");
  assert.equal(await ttl(only("León"), at(14, 10)), 15, "a cincuenta minutos");
  const live = { ...only("Fulham").response[0], ...LIVE, fixture: { ...LIVE.fixture, date: "" } };
  assert.equal(await ttl({ response: [...only("León").response, live] }, at(9)), 15, "uno en vivo, aunque venga sin fecha");
});

test("tocar un partido abre la ruta live con su búsqueda, sin llamar al plugin", async () => {
  kinoWith(service(vs("Fulham"), LIVE));
  const { root } = await homeSection();
  assert.deepEqual(all(root, (x) => x.onTap).map((x) => x.onTap)[0], { go: { screen: { route: "live", args: { lq: "English Premier League" } } } });
  assert.equal(all(root, (x) => x.onTap).length, 10);
  assert.deepEqual(all(root, (x) => x.event || x.onPressed), []);
});

test("el manifest la ofrece solo en el bloque 44, y el resto queda como estaba", () => {
  const m = read("../kino-plugin.json");
  assert.deepEqual([m.apiVersion, m.homeSections, m.capabilities.includes("homeSections")], [35, undefined, false]);
  assert.deepEqual(m.enhancements["44"], {
    capabilities: ["homeSections"],
    homeSections: [{ id: "partidos", title: "Hoy en vivo", titleEn: "Live today", icon: "sports", tabs: ["foryou"] }],
  });
  assert.match(readFileSync(new URL("../src/plugin.js", import.meta.url), "utf8"), /export const homeSection = once\(/);
});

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
