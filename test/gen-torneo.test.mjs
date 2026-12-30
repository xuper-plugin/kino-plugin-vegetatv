// scripts/gen-torneo.mjs: el cruce de catálogos con TMDB, los mínimos por sección y una corrida entera contra un bootstrap,
// un panel y un TMDB falsos (sin red).
import test from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normTitle, matchIndex, pick, markDup, cleanPoster, channelsOf, backChannels, ponteLight, buildTorneo, buildSagas, pageHash, weight, run } from "../scripts/gen-torneo.mjs";
import { parseLiveRef } from "../src/liveFailover.js";
import { SAGAS } from "../scripts/torneo-lists.mjs";
import { keyOf } from "../src/panels.js";
import { openFeed } from "../scripts/feed-set.mjs";
import { renderImages } from "../scripts/torneo-img.mjs";
import { fileURLToPath } from "node:url";

const NOW = Date.UTC(2026, 11, 29, 17);
const row = (id, name, extra = {}) => ({ stream_id: id, name, category_id: "1", container_extension: "mp4", added: id, ...extra });
const film = (id, title, date, extra = {}) => ({ id, title, release_date: date, poster_path: `/p${id}.jpg`, backdrop_path: `/b${id}.jpg`, vote_average: 7.25, vote_count: 900, popularity: id, ...extra });
const show = (id, name, extra = {}) => ({ id, name, first_air_date: "2020-01-01", poster_path: `/p${id}.jpg`, backdrop_path: `/b${id}.jpg`, popularity: id, vote_average: 8, genre_ids: [16], original_language: "ja", ...extra });
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);

test("normTitle quita prefijo, año y calidad sin comerse el título", () => {
  assert.equal(normTitle("ES - Rocky (1976) 4K"), "rocky");
  assert.equal(normTitle("MULTI ▎ Duna: Parte Dos [LAT] - 2024"), "duna parte dos");
  assert.equal(normTitle("| LAT | El último samurái FHD"), "el ultimo samurai");
  assert.equal(normTitle("Line of Duty"), "line of duty");
  assert.equal(normTitle("Blade Runner 2049"), "blade runner 2049");
});

test("cruce: por id, por título y año ±1; corto sin año no; español gana y CAM pierde", () => {
  const index = matchIndex([
    row(1, "Otro nombre", { tmdb: "10" }),
    row(2, "Contacto Sangriento (1989)"),
    row(3, "Rocky"),
    row(4, "Guerra Mundial Z"),
    row(5, "Volver al futuro (1985)", { category_id: "9", added: 500 }),
    row(6, "Volver al futuro (1985) CAM", { added: 900 }),
    row(7, "Volver al futuro (1985)", { added: 1 }),
    row(8, "Dune 2021"),
  ], { 1: 0 });
  const id = (x) => pick(index, x)?.row.stream_id;
  assert.equal(id(film(10, "Cualquiera", "2000-01-01")), 1);
  assert.equal(id(film(11, "Contacto sangriento", "1988-02-26")), 2);
  assert.equal(id(film(11, "Contacto sangriento", "1992-02-26")), undefined);
  assert.equal(id(film(12, "Rocky", "1976-11-21")), undefined);
  assert.equal(id(film(13, "Guerra mundial Z", "2013-06-20")), 4);
  assert.equal(id(markDup([film(13, "Guerra mundial Z", "2013-06-20"), film(14, "Guerra Mundial Z", "1950-01-01")])[0]), undefined);
  assert.equal(id(film(15, "Volver al futuro", "1985-07-03")), 7);
  assert.equal(id(film(16, "Dune", "2021-09-15")), 8);
  assert.equal(pick(matchIndex([row(1, "Heat (1995)", { tmdb: 99 })]), film(10, "Heat", "1995-01-01")), null, "con id de otra película no cruza por título");
});

test("con 300 filas en español solo cuentan esas; con menos, todas", () => {
  const es = range(1000, 300).map((n) => row(n, "es " + n, { tmdb: n, category_id: n < 1150 ? "1" : "2" }));
  const fr = row(5, "solo en francés", { tmdb: 5, category_id: "9" });
  assert.equal(matchIndex([...es, fr], { 1: 0, 2: 1 }).byId.has(5), false);
  assert.equal(matchIndex([...es.slice(1), fr], { 1: 0, 2: 1 }).byId.has(5), true);
});

test("los tráileres no son la película", () => {
  const index = matchIndex([row(1, "Avengers: Doomsday Trailer Final", { tmdb: 10 }), row(2, "Duna Tráiler oficial"), row(3, "Gran Viaje - Teaser")]);
  assert.equal(index.byId.size + index.byName.size, 0);
});

test("grabación de sala: también en minúsculas las señales largas; CAM, TS y LINE solo en mayúsculas", () => {
  const cam = (name) => matchIndex([row(1, name, { tmdb: 10 })]).byId.get(10)[0].cam;
  for (const n of ["hdts", "HdCam", "sdcam", "camrip", "TeleSync", "tsrip", "screener", "CAM", "TS", "LINE"]) assert.equal(cam("Peli " + n), 1, n);
  for (const n of ["Peli (cam)", "Line of Duty", "El ts", "The Camp"]) assert.equal(cam(n), 0, n);
  assert.equal(normTitle("Duna Parte Dos hdcam"), "duna parte dos");
  assert.equal(normTitle("Duna Parte Dos CamRip"), "duna parte dos");
});

test("el id del servidor no vale si el año del nombre lo contradice; puede cruzar por título", () => {
  const civil = film(10, "Capitán América: Civil War", "2016-04-27");
  for (const name of ["WAR 2019", "War (2019)", "War [2019]", "War - 2019", "War 2019 HDCAM"]) {
    const index = matchIndex([row(1, name, { tmdb: "10", year: "2016" })], {}, new Map([[10, civil]]));
    assert.equal(pick(index, civil), null, name);
    assert.equal(pick(index, film(11, "War", "2019-10-02"))?.row.stream_id, 1, name);
  }
  const ok = (name, x) => pick(matchIndex([row(1, name, { tmdb: x.id })]), x)?.row.stream_id;
  assert.equal(ok("Civil War (2017)", civil), 1, "un año de diferencia vale");
  assert.equal(ok("Wonder Woman 1984", film(12, "Wonder Woman 1984", "2020-12-16")), 1, "el año es parte del título");
  assert.equal(ok("Blade Runner 2049", film(13, "Blade Runner 2049", "2017-10-04")), 1);
  assert.equal(ok("1917", film(14, "1917", "2019-12-25")), 1);
});

test("estrenos: primero sin grabación de sala, luego tendencia y popularidad; el duelo sin ellas", () => {
  const data = lists();
  data.sagas = [];
  data.estrenos = range(100, 8).map((n) => film(n, "Estreno " + n, n === 107 ? "2026-07-10" : "2026-12-01"));
  data.trending = [film(107, "Estreno 107", "2026-07-10", { media_type: "movie" }), film(100, "Estreno 100", "2026-12-01", { media_type: "movie" }), film(103, "Estreno 103", "2026-12-01", { media_type: "movie" })];
  const index = { key: "abc", vod: matchIndex(range(100, 8).map((n) => row(n, n === 100 ? "x CAM" : "x" + n, { tmdb: n }))), series: matchIndex([]), channels: [] };
  const t = buildTorneo(index, data, NOW);
  assert.deepEqual(t.estrenos.map((e) => e.tmdb), [107, 103, 106, 105, 104, 102, 101, 100]);
  assert.equal(t.duelo.length, 4);
  assert.ok(!t.duelo.some((c) => c.tmdb === 100));
});

test("canales: nombre fijo por marca, letras raras incluidas", () => {
  const streams = ["ᴸᴵᴳᴬ ᴹˣ | FOX SPORTS 2 MX HD®", "ESPN NEWS", "ESPN 2 FHD", "Lⓐs Estrellⓐs", "Aztecⓐ Uno", "HBO Family", "HBO 2", "HBO HD", "AMC Break",
    "Discovery Home & Health", "Discovery Channel", "Disney Jr", "Disney XD", "CARACOL NOTICIAS", "Caracol TV", "Win Sports+"].map((name, i) => ({ name, stream_id: i + 1, category_id: "1" }));
  const got = channelsOf(streams, new Map([["1", "COLOMBIA"]]));
  assert.deepEqual(got.map((c) => c.title), ["ESPN 2", "Fox Sports 2", "Win Sports", "Caracol", "Las Estrellas", "TV Azteca", "HBO", "Discovery"]);
  assert.equal(got.find((c) => c.title === "HBO").s.name, "HBO HD");
  assert.deepEqual(channelsOf([{ name: "AMC", category_id: "1" }, { name: "Disney Channel HD", category_id: "1" }, { name: "Cartoon Network", category_id: "1" }], new Map()).map((c) => c.title), ["Cartoon Network", "AMC", "Disney Channel"]);
});

test("canales: cada uno se prueba dos veces y lleva hasta tres servidores donde el mismo abrió las dos", async () => {
  const S = Object.fromEntries(["a", "b", "c", "d", "e", "f"].map((k) => [k, { url: `http://${k}.example`, username: "usu", password: "cla" }]));
  const canal = (id, title) => ({ id: "live-" + id, ref: `live:${id}~7~co~co._.x`, title });
  const homes = () => new Map(Object.entries({ a: [canal(1, "ESPN"), canal(2, "Caracol"), canal(3, "HBO")], b: [canal(4, "ESPN 1"), canal(5, "Caracol")], c: [canal(6, "ESPN")], d: [canal(7, "ESPN")], e: [canal(8, "ESPN")], f: [canal(9, "ESPN")] })
    .map(([k, canales]) => [k, { canales }]));
  const asked = {}, busy = {};
  // 2 y 3 no abren nunca (uno da una página, el otro un trozo vacío); 6 abre solo la segunda vez.
  const fetch = async (url) => {
    const u = new URL(url), k = u.hostname[0], id = u.pathname.split("/").pop().split(".")[0];
    assert.ok(!busy[k], "un canal a la vez por cuenta"); busy[k] = true; await new Promise((ok) => setTimeout(ok, 1)); busy[k] = false;
    if (id.startsWith("trozo")) return new Response(id === "trozo3" ? "" : "video");
    asked[id] = (asked[id] || 0) + 1;
    return new Response(id === "2" || (id === "6" && asked[id] === 1) ? "<html>" : `#EXTM3U\n#EXTINF:5,\ntrozo${id}.ts\n`);
  };
  const h = homes();
  await backChannels(h, new Map(Object.entries(S)), { fetch });
  const refs = Object.fromEntries([...h].map(([k, t]) => [k, t.canales.map((c) => c.ref.split("~").slice(4).join("~"))]));
  assert.deepEqual(refs, {
    a: ["b.4,d.7,e.8", "!b.5"], // HBO no abre aquí y nadie más lo tiene: no sale
    b: ["d.7,e.8,f.9", ""], c: ["d.7,e.8,f.9"], d: ["e.8,f.9,a.1"], e: ["f.9,a.1,b.4"], f: ["a.1,b.4,d.7"],
  });
  assert.ok(Object.values(asked).every((n) => n === 2));
  assert.deepEqual(parseLiveRef(h.get("a").canales[1].ref).alts, [{ k: "b", id: "5" }], "lo que lee el plugin");
  // Si no abre ninguno en ninguna parte, el problema es de aquí: se quedan todos.
  const down = homes();
  await backChannels(down, new Map(Object.entries(S)), { fetch: async () => { throw new Error("sin red"); } });
  assert.deepEqual([...down], [...homes()]);
});

test("ponte.light: claro por encima de 140, medido una vez por foto", async () => {
  let asked = 0;
  const cache = {}, measure = async (src) => { asked++; assert.match(src, /\/w780\/claro\.jpg$|\/w780\/oscuro\.jpg$/); return src.includes("claro") ? 141 : 140; };
  assert.equal(await ponteLight("/claro.jpg", cache, measure), true);
  assert.equal(await ponteLight("/claro.jpg", cache, measure), true);
  assert.equal(await ponteLight("/oscuro.jpg", cache, measure), false);
  assert.equal(asked, 2);
  assert.equal(await ponteLight("/x.jpg", cache, async () => null), undefined);
});

const parts = [film(301, "Saga uno", "2001-01-01"), film(302, "Saga dos", "2002-01-01"), film(303, "Saga tres", "2026-12-01")];
const lists = () => ({
  cartas: ["t-a", "t-b", "e-c"].map((id) => ({ id, title: id, titleEn: id, pos: "50%", ...(id === "e-c" ? { company: "1" } : {}), items: range(200, 8).map((n) => film(n, "Peli " + n, "2010-01-01")) })),
  peleadores: range(1, 5).map((n) => ({ id: "a-" + n, person: n, name: "P" + n, photo: "/f.jpg", films: range(200, 8).map((i) => film(i, "Peli " + i, "2010-01-01")) })),
  sagas: [{ id: 7, title: "Saga", titleEn: "Saga", pos: "62%", backdrop_path: "/s.jpg", parts }],
  estrenos: range(100, 6).map((n) => film(n, "Estreno " + n, "2026-12-01")).concat(parts[2]),
  trending: range(100, 10).map((n) => film(n, "Estreno " + n, "2026-12-01", { media_type: "movie" })),
  runtimes: { 301: 100, 302: 110 },
});
const indexOf = (ids) => ({ key: "abc", vod: matchIndex(ids.map((n) => row(n, "x" + n, { tmdb: n }))), series: matchIndex([]), channels: [] });
const ALL = [...range(100, 10), ...range(200, 8), 301, 302, 303];

test("el Inicio completo, con sus formas", () => {
  const t = buildTorneo(indexOf(ALL), lists(), NOW);
  assert.equal(t.top10.length, 10);
  assert.equal(t.estrenos.length, 7);
  assert.equal(t.estrenos[0].fama > 0 && t.estrenos[0].nota, 7.3);
  assert.match(t.estrenos[0].thumb, /^t-\d+-[0-9a-f]{4}\.webp$/);
  const first = t.estrenos[0];
  assert.match(first.ficha.es, new RegExp("^ficha-" + first.tmdb + "-[0-9a-f]{4}-es\\.webp$"));
  assert.equal(first.ficha.en, first.ficha.es.replace("-es.", "-en."));
  assert.equal(first.titleEn, first.title, "sin título en inglés, el mismo");
  const english = buildTorneo(indexOf(ALL), { ...lists(), titlesEn: { [first.tmdb]: "In English" } }, NOW).estrenos[0];
  assert.equal(english.titleEn, "In English");
  assert.notEqual(english.ficha.es, first.ficha.es);
  assert.equal("ficha" in t.ponte.estreno || "titleEn" in t.ponte.estreno, false);
  assert.deepEqual(t.cartas.map((c) => c.id), ["t-a", "t-b", "e-c"]);
  assert.match(t.cartas[0].img, /^c-t-a-[0-9a-f]{4}\.webp$/);
  assert.match(t.cartas[0].head, /^\/b\d+\.jpg$/);
  assert.deepEqual(t.estudios, ["e-c"]);
  assert.equal(t.peleadores[0].total, 8);
  assert.match(t.peleadores[0].faceG, /^p-1-g-[0-9a-f]{4}\.webp$/);
  const renamed = lists();
  renamed.peleadores[0].name = "Otro";
  const other = buildTorneo(indexOf(ALL), renamed, NOW).peleadores[0];
  assert.notEqual(other.stage, t.peleadores[0].stage, "la banda lleva el nombre");
  assert.equal(other.faceV, t.peleadores[0].faceV);
  assert.match(t.sagas[0].img, /^s-7-[0-9a-f]{4}\.webp$/);
  assert.deepEqual([t.ponte.saga, t.ponte.ids, t.ponte.min, t.ponte.estreno.tmdb], ["s-7", [301, 302], 210, 303]);
  assert.equal(t.duelo.length, 4);
  assert.equal(t.anime, null);
  assert.ok(weight(t) <= 40 * 1024);
});

test("en el Inicio van 12 sagas y la de «ponte»; la lista completa sale aparte", () => {
  const many = lists();
  const three = (n) => range(1000 + n * 10, 3).map((i, k) => film(i, "Parte " + i, "200" + k + "-01-01"));
  many.sagas = [...range(1, 14).map((n) => ({ id: n + 100, title: "S" + n, titleEn: "S" + n, pos: "50%", backdrop_path: "/s.jpg", parts: three(n) })), ...many.sagas];
  const index = indexOf([...ALL, ...range(1, 14).flatMap((n) => range(1000 + n * 10, 3))]);
  const t = buildTorneo(index, many, NOW);
  assert.equal(buildSagas(index, many, NOW).length, 15);
  assert.deepEqual(t.sagas.map((x) => x.id), [...range(101, 12).map((n) => "s-" + n), "s-7"]);
  assert.equal(t.ponte.saga, "s-7");
  assert.equal(new Set(SAGAS.map((x) => x[0])).size, SAGAS.length);
  assert.ok(SAGAS.length >= 80);
});

test("cada saga del Inicio lleva su tarjeta; el nombre cambia con la foto, el número y el nombre", () => {
  const t = buildTorneo(indexOf(ALL), lists(), NOW);
  const card = t.sagas[0].card;
  assert.match(card.es, /^sc-7-[0-9a-f]{4}-es\.webp$/);
  assert.equal(card.en, card.es.replace("-es.", "-en."));
  assert.equal("card" in buildSagas(indexOf(ALL), lists(), NOW)[0], false, "la lista de los caminos no la lleva");
  for (const change of [{ title: "Otra" }, { backdrop_path: "/o.jpg" }, { pos: "10%" }, { parts: [...parts, film(304, "Saga cuatro", "2026-12-02")] }]) {
    const data = lists();
    Object.assign(data.sagas[0], change);
    assert.notEqual(buildTorneo(indexOf([...ALL, 304]), data, NOW).sagas[0].card.es, card.es, Object.keys(change)[0]);
  }
});

test("servidor chico: estrenos con la lista vieja, Top 10 por popularidad, peleadores de 4 y duelo", () => {
  const data = { ...lists(), trending: [film(100, "Estreno 100", "2026-12-01", { media_type: "movie" })] };
  data.estrenos = range(100, 4).map((n) => film(n, "Estreno " + n, "2026-12-01"));
  data.older = [film(500, "Vieja 500", "2025-02-01", { popularity: 999 }), film(501, "Vieja 501", "2026-03-01", { popularity: 1 }), film(502, "Vieja 502", "2026-04-01", { popularity: 2 }), film(503, "Muy vieja", "2024-01-01")];
  data.airing = [show(600, "Serie 600", { popularity: 5000, original_language: "en", genre_ids: [18] })];
  const index = indexOf([...range(100, 4), ...range(500, 4), ...range(200, 4)]);
  index.series = matchIndex([{ series_id: 9, name: "Serie 600", tmdb: 600, category_id: "1" }]);
  const t = buildTorneo(index, data, NOW);
  assert.deepEqual(t.estrenos.map((e) => e.tmdb), [100, 103, 102, 101, 502, 501, 500], "los de 180 días; luego los de menos de un año y al final los demás");
  assert.equal(t.top10.length, 10);
  assert.equal(t.top10[0].tmdb, 100, "primero la tendencia");
  assert.deepEqual([t.top10[1].tmdb, t.top10[1].kind, t.top10[2].tmdb], [600, "series", 500]);
  assert.equal(new Set(t.top10.map((c) => c.ref)).size, 10);
  assert.equal(t.peleadores.length, 5);
  assert.equal(t.peleadores[0].total, 4);
  assert.equal(t.duelo.length, 4);
});

test("con 10 estrenos en 180 días la lista vieja no entra", () => {
  const data = lists();
  data.estrenos = range(100, 10).map((n) => film(n, "Estreno " + n, "2026-12-01"));
  data.older = [film(500, "Vieja 500", "2026-03-01", { popularity: 999 })];
  const t = buildTorneo(indexOf([...ALL, 500]), data, NOW);
  assert.ok(t.estrenos.length === 10 && !t.estrenos.some((e) => e.tmdb === 500));
});

test("el afiche limpio: el más votado sin texto, de 1000 px o más y con forma de afiche", () => {
  const p = (file_path, width, height, vote_average) => ({ file_path, width, height, aspect_ratio: width / height, vote_average });
  assert.equal(cleanPoster([p("/chico.jpg", 900, 1350, 9), p("/ancho.jpg", 2000, 1125, 9), p("/b.jpg", 2000, 3000, 5), p("/a.jpg", 1000, 1500, 6)])?.file_path, "/a.jpg");
  assert.equal(cleanPoster([p("/chico.jpg", 500, 750, 9)]), undefined);
  const t = buildTorneo(indexOf(ALL), { ...lists(), art: { 303: "/limpio.jpg" } }, NOW);
  assert.equal(t.estrenos.find((e) => e.tmdb === 303).art, "/limpio.jpg");
  assert.equal("art" in t.estrenos.find((e) => e.tmdb === 100), false);
  assert.equal("art" in t.ponte.estreno, false);
});

test("fama es el puesto mundial en la tendencia: igual en todos los servidores, y 0 fuera de ella", () => {
  const data = lists();
  data.trending = [{ id: 1, media_type: "person", name: "Alguien" }, film(900, "Nadie la tiene", "2026-12-01", { media_type: "movie" }),
    film(901, "Documental", "2026-12-01", { media_type: "movie", genre_ids: [99] }), film(100, "Estreno 100", "2026-12-01", { media_type: "movie" })];
  const other = { key: "xyz", vod: matchIndex(range(100, 7).map((n) => row(n + 5000, "ES - otro " + n, { tmdb: n }))), series: matchIndex([]), channels: [] };
  const a = buildTorneo(indexOf(ALL), data, NOW).estrenos, b = buildTorneo(other, data, NOW).estrenos;
  const of = (l, id) => l.find((e) => e.tmdb === id);
  assert.deepEqual([of(a, 100).fama, of(b, 100).fama, of(a, 101).fama], [2, 2, 0]);
  for (const e of b) assert.deepEqual([of(a, e.tmdb).title, of(a, e.tmdb).ficha], [e.title, e.ficha]);
  assert.notEqual(of(a, 100).ref, of(b, 100).ref);
});

test("saga incompleta no sale, y cada sección respeta su mínimo", () => {
  const t = buildTorneo(indexOf([...range(100, 3), ...range(200, 3), 301, 302]), lists(), NOW);
  assert.deepEqual([t.sagas, t.cartas, t.estudios, t.peleadores, t.top10, t.estrenos], [[], [], [], [], [], []]);
  assert.equal(t.ponte, null);
});

test("el nombre de la página de anime cambia solo con lo que se dibuja", () => {
  const items = [{ tmdb: 1, title: "A", eps: 3, backdrop: "/x" }];
  assert.equal(pageHash(items), pageHash([{ ...items[0], tmdb: 2 }]));
  assert.notEqual(pageHash(items), pageHash([{ ...items[0], eps: 4 }]));
});

// ---- la corrida entera ----------------------------------------------------------------------------------------------

const HOST = "panel.example", USER = "usuarioxx", PASS = "claveyy";
const FIGHTS = [1366, 1885, 11690, 10222, 14756, 45317];
const movies = [...FIGHTS, ...range(100, 12), ...range(200, 9), ...range(300, 3)];
const series = range(400, 6);
const titleFor = (n) => (n < 200 ? "Estreno " + n : n < 300 ? "Peli " + n : "Saga " + n);

function world() {
  const calls = [], asked = [], imageAsks = [], trends = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const aired = { air_date: "2026-12-27", season_number: 1, episode_number: 3 };
  const panel = (q) => {
    const action = q.get("action");
    calls.push(action || "login");
    if (/_categories$/.test(action || "")) return [{ category_id: "1", category_name: action === "get_live_categories" ? "COLOMBIA" : "Acción" }, { category_id: "2", category_name: "XXX Adultos" }];
    if (action === "get_vod_streams") return [...movies.map((n) => row(n, titleFor(n), { tmdb: n })), row(999, "Prohibida", { tmdb: 111, category_id: "2" })];
    if (action === "get_series") return series.map((n) => ({ series_id: n, name: "Serie " + n, tmdb: n, category_id: "1", last_modified: n }));
    if (action === "get_live_streams") return ["CO | ESPN HD", "ESPN 2", "CARACOL", "Canal Raro"].map((name, i) => ({ stream_id: 500 + i, name, category_id: "1" }));
    if (action === "get_series_info") return { info: { name: "Serie" }, episodes: { 1: [1, 2, 3].map((e) => ({ id: e, episode_num: e })) } };
    return { user_info: { auth: 1 } };
  };
  const many = (l) => ({ results: l, total_pages: 1 });
  const tmdb = (u) => {
    if (u.searchParams.get("language") === "en-US" && /\/movie\/\d+$/.test(u.pathname)) return { title: "Movie " + u.pathname.split("/").pop() };
    const path = u.pathname.slice(3), q = u.searchParams;
    if (path === "trending/all/day" && q.get("page") === "1") trends.push(1);
    if (/^movie\/\d+\/images$/.test(path)) {
      imageAsks.push(q.get("include_image_language") + " " + q.get("language"));
      return path === "movie/100/images" ? { posters: [{ file_path: "/limpio100.jpg", width: 2000, height: 3000, aspect_ratio: 0.667, vote_average: 5 }, { file_path: "/otro.jpg", width: 2000, height: 3000, aspect_ratio: 0.667, vote_average: 4 }] } : { posters: [] };
    }
    const films = range(200, 9).map((n) => film(n, titleFor(n), "2010-01-01"));
    if (path === "trending/all/day") return many([...range(100, 9).map((n) => film(n, titleFor(n), "2026-12-01", { media_type: "movie" })), { ...show(405, "Serie 405", { genre_ids: [18], original_language: "en" }), media_type: "tv" }]);
    if (path === "discover/movie") { if (q.get("primary_release_date.gte") === "2024-12-29") asked.push(q.get("primary_release_date.lte") + " p" + q.get("page")); }
    if (path === "discover/movie") return many(q.get("primary_release_date.gte") ? range(100, 12).map((n) => film(n, titleFor(n), "2026-12-01")) : films);
    if (path === "discover/tv") return many(range(400, 5).map((n) => show(n, "Serie " + n)));
    if (/^person\/\d+$/.test(path)) return { profile_path: "/cara.jpg" };
    if (/movie_credits$/.test(path)) return { cast: films.map((f) => ({ ...f, character: "Alguien" })) };
    if (path === "collection/1241") return { name: "Harry Potter - Colección", backdrop_path: "/hp.jpg", parts: range(300, 3).map((n, i) => film(n, titleFor(n), `200${i + 1}-01-01`)) };
    if (/^tv\/\d+$/.test(path)) return { last_episode_to_air: aired, next_episode_to_air: { air_date: "2027-01-03", season_number: 1, episode_number: 4 } };
    if (/^movie\/\d+$/.test(path)) return { ...film(Number(path.slice(6)), "Ficha", "2015-01-01"), runtime: 90 };
    return null;
  };
  const fetch = async (url) => {
    const u = new URL(String(url?.href || url));
    if (u.pathname.endsWith("bootstrap.php")) return json({ ok: true, servers_text: `https://${HOST}/player_api.php?username=${USER}&password=${PASS}` });
    if (u.pathname.endsWith("player_api.php")) return json(panel(u.searchParams));
    if (u.pathname.startsWith("/live/")) return new Response(u.pathname.endsWith(".m3u8") ? "#EXTM3U\n#EXTINF:5,\n1.ts" : "video");
    if (u.hostname === "api.themoviedb.org") { const d = tmdb(u); return d ? json(d) : json({}, 404); }
    return json({}, 404);
  };
  return { fetch, calls, asked, imageAsks, trends };
}

test("corrida entera: archivos sellados, sin hosts ni cuentas, con el catálogo guardado y el anterior arrastrado", async () => {
  const KEY = "ab".repeat(32), dir = mkdtempSync(join(tmpdir(), "torneo-test-"));
  const w = world(), logs = [];
  const go = (name, extra = {}) => run({ out: join(dir, name), cacheDir: join(dir, "cache"), img: false, feedKey: KEY, tmdbKey: "llavedetmdb", fetch: w.fetch, now: NOW, log: (s) => logs.push(s), ...extra });
  assert.equal(await go("uno"), true, logs.join("\n"));

  const [file] = readdirSync(join(dir, "uno", "torneo"));
  const key = file.split(".")[0];
  const open = (out, sub) => openFeed(readFileSync(join(dir, out, sub, file), "utf8"), Buffer.from(KEY, "hex"));
  const { v, obj: t } = open("uno", "torneo");
  assert.equal(v, 2);
  assert.deepEqual([t.serverKey, t.at, t.estrenos.length, t.top10.length], [key, NOW, 10, 10], logs.join("\n"));
  assert.equal(t.peleadores.length, 10);
  assert.ok(t.estrenos.every((e) => e.titleEn === "Movie " + e.tmdb && e.ficha.es && e.ficha.en), "título en inglés de cada estreno");
  assert.ok(t.cartas.length >= 3);
  assert.deepEqual(t.sagas.map((s) => s.title), ["Harry Potter"]);
  assert.equal(t.anime.items.length, 4);
  assert.equal(t.anime.items[0].eps, 3);
  assert.deepEqual([t.anime.nuevos[0].ep, t.anime.nuevos[0].next], ["E3", "2027-01-03T12:00:00.000Z"]);
  assert.equal(t.caps[0].ep, "T1 E3");
  assert.deepEqual(t.canales.map((c) => c.title.includes("ESPN") || c.title.toUpperCase().includes("CARACOL")), [true, true]);
  assert.ok(!t.estrenos.some((e) => e.tmdb === 111 && e.ref.includes("999")), "la copia adulta no entra");

  const fights = t.cartas.find((c) => c.id === "t-torneos");
  assert.equal(fights.head, "/b480530.jpg", "el fondo del dibujo (Creed 2)");
  assert.equal(fights.img, "c-t-torneos-" + createHash("sha1").update("/b480530.jpg30%").digest("hex").slice(0, 4) + ".webp");
  assert.match(t.peleadores[0].stage, /^p-16483-s-[0-9a-f]{4}\.webp$/);

  const { stops, sagas } = open("uno", "caminos").obj;
  assert.deepEqual(sagas, t.sagas.map(({ card, ...s }) => s), "los caminos, sin la tarjeta");
  assert.match(t.sagas[0].card.es, /^sc-1241-/);
  assert.deepEqual(stops[300].slice(1), ["Saga 300", 2001, 90, "/p300.jpg"]);
  for (const p of [...t.cartas, ...t.peleadores, ...t.sagas]) for (const id of p.ids) assert.ok(stops[id], "parada " + id);
  const counts = JSON.parse(readFileSync(join(dir, "uno", "servidores.json"), "utf8"));
  assert.deepEqual(counts.servers[key], { pelis: 30, series: 6, canales: 4, sagas: 1 });
  assert.equal(t.ponte === null || !("light" in t.ponte), true, "sin imágenes no hay light");

  const clean = [JSON.stringify(t), JSON.stringify(stops), JSON.stringify(counts), readFileSync(join(dir, "cache", `catalog-${key}.json`), "utf8"), readFileSync(join(dir, "cache", "tmdb.json"), "utf8"), logs.join("\n")].join("\n");
  for (const secret of [HOST, USER, PASS, "llavedetmdb"]) assert.ok(!clean.includes(secret), secret);

  const lists = () => w.calls.filter((a) => a === "get_vod_streams").length;
  assert.equal(await go("dos", { prev: join(dir, "uno"), now: NOW + 3600000 }), true);
  assert.equal(lists(), 1, "el catálogo guardado sirve 20 horas");

  assert.deepEqual(w.asked, ["2026-07-02 p1"], "la lista vieja se pide una sola vez");

  assert.equal(t.estrenos.find((e) => e.tmdb === 100).art, "/limpio100.jpg");
  assert.equal("art" in t.estrenos.find((e) => e.tmdb === 101), false);
  assert.ok(w.imageAsks.length === t.estrenos.length && w.imageAsks.every((a) => a === "null null"), "un pedido por estreno, en caché");
  assert.ok(!readFileSync(join(dir, "cache", "tmdb.json"), "utf8").includes("/otro.jpg"), "solo se guarda el elegido");

  // La tendencia se pide una vez por día de Bogotá, aunque pasen más de 6 horas.
  assert.equal(await go("tarde", { now: NOW + 8 * 3600000 }), true);
  assert.equal(w.trends.length, 1);
  assert.equal(await go("manana", { now: NOW + 13 * 3600000 }), true);
  assert.equal(w.trends.length, 2);

  // --only: a los demás servidores ni se entra.
  const other = "otrousuario";
  const two = { fetch: async (url) => {
    const u = new URL(String(url?.href || url));
    if (u.pathname.endsWith("bootstrap.php")) return new Response(JSON.stringify({ ok: true, servers_text: [USER, other].map((n) => `https://${HOST}/player_api.php?username=${n}&password=${PASS}`).join("\n") }));
    if (u.searchParams.get("username")) w.calls.push("de:" + u.searchParams.get("username"));
    return w.fetch(url);
  } };
  w.calls.length = 0;
  assert.equal(await go("solo", { ...two, only: keyOf({ url: "https://" + HOST, username: other }) }), true, logs.join("\n"));
  assert.ok(w.calls.includes("de:" + other));
  assert.ok(!w.calls.includes("de:" + USER), "al que no toca no se le pide nada");

  // El panel se cae: se conserva el anterior mientras tenga menos de 72 h.
  const down = { fetch: (url) => (String(url).includes("player_api.php") ? Promise.resolve(new Response("", { status: 500 })) : w.fetch(url)) };
  assert.equal(await go("tres", { ...down, prev: join(dir, "uno"), now: NOW + 71 * 3600000 }), true);
  assert.equal(open("tres", "torneo").obj.at, NOW);
  assert.ok(existsSync(join(dir, "tres", "caminos", file)));
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "tres", "servidores.json"), "utf8")).servers[key], counts.servers[key]);
  assert.equal(await go("cuatro", { ...down, prev: join(dir, "uno"), now: NOW + 73 * 3600000 }), false);
});

// ---- regresiones de la revisión -------------------------------------------------------------------------------------

/** Una corrida sobre el mundo falso, con caché propia por nombre, y cómo abrir lo que dejó. */
function bench() {
  const KEY = "ab".repeat(32), dir = mkdtempSync(join(tmpdir(), "torneo-test-")), w = world(), logs = [];
  const go = (name, { cache = name, ...extra } = {}) => run({ out: join(dir, name), cacheDir: join(dir, "cache-" + cache), img: false, feedKey: KEY, tmdbKey: "llavedetmdb", fetch: w.fetch, now: NOW, log: (s) => logs.push(s), ...extra });
  const home = (name) => { const [file] = readdirSync(join(dir, name, "torneo")); return openFeed(readFileSync(join(dir, name, "torneo", file), "utf8"), Buffer.from(KEY, "hex")).obj; };
  return { dir, w, logs, go, home, prev: join(dir, "uno") };
}

test("un catálogo con menos de la mitad de las películas no se guarda ni reemplaza el Inicio", async () => {
  const b = bench();
  assert.equal(await b.go("uno"), true, b.logs.join("\n"));
  const cut = (n) => async (url) => {
    const r = await b.w.fetch(url);
    return String(url?.href || url).includes("action=get_vod_streams") ? new Response(JSON.stringify((await r.json()).slice(0, n))) : r;
  };
  const later = NOW + 3600000;
  assert.equal(await b.go("dos", { prev: b.prev, fetch: cut(14), now: later }), true, b.logs.join("\n"));
  assert.equal(b.home("dos").at, NOW, "se conserva el anterior");
  assert.deepEqual(readdirSync(join(b.dir, "cache-dos")).filter((f) => f.startsWith("catalog-")), []);
  const before = b.w.calls.filter((a) => a === "get_vod_streams").length;
  assert.equal(await b.go("tres", { cache: "dos", prev: b.prev, now: later }), true);
  assert.equal(b.w.calls.filter((a) => a === "get_vod_streams").length, before + 1, "la siguiente vuelve a pedirlo");
  assert.equal(b.home("tres").at, later);
  assert.equal(await b.go("mitad", { prev: b.prev, fetch: cut(15), now: later }), true);
  assert.equal(b.home("mitad").at, later, "con la mitad justa sí vale");
});

test("TMDB caído en una colección conserva lo anterior; un 404 solo quita esa saga", async () => {
  const b = bench();
  assert.equal(await b.go("uno"), true, b.logs.join("\n"));
  const collections = (answer) => (url) => (String(url?.href || url).includes("/3/collection/1241") ? answer() : b.w.fetch(url));
  const later = NOW + 3600000;
  for (const [name, answer] of [["500", async () => new Response("{}", { status: 500 })], ["red", async () => { throw new TypeError("sin red"); }]]) {
    assert.equal(await b.go(name, { prev: b.prev, fetch: collections(answer), now: later }), true, b.logs.join("\n"));
    assert.deepEqual([b.home(name).at, b.home(name).sagas.length], [NOW, 1], name);
  }
  assert.equal(await b.go("404", { prev: b.prev, fetch: collections(async () => new Response("{}", { status: 404 })), now: later }), true);
  assert.deepEqual([b.home("404").at, b.home("404").sagas.length], [later, 0]);
});

// Un navegador de mentira que sí ejecuta lo que la página evalúa: las fotos «rotas» no decodifican y la letra carga o no.
const fakeBrowser = (kanit) => async () => {
  let html = "";
  return {
    once: async () => {},
    close: async () => {},
    send: async (method, params) => {
      if (method === "Page.navigate") html = readFileSync(fileURLToPath(params.url), "utf8");
      if (method === "Page.captureScreenshot") return { data: Buffer.from("foto").toString("base64") };
      if (method !== "Runtime.evaluate") return {};
      const images = [...html.matchAll(/<img[^>]* src="([^"]*)"/g)].map(([, src]) => ({ decode: async () => { if (src.includes("ROTA")) throw new Error("dañada"); } }));
      const document = { images, querySelectorAll: () => [], fonts: { ready: Promise.resolve(), load: async () => (kanit ? [{}] : []) } };
      try { await new Function("document", "requestAnimationFrame", "return " + params.expression)(document, (f) => f()); return {}; }
      catch (e) { return { exceptionDetails: { text: e.message } }; }
    },
  };
};

test("una foto dañada solo se pierde ella; sin la letra Kanit no se escribe ninguna", async () => {
  const job = (name, data) => ({ name, kind: "carta", pos: "50%", src: "data:image/jpeg;base64," + data });
  const jobs = [job("a.webp", "BIEN"), job("b.webp", "ROTA"), job("c.webp", "BIEN")];
  const shoot = async (kanit) => {
    const outDir = mkdtempSync(join(tmpdir(), "torneo-img-"));
    const done = await renderImages({ jobs, outDir, open: fakeBrowser(kanit) });
    assert.deepEqual(readdirSync(outDir).sort(), [...done].sort());
    return [...done].sort();
  };
  assert.deepEqual(await shoot(true), ["a.webp", "c.webp"]);
  assert.deepEqual(await shoot(false), []);
});

test("el JSON no nombra imágenes que no se pudieron hacer", async () => {
  const b = bench();
  const render = (skip) => async ({ jobs }) => new Set(jobs.map((j) => j.name).filter((n) => !skip.test(n)));
  const go = async (name, skip) => { assert.equal(await b.go(name, { img: true, measure: async () => 0, render: render(skip) }), true, b.logs.join("\n")); return b.home(name); };
  const all = await go("todas", /^$/);
  assert.ok(all.estrenos[0].thumb && all.estrenos[0].ficha && all.sagas[0].card && all.cartas[0].img && all.peleadores[0].stage && all.anime);
  const none = await go("faltan", /^(t-|ficha-.*-en|sc-.*-es|c-|p-|a-.*-en)/);
  for (const e of none.estrenos) assert.deepEqual(["thumb" in e, "ficha" in e], [false, false]);
  assert.ok(none.sagas.every((s) => !("card" in s) && s.img));
  assert.ok(none.cartas.every((c) => !("img" in c) && c.head));
  assert.ok(none.peleadores.every((p) => !("stage" in p) && !("faceV" in p) && !("faceG" in p)));
  assert.equal(none.anime, null);
});
