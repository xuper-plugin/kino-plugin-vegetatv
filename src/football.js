// Today's football matches (live first, then not started) from the service's proxy, for the Home's row.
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
      // Scores and states change: only what is on now or still to start today.
      if (isLive(m) || (m.short === "NS" && new Date(m.date).toDateString() === today)) matches.push(m);
    }
    matches.sort((a, b) => isLive(b) - isLive(a) || rank(a) - rank(b) || (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0));
    put(KEY, JSON.stringify({ at: Date.now(), matches }));
    return matches;
  } catch (e) {
    if (maxAge && !(old && Date.now() - cached.at <= maxAge)) throw e;
    return old || [];
  }
}

export const matchQuery = (m) => String(m.league || m.home.name).trim().slice(0, 60).trim();
