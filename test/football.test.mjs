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
