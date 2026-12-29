// "Seguir viendo" recuerda también series: una vez cada una, con su último capítulo.
import test from "node:test";
import assert from "node:assert/strict";
import { installKino, res, fresh, param } from "./helpers/fake-kino.mjs";
import { keyOf } from "../src/panels.js";
import { recentEntries, noteRecent } from "../src/recent.js";

const server = { url: "http://a.example", username: "u1", password: "p1" };

test("una serie vista dos veces sale una vez con el capítulo nuevo; los recientes viejos siguen sirviendo", async () => {
  const ep = (id, n) => ({ id, episode_num: n, container_extension: "mkv" });
  installKino({
    storage: {
      srvs: JSON.stringify({ ts: Date.now(), list: [server], idx: 0, ok: true, okAt: Date.now(), mig: 1, v: 2 }),
      "recent:v1": JSON.stringify([{ id: "5", srv: keyOf(server), ext: "mp4", card: { id: "vod-5", ref: "vod:5:mp4", title: "Vieja", kind: "movie" } }]),
    },
    routes: [(url) => (param(url, "action") === "get_series_info"
      ? res(200, { info: { name: "Serie Uno", cover: "https://img.example/s.jpg", releaseDate: "2020-01-01" }, episodes: { 4: [ep("301", 3), ep("302", 4)] } })
      : res(200, []))],
  });
  const cat = await fresh("catalog.js");
  const { episodes: eps } = await cat.episodes("series:77");
  await cat.resolve(eps[0].ref);
  await cat.resolve(eps[1].ref);
  const list = recentEntries(keyOf(server));
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].card, { id: "series-77", ref: "series:77", title: "Serie Uno", kind: "series", poster: "https://img.example/s.jpg", year: "2020", ep: "T4 E4", epEn: "S4 E4" });
  assert.equal(list[1].card.title, "Vieja");
  noteRecent("5", "mp4", keyOf(server));
  assert.deepEqual(recentEntries(keyOf(server)).map((e) => e.id), ["5", "series-77"]);
});
