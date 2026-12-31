// Today's football matches (live first, then not started; finished and cancelled ones out) from the service's proxy, for the Home's row.
import { put, get } from "./store.js";

const URL_MATCHES = "http://vegetatvoficial.duckdns.org/football_api_proxy.php?mode=matches";
const KEY = "football:v1";
const TTL_MS = 10 * 60 * 1000; // so the proxy is not hit on every Home
const LIVE = new Set(["1H", "2H", "HT", "ET", "P", "LIVE", "INPLAY"]);
const DONE = new Set(["FT", "AET", "PEN", "CANC", "PST", "ABD"]); // a finished match keeps its `elapsed`

const num = (v) => (typeof v === "number" ? v : null);
const str = (v) => (typeof v === "string" ? v : "");
const team = (t) => ({ name: str(t && t.name), logo: str(t && t.logo) || null });
export const isLive = (m) => m.elapsed !== null || LIVE.has(m.short);
// De la más a la menos seguida; el proxy solo da el nombre de la liga.
const LEAGUES = [/champions/, /libertadores/, /world cup|mundial|eliminator|qualif/, /la ?liga\b/, /premier/, /betplay|primera a\b/, /liga mx/,
  /^(?!.*bra[sz]il).*serie a\b/, /bundesliga/, /ligue 1/, /portugal|primeira liga/, /bra[sz]il/, /argentin|liga profesional/];
const rank = (m) => { const i = LEAGUES.findIndex((re) => re.test(m.league.toLowerCase())); return i < 0 ? LEAGUES.length : i; };

/** With [maxAge] (ms) it throws when the service fails and what is kept is older than that, or nothing; without it, whatever is kept. */
export async function fetchMatches({ maxAge } = {}) {
  let cached = null;
  try { cached = JSON.parse(get(KEY) || "null"); } catch (_) { cached = null; }
  const old = cached && Array.isArray(cached.matches) ? cached.matches : null;
  if (old && Date.now() - cached.at < TTL_MS) return old;
  try {
    const r = await kino.fetch(URL_MATCHES, { timeoutMs: 4000 });
    const data = r.ok ? r.json() : null;
    if (!data || !Array.isArray(data.response)) throw new Error("no matches in the answer");
    const today = new Date().toDateString();
    const matches = [];
    for (const it of data.response) {
      const f = (it && it.fixture) || {};
      const t = (it && it.teams) || {};
      const g = (it && it.goals) || {};
      const m = {
        id: String((it && it.id) || f.id || ""), date: str(f.date),
        short: str(f.status && f.status.short), elapsed: num(f.status && f.status.elapsed),
        league: str(it && it.league && it.league.name),
        home: team(t.home), away: team(t.away), gh: num(g.home), ga: num(g.away),
      };
      if (!m.id || !m.home.name || !m.away.name || DONE.has(m.short)) continue;
      // On now, or today's: whatever its state is called (at the kickoff, or when it is delayed, the service gives another one).
      if (isLive(m) || new Date(m.date).toDateString() === today) matches.push(m);
    }
    matches.sort((a, b) => isLive(b) - isLive(a) || rank(a) - rank(b) || (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0));
    put(KEY, JSON.stringify({ at: Date.now(), matches }));
    return matches;
  } catch (e) {
    if (maxAge && !(old && Date.now() - cached.at <= maxAge)) throw e;
    return old || [];
  }
}

/** Lo que hace falta para buscar el canal de un partido (catalog.js, matchChannels). */
export const matchRef = (m) => ({ home: m.home.name, away: m.away.name, league: m.league, date: m.date });
/** Tocar un partido en una pantalla del plugin. */
export const goMatch = (m) => ({ event: "go", arg: "match:" + JSON.stringify(matchRef(m)) });

/** La hora de un partido en el teléfono, sin Intl y escrita igual en todas partes: ["2:30 p. m.", "2:30 PM"]; null sin fecha. */
export function clock(m) {
  const d = new Date(m.date);
  if (Number.isNaN(d.getTime())) return null;
  const h = d.getHours(), t = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
  return h < 12 ? [t + " a. m.", t + " AM"] : [t + " p. m.", t + " PM"];
}
