// El álbum: todas las cartas del servidor, por pestaña, con lo que la persona lleva de cada una.
import { CLEAR, FILL, PLACES, place, pic, txt, scene, space } from "./scene.js";
import { ART, art } from "./torneoArt.js";
import { imgUrl } from "../torneo.js";
import { progressOf } from "../vistas.js";
import { SOLID, ALL, ON_GOLD, box, column, middle, backButton, framed, tap, screen } from "./camino.js";

const CAPS = {
  L: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYCAYAAAD1E9caAAABHklEQVR42q3VS43DQBBF0YYwALwIhIEwEAqCIRhCMzAEQ2gIhtAQDMEQOvIiUhRNEn9OATirp7opwetS3BIGQ4OjBqsGm8T+NJg1WDS4MrBL8bthEuw1OGmwMrBL8fPAFBgazBqcNdgY+DxoBQ4aLBpcGLgV7hW7CoYGRw1WDTYGPgonwazBosGVgf89hKtgr8FJg5WBr4UTYGgwa3DWYGPgt0GfAQcNFg0uDHxXuCtgaHDUYNVgY+Cnwp0FswaLBlcG7n0IR8Beg5MGKwP3FO4oGBrMGpw12Bh4ZtDfwEGDRYMLA48Ubi8YGhw1WDXYGHi0cHvArMGiwZWBVx7CO7DX4KTBysCzhfsEhgazBmcNNgaqQT+DgwaLBhcJ3gHFqvDxObNS6wAAAABJRU5ErkJggg==",
  R: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYCAYAAAD1E9caAAABGUlEQVR42q3VQW3EMBRF0QchALoIBEMIBEMIhEAwg0AohEIohEAIhEBo1UWlUTWdycTnSt6e1ZN/3lK/4NuDwQ8NLhosFMxPEPzUYNNg1eAgwS2/IfBdg7MGiwSP3EY+BAw2DU4UzN/YoBG4arBqcJTgnnuxQQNw0WChYP6r68JBsGmwanCQ4JZHdV04BM4aLBI88izyIXSATYMTBXMmNugL4KrBqsFRgnvOxgb9IrhosFAwr9R14S6CTYNVg4MEt7xa14W7AM4aLBI8ciXyIZwEmwYnCuZqbNBPwFWDVYOjBPf0xAb9AFw0WCiY3rou3AmwabBqcJDgFlHXhXsCzhosEjyiIh/CHbBpcKJgZGzQN+CqwarBUXrfXa/w8dC21M8AAAAASUVORK5CYII=",
}; // puntas #1C0050 de la pestaña sin elegir: el arte solo trae #1B1530

// shortcut: Kino admite 600 nodos y un servidor grande tiene 75 sagas; si hace falta verlas todas, paginar.
const MAX_CARDS = 60;
const CARD_W = 120, CARD_H = 184;

// [id, es, en, ancho en el dibujo, ancho en inglés]
const TABS = [["temas", "Temas", "Themes", 80, 90], ["peleadores", "Peleadores", "Fighters", 108, 96],
  ["estudios", "Estudios", "Studios", 92, 92], ["sagas", "Sagas", "Sagas", 76, 76]];

function groupsOf(data) {
  const studio = new Set(data.estudios || []);
  const cartas = data.cartas || [];
  return { temas: cartas.filter((c) => !studio.has(c.id)), peleadores: data.peleadores || [],
    estudios: cartas.filter((c) => studio.has(c.id)), sagas: data.sagas || [] };
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function lineOf(id, g) {
  if (id === "peleadores") return ["Las mejores películas de cada peleador.", "The best movies of each fighter."];
  if (id === "estudios") return ["Un camino por cada estudio.", "One path for each studio."];
  const n = g.sagas.length;
  if (id === "sagas") return [`${count(n, "saga completa", "sagas completas")} en este servidor.`, `${count(n, "complete saga", "complete sagas")} on this server.`];
  const c = g.temas.length + g.estudios.length + g.peleadores.length;
  return [`Este servidor tiene ${count(c, "carta", "cartas")} y ${count(n, "saga", "sagas")}.`,
    `This server has ${count(c, "card", "cards")} and ${count(n, "saga", "sagas")}.`];
}

function card(ctx, c, extra) {
  const { seen, total, done } = progressOf(c.ids.map((tmdb) => ({ tmdb })));
  const title = c.title || c.name, titleEn = c.titleEn || title;
  const url = c.img || (done && c.faceG) || c.faceV;
  const at = (x, y, w, h) => place(x, y, w, h, CARD_W, CARD_H);
  const bar = (color, w) => box(color, 6, 171, w, 7, CARD_W, CARD_H);
  return { type: "Stack", key: `al-${c.id}`, onTap: tap(ctx, `al-${c.id}`, "tPath", c.id), ...extra, children: [
    box(done ? SOLID.gold : SOLID.deep, 0, 0, CARD_W, CARD_H, CARD_W, CARD_H),
    ...(url ? [pic(imgUrl(url), "108:112", { focus: "top", alt: title, altEn: titleEn, positioned: at(6, 6, 108, 112) })] : []),
    column(at(8, 119, 108, 50), [txt(title, titleEn, { style: ctx.tv ? "caption" : "label", bold: true, maxLines: 2 })], { mainAxisAlignment: "center", ...(done ? ON_GOLD : {}) }),
    bar(done ? SOLID.black : SOLID.track, 108),
    ...(!done && seen ? [bar(SOLID.gold, Math.round((108 * seen) / total))] : []),
  ] };
}

function tabs(ctx, shown, active) {
  return { type: "SingleChildScrollView", key: "al-tabs", direction: "horizontal", children: [
    { type: "Row", key: "al-tabs-row", gap: 4, padding: { start: ctx.tv ? 48 : 16, end: 16, top: 0, bottom: 0 }, children: shown.map(([id, es, en, wes, wen]) => {
      const on = id === active, w = ctx.en ? wen : wes, key = `tab-${id}`;
      const at = (x, width) => place(x, 1, width, 46, w, 48);
      const cap = (side, x) => (on ? art(`CAP_${side}_GOLD`, "es", { positioned: at(x, 10) }) : pic(CAPS[side], "10:46", { positioned: at(x, 10) }));
      return { type: "Stack", key, radius: "small", onTap: tap(ctx, key, "aTab", id), children: [
        pic(CLEAR, `${w}:48`, { h: 48 }),
        cap("L", 0),
        ...(on ? [] : [box(SOLID.deep, 10, 1, w - 20, 46, w, 48)]),
        cap("R", w - 10),
        middle(at(10, w - 20), txt(es, en, { style: ctx.tv ? "caption" : "label", bold: true, maxLines: 1 }), on ? ON_GOLD : {}),
      ] };
    }) },
  ] };
}

const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

function rows(ctx, cards, back) {
  if (ctx.tv) {
    const start = Math.max(0, cards.findIndex((c) => back === "tPath:" + c.id)); // al volver de un camino, su carta
    return chunks(cards, 6).map((line, r) => ({ type: "Row", key: `al-row-${line[0].id}`, gap: 12, padding: { start: 48, end: 48, top: 0, bottom: 12 },
      children: line.map((c, i) => {
        const node = card(ctx, c, { radius: "small", ...(r * 6 + i === start ? { autofocus: true } : {}) });
        return { ...node, focusData: { title: c.title || c.name, titleEn: c.titleEn || c.title || c.name },
          children: [pic(CLEAR, `${CARD_W}:${CARD_H}`, { h: 200 }), ...node.children] };
      }) }));
  }
  return chunks(cards, 3).map((line) => framed(scene(`al-row-${line[0].id}`, 412, CARD_H + 10, line.map((c, i) =>
    card(ctx, c, { positioned: place(16 + i * 130, 0, CARD_W, CARD_H, 412, CARD_H + 10) })))));
}

/** El álbum de [data] (el Torneo); una pestaña sin cartas no sale. */
export function albumView(ctx, data, state) {
  const lang = ctx.en ? "en" : "es";
  const groups = groupsOf(data);
  const shown = TABS.filter(([id]) => groups[id].length);
  const active = groups[state?.aTab]?.length ? state.aTab : shown[0]?.[0];
  const top = ctx.tv ? 0 : ctx.insets?.top || 0;
  const W = ctx.tv ? 960 : 412, H = (ctx.tv ? 120 : 170) + top, x = ctx.tv ? 48 : 16, y = (ctx.tv ? 20 : 72) + top;
  const line = active ? lineOf(active, groups) : ["Este servidor todavía no tiene cartas.", "This server has no cards yet."];
  const parts = [
    ...(ctx.tv ? [] : [backButton(ctx, 14 + top, W, H)]),
    art("L_ALBUM_BIG", lang, { positioned: place(x, y, ART.L_ALBUM_BIG.w, ART.L_ALBUM_BIG.h, W, H) }),
    column(place(x, y + 60, 390, 24, W, H), [txt(line[0], line[1], { style: ctx.tv ? "p" : "h4", maxLines: 1 })]),
  ];
  // En la TV es más ancha que 5:1 y Kino no le deja el aspect a una escena así: va con su alto.
  const head = ctx.tv ? { type: "Stack", key: "al-head", fill: true, h: H, children: parts } : scene("al-head", W, H, parts);
  const list = { type: "ListView", key: `al-list-${ctx.visit || 0}`, items: [
    framed(head),
    ...(active ? [tabs(ctx, shown, active), { type: "Spacer", key: "al-gap", h: 16 }, ...rows(ctx, groups[active].slice(0, MAX_CARDS), state?.back?.album)] : []),
    space("al-end", (ctx.insets?.bottom || 0) + 32),
  ] };
  return screen({ type: "Stack", key: "album", children: [
    pic(SOLID.violet, "9:16", { positioned: ALL }),
    // Kino solo guarda el sitio de una lista que cuelga de una Column; en la TV, al volver, manda el foco.
    ctx.tv ? { ...list, positioned: FILL } : { type: "Column", key: "al-frame", positioned: FILL, children: [list] },
  ] }, ctx.tv ? undefined : PLACES);
}
