// Los datos de «El torneo» armados con las filas que el plugin ya carga (feed, snapshot o catálogo en vivo), para un
// servidor sin archivo en la rama `torneo` o mientras no llega. PURO: nada de red ni de almacenamiento. Lo que las filas no
// dan (duelo, peleadores, sagas, anime, capítulos) queda vacío y la vista no lo dibuja.
import { bareName } from "./names.js";

const HTTPS = /^https:\/\//;
const ESTRENOS = 10, CARTAS = 12, RECENT_SHOWN = 5;

const list = (a) => (Array.isArray(a) ? a : []);
const clean = (a) => list(a).filter((c) => c && c.id && c.ref && c.title && c.adult !== true);
const image = (u) => (typeof u === "string" && HTTPS.test(u) ? u : null);

// El idioma o la calidad que el panel pone tras una barra, al final del nombre (los de normTitle, scripts/gen-torneo.mjs).
const TAIL = /\s*[|┃▎│]\s*(?:4K|UHD|FHD|HD|SD|2160p|1080p|720p|HDR|HDTS|HDCAM|SDCAM|CAMRIP|TELESYNC|TSRIP|SCREENER|Latino|Castellano|Español|Subtitulad[ao]|WEB-?DL|BluRay|CAM|TS|LINE|LAT|CAST|SUB|DUAL)\s*$/i;
/** El título como se muestra en esta página; el ref, que es lo que se pide, no cambia. */
export function showTitle(title) {
  let t = String(title || "");
  while (TAIL.test(t) && t.replace(TAIL, "")) t = t.replace(TAIL, "");
  return t;
}
export const showCategory = bareName;
const shown = (c) => ({ ...c, title: showTitle(c.title) });

/** La tarjeta de una fila como la dibuja el torneo: la nota y la duración solo si vienen. */
function cardOfRow(c, wide) {
  const { rating, runtimeMinutes, overview, ...rest } = c;
  const backdrop = image(wide) || image(c.backdrop);
  return {
    ...rest, poster: image(c.poster) || backdrop, ...(backdrop ? { backdrop, art: backdrop } : {}),
    ...(rating > 0 && rating <= 10 ? { nota: rating } : {}), ...(runtimeMinutes > 0 ? { min: runtimeMinutes } : {}),
  };
}

/** Uno de cada fila por vuelta, para que la portada no salga de una sola. */
function mixed(rails) {
  const out = [];
  for (let i = 0; rails.some((r) => r.items[i]); i++) for (const r of rails) if (r.items[i]) out.push(r.items[i]);
  return out;
}

/** Una por título, la primera que llega. */
const unique = (cards) => cards.filter((c, i) => cards.findIndex((x) => x.id === c.id) === i);

/** Lo ya dibujado manda, en su orden; lo que llega se añade detrás. `merge(antes, ahora)` completa la tarjeta que repite. */
function fill(shown, now, max = Infinity, merge = (old) => old) {
  const fresh = new Map(now.map((x) => [x.id, x]));
  const old = new Set(shown.map((x) => x.id));
  return [...shown.map((x) => (fresh.has(x.id) ? merge(x, fresh.get(x.id)) : x)), ...now.filter((x) => !old.has(x.id))].slice(0, max);
}
// La copia guardada no trae nota ni duración: se completan, lo demás de la tarjeta se queda.
const scored = (old, now) => ({ ...(now.nota ? { nota: now.nota } : {}), ...(now.min ? { min: now.min } : {}), ...old });

/** La página de filas que sigue abierta: [shown] es lo que ya se dibujó y [now] lo que dan las filas cargadas. */
export function keepShown(shown, now) {
  if (!shown) return now;
  return {
    ...now,
    estrenos: fill(shown.estrenos, now.estrenos, ESTRENOS, scored),
    cartas: fill(shown.cartas, now.cartas, CARTAS),
    top10: shown.top10.length ? shown.top10 : now.top10,
    canales: fill(shown.canales, now.canales),
    filas: fill(shown.filas, now.filas, Infinity, (f, n) => ({ ...f, items: fill(f.items, n.items) })),
  };
}

/**
 * { key (serverKey), slides, rails (filas en forma de tarjeta), recent, country, langs, lang } -> los datos del torneo, o null sin filas.
 * `filas` son las filas del Inicio de antes, enteras, con las dos que la portada no alcanza a mostrar (el resto de «Continuar
 * viendo» y los canales del país).
 */
export function filasTorneo({ key, slides = [], rails = [], recent = [], country = [], langs = [], lang = null }) {
  const rows = list(rails).map((r) => ({ ...r, title: showCategory(r.title), items: clean(r.items).map(shown) })).filter((r) => r.items.length);
  if (!rows.length) return null;
  const titles = unique(rows.flatMap((r) => r.items));
  const byId = new Map(titles.map((c) => [c.id, c]));
  const movies = rows.filter((r) => r.items[0].kind !== "series");
  const fromSlides = clean(slides).map(shown).map((s) => cardOfRow({ ...(byId.get(s.id) || {}), id: s.id, ref: s.ref, kind: s.kind, title: s.title }, s.image));
  const estrenos = unique([...fromSlides, ...[...mixed(movies), ...mixed(rows)].map((c) => cardOfRow(c))].filter((c) => c.poster)).slice(0, ESTRENOS);
  // A igual nota manda el id, no el orden de las filas (que se baraja): el puesto no cambia de una apertura a otra.
  const rated = titles.filter((c) => c.rating > 0 && c.rating <= 10 && image(c.poster)).sort((a, b) => b.rating - a.rating || (a.id < b.id ? -1 : 1)).slice(0, 10);
  const cartas = rows.filter((r) => r.ref).slice(0, CARTAS).map((r) => {
    const img = r.items.map((c) => image(c.backdrop) || image(c.poster)).find(Boolean);
    return { id: r.id, title: r.title, titleEn: r.title, ref: r.ref, ...(img ? { img, head: img } : {}), ids: [] };
  });
  const rest = list(recent).slice(RECENT_SHOWN).map(shown); // lo adulto visto lo tapa Kino, como en la fila de antes
  const canales = clean(country);
  const fila = (id, title, titleEn, items, ref) => ({ id: "fila-" + id, title, titleEn, ...(ref ? { ref } : {}), items });
  return {
    v: 1, serverKey: key, estrenos, duelo: [], cartas, estudios: [], peleadores: [], sagas: [], ponte: null,
    top10: rated.length === 10 ? rated.map((c) => cardOfRow(c)) : [], anime: null, caps: [], canales, langs: list(langs), lang,
    filas: [
      ...(rest.length ? [fila("recent", "Más para seguir viendo", "More to keep watching", rest)] : []),
      ...rows.map((r) => fila(r.id, r.title, r.title, r.items, r.ref)),
      // La placa del canal en vivo muestra 8.
      ...(canales.length > 8 ? [fila("country", "Canales de tu país", "Channels from your country", canales)] : []),
    ],
  };
}
