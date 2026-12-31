// The TV tabs with Kino's focusDetails (src/tvView.js): focus slots, titleCards with focusData, «Ver más» as each row's last card.
import { test } from "node:test";
import assert from "node:assert/strict";
globalThis.kino = { lang: "es", config: {}, storage: { get: () => null, set: () => {} } };
const { browseView, verifyingView } = await import("../src/screenView.js");
const all = (n, p, o = []) => { if (Array.isArray(n)) { n.forEach((x) => all(x, p, o)); return o; } if (!n || typeof n !== "object") return o; if (p(n)) o.push(n); Object.values(n).forEach((v) => v && typeof v === "object" && all(v, p, o)); return o; };
const card = (i, r) => ({ id: `m${r}-${i}`, ref: `vod:${r}-${i}`, title: "T" + i, kind: "movie", poster: "https://img.test/p.jpg", ...(i % 2 ? { backdrop: "https://img.test/b.jpg" } : {}), year: "2024" });
const data = { slides: [{ id: "s1", ref: "vod:s1", kind: "movie", title: "Uno", image: "https://img.test/s.jpg", text: "x" }],
  rails: [0, 1, 2].map((r) => ({ id: "c" + r, title: "Fila " + r, ref: "cat:" + r, items: [0, 1, 2, 3, 3].map((i) => card(i, r)) })), langs: [], cats: [] };
const view = (o) => browseView({ tab: "movies", data, loading: false, failed: false, ...o });

test("TV + focusDetails: three focus slots, titleCards with focusData (no titleRail), «Ver más» last, unique keys", () => {
  const t = view({ device: "tv", caps: ["focusDetails"] });
  assert.deepEqual(all(t, (n) => n.focusSlot).map((n) => n.focusSlot).sort(), ["backdrop", "subtitle", "title"]);
  assert.equal(all(t, (n) => n.type === "titleRail").length, 0);
  for (const c of all(t, (n) => n.type === "titleCard" && !n.key.endsWith("-more"))) assert.equal(c.focusData.ref, c.item.ref);
  const rows = all(t, (n) => n.type === "SingleChildScrollView" && /^tvRail-c\d-row$/.test(n.key));
  assert.equal(rows.length, 3);
  for (const r of rows) { const last = r.children[r.children.length - 1]; assert.equal(last.type, "titleCard"); assert.ok(last.onTap.go.browse.ref); assert.match(last.item.backdrop, /assets\/more-backdrop\.png$/); }
  const keys = all(t, (n) => n.key).map((n) => n.key);
  assert.equal(new Set(keys).size, keys.length, "a title listed twice in a row is one card");
});

test("the phone, a TV without focusDetails and the Live tab keep the list", () => {
  for (const o of [{ device: "phone", caps: ["focusDetails"] }, { device: "tv", caps: [] }, { device: "tv", caps: ["focusDetails"], tab: "live" }]) {
    assert.equal(all(view(o), (n) => n.focusSlot).length, 0, JSON.stringify(o));
  }
});

test("phone + immersive: full screen like MegaVideo (hero 480 edge to edge, floating pill with the menu sheet, Live and Search); without it, the bar as before", () => {
  const t = view({ device: "phone", caps: ["immersive"], insets: { top: 24, bottom: 16, left: 0, right: 0 } });
  assert.equal(t.immersive, true);
  assert.equal(t.appBar, undefined);
  const hero = all(t, (n) => n.key === "slide-s1")[0];
  assert.equal(hero.h, 480);
  assert.equal(all(t, (n) => n.key === "menuPill")[0].positioned.top, 32);
  const menu = all(t, (n) => n.key === "menuSheet")[0];
  assert.deepEqual(all(menu, (n) => n.type === "ListTile").map((n) => n.key), ["menu-home", "menu-movies", "menu-series", "menu-live", "menu-server", "menu-pin", "menu-settings"]);
  assert.equal(all(menu, (n) => n.key === "menu-movies")[0].selected, true);
  assert.ok(all(t, (n) => n.key === "searchButton").length === 1 && all(t, (n) => n.key === "liveButton").length === 1);
  assert.equal(all(t, (n) => n.type === "heroCard").length, 0, "the old 200 dp hero card is gone");
  const keys = all(t, (n) => n.key).map((n) => n.key);
  assert.equal(new Set(keys).size, keys.length);
  const old = view({ device: "phone", caps: [] });
  assert.ok(old.appBar && !old.immersive && all(old, (n) => n.type === "heroCard").length === 1);
});

const { TV_INFO_H, ROWS_GAP, tvBody } = await import("../src/tvView.js");
const { checkScreenTree } = await import("../sdk/screen.mjs");
const { countNodes } = await import("../src/ui/scene.js");
const tvCaps = { device: "tv", caps: ["focusDetails"] };
const valid = (t) => {
  const r = checkScreenTree(JSON.parse(JSON.stringify(t)), "es", undefined, { apiVersion: 35 });
  assert.deepEqual(r.dropped, []);
  assert.ok(countNodes(t) < 600, String(countNodes(t)));
};

test("TV: every card carries its own focus key and a go; the first card of the first row is the only autofocus", () => {
  for (const d of [data, { ...data, slides: [] }]) {
    const stack = tvBody({ data: d });
    const cards = all(stack, (n) => n.type === "titleCard");
    assert.ok(cards.some((c) => c.key.endsWith("-more")));
    for (const c of cards) {
      assert.equal(c.onTap.ui[0].focus, c.key);
      if (c.key.endsWith("-more")) assert.ok(c.onTap.go.browse.ref);
      else assert.deepEqual(c.onTap.go, { title: { ref: c.item.ref, kind: c.item.kind, id: c.item.id } });
    }
    assert.deepEqual(all(stack, (n) => n.autofocus).map((n) => n.key), [cards[0].key]);
  }
  valid(view(tvCaps));
});

test("TV loading: one focusable box, with autofocus; the phone's loading page has none", () => {
  const load = (o) => view({ data: null, loading: true, ...o });
  const tv = load(tvCaps);
  // the page of the servers' check comes before it, with the same key: the focus stays where it was
  for (const page of [verifyingView({ device: "tv" }), tv]) {
    const stops = all(page.body, (n) => n.onTap);
    assert.deepEqual(stops.map((n) => [n.key, n.autofocus, n.onTap]), [["loadingFocus", true, { event: "tick" }]]);
    valid(page);
  }
  assert.equal(all(verifyingView({ device: "phone" }).body, (n) => n.onTap).length, 0);
  for (const o of [{ device: "phone", caps: [] }, { device: "phone", caps: ["immersive"] }]) {
    assert.equal(all(load(o), (n) => n.autofocus || (n.type === "Column" && n.onTap && n.key !== "menuPill")).length, 0, JSON.stringify(o));
  }
  assert.equal(all(view({ device: "tv", caps: ["focusDetails"], data: null, failed: true }), (n) => n.key === "loadingFocus").length, 0);
});

test("TV: the head leaves room for a whole row on a 540 dp screen", () => {
  assert.ok(380 - TV_INFO_H - 24 >= ROWS_GAP + 26 + 32 + 126); // one press goes down one row (Kino's rule, see TV_INFO_H)
});
