// El Inicio "El torneo": por cada servidor, estrenos, colecciones, peleadores, sagas, anime... SOLO con títulos que ese
// servidor tiene. Escribe en --out el árbol completo de la rama `torneo`: torneo/ y caminos/ (sellados v2), servidores.json, img/.
//   FEED_KEY=<64 hex> KINO_TMDB_KEY=... node scripts/gen-torneo.mjs --out <dir vacío> --cache <dir> [--prev <dir>]
//     [--only <serverKey>] [--no-img]
// El catálogo completo de cada servidor y las respuestas de TMDB se guardan en --cache. Nada de hosts ni credenciales sale de aquí.
import { readFileSync, writeFileSync, renameSync, mkdirSync, mkdtempSync, copyFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname, resolve } from "node:path";
import { tmpdir, homedir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as feedSet from "./feed-set.mjs";
import { renderImages, lumaOf } from "./torneo-img.mjs";
import { THEMES, STUDIOS, PEOPLE, SAGAS, ANIME_TYPES, CHANNELS } from "./torneo-lists.mjs";
import * as cat from "../src/catalog.js";
import { isAdultName, isJunkCategory, isCamCategory, cleanCategoryName, countryOf } from "../src/names.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const IMG = "https://image.tmdb.org/t/p/";
const DAY = 86400000, HOUR = 3600000;
const CATALOG_V = 2; // subir si cambia lo que se guarda del catálogo (nombres de canal...)
const LIGHT_FROM = 140;
const CATALOG_TTL_MS = 20 * HOUR, LIST_TIMEOUT_MS = 90000, MAX_WEIGHT = 40 * 1024;
const SPANISH_ENOUGH = 300, SAGAS_HOME = 12;
const MAX_SERIES_INFO = 25, MAX_STOPS = 20, MIN_FIGHTER = 4, EXCLUDED = [99, 10763, 10764, 10767];

// ---- cruce ----------------------------------------------------------------------------------------------------------

/** Título comparable: sin acentos, prefijo de idioma, paréntesis, año suelto tras un guion ni calidad. */
export function normTitle(s) {
  let t = String(s || "")
    .replace(/^\s*\|[^|]{1,24}\|\s*/, "")
    .replace(/^\s*(?:ES|ESP|LAT|LATINO|MULTI|EN|ENG|CAST|SUB|DUAL|4K|UHD|HD|MX|US|FR|PT|IT|DE|NL|TR|AR)\s*[-|:▎┃]\s*/, "")
    .replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
    .trim();
  for (let before = ""; before !== t;) {
    before = t;
    t = t.replace(/[\s\-–|]+(?:4K|UHD|FHD|HD|SD|2160p|1080p|720p|HDR|HDTS|HDCAM|SDCAM|CAMRIP|TELESYNC|TSRIP|SCREENER|Latino|Castellano|Subtitulad[ao]|WEB-?DL|BluRay)$/i, "")
      .replace(/[\s\-–|]+(?:CAM|TS|LINE|LAT|CAST|SUB|DUAL)$/, "")
      .replace(/\s+[-–]\s+(?:19|20)\d\d$/, "");
  }
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const yearOf = (d) => Number(String(d || "").slice(0, 4)) || 0;
const rowYear = (r) => yearOf(r.year) || yearOf(r.release_date || r.releaseDate)
  || yearOf((/[([]\s*((?:19|20)\d\d)\s*[)\]]|\s[-–]\s+((?:19|20)\d\d)\s*$/.exec(String(r.name)) || []).slice(1).find(Boolean));
const CAM_NAME = /\b(?:CAM|TS|LINE)\b/; // en minúsculas son palabras de un título
const CAM_ANY = /\b(?:hdts|hdcam|sdcam|camrip|telesync|tsrip|screener)\b/i;
const TRAILER = /\b(?:trailer|teaser)\b/i;
const plain = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
// El año que dice el nombre: entre paréntesis o corchetes, tras guion o suelto al final; nunca uno más allá del que viene.
const NAME_YEAR = [/[([]\s*((?:19|20)\d\d)\s*[)\]]/, /[-–]\s*((?:19|20)\d\d)(?!\d)/,
  /\S\s+((?:19|20)\d\d)(?:\s+(?:4K|UHD|FHD|HD|SD|2160p|1080p|720p|LAT|CAST|SUB|DUAL|CAM|TS|LINE|HDTS|HDCAM|SDCAM|CAMRIP|SCREENER))*\s*$/i];
const nameYear = (name) => {
  const max = new Date().getFullYear() + 1;
  return NAME_YEAR.map((re) => Number(re.exec(String(name))?.[1])).find((y) => y && y <= max) || 0;
};
const catsOf = (r) => [r.category_id, ...(Array.isArray(r.category_ids) ? r.category_ids : [])].map(String);
const push = (map, k, v) => { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); };

/**
 * Las filas del panel (get_vod_streams o get_series) indexadas por id de TMDB y, las que no lo traen, por título. `planEs`:
 * id de categoría -> 0 (es-419) | 1 (es-ES).
 * `known`: id -> resultado de TMDB de las listas, para ver si el año del nombre contradice el id que da el servidor. Con 300 filas o más en español, solo esas. Cada lista queda con la mejor
 * copia primero: español, sin CAM, la más nueva.
 */
export function matchIndex(vod, planEs = {}, known = new Map()) {
  const byId = new Map(), byName = new Map();
  let entries = vod.filter((row) => !TRAILER.test(plain(row.name))).map((row) => ({
    row, tmdb: Number(row.tmdb || row.tmdb_id) || 0, year: rowYear(row), said: nameYear(row.name),
    rank: Math.min(2, ...catsOf(row).map((c) => planEs[c] ?? 2)),
    cam: row.cam || CAM_NAME.test(String(row.name)) || CAM_ANY.test(String(row.name)) ? 1 : 0,
    added: Number(row.added || row.last_modified) || 0,
  }));
  const spanish = entries.filter((e) => e.rank < 2);
  if (spanish.length >= SPANISH_ENOUGH) entries = spanish;
  entries.sort((a, b) => a.rank - b.rank || a.cam - b.cam || b.added - a.added);
  for (let e of entries) {
    if (e.tmdb > 0) {
      const owner = known.get(e.tmdb);
      if (!owner || !contradicts(e, owner)) { push(byId, e.tmdb, e); continue; }
      e = { ...e, year: e.said }; // el id está mal: cruza por título, con el año del nombre
    }
    const n = normTitle(e.row.name);
    if (!n) continue;
    push(byName, n, e);
    const bare = /^(.+) ((?:19|20)\d\d)$/.exec(n); // "Dune 2021": el año suelto al final
    if (bare) push(byName, bare[1], { ...e, year: Number(bare[2]) });
  }
  return { byId, byName };
}

const titleOf = (x) => x.title || x.name || "";
const dateOf = (x) => x.release_date || x.first_air_date || "";

/** El año del nombre se aleja del de la película (y no es parte de su título): el id de esa fila está mal. */
const contradicts = (e, x) => {
  const year = yearOf(dateOf(x));
  return !!e.said && !!year && Math.abs(e.said - year) > 1 && !`${titleOf(x)} ${x.original_title || x.original_name || ""}`.includes(String(e.said));
};

/** La mejor copia del servidor para un resultado de TMDB, o null. Sin año: solo título de 2+ palabras y único en la lista (x.dup). */
export function pick(index, x) {
  const hit = index.byId.get(x.id)?.find((e) => !contradicts(e, x));
  if (hit) return hit;
  const year = yearOf(dateOf(x));
  for (const title of [titleOf(x), x.original_title || x.original_name]) {
    const n = normTitle(title);
    const e = n && (index.byName.get(n) || []).find((c) => (c.year && year ? Math.abs(c.year - year) <= 1 : n.includes(" ") && !x.dup));
    if (e) return e;
  }
  return null;
}

/** Marca los resultados cuyo título se repite en la lista (otra película con el mismo nombre). */
export function markDup(list) {
  const ids = new Map();
  for (const x of list) { const n = normTitle(titleOf(x)); (ids.get(n) || ids.set(n, new Set()).get(n)).add(x.id); }
  for (const x of list) if (ids.get(normTitle(titleOf(x))).size > 1) x.dup = true;
  return list;
}

// ---- composición ----------------------------------------------------------------------------------------------------

/** La fecha en Bogotá (UTC-5), `ago` días atrás. */
const day = (now, ago = 0) => new Date(now - 5 * HOUR - ago * DAY).toISOString().slice(0, 10);
const nota = (x) => Math.round((Number(x.vote_average) || 0) * 10) / 10;
const byPopularity = (a, b) => (b.x.popularity || 0) - (a.x.popularity || 0);
const byDate = (a, b) => dateOf(a.x).localeCompare(dateOf(b.x));
const byVotes = (a, b) => (b.x.vote_count || 0) - (a.x.vote_count || 0);
const isAnime = (x) => x.original_language === "ja" && (x.genre_ids || []).includes(16);
const wanted = (x) => !(x.genre_ids || []).some((g) => EXCLUDED.includes(g));
const short = (s) => createHash("sha1").update(String(s)).digest("hex").slice(0, 4);

// Nombres de img/: cambian solo si cambia la foto o su encuadre (el teléfono las guarda por dirección).
const thumbName = (x) => `t-${x.id}-${short(x.poster_path)}.webp`;
// La banda además lleva el nombre escrito: STAGE_STYLE sube si cambia ese dibujo.
const STAGE_STYLE = 2;
const faceNames = (p) => ({
  // faceV: la cara sin elegir, en blanco y negro; faceG: la elegida, dorada.
  stage: `p-${p.person}-s-${short(p.photo + p.name + STAGE_STYLE)}.webp`,
  faceV: `p-${p.person}-n-${short(p.photo)}.webp`, faceG: `p-${p.person}-g-${short(p.photo)}.webp`,
});
export const pageHash = (items) => createHash("sha1").update(JSON.stringify(items.map((i) => [i.title, i.eps, i.backdrop]))).digest("hex").slice(0, 10);

// La ficha de la TV lleva el título y las tres barras dibujados.
const fichaNames = (e) => {
  const h = short(JSON.stringify([e.title, e.titleEn, e.nota, e.fama, e.min]));
  return { es: `ficha-${e.tmdb}-${h}-es.webp`, en: `ficha-${e.tmdb}-${h}-en.webp` };
};

// La tarjeta de saga del Inicio, ya dibujada: foto y encuadre van en `img`; además el número y el nombre.
const sagaCardNames = (s) => {
  const h = short(JSON.stringify([s.img, s.ids.length, s.title, s.titleEn]));
  const id = s.id.slice(2);
  return { es: `sc-${id}-${h}-es.webp`, en: `sc-${id}-${h}-en.webp` };
};

/** El afiche sin texto de la portada: el más votado de 1000 px de ancho o más y con forma de afiche. */
export const cleanPoster = (posters) => (posters || []).filter((p) => p.width >= 1000 && p.aspect_ratio > 0.6 && p.aspect_ratio < 0.72)
  .sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0))[0];

/** La carta de un resultado de TMDB que el servidor tiene, o null. */
function cardOf(index, kind, x) {
  if (!x.poster_path) return null;
  const e = pick(kind === "movie" ? index.vod : index.series, x);
  const item = e && (kind === "movie" ? cat.vodItem(e.row) : cat.seriesItem(e.row));
  if (!item) return null;
  const year = yearOf(dateOf(x));
  return { cam: e.cam, card: {
    id: item.id, ref: item.ref, title: titleOf(x), kind, tmdb: x.id, poster: IMG + "w342" + x.poster_path,
    ...(x.backdrop_path ? { backdrop: IMG + "w780" + x.backdrop_path } : {}), ...(year ? { year } : {}),
  } };
}

/** [{ card, x }] de los que el servidor tiene, sin repetir título ni copia. `kind` null = el media_type de cada uno. */
function held(index, kind, list) {
  const out = [], seen = new Set();
  for (const x of list || []) {
    const k = kind || (x.media_type === "tv" ? "series" : x.media_type === "movie" ? "movie" : null);
    const found = k && cardOf(index, k, x);
    if (!found || seen.has(found.card.ref) || seen.has(k + x.id)) continue;
    seen.add(found.card.ref).add(k + x.id);
    out.push({ ...found, x });
  }
  return out;
}

/** El último capítulo de los últimos 10 días que el servidor ya tiene: { card, season, episode, next }. */
function newEpisode({ card, x }, tmdb, now) {
  const show = tmdb.shows?.[card.tmdb], have = tmdb.episodes?.[card.ref];
  if (!show || !have) return null;
  const today = day(now), from = day(now, 10);
  const e = [show.next_episode_to_air, show.last_episode_to_air]
    .find((c) => c && c.air_date >= from && c.air_date <= today && have.has(`${c.season_number}.${c.episode_number}`));
  if (!e) return null;
  // Mediodía UTC: con la sola fecha, en Bogotá se leería el día anterior.
  const next = show.next_episode_to_air?.air_date > today ? show.next_episode_to_air.air_date + "T12:00:00.000Z" : null;
  return { card, x, season: e.season_number, episode: e.episode_number, next };
}

const airingAndTrending = (tmdb) => [...(tmdb.airing || []), ...(tmdb.trending || []).filter((x) => x.media_type === "tv")].filter(wanted);

/** Las series cuyo get_series_info hace falta (anime primero), máximo 25. */
export function seriesCandidates(index, tmdb) {
  const anime = held(index, "series", tmdb.anime).sort(byPopularity);
  const airing = held(index, "series", airingAndTrending(tmdb)).sort(byPopularity);
  const all = new Map([...anime.slice(0, 10), ...airing, ...anime.slice(10)].map((s) => [s.card.ref, s]));
  return [...all.values()].slice(0, MAX_SERIES_INFO);
}

function buildAnime(index, tmdb, now) {
  const all = held(index, "series", tmdb.anime).sort(byPopularity);
  const items = all.filter((s) => s.card.backdrop && tmdb.episodes?.[s.card.ref]?.size)
    .slice(0, 4).map((s) => ({ ...s.card, eps: tmdb.episodes[s.card.ref].size }));
  if (items.length < 4) return null;
  const airing = held(index, "series", (tmdb.airing || []).filter(isAnime));
  const nuevos = [...new Map([...all, ...airing].map((s) => [s.card.ref, s])).values()].sort(byPopularity)
    .map((s) => newEpisode(s, tmdb, now)).filter(Boolean).slice(0, 10)
    .map((e) => ({ ...e.card, ep: (e.season > 1 ? `T${e.season} ` : "") + "E" + e.episode, next: e.next }));
  const tipos = (tmdb.tipos || [])
    .map((t) => ({ id: t.id, title: t.title, titleEn: t.titleEn, items: held(index, t.kind === "tv" ? "series" : "movie", t.items).slice(0, 8).map((s) => s.card) }))
    .filter((t) => t.items.length >= 4);
  const hash = pageHash(items);
  return { page: { es: `a-${hash}-es.webp`, en: `a-${hash}-en.webp` }, items, nuevos, tipos };
}

/** Todas las sagas completas del servidor (3+ partes estrenadas, todas presentes), en el orden de la lista. */
export function buildSagas(index, tmdb, now) {
  const today = day(now), sagas = [];
  for (const s of tmdb.sagas || []) {
    const parts = (s.parts || []).filter((x) => x.release_date && x.release_date <= today).sort((a, b) => a.release_date.localeCompare(b.release_date));
    const found = held(index, "movie", parts);
    if (parts.length < 3 || found.length !== parts.length) continue;
    const head = s.backdrop_path || found.find((f) => f.x.backdrop_path)?.x.backdrop_path;
    if (head) sagas.push({ id: "s-" + s.id, title: s.title, titleEn: s.titleEn, img: `s-${s.id}-${short(head + s.pos)}.webp`, head, ids: parts.map((x) => x.id) });
  }
  return sagas;
}

/** Lo que pesa el JSON ya guardado dentro del almacenamiento del plugin: cada comilla, barra y barra invertida va escapada. */
export const weight = (o) => { const s = JSON.stringify(o); return Buffer.byteLength(s) + (s.match(/["/\\]/g) || []).length; };

/** El torneo.json de un servidor. index: { key, vod, series, channels }; tmdb: las listas ya bajadas. */
export function buildTorneo(index, tmdb, now) {
  const today = day(now);
  const min = (id) => tmdb.runtimes?.[id] || 0;

  const trending = held(index, null, (tmdb.trending || []).filter(wanted));
  // Puesto mundial (antes de cruzar con el servidor): así la ficha de una película es la misma en todos. 0 = fuera de los 100.
  const world = (tmdb.trending || []).filter((x) => (x.media_type === "movie" || x.media_type === "tv") && wanted(x)).slice(0, 100);
  const fama = (x) => world.findIndex((t) => t.media_type === "movie" && t.id === x.id) + 1;
  // Con menos de 10 en tendencia, completa por popularidad con todo lo que ya se bajó.
  let top = trending.slice(0, 10);
  if (top.length < 10) {
    const seen = new Set(top.map((t) => t.card.ref)), { movies, shows } = downloaded(tmdb);
    const released = (x) => wanted(x) && dateOf(x) <= today;
    top = top.concat([...held(index, "movie", movies.filter(released)), ...held(index, "series", shows.filter(released))]
      .filter((t) => !seen.has(t.card.ref)).sort(byPopularity).slice(0, 10 - top.length));
  }
  const top10 = top.length === 10 ? top.map((t) => t.card) : [];

  const fresh = held(index, "movie", (tmdb.estrenos || []).filter((x) => dateOf(x) >= day(now, 180) && dateOf(x) <= today))
    .filter((m) => m.card.backdrop);
  const rank = (m) => fama(m.x) || Infinity;
  const order = (a, b) => a.cam - b.cam || (rank(a) === rank(b) ? byPopularity(a, b) : rank(a) - rank(b));
  const chosen = fresh.sort(order).slice(0, 10);
  // Servidores chicos: detrás, los de hasta dos años, primero los de menos de uno.
  if (chosen.length < 10) {
    const taken = new Set(chosen.map((m) => m.card.ref));
    const year = day(now, 365), late = (m) => (dateOf(m.x) < year ? 1 : 0);
    chosen.push(...held(index, "movie", (tmdb.older || []).filter((x) => dateOf(x) >= day(now, 730) && dateOf(x) < day(now, 180)))
      .filter((m) => m.card.backdrop && !taken.has(m.card.ref)).sort((a, b) => late(a) - late(b) || order(a, b)).slice(0, 10 - chosen.length));
  }
  const estrenos = chosen.length < 6 ? [] : chosen.map((m) => {
    const e = { ...m.card, titleEn: tmdb.titlesEn?.[m.x.id] || m.card.title, nota: nota(m.x), fama: fama(m.x), min: min(m.x.id), thumb: thumbName(m.x), ...(tmdb.art?.[m.x.id] ? { art: tmdb.art[m.x.id] } : {}) };
    return { ...e, ficha: fichaNames(e) };
  });

  let cartas = [];
  for (const def of tmdb.cartas || []) {
    let found = held(index, "movie", def.items);
    if (found.length < 6) continue;
    if (!def.only) found = found.slice(0, MAX_STOPS).sort(byDate);
    const head = def.backdrop || [...found].sort(byVotes).find((f) => f.x.backdrop_path)?.x.backdrop_path;
    if (!head) continue;
    cartas.push({ id: def.id, title: def.title, titleEn: def.titleEn, img: `c-${def.id}-${short(head + def.pos)}.webp`, head, ids: found.map((f) => f.x.id) });
  }
  if (cartas.length < 3) cartas = [];

  let peleadores = [];
  for (const p of tmdb.peleadores || []) {
    const found = held(index, "movie", p.films).sort(byVotes);
    if (found.length >= MIN_FIGHTER && p.photo) peleadores.push({ id: p.id, name: p.name, total: found.length, ...faceNames(p), ids: found.slice(0, MAX_STOPS).sort(byDate).map((f) => f.x.id) });
  }
  if (peleadores.length < 5) peleadores = [];

  const all = buildSagas(index, tmdb, now).map((s) => ({ ...s, card: sagaCardNames(s) }));

  // El duelo del día: 4 entre tendencia y estrenos, en un orden que cambia con la fecha.
  const seed = (c) => createHash("sha1").update(today + c.ref).digest("hex");
  const rated = [...new Map([...top, ...chosen].map((t) => [t.card.ref, t])).values()].filter((t) => nota(t.x) > 0);
  const clean = rated.filter((t) => !t.cam);
  const four = (clean.length >= 4 ? clean : rated).map((t) => ({ ...t.card, nota: nota(t.x) })).sort((a, b) => seed(a).localeCompare(seed(b)));
  const duelo = four.length >= 4 ? four.slice(0, 4) : [];

  const caps = held(index, "series", airingAndTrending(tmdb).filter((x) => !isAnime(x)))
    .sort(byPopularity).map((s) => newEpisode(s, tmdb, now)).filter(Boolean).slice(0, 10)
    .map((e) => ({ ...e.card, ep: `T${e.season} E${e.episode}`, next: e.next }));

  const out = { v: 1, at: now, serverKey: index.key, estrenos, duelo, cartas, estudios: [], peleadores, sagas: all.slice(0, SAGAS_HOME), ponte: null, top10,
    anime: buildAnime(index, tmdb, now), caps, canales: index.channels || [] };
  const studio = new Set((tmdb.cartas || []).filter((c) => c.company).map((c) => c.id));
  const heavy = () => {
    out.estudios = out.cartas.filter((c) => studio.has(c.id)).map((c) => c.id);
    out.ponte = null;
    for (const estreno of out.estrenos) {
      const saga = all.find((s) => s.ids.indexOf(estreno.tmdb) >= 2);
      if (!saga) continue;
      const ids = saga.ids.slice(0, saga.ids.indexOf(estreno.tmdb));
      const { nota: _n, fama: _f, min: _m, thumb: _t, ficha: _i, titleEn: _e, art: _a, ...card } = estreno;
      if (!out.sagas.includes(saga)) out.sagas.push(saga);
      out.ponte = { saga: saga.id, estreno: card, ids, min: ids.reduce((sum, id) => sum + min(id), 0) };
      break;
    }
    return weight(out) > MAX_WEIGHT - 32; // deja sitio a ponte.light
  };
  // Si pesa demasiado, en este orden: tipos de anime (ya van a 8), canales a 5, capítulos y al final cartas.
  if (heavy()) out.canales = out.canales.slice(0, 5);
  while (heavy() && out.caps.length) out.caps.pop();
  while (heavy() && out.cartas.length > 3) out.cartas.pop();
  return out;
}

/** Las paradas de todos los caminos: tmdb -> [ref, title, year, min, posterPath]. */
export function stopsOf(index, tmdb, torneo) {
  const items = new Map();
  for (const l of [...(tmdb.cartas || []).map((c) => c.items), ...(tmdb.peleadores || []).map((p) => p.films), ...(tmdb.sagas || []).map((s) => s.parts)]) {
    for (const x of l || []) if (!items.has(x.id) || x.dup) items.set(x.id, x);
  }
  const stops = {};
  for (const path of [...torneo.cartas, ...torneo.peleadores, ...torneo.sagas]) {
    for (const id of path.ids) {
      const x = items.get(id), card = x && cardOf(index, "movie", x)?.card;
      if (card) stops[id] = [card.ref, card.title, card.year || 0, tmdb.runtimes?.[id] || 0, x.poster_path];
    }
  }
  return stops;
}

// ---- TMDB -----------------------------------------------------------------------------------------------------------

const KEEP = new Set(["results", "total_pages", "id", "title", "name", "original_title", "original_name", "release_date", "first_air_date", "poster_path",
  "backdrop_path", "profile_path", "vote_average", "vote_count", "popularity", "media_type", "genre_ids", "original_language", "runtime",
  "belongs_to_collection", "parts", "cast", "character", "last_episode_to_air", "next_episode_to_air", "air_date", "season_number", "episode_number",
  "posters", "file_path", "width", "height", "aspect_ratio"]);
const slim = (v) => (Array.isArray(v) ? v.map(slim) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => KEEP.has(k)).map(([k, x]) => [k, slim(x)])) : v);
const ttlOf = (path) => (path.startsWith("movie/") ? 30 * DAY : path.startsWith("trending/") ? 2 * DAY : /^(collection|person)\//.test(path) ? DAY : 6 * HOUR);

/** get(path, query, trim) -> la respuesta (recortada, y pasada por `trim` antes de guardarla), 3 intentos, guardada en `cache`. El error nunca lleva la dirección (trae la llave). */
function makeTmdb({ key, cache, fetch, central, now }) {
  const bearer = key.length > 40;
  return async (path, query = {}, trim = (d) => d) => {
    const q = Object.fromEntries(Object.entries({ language: "es-MX", ...query }).filter(([, v]) => v)); // "" = sin ese parámetro
    // La tendencia lleva el día de Bogotá en la clave: el puesto (y las fichas) no cambian entre corridas del mismo día.
    const id = `${path}?${new URLSearchParams(q)}${path.startsWith("trending/") ? "#" + day(now) : ""}`;
    if (cache[id] && now - cache[id][0] < ttlOf(path)) return cache[id][1];
    let status = "";
    for (let i = 1; i <= 3; i++) {
      try {
        if (central) await central.t.slot(central.db); // un pedido cada 260 ms entre todos los generadores de famili
        const r = await fetch(`https://api.themoviedb.org/3/${path}?${new URLSearchParams({ ...(bearer ? {} : { api_key: key }), ...q })}`,
          { headers: bearer ? { Authorization: "Bearer " + key } : {}, signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error(String(r.status));
        const data = trim(slim(await r.json()));
        cache[id] = [now, data];
        return data;
      } catch (e) { status = /^\d+$/.test(e.message) ? e.message : e.name; if (status === "404") break; }
      if (i < 3) await new Promise((r) => setTimeout(r, 700 * i));
    }
    throw new Error(`TMDB ${path}: ${status}`);
  };
}

async function loadCentral() {
  try {
    const t = await import(pathToFileURL(join(homedir(), "tmdb-db", "tmdb-db.mjs")).href);
    return { t, db: t.open(t.DB_FILE) };
  } catch (_) { return null; }
}

async function pool(list, fn, limit = 8) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => { while (next < list.length) { const i = next++; out[i] = await fn(list[i]); } }));
  return out;
}

async function pages(get, path, query, n) {
  const out = [];
  for (let page = 1; page <= n; page++) {
    const d = await get(path, { ...query, page: String(page) });
    out.push(...(d.results || []));
    if (page >= (d.total_pages || 1)) break;
  }
  return markDup(out.map((x) => ({ ...x }))); // copias: `dup` es de esta lista, no de lo guardado
}

async function collection(get, [id, es, en, pos = "50%"]) {
  try {
    const d = await get("collection/" + id);
    let title = es, titleEn = en;
    if (!title) {
      const clean = (s) => String(s || "").replace(/\s*[-–(]?\s*(?:Colección|Collection)\)?\s*$/i, "").replace(/\s*[-–]\s*$/, "").trim();
      title = clean(d.name);
      titleEn = clean((await get("collection/" + id, { language: "en-US" })).name) || title;
    }
    return { id, title, titleEn, pos, backdrop_path: d.backdrop_path, parts: markDup((d.parts || []).map((x) => ({ ...x }))) };
  } catch (e) { if (/: 404$/.test(e.message)) return null; throw e; }
}

/** Las listas de TMDB comunes a todos los servidores. */
async function loadLists(get, now) {
  const today = day(now);
  const trending = await pages(get, "trending/all/day", {}, 5);
  const estrenos = await pages(get, "discover/movie", { sort_by: "popularity.desc", "primary_release_date.gte": day(now, 180), "primary_release_date.lte": today }, 10);
  const older = await pages(get, "discover/movie", { sort_by: "popularity.desc", "primary_release_date.gte": day(now, 730), "primary_release_date.lte": day(now, 180) }, 10);
  const anime = await pages(get, "discover/tv", { sort_by: "popularity.desc", with_genres: "16", with_original_language: "ja" }, 5);
  const airing = await pages(get, "discover/tv", { sort_by: "popularity.desc", "air_date.gte": day(now, 10), "air_date.lte": today, without_genres: "10763,10764,10766,10767" }, 5);
  const cartas = await pool([...THEMES, ...STUDIOS], async (def) => {
    const fixed = (await pool(def.ids, (id) => get("movie/" + id).catch(() => null), 2)).filter(Boolean).map((x) => ({ ...x }));
    const found = def.only ? [] : await pages(get, "discover/movie", {
      sort_by: "vote_count.desc", "vote_count.gte": "500", without_genres: "99", "primary_release_date.lte": today,
      ...(def.company ? { with_companies: def.company } : { with_keywords: def.words }),
    }, 5);
    const art = def.art ? await get(def.art).catch(() => null) : null;
    return { ...def, ...(art?.backdrop_path ? { backdrop: art.backdrop_path } : { pos: "50%" }), items: markDup([...fixed, ...found.filter((x) => !def.ids.includes(x.id))]) };
  }, 4);
  const peleadores = await pool(PEOPLE, async (p) => {
    const who = await get("person/" + p.person), credits = await get(`person/${p.person}/movie_credits`);
    const films = (credits.cast || []).filter((m) => m.release_date && m.release_date <= today && m.vote_count >= 150
      && !(m.genre_ids || []).includes(99) && !/\b(self|himself|herself|voice|uncredited|archive)\b/i.test(m.character || ""));
    return { ...p, photo: who.profile_path, films: markDup(films.map((x) => ({ ...x }))) };
  }, 4);
  const sagas = (await pool(SAGAS, (s) => collection(get, s))).filter(Boolean);
  const tipos = [];
  for (const t of ANIME_TYPES) tipos.push({ ...t, items: await pages(get, "discover/" + t.kind, { sort_by: "popularity.desc", with_original_language: "ja", ...t.query }, 3) });
  return { trending, estrenos, older, anime, airing, cartas, peleadores, sagas, tipos };
}

// ---- el catálogo de un servidor -------------------------------------------------------------------------------------

const SPANISH = new Set(["MX", "CO", "AR", "PE", "CL", "VE", "EC", "ES", "BO", "CR", "CU", "DO", "GT", "HN", "NI", "PA", "PY", "PR", "SV", "UY"]);

async function loadCatalog({ panel, fetch }) {
  const list = async (action) => {
    const u = new URL(panel);
    u.searchParams.set("action", action);
    let data = null;
    try {
      const r = await fetch(u.href, { headers: { "User-Agent": "Mozilla/5.0 (compatible; VegetaTVCache/2.0)", Accept: "application/json" }, signal: AbortSignal.timeout(LIST_TIMEOUT_MS) });
      data = r.ok ? await r.json() : null;
    } catch (_) { data = null; } // el error de fetch trae la dirección con la cuenta: no sale de aquí
    if (!Array.isArray(data)) throw new Error("el servidor no dio " + action);
    return data;
  };
  const rowsOf = async (kind, action, catAction) => {
    const cats = await list(catAction);
    const bad = new Set(cats.filter((c) => isAdultName(c.category_name) || isJunkCategory(c.category_name)).map((c) => String(c.category_id)));
    const cam = new Set(cats.filter((c) => isCamCategory(c.category_name)).map((c) => String(c.category_id)));
    const planEs = {};
    for (const [rank, lang] of [[1, "es-ES"], [0, "es-419"]]) {
      const plan = await cat.homeRailPlan(kind, 999, lang);
      if (plan.lang === lang) for (const c of plan.cats) planEs[c.id] = rank;
    }
    const rows = (await list(action)).filter((r) => String(r.is_adult || "0") !== "1" && !catsOf(r).some((c) => bad.has(c)))
      .map((r) => ({
        stream_id: r.stream_id, series_id: r.series_id, name: r.name, tmdb: Number(r.tmdb || r.tmdb_id) || 0, year: rowYear(r) || undefined,
        category_id: String(r.category_id || ""), added: r.added || r.last_modified, container_extension: r.container_extension,
        ...(catsOf(r).some((c) => cam.has(c)) ? { cam: true } : {}),
      }));
    if (!rows.length) throw new Error("el servidor no dio " + action);
    return { rows, planEs };
  };
  const vod = await rowsOf("vod", "get_vod_streams", "get_vod_categories");
  const series = await rowsOf("series", "get_series", "get_series_categories");
  const channels = [];
  let live = 0;
  try {
    await cat.liveCategories(); // deja en memoria los nombres de categoría que liveItem pone en el ref
    const names = new Map((await list("get_live_categories")).map((c) => [String(c.category_id), String(c.category_name || "")]));
    const streams = (await list("get_live_streams")).filter((s) => String(s.is_adult || "0") !== "1" && !isAdultName(names.get(String(s.category_id))));
    live = streams.length;
    for (const { s, title } of channelsOf(streams, names)) {
      const item = cat.liveItem(s, s.category_id, false, title);
      if (item) channels.push({ id: item.id, ref: item.ref, title: item.title });
    }
  } catch (_) { /* sin En vivo el resto del Inicio sirve igual */ }
  return { vod, series, channels, live };
}

/**
 * Los canales del Inicio, hasta 8: uno por marca, con su nombre fijo. `names`: id de categoría -> nombre. Primero los de países
 * en español, luego el número más bajo y el nombre más corto. -> [{ s, title }]
 */
export function channelsOf(streams, names) {
  const country = (s) => { const c = countryOf(cleanCategoryName(plain(names.get(String(s.category_id)))).title); return !c ? 1 : SPANISH.has(c) ? 0 : 2; };
  const all = streams.map((s) => ({ s, name: plain(s.name) })).filter((c) => !/news|noticias|\bvs\.?\b|\d{1,2}:\d{2}/i.test(c.name));
  const out = [];
  for (const [brand, title, numbered, not] of CHANNELS) {
    const best = all.filter((c) => brand.test(c.name) && !not?.test(c.name))
      .map((c) => ({ ...c, n: numbered ? Number(/^\s*([1-9])\b/.exec(c.name.slice(brand.exec(c.name).index + brand.exec(c.name)[0].length))?.[1]) || 0 : 0, where: country(c.s) }))
      .sort((a, b) => a.where - b.where || a.n - b.n || a.name.length - b.name.length || a.name.localeCompare(b.name))[0];
    if (best) out.push({ s: best.s, title: best.n ? `${title} ${best.n}` : title });
    if (out.length >= 8) break;
  }
  return out;
}

/** ¿Este canal abre? La lista, a donde mande, y el primer trozo de video. */
async function plays(url, fetch) {
  const get = (u) => fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; VegetaTVCache/2.0)" }, signal: AbortSignal.timeout(6000) });
  try {
    const r = await get(url), text = await r.text();
    const first = r.ok && /^\s*#EXTM3U/.test(text) && text.split(/\r?\n/).find((l) => l && !l.startsWith("#"));
    if (!first) return false;
    const part = await get(new URL(first, r.url || url).href);
    const reader = part.body.getReader(), { value } = await reader.read();
    reader.cancel().catch(() => {});
    return part.ok && value?.length > 0;
  } catch (_) { return false; }
}

/**
 * Prueba los canales del Inicio en su servidor (dos veces, uno a la vez por cuenta: son compartidas y a ratos no dejan entrar) y
 * le anota a cada uno hasta tres servidores donde el mismo canal abrió las dos: el plugin salta ahí al primer fallo (parseLiveRef,
 * src/liveFailover.js). El que no abrió ninguna empieza por ellos ("!"); sin ellos, no sale. `accounts`: serverKey -> cuenta.
 */
export async function backChannels(homes, accounts, { fetch, log = () => {} }) {
  const all = [...homes].flatMap(([key, t], n) => t.canales.map((c) => ({ key, n, c, id: /^live:(\d+)/.exec(c.ref)?.[1], name: c.title.replace(/ 1$/, ""), ok: 0 })));
  for (let round = 0; round < 2; round++) {
    await Promise.all([...homes.keys()].map(async (key) => {
      const s = accounts.get(key);
      for (const x of all) if (s && x.key === key && await plays(`${s.url}/live/${s.username}/${s.password}/${x.id}.m3u8`, fetch)) x.ok++;
    }));
  }
  const good = all.filter((x) => x.ok === 2);
  log(`canales: ${all.length} probados, ${good.length} abrieron las dos veces, ${all.filter((x) => !x.ok).length} ninguna`);
  if (!all.some((x) => x.ok)) return; // no abre nada en ninguna parte: el problema es de aquí
  for (const me of all) {
    const same = good.filter((x) => x.name === me.name && x.key !== me.key);
    // Cada servidor empieza por los que le siguen en la lista: así no van todos al mismo.
    const alts = [...same.filter((x) => x.n > me.n), ...same.filter((x) => x.n < me.n)].slice(0, 3).map((x) => `${x.key}.${x.id}`).join(",");
    if (alts && me.c.ref.split("~").length === 4) me.c.ref += `~${me.ok ? "" : "!"}${alts}`;
    me.drop = !me.ok && !alts;
  }
  for (const [key, t] of homes) t.canales = t.canales.filter((c) => !all.find((x) => x.key === key && x.c === c).drop);
}

/** ¿La foto de «Ponte al día» es clara donde va el texto? Se mide una vez por foto; sin medida, undefined. */
export async function ponteLight(head, cache, measure) {
  if (!(head in cache)) {
    const luma = await measure(IMG + "w780" + head);
    if (luma === null) return undefined;
    cache[head] = luma > LIGHT_FROM;
  }
  return cache[head];
}

/** Todo lo bajado de TMDB, por tipo (películas y series tienen ids aparte). */
function downloaded(t) {
  const list = (l) => l || [];
  const trend = (type) => list(t.trending).filter((x) => x.media_type === type);
  const types = (kind) => list(t.tipos).filter((x) => x.kind === kind).flatMap((x) => x.items);
  return {
    movies: [...list(t.estrenos), ...list(t.older), ...trend("movie"), ...list(t.cartas).flatMap((c) => c.items),
      ...list(t.peleadores).flatMap((p) => p.films), ...list(t.sagas).flatMap((s) => s.parts || []), ...types("movie")],
    shows: [...list(t.anime), ...list(t.airing), ...trend("tv"), ...types("tv")],
  };
}

/** id -> resultado de TMDB de todo lo que hay en las listas (películas y series tienen ids aparte). */
function knownIds(lists) {
  const { movies, shows } = downloaded(lists);
  return { vod: new Map(movies.map((x) => [x.id, x])), series: new Map(shows.map((x) => [x.id, x])) };
}

/**
 * Quita del Inicio los nombres de img/ que no quedaron escritos, para que el teléfono use su respaldo y no muestre un hueco.
 * La página de anime no tiene respaldo y el lector exige las dos: sin ellas, esta vez no hay sección de anime.
 */
function dropMissing(t, done) {
  const drop = (o, field) => { if (o[field] && !done.has(o[field])) delete o[field]; };
  const pair = (o, field) => { if (o[field] && !(done.has(o[field].es) && done.has(o[field].en))) delete o[field]; };
  for (const e of t.estrenos) { drop(e, "thumb"); pair(e, "ficha"); }
  for (const c of t.cartas) drop(c, "img");
  for (const s of t.sagas) pair(s, "card");
  for (const p of t.peleadores) for (const field of ["stage", "faceV", "faceG"]) drop(p, field);
  if (t.anime && !(done.has(t.anime.page.es) && done.has(t.anime.page.en))) t.anime = null;
}

// ---- la corrida -----------------------------------------------------------------------------------------------------

const readJson = (file) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch (_) { return null; } };
const writeAtomic = (file, text) => { writeFileSync(file + ".tmp", text); renameSync(file + ".tmp", file); };
const scrub = (e) => String((e && (e.message || e.code)) || e).replace(/[a-z]+:\/\/\S+/gi, "…").replace(/\b(username|password)=\S+/gi, "$1=…").slice(0, 160);

/** Los nombres de img/ que un torneo pide. */
const imagesOf = (t) => [
  ...t.estrenos.flatMap((e) => (e.ficha ? [e.ficha.es, e.ficha.en] : [])),
  ...[...t.estrenos.map((e) => e.thumb), ...t.cartas.map((c) => c.img), ...t.sagas.map((s) => s.img)],
  ...t.peleadores.flatMap((p) => [p.stage, p.faceV, p.faceG]),
  ...(t.cards || []).flatMap((c) => [c.es, c.en]),
  ...(t.anime ? [t.anime.page.es, t.anime.page.en] : []),
];

function jobsOf(t, tmdb, home) {
  const jobs = t.estrenos.map((e) => ({ name: e.thumb, kind: "thumb", src: e.poster }));
  for (const e of t.estrenos) {
    for (const lang of ["es", "en"]) jobs.push({ name: e.ficha[lang], kind: "ficha", lang, title: lang === "en" ? e.titleEn : e.title, nota: e.nota, fama: e.fama, min: e.min });
  }
  const crop = (kind, o, pos) => ({ name: o.img, kind, pos, src: IMG + "w780" + o.head });
  jobs.push(...t.cartas.map((c) => crop("carta", c, tmdb.cartas.find((d) => d.id === c.id).pos)));
  jobs.push(...t.sagas.map((s) => crop("saga", s, tmdb.sagas.find((d) => "s-" + d.id === s.id).pos)));
  for (const s of home) {
    const pos = tmdb.sagas.find((d) => "s-" + d.id === s.id).pos;
    for (const lang of ["es", "en"]) jobs.push({ name: s.card[lang], kind: "sagacard", lang, pos, n: s.ids.length, title: lang === "en" ? s.titleEn : s.title, src: IMG + "w780" + s.head });
  }
  for (const p of t.peleadores) {
    const src = IMG + "h632" + tmdb.peleadores.find((x) => x.id === p.id).photo;
    jobs.push({ name: p.stage, kind: "band", title: p.name, src }, { name: p.faceV, kind: "face", tint: "n", src }, { name: p.faceG, kind: "face", tint: "g", src });
  }
  if (t.anime) for (const lang of ["es", "en"]) jobs.push({ name: t.anime.page[lang], kind: "page", lang, items: t.anime.items.map((i) => ({ src: i.backdrop, title: i.title, eps: i.eps })) });
  return jobs;
}

export async function run({ out, cacheDir, prev = null, only = "", img = true, measure = null, render = renderImages, feedKey, tmdbKey, fetch: fetchImpl = globalThis.fetch, now = Date.now(), central = null, log = () => {} }) {
  const KEY = Buffer.from(feedKey, "hex");
  if (feedSet.feedPaths(out, ["torneo", "caminos"]).length) throw new Error("--out ya trae archivos: dale un directorio vacío");
  for (const d of [join(out, "torneo"), join(out, "caminos"), cacheDir]) mkdirSync(d, { recursive: true });

  const tmdbFile = join(cacheDir, "tmdb.json");
  const tmdbCache = readJson(tmdbFile) || {};
  const get = makeTmdb({ key: tmdbKey, cache: tmdbCache, fetch: fetchImpl, central, now });
  const saveTmdb = () => writeAtomic(tmdbFile, JSON.stringify(Object.fromEntries(Object.entries(tmdbCache).filter(([, [at]]) => now - at < 30 * DAY))));

  const { createKino } = await import(pathToFileURL(join(root, "sdk", "kino-shim.mjs")).href);
  const { validateManifest } = await import(pathToFileURL(join(root, "sdk", "contract.mjs")).href);
  const { manifest } = validateManifest(readFileSync(join(root, "kino-plugin.json"), "utf8"));
  const tmp = mkdtempSync(join(tmpdir(), "veg-torneo-"));
  let panel = null; // la dirección del último pedido al panel (lleva la cuenta: solo en memoria)
  const kitFetch = (url, init) => {
    const s = String(url?.href || url);
    if (s.includes("/player_api.php")) {
      const u = new URL(s);
      for (const k of [...u.searchParams.keys()]) if (k !== "username" && k !== "password") u.searchParams.delete(k);
      panel = u.href;
    }
    return fetchImpl(url, init);
  };
  const opts = { storageFile: join(tmp, "s.json"), cookiesFile: join(tmp, "c.json"), secretsFile: join(tmp, "x.json"), config: {}, env: process.env, fetchImpl: kitFetch };
  let harness;
  const freshKino = () => { harness = createKino(manifest, opts); globalThis.kino = harness.kino; };

  const lightFile = join(cacheDir, "light.json");
  const lights = readJson(lightFile) || {};
  const luma = measure || ((src) => lumaOf(src, { fetch: fetchImpl }));

  freshKino();
  const indexes = (await cat.serverList()).items.map((x) => x.i).sort((a, b) => a - b);
  const listed = JSON.parse(globalThis.kino.storage.get("srvs") || "{}").list || [];
  const written = new Set(), servers = {}, jobs = [], homes = new Map(), accounts = new Map();
  const before = (prev && readJson(join(prev, "servidores.json"))?.servers) || {};
  let lists = null;
  for (const i of indexes) {
    const t0 = Date.now();
    // La clave sale de la lista guardada: a los que no tocan no se les pide nada.
    let key = cat.keyOf(listed[i]);
    if (written.has(key) || (only && key !== only)) continue;
    try {
      freshKino();
      const sel = await cat.selectServer(i);
      if (!sel.ok) { log(`#${i + 1}: no responde`); continue; }
      key = cat.serverKey();
      if (written.has(key) || (only && key !== only)) continue;
      lists ||= await loadLists(get, now);

      const file = join(cacheDir, `catalog-${key}.json`);
      let saved = readJson(file);
      if (!saved || saved.v !== CATALOG_V || now - saved.at >= CATALOG_TTL_MS) {
        harness.resetBudget();
        saved = { v: CATALOG_V, at: now, ...(await loadCatalog({ panel, fetch: fetchImpl })) };
        if (cat.serverKey() !== key) throw new Error("cambió de cuenta a mitad de la carga");
        if (saved.vod.rows.length < (before[key]?.pelis || 0) / 2) throw new Error("catálogo recortado");
        writeAtomic(file, JSON.stringify(saved));
      }
      const ids = knownIds(lists);
      const index = { key, vod: matchIndex(saved.vod.rows, saved.vod.planEs, ids.vod), series: matchIndex(saved.series.rows, saved.series.planEs, ids.series), channels: saved.channels };
      const tmdb = { ...lists, runtimes: {}, titlesEn: {}, art: {}, shows: {}, episodes: {} };
      const details = (ids) => pool([...new Set(ids)], async (id) => {
        try { const d = await get("movie/" + id); tmdb.runtimes[id] = d.runtime || 0; return d; } catch (_) { return null; }
      });

      for (const { card } of seriesCandidates(index, tmdb)) {
        try {
          harness.resetBudget();
          const { episodes } = await cat.episodes(card.ref);
          if (cat.serverKey() !== key) break; // api() saltó a otra cuenta: esos capítulos no son de este servidor
          tmdb.episodes[card.ref] = new Set(episodes.map((e) => `${e.season}.${e.number}`));
          tmdb.shows[card.tmdb] = await get("tv/" + card.tmdb);
        } catch (_) { /* esa serie sin capítulos */ }
      }
      const estrenoIds = buildTorneo(index, tmdb, now).estrenos.map((e) => e.tmdb);
      await pool(estrenoIds, async (id) => {
        try { tmdb.titlesEn[id] = (await get("movie/" + id, { language: "en-US" })).title; } catch (_) { /* queda el título en español */ }
        try {
          // Sin `language`: con él TMDB mezclaría los afiches con texto en ese idioma.
          const { posters } = await get(`movie/${id}/images`, { language: "", include_image_language: "null" }, (d) => ({ posters: [cleanPoster(d.posters)].filter(Boolean) }));
          if (posters[0]) tmdb.art[id] = posters[0].file_path;
        } catch (_) { /* queda el afiche de siempre */ }
      });
      // Las colecciones de los estrenos, además de las de la lista.
      const fresh = (await details(estrenoIds)).filter(Boolean);
      const known = new Set(tmdb.sagas.map((s) => s.id));
      const extra = [...new Set(fresh.map((d) => d.belongs_to_collection?.id).filter((id) => id && !known.has(id)))];
      tmdb.sagas = [...tmdb.sagas, ...(await pool(extra, (id) => collection(get, [id]))).filter(Boolean)];
      const draft = buildTorneo(index, tmdb, now);
      await details([...draft.cartas, ...draft.peleadores, ...buildSagas(index, tmdb, now)].flatMap((p) => p.ids));

      const torneo = buildTorneo(index, tmdb, now);
      const sagas = buildSagas(index, tmdb, now);
      const whole = { ...torneo, sagas }; // el Inicio lleva pocas; los caminos y los recortes, todas
      const stops = stopsOf(index, tmdb, whole);
      if (img && torneo.ponte) {
        const head = sagas.find((s) => s.id === torneo.ponte.saga)?.head;
        const light = head && await ponteLight(head, lights, luma).catch(() => undefined);
        if (light !== undefined) { torneo.ponte.light = light; writeAtomic(lightFile, JSON.stringify(lights)); }
      }
      homes.set(key, torneo); // se sella después de las imágenes
      accounts.set(key, listed.find((s) => cat.keyOf(s) === key));
      writeFileSync(join(out, "caminos", `${key}.v2.enc.json`), feedSet.sealFeed({ v: 1, at: now, serverKey: key, sagas, stops }, KEY, 2));
      written.add(key);
      servers[key] = { pelis: saved.vod.rows.length, series: saved.series.rows.length, canales: saved.live, sagas: sagas.length };
      jobs.push(...jobsOf(whole, tmdb, torneo.sagas));
      log(`#${i + 1} ${key} (${Math.round((Date.now() - t0) / 1000)} s): ${torneo.estrenos.length} estrenos, ${torneo.cartas.length} cartas, ${torneo.peleadores.length} peleadores, ${sagas.length} sagas, top ${torneo.top10.length}, anime ${torneo.anime ? "sí" : "no"}, ${torneo.caps.length} capítulos, ${torneo.canales.length} canales, ${Object.keys(stops).length} paradas, ${Math.round(weight(torneo) / 1024)} KB`);
    } catch (e) { log(`#${i + 1} ${key}: ${scrub(e)}`); }
    saveTmdb();
  }

  await backChannels(homes, accounts, { fetch: fetchImpl, log });

  // Lo que no salió esta vez conserva su archivo anterior mientras tenga menos de 72 h.
  const carriedImages = [];
  if (prev) {
    for (const path of feedSet.feedPaths(prev, ["torneo"])) {
      const key = feedSet.keyOfPath(path);
      if (written.has(key)) continue;
      const open = (rel) => { try { return feedSet.openFeed(readFileSync(join(prev, rel), "utf8"), KEY)?.obj; } catch (_) { return null; } };
      const t = open(path);
      if (!t || t.serverKey !== key || !(now - t.at < feedSet.MAX_AGE_MS)) continue;
      for (const sub of ["torneo", "caminos"]) {
        const rel = `${sub}/${key}.v2.enc.json`;
        if (existsSync(join(prev, rel))) copyFileSync(join(prev, rel), join(out, rel));
      }
      carriedImages.push(...imagesOf({ ...t, cards: t.sagas.map((s) => s.card).filter(Boolean), sagas: open(`caminos/${key}.v2.enc.json`)?.sagas || t.sagas }));
      if (before[key]) servers[key] = before[key];
      written.add(key);
      log(`${key}: se conserva el anterior`);
    }
  }
  if (!written.size) return false;
  writeFileSync(join(out, "servidores.json"), JSON.stringify({ v: 1, at: now, servers }));
  if (img) {
    const prevImg = prev && join(prev, "img");
    const done = await render({ jobs, outDir: join(out, "img"), prevDir: prevImg, fetch: fetchImpl, log });
    for (const name of carriedImages) {
      if (done.has(name) || !prevImg || !existsSync(join(prevImg, name))) continue;
      copyFileSync(join(prevImg, name), join(out, "img", name));
      done.add(name);
    }
    log(`${done.size} imágenes`);
    for (const t of homes.values()) dropMissing(t, done);
  }
  for (const [key, t] of homes) writeFileSync(join(out, "torneo", `${key}.v2.enc.json`), feedSet.sealFeed(t, KEY, 2));
  return true;
}

if (process.argv[1] && process.argv[1].endsWith("gen-torneo.mjs")) {
  const arg = (name, def) => feedSet.argOf(process.argv, name, def);
  const out = arg("out", ""), cacheDir = arg("cache", ""), prev = arg("prev", "");
  const feedKey = (process.env.FEED_KEY || "").trim(), tmdbKey = (process.env.KINO_TMDB_KEY || "").trim();
  if (!out || !cacheDir || !/^[0-9a-fA-F]{64}$/.test(feedKey) || !tmdbKey) {
    console.error("usage: FEED_KEY=<64 hex> KINO_TMDB_KEY=... node scripts/gen-torneo.mjs --out <empty dir> --cache <dir> [--prev <dir>] [--only <serverKey>] [--no-img]");
    process.exit(2);
  }
  // Un kino.sleep del servidor anterior puede rechazar tarde: es inofensivo.
  process.on("unhandledRejection", () => {});
  // El kit y el catálogo escriben en consola cosas con hosts: aquí solo sale lo de `log`.
  console.log = console.info = console.warn = console.error = console.debug = () => {};
  const log = (s) => process.stdout.write(s + "\n");
  run({
    out: resolve(out), cacheDir: resolve(cacheDir), prev: prev ? resolve(prev) : null, only: arg("only", ""),
    img: !process.argv.includes("--no-img"), feedKey, tmdbKey, central: await loadCentral(), log,
  }).then((ok) => { log(ok ? "listo" : "nada que publicar"); process.exit(ok ? 0 : 1); })
    .catch((e) => { log("error: " + scrub(e)); process.exit(1); });
}
