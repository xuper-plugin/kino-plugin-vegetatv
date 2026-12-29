// Lo que la persona ya vio de las colecciones, por id de TMDB (sobrevive al cambio de servidor), y la parada que quedó
// esperando el «¿Ya la terminaste?».
import { put, get, remove } from "./store.js";

const KEY = "vistas:v1"; // { "<tmdb>": número de día }
const PENDING = "vistas:p";
const MAX = 600;
const DAY = 86400000;

function read() {
  try {
    const o = JSON.parse(get(KEY) || "null");
    return o && typeof o === "object" && !Array.isArray(o) ? o : {};
  } catch (_) { return {}; }
}

export const isSeen = (tmdb) => Object.hasOwn(read(), tmdb);

/** Marca [tmdb]; con [stops] (las paradas del camino), también las anteriores a ella. */
export function markSeen(tmdb, stops) {
  const at = stops ? stops.findIndex((s) => s.tmdb === tmdb) : -1;
  const before = at > 0 ? stops.slice(0, at).map((s) => String(s.tmdb)) : [];
  const seen = read();
  const day = Math.floor(Date.now() / DAY);
  const fresh = new Set([String(tmdb), ...before]);
  for (const k of before) seen[k] = seen[k] || day;
  seen[tmdb] = day;
  // Las llaves numéricas no guardan orden de llegada: salen las de día más viejo, y nunca lo que se acaba de marcar.
  const extra = Object.keys(seen).length - MAX;
  if (extra > 0) {
    const old = Object.keys(seen).filter((k) => !fresh.has(k)).sort((a, b) => seen[a] - seen[b]);
    for (const k of old.slice(0, extra)) delete seen[k];
  }
  put(KEY, JSON.stringify(seen));
}

/** Quita el visto a la parada [tmdb] y a las que siguen. */
export function unmarkFrom(stops, tmdb) {
  const at = stops.findIndex((s) => s.tmdb === tmdb);
  if (at < 0) return;
  const seen = read();
  for (const s of stops.slice(at)) delete seen[s.tmdb];
  put(KEY, JSON.stringify(seen));
}

// now: la primera parada sin ver; left: los minutos de las que faltan.
export function progressOf(stops) {
  const all = read();
  const total = stops.length;
  const seen = stops.filter((s) => Object.hasOwn(all, s.tmdb)).length;
  const at = stops.findIndex((s) => !Object.hasOwn(all, s.tmdb));
  const left = stops.filter((s) => !Object.hasOwn(all, s.tmdb)).reduce((n, s) => n + (Number(s.min) || 0), 0);
  return { seen, total, now: at < 0 ? null : stops[at], left, done: total > 0 && seen === total };
}

export function pending() {
  try {
    const p = JSON.parse(get(PENDING) || "null");
    return p && Date.now() - p.at < DAY ? { id: p.id, tmdb: p.tmdb } : null;
  } catch (_) { return null; }
}

export const setPending = (id, tmdb) => { put(PENDING, JSON.stringify({ id, tmdb, at: Date.now() })); };

export const clearPending = () => remove(PENDING);
