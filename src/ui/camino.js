// Una colección, saga o peleador por dentro: en el celular el camino baja serpenteando; en la TV es una fila.
import { CLEAR, FILL, PLACES, pct, place, pic, txt, same, scene, press, space } from "./scene.js";
import { ART, art } from "./torneoArt.js";
import { imgUrl } from "../torneo.js";
import { progressOf, pending } from "../vistas.js";

// Kino no acepta onPrimary en un Text: dentro de una caja `primary` el texto sale solo en negro.
// Las piezas anchas van con h: con los cuatro lados en 0 se quedarían de ese alto; con ancho y alto en % llenan su caja.
export const ALL = place(0, 0, 1, 1, 1, 1);
export const ON_GOLD = { background: "primary" };

// Lo que el arte no trae (violeta, azul y lila no son roles): colores de un píxel y las insignias redondas de las paradas.
export const SOLID = {
  violet: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOIZ7jwHwAEIAIvrUig1gAAAABJRU5ErkJggg==",
  deep: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOQYQj4DwACFAFszhXTYgAAAABJRU5ErkJggg==",
  track: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPwkpv3HwADwgIGU+ocTwAAAABJRU5ErkJggg==",
  gold: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4f1LvPwAHtwL23dV+dAAAAABJRU5ErkJggg==",
  black: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNgYGD4DwABBAEAgLvRWwAAAABJRU5ErkJggg==",
  row: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNQkrL9DwACVAF5EZiufwAAAABJRU5ErkJggg==",
  off: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPQUnT/DwACnQGSzaptkAAAAABJRU5ErkJggg==",
  sheet: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mMQ4lH5DwABuAFChdcDlQAAAABJRU5ErkJggg==",
};
const BADGE = {
  ok: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFQAAABUCAYAAAAcaxDBAAAD/ElEQVR42u1dwcrUMBAeEARBpYIgCkJBFEGQxRdw71569JiLd/8XkD178eixBx9gfQChZ099BB+hj1CdpQX5aZNJM0km3VkYWNhumv12MvPNZDIFkPGqAaD59+YEAC0AdADQA8C4Iv10TTt9p5nGuNoX/ngDAGcAGCzA+cowjWmuAeBq+qE9I4Au6ad7VnvTxjYhiGvSlq61x8nOjcKkm+amGnmNGntidjKxZZjmLO51SOxsYjivgxQwDYdWHl7dG82HR+Pp05Ox+/7iIuPvt4syf47X4nfwu0zaanKDudlWVg/uXMBovzwfh19vVsGjCo6BY+GYOHagbc3CKbutmsgFogvcAM3tUnLXaou9PL67b13GsQTviffeaFcrcWDWT+9mAXIJWJyLJFC9wUSnkRvI24JzkgJq52Mn+x8vxYE5C87N07522bw5etmYDofTceFcc3h/U/ISZzYBhiMCIpF2pCmlgTkLzt2D/AdFVP3ewdwAah+S6NjlMmdY/t4JlZqy1NGo7wXMWYiOavBN/bUUalSCN9/i/YmUiuz1jxS1l8wzOXgqcekfWQj8nuxmoD3tKLbTGZvvHcxZiLF/HWQ7JSQ6UiZUQmxpRUnBlQDE54+PL0lmFHwfMhYx9VdtCjFL0M4l2hMCKlFLjXdUhFRCOpjnr/XqdkvIuAQa1Xs7I+nhJfLHtb2kUECJYWlNXu44Iekk3mbrQu2o7c9aW/bnkkPMbzfPrDSPQxkIIen5f0CHUpe7K6rhiugIy34g20+py90Vd3NGdHgvqh1tSvXuaBtTcmaCt2+ceU+p9tPGD9GB/Pn5Okdq7+QMNyUmQlxeN5bNJyRMWmd2SWJ01Lx/uDpf/CxjbN85IyRpgKagSAGAXiIm60XSKJJtqaf48wmePi2gIZmgVBSpGECXaA6VRdgcQkpqJwrQteWKdjGEIqXc3yoCUJv9Qydj24pw/RlXt+RdZDwXRQoBNBltcsXet/f6bQmJHClFKm1KSuxRC21Lf3ZSrutylZdTiH3y0NM1MbSLMRPGsUPPLMkRW8QjtQSImhzJlr7zrCDOXgJETd9lSzB7FGZloUhbE8xZt0BczkdKkYXPFkj2TTqXk5Kw6+q7SZd9G9nmpLCAQXJCe2kbWUShw5IWSNiC2VLoIKYUh7PQK6F373dbLJappNHsupwxVYmPq5xRC26ZC261JDxCSbgeWmA+tKDHaiIcq9GDX8wHv/RoYoSjiXp4lvnwrB7vjnC8WxsQRGhAoC0ymFtkaBOXiC3ctM2QNsKS3QhLW7VpM0H5zQS13aU2ZC2jIau2DNam1uU0tda26/pggDIfZaGPrtCHq5T10sf/RNZafUBVZIB38Qi1v/vmSKsLIiXZAAAAAElFTkSuQmCC",
  gold: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFQAAABUCAYAAAAcaxDBAAADFElEQVR42u1dS0rEQBAtEARBIa7EhRAQ3QgyeILZu5kjZOM1ZG7hMgsPMBcQeu0qR8kRojV0YEacSXW6etLpfoECwXx6HvXvqmqiOK6SiFa/f6yJqCYiQ0QNEXUHqLH31PaZlX1Hthf/+IqINkTUHgHOlVr7zioHgAv7QxtFAIeosd8sUuPG+oQgHqJ67ly7tHqui4yMXRs4MkeOXSsbmdDU2jVHdy1ObGxCGK9FLGBWGly5eLzoqtfrbv1205mP+y1138//Uv9/vpef4WeVuLWaGszRurK4OtuCUb/fde3X00HwpMTv4HfxO/ndnrp1Ep/SjOVELRCHwPXgXHNK37UYoy+XL5dHxTgU8Tf52yP1ahEdmOXt+SRA/gcsryUmUJ3BZKMxNZB/idcUC6jGRU82nw/RgdkTr81Rv5rJrDlb2ZAGR9Nw8VqnsP7VnEVcWQVUGhGQyGlnN2VuYPbEa3dw/r0iqiZ1MEeA2vgkOpIUcwXxd06olBJRZ6WeCpg9CQ1V65r6qyWu0Rys+RjrL3SpxFZ/KWH7mP1MDT9VKPpLFQc+Jb3pqU+NRHcOxuapg9mTMPYvvXRnDImOUyZUfHRpIUnB5QJmT8LUXzEqxMyJOx25tHKOitiVyA3MngRuVONsjFIILwOHpaVY3HnTK0Un3sXZF2z87Yn9JrcQM0BIutkFtIW4e4t9K9afOYv7rthL9egK1l3N2q8G857Qn056dD0YbuaQCFFMmNSD2aUcoyOPqMkMRkgA1AnQbcR09CYAuU8CSw9AASgABaAAFIDGAyjcJmW3CY69smOP0FM59ERyRDk5gvSdcvoOCWblBDO2QJS3QLBJF2CTDtvIytvIKHRQLnRAKY5yKQ6KxQIUi6GcUbmcEQW3ygW3KAkPUBKOpgXlpgW01QRoq0Hjl3LjF1oTA7QmonlWuXkW7d0B2rsxgCDAAAKMyFAekYEhLgFHuGHMEAZhxT0IC6PaMEww/mGCGHeJgazzGMiKkcEYaj2fodYYu46DAeZ5lAWOrsDhKvO6cPxPYK7FAVWBAU7iCLUf3VVpQGxVZbcAAAAASUVORK5CYII=",
  lila: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFQAAABUCAYAAAAcaxDBAAADI0lEQVR42u1dvWrcQBCePhCrSRUIam0IXJXK4HsEGVy5UmvwA7gK1xm/QEoLXLm7FOlVpHSh1q2fQHkDJXOs4C74TrPa2dNq9xMMGKyfvY/535lZojCunIiKf3+siKgiopqIGiLq9lBj7qnMM4V5R7IX//iSiNZE1B4AzpZa884yBYAz80MbRQCHqDHfzGLjxuqIIO6jau5cuzR6rguMarM2cGSKHLtSNjK+qTVrDu5aHNnY+DBei1DALDW48jT/2l1eXHe3V3fd0/dfG3p9/vMu9f/ne/kZflaJW8upwRytKz9+ONmAcX/zo3t5fNsLnpT4Hfwufie/21G3TuJT1mM5UQvEIXAdOLc+pu+ajdGX387OD4qxL+Jv8rdH6tUsODA/f/oyCZDvActrCQlUazDZaEwN5P/EawoF1NpGT/58+B0cmD3x2iz1az2ZNWcr69PgaBouXusU1r+cs4grq4BSIwISOe3spswNzJ547RbOv1NE1cQO5ghQG5dER5RiriD+1gmVXCLqrNRjAbMnoaFqbVN/lcQ1moM1H2P9hS6V2OovJWwfsp+p4acKRX+p4sDHpDcd9Wkt0Z2DsXnsYPYkjP1zJ90ZQqLjmAkVF12aSVJwqYDZkzD1l40KMVPiTksuLa2jInYlUgOzJ4Eb1VgboxjCS89haS4Wd970itGJt3H2BRt/O2K/Ti3E9BCSrrcBbSHuzmLfivVnyuK+LfZSPVrAuqtZ+2Iw7wn9aaVHV4PhZgqJEMWESTWYXUoxOnKImurBCAmAWgG6iZgO3gQgd0lg6QEoAAWgABSAAtBwAIXbpOw2wbFXduwReiqHnkiOKCdHkL5TTt8hwaycYMYWiPIWCDbpPGzSYRtZeRsZhQ7KhQ4oxVEuxUGxmIdiMZQzKpczouBWueAWJeEeSsLRtKDctIC2Gg9tNWj8Um78Qmuih9ZENM8qN8+ivdtDezcGEHgYQIARGcojMjDExeMIN4wZwiCssAdhYVQbhgmGP0wQ4y4xkHUeA1kxMhhDrecz1Bpj13EwwDyPssDRFThcZV4Xjv/xzLU4oMozwFEcofYXEoQtERhRAZAAAAAASUVORK5CYII=",
};

/** Imagen que llena la caja x, y, w, h de un bloque W x H. */
export const box = (url, x, y, w, h, W, H, extra) => pic(url, w / h > 5 || w / h < 0.2 ? undefined : `${w}:${h}`,
  { ...(w / h > 5 ? { h: 16 } : w / h < 0.2 ? { w: 16 } : {}), positioned: place(x, y, w, h, W, H), ...extra });
/** Una pieza de ART en la caja del dibujo. */
export const piece = (name, lang, x, y, w, h, W, H, extra) => art(name, lang, { positioned: place(x, y, w, h, W, H), ...extra });
export const column = (positioned, children, extra) => ({ type: "Column", positioned, children, ...extra });
/** Texto centrado en la caja, en los dos sentidos. */
export const middle = (positioned, node, extra) => column(positioned, [{ fill: true, textAlign: "center", ...node }], { justify: "center", ...extra });
export const backButton = (ctx, y, W, H, x = 0) => press("back", place(x, y, 62, 44, W, H), "back",
  [art("BACK", ctx.en ? "en" : "es", { positioned: ALL, alt: "Volver", altEn: "Back" })]);
/** Un ListView de Kino descarta el `alignSelf` de sus hijos, y la escena se centra con él: va dentro de una columna. */
export const framed = (node) => ({ type: "Column", key: node.key + "-frame", fill: true, children: [node] }); // fill: sin todo el ancho no hay dónde centrar
/** El triángulo de 15x17; en una caja porque esas medidas no están en la escala de Kino. */
export const playMark = (lang, key) => ({ type: "Stack", key: key + "-play", w: 16, h: 24,
  children: [art("PLAY", lang, { positioned: place(0, 3.5, 15, 17, 16, 24) })] });
/** Un toque que, en la TV, deja el foco en su caja al volver. */
export const tap = (ctx, key, event, arg) => ({ ...(ctx.tv ? { ui: [{ focus: key }] } : {}), event, ...(arg === undefined ? {} : { arg: String(arg) }) });
export const screen = (body, extra) => ({ type: "Scaffold", immersive: true, onBack: "back", ...extra, body });

const hm = (m) => [Math.floor(m / 60), m % 60];
const short = (m) => { const [h, r] = hm(m); return h ? `${h}\u00a0h${r ? "\u00a0" + r : ""}` : `${r}\u00a0min`; };
const long = (m) => { const [h, r] = hm(m); return h ? `${h}\u00a0h${r ? `\u00a0${r}\u00a0min` : ""}` : `${r}\u00a0min`; };
const meta = (s, fmt) => [s.year || "", s.min ? fmt(s.min) : ""].filter(Boolean).join(", ");

// ---------------------------------------------------------------- el trazado

const DOWN = [288, 316, 196, 92, 152], UP = [288, 172, 92, 210, 318];
// El tramo k-ésimo contando desde la actual: el primero es el suyo y los demás repiten de a cinco.
const nth = (k) => (k === 0 ? 0 : ((k - 1) % 5) + 1);

/** Los centros de las n paradas y los tramos que las unen, con la actual (anchor) en x = 112. */
export function roadPlan(n, anchor, done = false) {
  const stops = [], pieces = [];
  for (let i = 0; i < n; i++) {
    const r = i - anchor;
    const x = r === 0 ? 112 : r > 0 ? DOWN[(r - 1) % 5] : UP[(-r - 1) % 5];
    // La actual, si abre el camino, necesita sitio para su anillo.
    const y = i === 0 ? (anchor === 0 && !done ? 90 : 62) : stops[i - 1].y + (i === anchor ? 148 : i === anchor + 1 ? 164 : 122);
    stops.push({ x, y });
    if (!i) continue;
    const name = i <= anchor ? `ROAD_UP_${nth(anchor - i)}` : `ROAD_DN_${nth(i - anchor - 1)}`;
    pieces.push({ name, x0: stops[i - 1].x, x1: x, y0: stops[i - 1].y, y1: y });
  }
  const height = stops[n - 1].y + (anchor === n - 1 && !done ? 110 : 84);
  return { stops, pieces, height };
}

/** Cortes del camino en bloques: nunca junto a la actual, para no partirla a ella ni a su panel. */
function windows(plan, anchor) {
  const cuts = [0];
  let from = 0;
  for (let i = 1; i < plan.stops.length; i++) {
    if (i - from < 5 || i === anchor || i - 1 === anchor || plan.stops.length - i < 2) continue;
    cuts.push(plan.stops[i - 1].y + 61);
    from = i;
  }
  cuts.push(plan.height);
  return cuts.slice(1).map((y1, k) => ({ y0: cuts[k], y1 }));
}

// Un tramo, o el pedazo que cae dentro del bloque: Kino recorta a lo alto con `focus`.
function roadBox(p, lang, win) {
  const a = Math.max(p.y0, win.y0), b = Math.min(p.y1, win.y1);
  const full = ART[p.name].w;
  const x = full >= 412 ? 0 : Math.min(p.x0, p.x1) - (full - Math.abs(p.x1 - p.x0)) / 2;
  const focus = a > p.y0 ? { focus: "bottom" } : b < p.y1 ? { focus: "top" } : {};
  // 1 dp de más: cada tramo se monta sobre el siguiente y no queda una raya en la unión.
  return piece(p.name, lang, x, a - win.y0, Math.min(full, 412), b - a + 1, 412, win.y1 - win.y0, focus);
}

/** La foto redonda con su anillo, su velo y su insignia; (ox, oy) es la esquina del anillo dentro de un bloque W x H. */
function medal(s, m, ox, oy, W, H, lang, numberStyle = "h4") {
  const { d, ring, current, done, badge } = m;
  const at = (x, y, w, h) => place(x, y, w, h, W, H);
  const out = [
    art(current ? "RING_NOW" : done ? "RING_DONE" : "RING_NEXT", lang, { positioned: at(ox, oy, d + 2 * ring, d + 2 * ring) }),
    pic(s.poster, "1:1", { focus: "top", radius: "full", alt: s.title, altEn: s.title, positioned: at(ox + ring, oy + ring, d, d) }),
  ];
  if (done) out.push(art("VEIL_DONE", lang, { positioned: at(ox + ring, oy + ring, d, d) }));
  if (!badge) return out;
  const size = badge + 8, x = ox + ring + d - badge + (badge > 30 ? 5 : 4), y = oy + ring + d - badge + (badge > 30 ? 0 : -1);
  if (done) out.push(box(BADGE.ok, x, y, size, size, W, H));
  // El número va negro: la caja es `primary` y redonda, y la insignia la tapa entera.
  else out.push({ type: "Stack", ...ON_GOLD, radius: "full", positioned: at(x, y, size, size), children: [
    pic(current ? BADGE.gold : BADGE.lila, "1:1", { positioned: FILL }),
    same(String(m.n), { style: numberStyle, bold: true, textAlign: "center", maxLines: 1, positioned: { left: 0, right: 0, top: pct(10 / 42) } }),
  ] });
  return out;
}

// ---------------------------------------------------------------- lo común

function info(camino) {
  const stops = camino?.stops || [];
  const p = stops.length ? progressOf(stops) : null;
  const done = !!p && p.done;
  const anchor = p ? (done ? stops.length - 1 : stops.indexOf(p.now)) : 0;
  const wait = pending();
  const ask = !!p && !done && !!wait && String(wait.id) === String(camino.id) && wait.tmdb === p.now.tmdb;
  const seen = p ? stops.map((s) => progressOf([s]).done) : [];
  const line = !p ? null : done ? ["Camino completo. Tu carta ya es dorada.", "Path complete. Your card is golden now."]
    : [`Llevas ${p.seen} de ${p.total}.` + (p.left ? ` Te faltan ${long(p.left)}.` : ""), `${p.seen} of ${p.total} done.` + (p.left ? ` ${long(p.left)} left.` : "")];
  return { stops, p, done, anchor, ask, seen, line };
}

// Sin `head` (los peleadores) la cabecera es el afiche de la parada actual.
function headOf(camino, f) {
  if (camino?.head) return imgUrl(camino.head);
  const u = (f.p?.now || f.stops[0])?.poster || camino?.img;
  return u ? imgUrl(u.replace("/w342/", "/w780/")) : null;
}
const nextLabel = (i, n) => (i + 1 < n ? [`Sí, ir a la ${i + 2}`, `Yes, go to ${i + 2}`] : ["Sí, terminé", "Yes, I finished"]);

export function button(ctx, key, place_, name, action, label, extra, play) {
  const w = ART[name].w, h = ART[name].h;
  return press(key, place_, action, [
    art(name, ctx.en ? "en" : "es", { positioned: ALL }),
    // La caja del texto cabe entre los dos cortes inclinados: sobre el dorado, su fondo no se ve.
    column(place(16, 0, w - 32, h, w, h), [
      { type: "Row", fill: true, justify: "center", align: "center", gap: 8, children: [
        ...(play ? [playMark(ctx.en ? "en" : "es", key)] : []),
        txt(label[0], label[1], { style: ctx.tv ? "label" : "h4", bold: true, maxLines: 1 }),
      ] },
    ], { justify: "center", ...(name.startsWith("BTN_GOLD") ? ON_GOLD : {}) }),
  ], extra);
}

// ---------------------------------------------------------------- celular

function header(ctx, camino, f, lang) {
  const top = ctx.insets?.top || 0, W = 412, H = 312, url = headOf(camino, f);
  const n = f.stops.length;
  const ticks = ART[`TICK_ON_${n}`] ? f.stops.map((s, i) => {
    const w = (372 - 4 * (n - 1)) / n, name = `TICK_${i < f.p.seen ? "ON" : "OFF"}_${n}`;
    return piece(name, lang, 20 + i * (w + 4) - (ART[name].w - w) / 2, 266, ART[name].w, 10, W, H);
  }) : [];
  return scene("camino-head", W, H, [
    ...(url ? [box(url, 0, 0, W, 290, W, H, camino?.head ? {} : { focus: "top" })] : []),
    piece("SHADE_PATH", lang, 0, 0, W, H, W, H),
    backButton(ctx, 14 + top, W, H),
    column(place(16, 120, 380, 133, W, H), [
      ...(camino?.title ? [txt(camino.title, camino.titleEn || camino.title, { style: "h1", bold: true, maxLines: 2 })] : []),
      ...(f.line ? [txt(f.line[0], f.line[1], { style: "h4", maxLines: 2 })] : []),
    ], { justify: "end", gap: 4 }),
    ...ticks,
  ]);
}

function panel(ctx, camino, f, at, H) {
  const s = f.p.now, i = f.anchor, W = 412;
  // Un nombre largo va más chico y todo baja 6: en dos líneas grandes la primera pisa el tramo que llega.
  const big = s.title.length > 17;
  if (big) at += 6;
  const name = txt(s.title, s.title, { style: big ? "h4" : "h3", bold: true, maxLines: 2 });
  const col = (lines) => column(place(212, at - (big ? 87 : 90), 188, 94, W, H), [name, ...lines], { justify: "end" });
  if (!f.ask) return [
    col([same(meta(s, long), { style: "label", color: "muted", maxLines: 1 })]),
    button(ctx, "play", place(212, at + 11, 160, 48, W, H), "BTN_GOLD_160", tap(ctx, "play", "cPlay", s.tmdb), [`Ver la ${i + 1}`, `Watch #${i + 1}`], undefined, true),
  ];
  return [
    col([txt("¿Ya la terminaste?", "Did you finish it?", { style: "label", maxLines: 1 })]),
    button(ctx, "yes", place(212, at + 10, 176, 46, W, H), "BTN_GOLD_176", tap(ctx, "yes", "cYes", s.tmdb), nextLabel(i, f.stops.length)),
    button(ctx, "no", place(212, at + 62, 176, 44, W, H), "BTN_DARK_176", tap(ctx, "no", "cNo"), ["Todavía no", "Not yet"]),
  ];
}

function road(ctx, camino, f, lang) {
  const plan = roadPlan(f.stops.length, f.anchor, f.done);
  return windows(plan, f.anchor).map((win) => {
    const W = 412, H = win.y1 - win.y0;
    const here = plan.stops.map((c, i) => ({ ...c, i })).filter((c) => c.y >= win.y0 && c.y < win.y1);
    const nodes = plan.pieces.filter((p) => p.y0 < win.y1 && p.y1 > win.y0).map((p) => roadBox(p, lang, win));
    for (const { x, y, i } of here) {
      const s = f.stops[i], current = !f.done && i === f.anchor, done = f.seen[i];
      const d = current ? 136 : 82, ring = current ? 13 : 5, size = d + 2 * ring, cy = y - win.y0;
      // La caja que se toca sobra 8: la insignia se sale del anillo y Kino recorta.
      nodes.push(press(`s-${s.tmdb}`, place(x - size / 2, cy - size / 2, size + 8, size + 8, W, H), tap(ctx, `s-${s.tmdb}`, "cJump", s.tmdb),
        medal(s, { d, ring, current, done, badge: current ? 0 : 34, n: i + 1 }, 0, 0, size + 8, size + 8, lang)));
      if (current) continue;
      const right = x < 206;
      const end = right ? {} : { textAlign: "end" };
      nodes.push(column(place(right ? x + 60 : 12, cy - 48, right ? 412 - x - 72 : x - 72, 96, W, H), [
        same(s.title, { style: "h4", bold: true, maxLines: 3, fill: true, ...end }),
        same(meta(s, short), { style: "label", color: "muted", maxLines: 1, fill: true, ...end }),
      ], { justify: "center" }));
    }
    if (!f.done && here.some((c) => c.i === f.anchor)) nodes.push(...panel(ctx, camino, f, plan.stops[f.anchor].y - win.y0, H));
    return scene(`road-${f.stops[here[0].i].tmdb}`, W, H, nodes);
  });
}

function goldCard(ctx, camino) {
  const W = 412, H = 168, u = camino.img || camino.stops?.[0]?.poster, url = u ? imgUrl(u) : null;
  return scene("camino-card", W, H, [
    box(SOLID.gold, 16, 13, 100, 142, W, H),
    ...(url ? [box(url, 21, 18, 90, 92, W, H, { focus: "top" })] : []),
    column(place(21, 111, 90, 44, W, H), [txt(camino.title, camino.titleEn || camino.title, { style: "p", bold: true, maxLines: 2 })], ON_GOLD),
    column(place(134, 40, 262, 88, W, H), [txt("Al llegar al final, esta carta queda dorada en tu álbum.", "Reach the end and this card turns golden in your album.",
      { style: "h4", bold: true, maxLines: 4 })], { justify: "center" }),
  ]);
}

function others(camino, otros, lang) {
  if (!otros?.length) return [];
  const cards = otros.slice(0, 6).map((o) => {
    const mine = String(o.id) === String(camino?.id), url = o.img || o.faceV, title = o.title || o.name;
    const at = (x, y, w, h) => place(x, y, w, h, 128, 160);
    return { type: "Stack", key: `o-${o.id}`, onTap: { event: "tPath", arg: String(o.id) }, children: [
      pic(CLEAR, "128:160", { h: 160 }),
      box(mine ? SOLID.gold : SOLID.off, 0, 0, 128, 160, 128, 160),
      ...(url ? [pic(imgUrl(url), "118:104", { focus: "top", positioned: at(5, 5, 118, 104) })] : []),
      column(at(8, 109, 115, 46), [txt(title, o.titleEn || title, { style: "label", bold: true, maxLines: 2 })], { justify: "center", ...(mine ? ON_GOLD : {}) }),
    ] };
  });
  return [
    // 412x68 pasa de 5:1 y Kino no le deja el aspect a una escena así: el letrero va en una caja con medidas.
    { type: "Column", key: "otros-head", padding: { top: 24, bottom: 12, start: 16, end: 16 },
      children: [{ type: "Stack", key: "otros-title", w: 200, h: 32,
        children: [art("L_PATHS", lang, { positioned: place(0, 1, ART.L_PATHS.w, ART.L_PATHS.h, 200, 32) })] }] },
    { type: "SingleChildScrollView", key: "otros", direction: "horizontal", children: [
      { type: "Row", key: "otros-row", gap: 8, padding: { start: 16, end: 16, top: 0, bottom: 0 }, children: cards },
    ] },
  ];
}

function skeleton(lang) {
  const W = 412, H = 400;
  return scene("camino-load", W, H, [
    ...[[112, 62], [288, 184], [316, 306]].map(([x, y]) => piece("RING_NEXT", lang, x - 46, y - 46, 92, 92, W, H)),
    column(place(16, 370, 380, 24, W, H), [txt("Cargando el camino…", "Loading the path…", { style: "p", color: "muted", textAlign: "center", fill: true, maxLines: 1 })]),
  ]);
}

// ---------------------------------------------------------------- TV (CaminoTV)

const CELL = 112, CELL_NOW = 156, ROW_H = 240, ROW_Y = 300, PAD = 32;
// Alturas de los centros en el dibujo: la actual en 386 y las demás alternan, 404 a un lado y 376 al siguiente.
const tvY = (i, f) => (i === f.anchor && !f.done ? 386 : Math.abs(i - f.anchor) % 2 ? 404 : 376);

/** El tramo que llega a la parada j: A baja o sube entre dos normales, C y D tocan la actual. */
function tvRoad(j, f, x, w, total) {
  const from = tvY(j - 1, f), to = tvY(j, f);
  const state = j <= f.anchor ? "UP" : "DN";
  const now = from === 386 || to === 386;
  const kind = !now ? (from > to ? "A" : "B") : (now && Math.min(from, to) === 386 ? "C" : "D");
  const name = `ROAD_TV_${state}_${kind}`;
  const meta_ = ART[name];
  // La caja es el alto justo del trazo (36 de ancho): y0 es el centro de la punta izquierda dentro de ella.
  const h = meta_?.h ?? Math.abs(to - from) + 36, y0 = meta_?.y0 ?? from - Math.min(from, to) + 18;
  return pic(meta_?.es || CLEAR, undefined, { h: 64, positioned: place(x, from - ROW_Y - y0, w, h, total, ROW_H) });
}

function tvStops(ctx, f, lang) {
  const widths = f.stops.map((_, i) => (i === f.anchor && !f.done ? CELL_NOW : CELL));
  const cells = f.stops.map((s, i) => {
    const current = !f.done && i === f.anchor, done = f.seen[i], W = widths[i];
    const d = current ? 128 : 78, ring = current ? 12 : 5, cy = tvY(i, f) - ROW_Y;
    const sub = meta(s, long);
    return { type: "Stack", key: `s-${s.tmdb}`, radius: "large", onTap: tap(ctx, `s-${s.tmdb}`, "cJump", s.tmdb),
      focusData: { backdrop: s.poster.replace("/w342/", "/w780/"), title: s.title, titleEn: s.title, subtitle: sub, subtitleEn: sub },
      children: [
        pic(CLEAR, `${W}:${ROW_H}`, { h: ROW_H }),
        ...medal(s, { d, ring, current, done, badge: 30, n: i + 1 }, W / 2 - d / 2 - ring, cy - d / 2 - ring, W, ROW_H, lang, "caption"),
        // 56 de alto: dos líneas de la letra agrandada
        column(place(0, cy + (current ? 84 : 50), W, 56, W, ROW_H),
          [same(s.title, { style: current ? "label" : "caption", bold: true, textAlign: "center", fill: true, maxLines: 2 })]),
      ] };
  });
  // El camino va debajo de la fila, de centro a centro.
  const total = 2 * PAD + widths.reduce((a, w) => a + w, 0);
  let x = PAD + widths[0] / 2;
  const roads = f.stops.slice(1).map((_, i) => {
    const w = (widths[i] + widths[i + 1]) / 2;
    x += w;
    return tvRoad(i + 1, f, x - w, w, total);
  });
  return { type: "SingleChildScrollView", key: "tv-road", direction: "horizontal", positioned: place(0, ROW_Y, 960, ROW_H, 960, 540), children: [
    { type: "Stack", key: "tv-road-box", children: [
      ...roads,
      { type: "Row", key: "tv-road-stops", padding: { start: PAD, end: PAD, top: 0, bottom: 0 }, children: cells },
    ] },
  ] };
}

function tvView(ctx, camino, f, lang) {
  const W = 960, H = 540, url = headOf(camino, f), n = f.stops.length, s = f.p?.now;
  const ticks = n && ART[`TICK_ON_${n}`] ? f.stops.map((_, i) => {
    const w = (332 - 5 * (n - 1)) / n, extra = ART[`TICK_ON_${n}`].w - (372 - 4 * (n - 1)) / n;
    return piece(`TICK_${i < f.p.seen ? "ON" : "OFF"}_${n}`, lang, 52 + i * (w + 5) - extra / 2, 140, w + extra, 10, W, H);
  }) : [];
  const focusData = url && camino.title ? { focusData: { backdrop: url, title: camino.title, titleEn: camino.titleEn || camino.title } } : {};
  let buttons = [];
  if (f.ask) buttons = [
    button(ctx, "yes", place(48, 175, 176, 46, W, H), "BTN_GOLD_176", tap(ctx, "yes", "cYes", s.tmdb), nextLabel(f.anchor, n), { autofocus: true, radius: "small", ...focusData }),
    button(ctx, "no", place(240, 176, 176, 44, W, H), "BTN_DARK_176", tap(ctx, "no", "cNo"), ["Todavía no", "Not yet"], { radius: "small" }),
  ];
  else if (s) {
    const label = [`Ver la ${f.anchor + 1}, ${s.title}`, `Watch #${f.anchor + 1}, ${s.title}`];
    const wide = label[0].length > 22;
    buttons = [button(ctx, "play", place(48, 173, wide ? 380 : 232, 50, W, H), wide ? "BTN_GOLD_380" : "BTN_GOLD_232",
      tap(ctx, "play", "cPlay", s.tmdb), label, { autofocus: true, radius: "small", ...focusData })];
  }
  return { type: "Stack", key: "camino-tv", children: [
    pic(CLEAR, "16:9"),
    ...(url ? [box(url, 330, 0, 630, 354, W, H, { focusSlot: "backdrop" })] : []),
    piece("SHADE_PATH_TV", lang, 0, 0, W, 356, W, H),
    column(place(48, 20, 440, 101, W, H), [
      ...(camino?.title ? [txt(camino.title, camino.titleEn || camino.title, { style: "h1", bold: true, maxLines: 1 })] : []),
      ...(f.line ? [txt(f.line[0], f.line[1], { style: "label", maxLines: 1 })] : [txt("Cargando el camino…", "Loading the path…", { style: "label", color: "muted", maxLines: 1 })]),
    ], { justify: "end", gap: 8 }),
    ...ticks,
    ...buttons,
    ...(n ? [tvStops(ctx, f, lang)] : []),
  ] };
}

/** La pantalla de una colección; [camino] es null mientras carga. */
export function caminoView(ctx, camino, state, otros) {
  const lang = ctx.en ? "en" : "es";
  const f = info(camino);
  if (ctx.tv) return screen(tvView(ctx, camino, f, lang));
  return screen({ type: "ListView", key: `camino-${ctx.visit || 0}`, items: [
    framed(header(ctx, camino, f, lang)),
    ...(f.stops.length ? [...road(ctx, camino, f, lang).map(framed), framed(goldCard(ctx, camino)), ...others(camino, otros, lang)] : [framed(skeleton(lang))]),
    space("camino-end", (ctx.insets?.bottom || 0) + 32),
  ] }, PLACES);
}
