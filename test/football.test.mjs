import test from "node:test";
import assert from "node:assert/strict";
import { installKino, res, fresh } from "./helpers/fake-kino.mjs";

const item = (id, short, elapsed, league = "Liga") => ({
  id, fixture: { id, date: new Date().toISOString(), status: { short, elapsed } },
  league: { slug: "l", name: league },
  teams: { home: { id: 1, name: "Local" + id, logo: "" }, away: { id: 2, name: "Visita" + id, logo: "" } },
  goals: { home: 1, away: 0 },
});
const world = (body) => installKino({ routes: [() => res(200, body)] });

test("live first, today's next after, finished out; cached 10 min", async () => {
  const k = world({ response: [item(2, "NS", null), item(3, "FT", 90), item(1, "1H", 30)] });
  const { fetchMatches } = await fresh("football.js");
  const out = await fetchMatches();
  assert.deepEqual(out.map((m) => m.id), ["1", "2"]);
  assert.deepEqual(await fetchMatches(), out);
  assert.equal(k.requests.length, 1);
});

test("most important first: live, then league, then time", async () => {
  const at = (id, league, hour, elapsed = null) => {
    const m = item(id, elapsed === null ? "NS" : "1H", elapsed, league);
    const d = new Date();
    d.setHours(hour, 0, 0, 0);
    m.fixture.date = d.toISOString();
    return m;
  };
  const leagues = ["UEFA Champions League", "CONMEBOL Libertadores", "World Cup - Qualification", "La Liga", "Premier League",
    "Liga BetPlay", "Liga MX", "Serie A", "Bundesliga", "Ligue 1", "Liga Portugal", "Brasileirao Serie A", "Liga Profesional Argentina", "Otra"];
  const body = leagues.map((l, i) => at(10 + i, l, 12)).reverse();
  body.push(at(1, "La Liga", 9), at(2, "Otra", 23, 10));
  world({ response: body });
  const { fetchMatches } = await fresh("football.js");
  assert.deepEqual((await fetchMatches()).map((m) => m.id), ["2", "10", "11", "12", "1", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23"]);
});

test("matchQuery: the league, else the home team", async () => {
  const { matchQuery } = await fresh("football.js");
  assert.equal(matchQuery({ league: "Premier", home: { name: "A" } }), "Premier");
  assert.equal(matchQuery({ league: "", home: { name: "A" } }), "A");
});

test("no response, or no network: empty", async () => {
  world({});
  const { fetchMatches } = await fresh("football.js");
  assert.deepEqual(await fetchMatches(), []);
  installKino();
  assert.deepEqual(await fetchMatches(), []);
});
