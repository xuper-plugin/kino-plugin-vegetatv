import { test } from "node:test";
import assert from "node:assert/strict";
import { installKino } from "./helpers/fake-kino.mjs";
import { servidoresView } from "../src/ui/servidores.js";
import { countNodes, depthOf } from "../src/ui/scene.js";
import { checkScreenTree } from "../sdk/screen.mjs";

const phone = { en: false, tv: false, insets: { top: 32, bottom: 0, left: 0, right: 0 } };
const all = (n, out = []) => { if (Array.isArray(n)) n.forEach((x) => all(x, out)); else if (n && typeof n === "object") { out.push(n); Object.values(n).forEach((x) => all(x, out)); } return out; };
const texts = (t, k = "text") => all(t).map((n) => n[k]).filter((v) => typeof v === "string");
const item = (i, label, flag) => ({ i, label, flag, host: `secreto${i}.example:8080`, https: false, es: true, online: true });
const list = { current: 8, items: [item(8, "MX · México", "mx"), item(11, "secreto11.example:8080", ""), item(0, "Global", ""), item(29, "BR · Brasil", "br")] };
const counts = { 8: { pelis: 21447, series: 1, canales: 1, sagas: 75 }, 29: { pelis: 50741, series: 1, canales: 1, sagas: 1 } };
const countsFor = (i) => counts[i] || null;

test("nombres, miles en los dos idiomas, eventos y nunca el host", () => {
  installKino();
  for (const ctx of [phone, { ...phone, tv: true }, { ...phone, en: true }]) {
    const t = servidoresView(ctx, list, countsFor);
    assert.deepEqual([t.type, t.immersive, t.onBack], ["Scaffold", true, "back"]);
    assert.deepEqual(checkScreenTree(JSON.parse(JSON.stringify(t)), ctx.en ? "en" : "es", null, { apiVersion: 35 }).dropped, []);
    assert.ok(depthOf(t) <= 10);
    assert.doesNotMatch(JSON.stringify(t), /secreto|example/);
    assert.deepEqual(all(t).filter((n) => n.event === "srv.pick").map((n) => n.arg), ["8", "11", "0", "29"]);
    assert.equal(all(t).filter((n) => n.event === "srv.next").length, 1);
  }
  const t = servidoresView(phone, list, countsFor);
  for (const s of ["México, servidor 9", "Servidor 12", "Global, servidor 1", "21.447 películas, 75 sagas completas", "50.741 películas, 1 saga completa", "Estás aquí"]) assert.ok(texts(t).includes(s), s);
  assert.ok(texts(t, "textEn").includes("21,447 movies, 75 complete sagas"));
});

test("treinta servidores caben en el presupuesto", () => {
  installKino();
  const items = Array.from({ length: 30 }, (_, i) => item(i, "MX · México", "mx"));
  assert.ok(countNodes(servidoresView(phone, { current: 0, items }, () => counts[8])) <= 560);
});
