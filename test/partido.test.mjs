// El canal de un partido: cómo se reconoce por su nombre (matchNames.js), la búsqueda con tope de tiempo (catalog.js) y la pantalla.
// Los nombres de canales y categorías son de servidores de verdad.
import test from "node:test";
import assert from "node:assert/strict";
import { installKino, res, kinoError, param, fresh, virtualNet } from "./helpers/fake-kino.mjs";
import { readMatch, rankChannels, categoryTier } from "../src/matchNames.js";
import { goMatch } from "../src/football.js";
import { checkScreenTree } from "../sdk/screen.mjs";

// ---- los nombres ----

const DATE = "2026-12-31T00:30Z";
const ranks = (match, names, cat = "Eventos") => rankChannels(names, cat, readMatch({ league: "", date: DATE, ...match }));
const rank = (home, away, name, cat, league) => ranks({ home, away, league }, [name], cat)[0];

test("nombra a los dos equipos: disfrazado, abreviado, al revés o con la hora en medio", () => {
  for (const [home, away, name] of [
    ["Fulham", "Arsenal", "€VENTO 2 · L1g4 Ingl3sa · 14:30pm UTC-5 · Fulh4m Vs Ars3nal · €$PN3"],
    ["Crystal Palace", "AFC Bournemouth", "€VENTO 4 · L1g4 Ingl3sa · 14:30pm UTC-5 · Çryst4l P4lace Vs B0urn3moth · €$PN4"],
    ["Newcastle United", "Nottingham Forest", "€VENTO 1 · L1g4 Ingl3sa · 14:30pm UTC-5 · N3wcastl3 Vs N0tt1nghtm F0rest · €$PN2"],
    ["Manchester United", "Sunderland", "EPL07: Man Utd 19:30 Sunderland 30/12"],
    ["Manchester United", "Sunderland", "14:10 Disney · Premier League · Manchester United vs. Sunderland"],
    ["Aston Villa", "Liverpool", "EPL · 02:15 PM · Villa vs. Liverpool"],
    ["Coventry City", "Brentford", "PREMIER LEAGUE 01: 19:30 Coventry City vs Brentford"],
    ["Central Coast Mariners FC", "Melbourne City FC", "US (ESPN+ 161) · Soccer: CC Mariners vs. Melbourne City (CC Mariners vs. Melbourne City) (2026-12-31 02:55:00)"],
    ["Brisbane Roar FC", "Perth Glory FC", "US (ESPN+ 001) · Brisbane Roar FC vs. Perth Glory Dec 30 3:35AM ET (2026-12-30 03:35:12)"],
    ["Al Ittihad", "Al Taawoun", "Al-Ittihad - Al-Taawoun · 31 Dec. 2026 18:00"],
    ["Al Ittihad", "Al Taawoun", "Next · Al Ittihad Club vs. Al Taawoun FC · all · 31-12-2026 · 17:45 (GMT) · 8K EXCLUSIVE · FR: SOCCER PPV 26"],
    ["Cartaginés", "Saprissa", "21:00 ◘ Cartaginés vs. Deportivo Saprissa ◘ Primera División ◘"],
    ["Atlético Madrid", "Real Madrid", "LaLiga: Real Madrid vs Atl. Madrid HD"],
    ["Atlético Madrid", "Real Madrid", "R. Madrid v At. Madrid"],
    ["Internazionale", "AC Milan", "Inter x Milan"],
    ["Paris Saint-Germain", "Marseille", "PSG - Marseille"],
    ["Barcelona", "Real Betis", "BARÇA-BETIS FHD"],
    ["Real Sociedad", "Real Madrid", "Real Madrid vs Real Sociedad"],
    ["Dundee United", "Celtic", "01:45 PM · Dundee United vs. Celtic"],
    ["Fulham", "Arsenal", "AU (STAN 02) | Fulham v Arsenal  Premier League Matchweek 18 2026/2027 (2026-12-31 06:20:50)"],
    ["Fulham", "Arsenal", "[UK] Fulham vs Arsenal @ Dec 31 7:00 PM"],
  ]) assert.equal(rank(home, away, name), 1, name);
});

test("trampas: otro equipo del mismo nombre, filiales, femenino, otro deporte y otra fecha no son este partido", () => {
  for (const [home, away, name, cat] of [
    ["Real Madrid", "Barcelona", "Real Sociedad vs Barcelona"],
    ["Real Madrid", "Barcelona", "Real Madrid Castilla vs Barcelona B"],
    ["Real Madrid", "Barcelona", "Real Madrid vs Barcelona Femenino"],
    ["Real Madrid", "Barcelona", "Real Madrid (F) vs Barcelona (F)"],
    ["Real Madrid", "Barcelona", "Real Madrid F vs Barcelona F"],
    ["Real Madrid", "Barcelona", "LIGA F | Real Madrid vs Barcelona"],
    ["Real Madrid", "Barcelona", "Real Madrid vs Barcelona", "Futbol Femenino"],
    ["Real Madrid", "Barcelona", "UEFA Youth League: Real Madrid vs Barcelona"],
    ["Real Madrid", "Barcelona", "20:00 · Real Madrid vs. Barcelona · Liga Endesa"],
    ["Real Madrid", "Barcelona", "End · Real Madrid vs. Barcelona · all · 31-12-2026"],
    ["Real Madrid", "Barcelona", "DISNEY+ 2 - Real Madrid vs Barcelona Spanish LALIGA 2026-09-16 18:40"],
    ["Real Madrid", "Barcelona", "Real Madrid vs Barcelona // UK Sun 18 May 3:00pm // ET Sun 18 May 10:00am"],
    ["Internazionale", "Atalanta", "Inter Miami vs Atlanta United"],
    ["Inter Miami CF", "Atlanta United FC", "Inter vs Atalanta"],
    ["Manchester United", "Liverpool", "Manchester City vs Liverpool"],
    ["Aston Villa", "Liverpool", "AU (STAN 91) · Aston Villa v Liverpool WSL 2026/27 (2026-12-31 10:50:39)"],
    ["Central Coast Mariners FC", "Melbourne City FC", "Australia Fem · 11:15 PM · CC Mariners vs. Melbourne City"],
    ["Benfica", "Sporting CP", "SOCCER 01: Liga Portugal 2 · Benfica Lisbon B vs. Sporting Lisbon B"],
    ["Melbourne City FC", "Melbourne Victory", "Melbourne Victory vs Sydney FC"],
    ["Melbourne City FC", "Melbourne Victory", "Melbourne City vs Melbourne Knights"],
    ["Liverpool", "Everton", "LIVE: Arsenal vs Chelsea"],
    ["Arsenal", "Everton", "Serie A: Juventus vs Milan"],
  ]) assert.equal(rank(home, away, name, cat), 0, name);
});

test("un partido femenino pide que el canal lo diga", () => {
  const WSL = "English Women's Super League";
  assert.equal(rank("Chelsea", "Arsenal", "Chelsea vs Arsenal", "Eventos", WSL), 0);
  assert.equal(rank("Chelsea", "Arsenal", "WSL | Chelsea vs Arsenal", "Eventos", WSL), 1);
  for (const name of ["Chelsea Women vs Arsenal Women", "Chelsea (W) vs Arsenal (W)", "FA WSL: Chelsea v Arsenal"]) assert.equal(rank("Chelsea Women", "Arsenal Women", name, "Eventos", WSL), 1, name);
});

test("con la duda baja de grupo: un nombre a medias, o el canal propio de un equipo", () => {
  assert.equal(rank("Estoril", "Alverca", "SOCCER 04: Portugal. Primeira Liga · Estoril Praia vs. Alverca Futebol"), 2);
  assert.equal(rank("Manchester United", "Liverpool", "Manchester vs Liverpool"), 2, "¿cuál Manchester?");
  assert.equal(rank("Villarreal B", "Levante", "Villarreal vs Levante"), 2, "¿el filial o el primer equipo?");
  assert.equal(rank("Barcelona Atlètic", "Levante", "Barcelona vs Levante"), 2);
  assert.equal(rank("Real Madrid", "Barcelona", "Real Madrid TV", "Futbol España"), 2);
  assert.equal(rank("Real Madrid", "Barcelona", "LA LIGA - REAL MADRID FHD", "UK la Liga Teams", "Spanish LALIGA"), 2);
  assert.deepEqual(ranks({ home: "Fulham", away: "Arsenal", league: "English Premier League" }, ["##### [UK] EPL #####", "[UK] EPL ARSENAL", "[UK] EPL ASTON VILLA"], "[UK] EPL SOCCER"), [0, 2, 0]);
  assert.equal(rank("Real Betis", "Getafe", "[Dazn] LaLiga Betis FHD", "Liga Spagnola Squadre DAZN", "Spanish LALIGA"), 2);
  assert.equal(rank("Arsenal", "Fulham", "Arsenal vs Manchester City", "UK Events"), 0, "ese es otro partido");
  assert.equal(rank("México", "Canadá", "MEXICO | TUDN", "Deportes"), 0, "el país de la señal no es la selección");
});

test("la liga: los canales de su categoría y los que la nombran, salvo en una lista que va por partido o por equipo", () => {
  const EPL = { home: "Fulham", away: "Arsenal", league: "English Premier League" };
  assert.deepEqual(ranks(EPL, ["PL* 1", "PL* 2", "##### EPL #####"], "Premier League"), [3, 3, 0]);
  assert.deepEqual(ranks(EPL, ["SKY SPORTS PREMIER LEAGUE", "SKY SPORTS NEWS"], "UK Sports"), [4, 0]);
  assert.deepEqual(ranks(EPL, ["DAZN Premier League 1", "DAZN Premier League 2", "Premier League Darts"], "DAZN"), [4, 4, 0], "el 2 es el número del canal");
  assert.deepEqual(ranks(EPL, ["EPL 01 : 19:30 Coventry City vs Brentford", "EPL 03 : 19:30 Fulham vs Arsenal", "EPL 08", "PREMIER LEAGUE HIGHLIGHTS"], "UK Premier League"), [0, 1, 0, 0]);
  assert.deepEqual(ranks(EPL, ["EPL 01 : 19:30 Coventry City vs Brentford", "EPL 08"], "UK Premier League"), [0, 0], "hoy trae otros partidos");
  assert.deepEqual(ranks(EPL, ["EPL : CHELSEA", "EPL : ARSENAL"], "UK Premier League"), [0, 2]);
  assert.deepEqual(ranks(EPL, ["RPL 1"], "Russian Premier League"), [0]);
  assert.deepEqual(ranks({ home: "Real Betis", away: "Getafe", league: "Spanish LALIGA" }, ["LL 1"], "ES · L4-LIG4"), [3]);
  for (const league of ["English Premier League", "Italian Serie A"]) {
    const several = ["DAZN SERIE A 1 ʰᵈ", "DAZN Premier League 1", "DAZN BUNDESLIGA 1 ʰᵈ"];
    assert.deepEqual(ranks({ home: "Fulham", away: "Arsenal", league }, several, " SERIE A / BUNDESLIGA/ PREMIER / LIGUE 1 ⚽"), /Serie/.test(league) ? [4, 0, 0] : [0, 4, 0], "de varias ligas: solo los de la suya");
  }
  assert.deepEqual(ranks({ home: "Atlante", away: "Puebla", league: "Club Friendly" }, ["UK FRIENDLY 01"], "UK Football Friendly"), [0]);
});

test("dónde mirar: la liga, los partidos, las plataformas y el resto de deportes; nunca otro deporte, repeticiones ni cine", () => {
  const who = readMatch({ home: "Fulham", away: "Arsenal", league: "English Premier League", date: DATE });
  const tier = (title, genre = "deportes") => categoryTier({ title, genre }, who);
  assert.deepEqual(["Premier League", "Uk Epl+ PPV", "Eventos del Dia", "Évènements Sports", "PPV DAZN France", "Argentina Deportes"].map((t) => tier(t)), [0, 0, 1, 1, 2, 3]);
  assert.deepEqual([tier("US Soccer", ""), tier("US USA ESPN+", ""), tier("SERIE A / BUNDESLIGA/ PREMIER / LIGUE 1 ⚽", ""), tier("Bundesliga", "")], [1, 2, 1, null], "el género no siempre viene");
  for (const t of ["PPV UFC PPV", "Zona · NBA", "Liga Endesa", "F1 TV", "UK Soccer Replay", "Futbol Femenino"]) assert.equal(tier(t), null, t);
  for (const t of ["USA┃ OD PEACOCK", "24/7 | PRIME VIDEO MOVIES", "AR Shahid Cinema"]) assert.equal(tier(t, ""), null, t + ": de esa plataforma, pero no partidos");
  assert.equal(tier("Cine Premium", "peliculas"), null);
  const liga = readMatch({ home: "Real Betis", away: "Getafe", league: "Spanish LALIGA", date: DATE });
  assert.deepEqual(["LA LIGA", "LALIGA 1 / LALIGA 2", "LALIGA 2"].map((title) => categoryTier({ title, genre: "deportes" }, liga)), [0, 0, null], "la segunda división no");
  const cup = readMatch({ home: "Querétaro", away: "Necaxa", league: "Club Friendly", date: DATE });
  assert.deepEqual([tier("MX LIGA MX"), categoryTier({ title: "MX LIGA MX", genre: "deportes" }, cup)], [4, 3], "la de otra liga, al final; para un amistoso puede ser esa");
});

// ---- la búsqueda ----

const realNow = Date.now;
test.afterEach(() => { Date.now = realNow; });
let worlds = 0;
/** Un servidor con [cats] ([nombre, canales…]); [slow]: lo que tarda cada petición, en tiempo virtual; [list]: false si nunca se abrió el plugin. */
async function panel(cats, { slow = 0, list = true, servers = 1, dead = false, mute = false } = {}) {
  const n = ++worlds, net = slow ? virtualNet({ start: Date.parse("2026-12-31T00:00Z") }) : null;
  if (net) Date.now = net.now;
  const all = Array.from({ length: servers }, (_, i) => ({ url: `http://p${n}s${i}.example`, username: "u", password: "p", name: "🇲🇽" }));
  const state = { cats, dead, mute };
  const answer = (url) => {
    if (!/\.example$/.test(new URL(url).hostname)) return url.includes("bootstrap") || !url.includes("football") ? res(200, { ok: true, servers_text: "" }) : res(404);
    const action = param(url, "action");
    if (state.dead || (state.mute && action === "get_live_streams")) return kinoError("network", "down");
    if (action === "get_live_categories") return res(200, state.cats.map(([name], i) => ({ category_id: String(i + 1), category_name: name })));
    if (action === "get_live_streams") return res(200, (state.cats[Number(param(url, "category_id")) - 1] || []).slice(1).map((name, i) => ({ stream_id: Number(param(url, "category_id")) * 100 + i, name })));
    return res(200, { user_info: { auth: 1 } });
  };
  const w = installKino({
    storage: list ? { srvs: JSON.stringify({ ts: Date.now(), list: all, idx: 0, ok: true, okAt: Date.now(), mig: 1, v: 2 }), "srvChosen:v1": "1" } : {},
    routes: [(url, init) => {
      if (!net) return answer(url);
      const cap = init.timeoutMs || 15000; // sin tope propio, el de Kino
      return net.request(Math.min(slow, cap)).then(() => (slow > cap ? kinoError("timeout", "timeout") : answer(url)));
    }],
  });
  const asked = () => w.requests.filter((r) => param(r.url, "action") === "get_live_streams").map((r) => state.cats[Number(param(r.url, "category_id")) - 1][0]);
  return { ...w, net, asked, state };
}
const MATCH = { home: "Fulham", away: "Arsenal", league: "English Premier League", date: DATE };
const LISTS = [["Cine Premium", "HBO"], ["Noticias", "CNN"], ["Argentina Deportes", "ESPN", "SKY PREMIER LEAGUE"], ["Zona · NBA", "NBA 1"], ["Premier League", "PL* 1", "PL* 2"],
  ["Eventos del Dia", "€VENTO 2 · Fulh4m Vs Ars3nal · €$PN3", "14:20 · Coventry City vs. Brentford"]];

test("busca solo donde puede estar, lo más probable primero, y ordena: el partido, la categoría de la liga, los que la nombran", async () => {
  const w = await panel(LISTS);
  const cat = await fresh("catalog.js");
  const out = await cat.matchChannels(MATCH);
  assert.deepEqual(out.exact.map((c) => c.title), ["€VENTO 2 · Fulh4m Vs Ars3nal · €$PN3"]);
  assert.deepEqual(out.maybe.map((c) => c.title), ["PL* 1", "PL* 2", "SKY PREMIER LEAGUE"]);
  assert.match(out.exact[0].ref, /^live:600~6~/);
  assert.equal(out.partial, false);
  assert.deepEqual(w.asked(), ["Premier League", "Eventos del Dia", "Argentina Deportes"]);
  assert.equal(out.sports, "3", "la de «deportes» y no la de la liga");
});

test("los que pueden ser, en orden: el canal de uno de los equipos, la categoría de la liga y los que la nombran", async () => {
  await panel([["Premier League", "PL* 1"], ["Argentina Deportes", "SKY PREMIER LEAGUE"], ["Deportes Clubes", "ARSENAL TV"]]);
  const out = await (await fresh("catalog.js")).matchChannels(MATCH);
  assert.deepEqual([out.exact, out.maybe.map((c) => c.title)], [[], ["ARSENAL TV", "PL* 1", "SKY PREMIER LEAGUE"]]);
});

test("si aparece entre los partidos no recorre el resto de deportes; si no, sí", async () => {
  const rest = Array.from({ length: 12 }, (_, i) => [`Deportes ${"ABCDEFGHIJKL"[i]}`, "Canal " + i]);
  const found = await panel([...rest, ...LISTS]);
  await (await fresh("catalog.js")).matchChannels(MATCH);
  assert.ok(found.asked().length <= 5, found.asked().join());
  const none = await panel([...rest, ["Eventos del Dia", "14:20 · Coventry City vs. Brentford"]]);
  const out = await (await fresh("catalog.js")).matchChannels(MATCH);
  assert.equal(none.asked().length, 13);
  assert.deepEqual([out.exact, out.maybe, out.partial], [[], [], false]);
});

test("tope de tiempo: con un servidor lento contesta en cuatro segundos con lo que alcanzó, y lo dice", async () => {
  const many = [...LISTS, ...Array.from({ length: 9 }, (_, i) => ["Deportes " + i, "Canal " + i])].filter(([n]) => n !== "Eventos del Dia");
  const w = await panel(many, { slow: 1500 });
  const cat = await fresh("catalog.js");
  const t0 = w.net.now();
  const out = await w.net.run(cat.matchChannels(MATCH));
  assert.ok(w.net.now() - t0 <= 4000, String(w.net.now() - t0));
  assert.deepEqual(out.maybe.map((c) => c.title), ["PL* 1", "PL* 2", "SKY PREMIER LEAGUE"]);
  assert.equal(out.partial, true);
  assert.ok(w.requests.every((r) => r.init.timeoutMs > 0 && r.init.timeoutMs <= 4000), "ninguna petición puede durar más que la búsqueda");
});

test("uno que no contesta, o el plugin sin abrir nunca y sin red buena: falla en cuatro segundos, no se queda esperando", async () => {
  for (const list of [true, false]) {
    const w = await panel(LISTS, { slow: 60_000, list });
    const cat = await fresh("catalog.js");
    const t0 = w.net.now();
    await assert.rejects(w.net.run(cat.matchChannels(MATCH)));
    assert.ok(w.net.now() - t0 <= 4000, `${list}: ${w.net.now() - t0}`);
  }
});

// ---- la pantalla ----

const all = (n, ok, out = []) => {
  if (n && typeof n === "object") { if (ok(n)) out.push(n); for (const v of Object.values(n)) all(v, ok, out); }
  return out;
};
const texts = (tree) => all(tree.body, (x) => x.type === "Text" || x.type === "ListTile").map((x) => x.text || x.title);
const MAIN = { name: "main", params: {} };
const SECTION = { name: "live", params: {}, args: { match: MATCH } }; // como la abre la sección del Inicio de Kino

async function open(route, device = "phone", S = null) {
  S = S || await fresh("screen.js");
  let state = {};
  const stack = [route];
  const view = async () => {
    const tree = await S.screen({ state, route: stack.at(-1), device, lang: "es" });
    assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(tree)), "es", undefined, { apiVersion: 36 }).dropped, []);
    return tree;
  };
  const ev = async (name, extra = {}) => {
    const out = await S.screenEvent({ name, state, route: stack.at(-1), device, lang: "es", ...extra });
    for (const [k, v] of Object.entries((out && out.state) || {})) { if (v === null) delete state[k]; else state[k] = v; } // como Kino
    if (out && out.route && out.route.push) stack.push({ name: out.route.push, params: JSON.parse(JSON.stringify(out.route.params || {})) });
    if (out && out.route && out.route.pop && stack.length > 1) stack.pop();
    return out;
  };
  /** Dibuja y atiende el temporizador hasta que no pide más. */
  const settle = async () => {
    for (let i = 0; i < 6; i++) { const v = await view(); if (!v.every) return v; await ev(v.every.event); }
    throw new Error("no se asienta");
  };
  const tap = (tree, key) => { const n = all(tree, (x) => x.key === key)[0], t = n.onPressed || n.onTap; return typeof t === "string" ? ev(t) : ev(t.event, { arg: t.arg }); };
  return { view, ev, settle, tap, route: () => stack.at(-1), again: () => open(route, device, S) }; // again: otra apertura, el mismo plugin
}

for (const device of ["phone", "tv"]) {
  test(`${device}: tocar un partido, en la sección o en «Partidos de hoy», abre En vivo buscándolo y muestra sus canales`, async () => {
    await panel(LISTS);
    const inApp = await open(MAIN, device);
    await inApp.ev("lsearch", { value: "tyc" }); // lo que se buscó antes en En vivo no tapa el partido
    await inApp.ev("go", { arg: goMatch({ home: { name: "Fulham" }, away: { name: "Arsenal" }, league: MATCH.league, date: DATE }).arg });
    assert.deepEqual(inApp.route(), { name: "live", params: { match: MATCH } });
    for (const p of [await open(SECTION, device), inApp]) {
      const first = await p.view();
      assert.equal(first.every.event, "ltick");
      assert.ok(all(first, (x) => x.text === "Buscando este partido…").length);
      const v = await p.settle();
      assert.deepEqual(texts(v), ["Fulham vs Arsenal", "English Premier League", "Este partido", "€VENTO 2 · Fulh4m Vs Ars3nal · €$PN3", "Puede estar en estos canales", "PL* 1", "PL* 2", "SKY PREMIER LEAGUE"]);
      assert.deepEqual(all(v, (x) => x.key === "match-0")[0].onTap.go.play, { ref: all(v, (x) => x.key === "match-0")[0].onTap.go.play.ref, kind: "live", id: "live-600", title: "€VENTO 2 · Fulh4m Vs Ars3nal · €$PN3" });
      assert.equal(all(v, (x) => x.key === "matchElse").length, 0);
    }
  });
}

test("abierta desde la sección busca al abrir, sin esperar al temporizador", async () => {
  await panel(LISTS);
  const p = await open(SECTION);
  await p.view();
  await p.ev("open");
  const v = await p.view();
  assert.equal(v.every, undefined);
  assert.ok(texts(v).includes("Este partido"));
});

test("sin canal lo dice y ofrece los de deportes y otro servidor, que lo busca de nuevo", async () => {
  const w = await panel([["Cine Premium", "HBO"], ["Eventos del Dia", "14:20 · Coventry City vs. Brentford"], ["Argentina Deportes", "ESPN", "TyC"]], { servers: 2 });
  const p = await open(SECTION);
  const none = await p.settle();
  assert.deepEqual(texts(none), ["Fulham vs Arsenal", "English Premier League", "No encontré este partido en este servidor."]);
  assert.deepEqual(all(none, (x) => x.key === "matchElse")[0].children.map((b) => b.labelText), ["Ver canales de deportes", "Cambiar de servidor"]);

  w.state.cats = LISTS; // el otro servidor sí lo tiene
  await p.tap(none, "matchServer");
  assert.equal(p.route().name, "servers");
  await p.ev("srv.pick", { arg: "1" });
  assert.equal(p.route().name, "live");
  assert.ok(texts(await p.settle()).includes("Este partido"));

  const q = await open(SECTION);
  w.state.cats = [["Eventos del Dia", "14:20 · Coventry City vs. Brentford"], ["Argentina Deportes", "ESPN", "TyC"]];
  await q.ev("srv.next");
  const again = await q.settle();
  await q.tap(again, "matchSports");
  assert.deepEqual(all(await q.settle(), (x) => x.type === "titleGrid")[0].items.map((i) => i.title), ["ESPN", "TyC"]);
});

test("volver al mismo partido en unos minutos no lo busca otra vez", async () => {
  const w = await panel(LISTS);
  const p = await open(SECTION);
  await p.settle();
  const n = w.requests.length;
  await p.settle();
  assert.equal(w.requests.length, n);
  const t = Date.now();
  Date.now = () => t + 4 * 60 * 1000;
  await (await p.again()).ev("open");
  assert.equal(w.requests.length, n, "ni al abrirlo otra vez desde el Inicio, a los cuatro minutos");
  Date.now = () => t + 6 * 60 * 1000;
  assert.equal((await p.view()).every.event, "ltick", "pasados cinco, sí");
});

for (const how of ["dead", "mute"]) test(`si el servidor falla lo dice, con Reintentar y otro servidor (${how === "dead" ? "no contesta" : "da las categorías y ningún canal"})`, async () => {
  const w = await panel(LISTS, { [how]: true });
  const p = await open(SECTION);
  const bad = await p.settle();
  assert.equal(all(bad, (x) => x.type === "MaterialBanner")[0].action.onTap, "lretry");
  assert.deepEqual(all(bad, (x) => x.key === "matchElse")[0].children.map((b) => b.key), ["matchServer"]);
  w.state[how] = false;
  await p.ev("lretry");
  assert.ok(texts(await p.settle()).includes("Este partido"));
});

test("escribir en la búsqueda deja el partido, y borrarla no lo trae de vuelta", async () => {
  await panel(LISTS);
  const p = await open(SECTION);
  await p.settle();
  await p.ev("lsearch", { value: "tyc" });
  assert.equal(all(await p.view(), (x) => x.type === "TextField")[0].value, "tyc");
  await p.ev("lsearch", { value: "" });
  const v = await p.settle();
  assert.equal(all(v, (x) => x.key === "matchTitle").length, 0);
  assert.ok(all(v, (x) => x.type === "titleGrid").length, "los canales de una categoría");
});

test("Atrás desde esa ruta, que es la primera, cierra la pantalla; desde una apilada vuelve a la anterior", async () => {
  await panel(LISTS);
  assert.deepEqual(await (await open(SECTION)).ev("back"), { close: true });
  assert.deepEqual((await (await open({ name: "live", params: { match: MATCH } })).ev("back")).route, { pop: true });
});
