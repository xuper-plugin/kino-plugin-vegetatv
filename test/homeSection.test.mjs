// «Hoy en vivo», la sección del Inicio del celular. A dónde lleva tocar un partido está en partido.test.mjs.
// Los partidos son una respuesta real del servicio (fixtures/partidos.json), con el reloj puesto en ese día.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installKino, res, fresh } from "./helpers/fake-kino.mjs";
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

test("cada tarjeta dice el día, la liga, quién juega y cuándo; en vivo, desde qué hora, sin marcador ni minuto", async () => {
  kinoWith(service(vs("Fulham"), LIVE));
  const [live, next] = cards(await homeSection());
  assert.deepEqual(texts(live), ["jue 31 dic · English Premier League", "F", "EN VIVO", "desde las 8:00\u00a0a.\u00a0m.", "A", "Fulham vs Arsenal"]);
  assert.deepEqual(texts(next), ["jue 31 dic · A-League Men", "C", "3:00", "a.\u00a0m.", "M", "Central Coast Mariners FC vs Melbourne City FC"]);
  assert.deepEqual(all(live, (x) => x.type === "Text").map((x) => x.textEn), ["Thu Dec 31 · English Premier League", "F", "LIVE", "since 8:00\u00a0AM", "A", "Fulham vs Arsenal"]);
  assert.deepEqual(all(live, (x) => x.type === "Image").map((x) => [x.url, x.alt, x.altEn]),
    [["https://img.example/370.png", "Escudo de Fulham", "Fulham crest"], ["https://img.example/359.png", "Escudo de Arsenal", "Arsenal crest"]]);
});

test("a la una es «la una», y uno en vivo sin fecha no inventa ninguna", async () => {
  const started = (date) => service(vs("Fulham"), { ...LIVE, fixture: { ...LIVE.fixture, date } });
  kinoWith(started("2026-12-31T18:05Z"));
  assert.ok(texts(cards(await homeSection())[0]).includes("desde la 1:05\u00a0p.\u00a0m."));
  kinoWith(started(""));
  assert.deepEqual(texts(cards(await homeSection())[0]), ["English Premier League", "F", "EN VIVO", "A", "Fulham vs Arsenal"]);
});

test("se escogen los diez de las ligas más seguidas y se muestran por hora, lo que está en vivo primero", async () => {
  const body = service((x) => ["Fulham", "Manchester United"].includes(x.teams.home.name), LIVE);
  body.response.find(vs("Manchester United")).fixture = { ...LIVE.fixture, date: "2026-12-31T12:00Z" };
  body.response.find(vs("León")).league = { name: "Liga MX" }; // a las 3 de la tarde, pero de las que se siguen
  kinoWith(body);
  const shown = cards(await homeSection()).map((c) => texts(c).at(-1));
  assert.deepEqual(shown.slice(0, 2), ["Manchester United vs Sunderland", "Fulham vs Arsenal"]);
  const hours = cards(await homeSection()).slice(2).map((c) => Date.parse(all(c, (x) => x.match)[0].match.date));
  assert.deepEqual(hours, [...hours].sort((a, b) => a - b));
  assert.ok(shown.includes("León vs Tapatío"));
  assert.ok(!shown.includes("Auckland FC vs Adelaide United FC"), "el que sobra es de una liga que se sigue menos");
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
  const crests = (home) => all(shown.find((c) => texts(c).at(-1).startsWith(home)), (x) => x.type === "Image");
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
  const late = structuredClone(only("León"));
  late.response[0].fixture.status.short = "DELAYED";
  assert.equal(await ttl(late, at(15, 5)), 15, "pasada su hora y sin empezar");
  const live = { ...only("Fulham").response[0], ...LIVE, fixture: { ...LIVE.fixture, date: "" } };
  assert.equal(await ttl({ response: [...only("León").response, live] }, at(9)), 15, "uno en vivo, aunque venga sin fecha");
});

test("tocar un partido abre la ruta live con ese partido, sin llamar al plugin", async () => {
  kinoWith(service(vs("Fulham"), LIVE));
  const { root } = await homeSection();
  const taps = all(root, (x) => x.onTap).map((x) => x.onTap);
  assert.equal(taps.length, 10);
  assert.deepEqual(taps[0], { go: { screen: { route: "live", args: { match: { home: "Fulham", away: "Arsenal", league: "English Premier League", date: LIVE.fixture.date } } } } });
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
