// El Inicio del torneo y sus caminos, ya armados por famili para cada servidor (rama `torneo`, sellados como los feeds). La
// pantalla lee sin tocar la red: memoria y, si no, la copia guardada de ese servidor. Una copia no caduca: se queda hasta
// que llega otra buena y más nueva.
import { serverKey } from "./catalog.js";
import { openBox } from "./homeFeed.js";
import { put, get } from "./store.js";

const RAW = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-vegetatv/torneo/";
const KEY = "torneo:v1"; // la copia única de 0.3.2, que se sigue leyendo
// Una por servidor, guardada sellada (un tercio de lo que pesa abierta): así caben las de los últimos usados en los 48 KB.
const keep = (key) => "torneo:v2:" + key;
const HOUR = 3600000;
const STALE_MS = 6 * HOUR;

const url = (path) => `${RAW}${path}?v=${Math.floor(Date.now() / HOUR)}`;
// Sin ?v=: los nombres cambian con el contenido y con la hora las fotos se bajarían de nuevo.
// shortcut: raw de GitHub guarda cada imagen 5 min y limita por conexión (130 seguidas pasan); si llegan 429, servirlas por jsDelivr.
export function imgUrl(name) {
  const s = String(name);
  if (s.startsWith("https://")) return s;
  if (s.startsWith("/")) return "https://image.tmdb.org/t/p/w780" + s;
  return RAW + "img/" + s.replace(/^img\//, "");
}

const str = (s) => typeof s === "string" && s !== "";
const obj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const list = (a, ok) => (Array.isArray(a) ? a.filter((x) => obj(x) && ok(x)) : []);
const isCard = (c) => str(c.id) && str(c.ref) && str(c.title) && str(c.poster) && c.poster.startsWith("https://");
const cards = (a) => list(a, isCard);
const idsOf = (a) => (Array.isArray(a) ? a.filter((n) => Number.isInteger(n) && n > 0) : []);
// Cartas, peleadores y sagas: un id, un nombre y las paradas (ids de TMDB).
const groups = (a, name) => list(a, (g) => (str(g.id) || Number.isFinite(g.id)) && str(g[name]))
  .map((g) => ({ ...g, ids: idsOf(g.ids) })).filter((g) => g.ids.length);
const titled = (a) => groups(a, "title").map((g) => ({ ...g, titleEn: str(g.titleEn) ? g.titleEn : g.title }));

const atMs = (t) => (typeof t.at === "number" ? t.at : Date.parse(t.at)) || 0;

function parseAnime(a) {
  if (!obj(a) || !obj(a.page) || !str(a.page.es) || !str(a.page.en)) return null;
  const items = cards(a.items);
  if (items.length < 4) return null;
  const tipos = list(a.tipos, (t) => str(t.id) && str(t.title)).map((t) => ({ ...t, items: cards(t.items) })).filter((t) => t.items.length);
  return { page: a.page, items, nuevos: cards(a.nuevos), tipos };
}

// Lo que se puede dibujar de [d] para el servidor [key], o null.
function parse(d, key) {
  if (!obj(d) || d.v !== 1 || d.serverKey !== key) return null;
  const p = d.ponte;
  const top10 = cards(d.top10);
  const t = {
    v: 1, at: d.at, serverKey: key,
    estrenos: cards(d.estrenos),
    duelo: cards(d.duelo),
    cartas: titled(d.cartas),
    estudios: Array.isArray(d.estudios) ? d.estudios.filter(str) : [],
    peleadores: groups(d.peleadores, "name"),
    sagas: titled(d.sagas),
    ponte: obj(p) && obj(p.estreno) && isCard(p.estreno) && idsOf(p.ids).length ? { ...p, ids: idsOf(p.ids) } : null,
    top10: top10.length === 10 ? top10 : [],
    anime: parseAnime(d.anime),
    caps: cards(d.caps),
    canales: list(d.canales, (c) => str(c.id) && str(c.ref) && str(c.title)),
  };
  return t.estrenos.length || t.cartas.length ? t : null;
}

let mem = null; // { got: cuándo se bajó, t: Torneo } del servidor activo
let counts = null; // { got, servers }
const routes = new Map(); // serverKey -> { stops, sagas }; solo en memoria

function current() {
  const key = serverKey();
  if (mem && mem.t.serverKey === key) return mem;
  for (const stored of [keep(key), KEY]) {
    try {
      const s = JSON.parse(get(stored) || "null");
      const t = s && parse(s.box ? openBox(s.box) : s.t, key);
      if (t) return (mem = { got: s.got, t });
    } catch (_) { /* copia dañada: como si no estuviera */ }
  }
  return null;
}

export function readTorneo() {
  return current()?.t || null;
}

export function torneoStale(now = Date.now()) {
  const c = current();
  return !c || !(now - c.got < STALE_MS);
}

export function resetTorneo() {
  mem = null;
  counts = null;
  routes.clear();
}

async function fetchText(path, timeoutMs) {
  try {
    const r = await kino.fetch(url(path), { headers: { Accept: "application/json" }, ...(timeoutMs ? { timeoutMs } : {}) });
    return r.ok ? r.text() : null;
  } catch (_) { return null; }
}

async function refreshHome({ force, timeoutMs }) {
  if (!force && !torneoStale()) return false;
  const key = serverKey();
  if (!key) return false;
  const before = current();
  const box = await fetchText(`torneo/${encodeURIComponent(key)}.v2.enc.json`, timeoutMs);
  const t = parse(openBox(box), key);
  // Cambió de servidor mientras bajaba: esto ya no es del activo y no debe pisar al que sí.
  if (!t || serverKey() !== key) return false;
  if (before && atMs(t) < atMs(before.t)) { before.got = Date.now(); return false; } // una publicación más vieja no pisa la copia
  mem = { got: Date.now(), t };
  put(keep(key), JSON.stringify({ got: mem.got, box })); // no cabe: queda solo en memoria
  return !before || JSON.stringify(before.t) !== JSON.stringify(t);
}

async function refreshCounts({ timeoutMs }) {
  if (counts && Date.now() - counts.got < STALE_MS) return false;
  try {
    const d = JSON.parse(await fetchText("servidores.json", timeoutMs));
    if (d.v !== 1 || !obj(d.servers)) return false;
    const changed = !counts || JSON.stringify(counts.servers) !== JSON.stringify(d.servers);
    counts = { got: Date.now(), servers: d.servers };
    return changed;
  } catch (_) { return false; }
}

// opts.force: ask even with a fresh copy (the Home's 30 min timer); opts.timeoutMs: the first run's deadline.
export async function refreshTorneo(opts = {}) {
  try {
    const [home, servers] = await Promise.all([refreshHome(opts), refreshCounts(opts)]);
    return home || servers;
  } catch (_) { return false; }
}

export function countsOf(key) {
  const c = counts && counts.servers[key];
  if (!obj(c) || ![c.pelis, c.series, c.canales, c.sagas].every(Number.isFinite)) return null;
  return { pelis: c.pelis, series: c.series, canales: c.canales, sagas: c.sagas };
}

export async function loadCaminos() {
  try {
    const key = serverKey();
    if (!key) return false;
    if (routes.has(key)) return true;
    const d = openBox(await fetchText(`caminos/${encodeURIComponent(key)}.v2.enc.json`));
    if (!d || d.v !== 1 || d.serverKey !== key || !obj(d.stops)) return false;
    routes.set(key, { stops: d.stops, sagas: titled(d.sagas) });
    return true;
  } catch (_) { return false; }
}

function stopOf(tmdb, s) {
  if (!Array.isArray(s)) return null;
  const [ref, title, year, min, path] = s;
  if (!str(ref) || !str(title) || !str(path) || !path.startsWith("/")) return null;
  const vod = /^vod:(\d+)/.exec(ref); // el mismo id que en el resto del plugin: con otro, Kino la tendría por otra película
  return { id: vod ? "vod-" + vod[1] : "m" + tmdb, kind: "movie", tmdb, ref, title, year, min: Number(min) || 0, poster: "https://image.tmdb.org/t/p/w342" + path };
}

// Todas las sagas del servidor activo; el Inicio solo trae las primeras.
export function allSagas() {
  const full = routes.get(serverKey())?.sagas;
  return full && full.length ? full : readTorneo()?.sagas || [];
}

export function caminoOf(id) {
  const t = readTorneo();
  const stops = t && routes.get(t.serverKey)?.stops;
  if (!stops) return null;
  const same = (x) => String(x.id) === String(id);
  const fighter = !t.cartas.some(same) && t.peleadores.find(same);
  const g = fighter || [...t.cartas, ...allSagas(), ...t.sagas].find(same);
  if (!g) return null;
  const src = (name) => (str(name) ? imgUrl(name) : null);
  return {
    id: g.id, title: g.title || g.name, titleEn: g.titleEn || g.name, img: src(fighter ? g.faceG : g.img), head: fighter ? null : src(g.head),
    stops: g.ids.map((n) => stopOf(n, stops[n])).filter(Boolean),
  };
}
