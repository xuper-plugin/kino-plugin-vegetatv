// La segunda mitad del Inicio "El torneo" en el celular (dibujo TorneoAbajo): modo historia, ponte al día, anime, en vivo,
// capítulo nuevo, álbum y más secciones. Cada sección es (ctx, data, state) => nodos; los números son los dp del dibujo. PURO.
import { CLEAR, place, pic, txt, scene, press } from "./scene.js";
import { ART, art } from "./torneoArt.js";
import { imgUrl, caminoOf, allSagas } from "../torneo.js";
import { progressOf } from "../vistas.js";
import { matchQuery } from "../football.js";
import { button, framed, playMark } from "./camino.js";

// Colores planos del dibujo que no son roles ni piezas del arte.
const png = (b64) => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg" + b64;
const flat = (b64) => png("AAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42m" + b64 + "AAAABJRU5ErkJggg==");
const LILAC = flat("N4ffXXfwAJIwO6Xc4L2g");
const BLACK = flat("NgYGD4DwABBAEAgLvRWw");
const GOLD = flat("P4f1LvPwAHtwL23dV+dA");
const LINE = flat("Pwtqn9DwAD3gIEF4v9DQ");
const DIM = flat("NgYGBoAAAAhQCBRcqBlw");
// El botón de pantalla completa del dibujo (no hay icono de Kino para eso).
const FULL_SCREEN = png("AAAGAAAABgCAYAAADimHc4AAAA40lEQVR42u3bywmAMBBAwS0tpaWzlBbZDkLAXZER3tEEnYO/GBGx1ZqTAACAAAAQAAACAEAAAAgAAAEAIAAABACAAAAQAAACAEAAAAgAgPvGGHvOeVXuWz3u7wDygG+33Ld6XAAAAAAA8C7AWqvsIpxzAWg8Ad3zAwAAAAAAAAAAAAAAAMAnXkdXvg7unt8HGV/EBACAAACQ21CrIjyIAQAAAAAAAAAAAAAAAICliRbnWpwLAAAAAH7S85OeAAAQAAACAEAAAAgAAAEAIAAABACAAAAQAAACAEAAAAgAAAEAoMMeYZK13PSvWA8AAAAASUVORK5CYII=");
// Las nueve fichas de «más secciones» (412x178 a 2x): una sola imagen, del color del dibujo.
const MORE_GRID = png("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");
// Los dos círculos blancos de los escudos de una fila de partido (74x34 a 2x).
const CRESTS = png("AAAJQAAABECAYAAABnAhz7AAACu0lEQVR42u2djY3DIAxGO0JH6AgZoaMwSjbJKIyQURjBdzoRpa3S6w8mAft9EtJJVdPe01cwGMxJRE47tUFEwu/fo4jE3J5peX3M7xl2/J6tti741Xz4Of8zk4gkKVfKzwr52dYN1CW/Wr8kLQiv4AxGe6Ju+Wk+7PqiG66lmD+7dyOZ4KfxkMtBILbAXDo0kil+pTBGaU9jR2Yyx69knJ+lXc2Nx1dm+X0DI1QOGDUDz9CgmUzzs9BF9zQEmuf3CYxJ+tXUgJlc8PMAowVTueFntZtuafhzxe+dANKaws4BuCt+r6a2ySCQtNOSgkt+/wGZxa7mHQzlkp+Hcf+IeMotv2e5JS+6VMrNueW3BSQ6AhIrGMo1v60tFN50Vd6C4pqf519XjV7KPb/Haa5XDUrLBO75WUsPfKuJ9IoOv9sN8ckxkFS4cR9+mZ/lFMGnCqRYyvnRXesMe/DL/BYgCR5/DL41FPwyP++zE43ZHvxu+DH+l8dR8Lvh5yWR+a5GEsFl/Lyu7j5TZHW8jB9AMJS6odC9PjUUeoCHMBSGwlAYCkNhKAyFoTAUhjoYHtNelg1Ulw0AgqFUDUXqYBWpl0J+JDfvRXK4kB/bL+7F9pVCfmwQW8UGOwV+bGFdxRZgBX7EAWXxE/we+HEMaO2uOUalwI9uu3y4g9/GQU+OUnMUXYUfq74Uy1DlRzkayvmo8qNgFgXHVPlR0o+SiKr8KDpK0VZVfpRFpqy0Kj8Kt1P4XpUfV0twNYcqPy6/4fIgVX5cz8X1Zqr8uEAQU6ny44pThj9VflzCzCXWqvy4Jv6YZpafxS58bNhI5vlp5a5aSIjGSrm52s0Uv5Py1o14EIhrh0Yyya9WfDBVDjxT/ozBgJFM8asJ5pxnCVpwFgih8EBBL61Lfnv/8kIO+uKL7n15fczvGRwYyAS/H4EDyEA5THxCAAAAAElFTkSuQmCC");
// Ancho y alto explícitos: con los cuatro lados (FILL) una Image conserva su aspect en vez de llenar la caja.
const ALL = place(0, 0, 1, 1, 1, 1);
// Las nueve cartas oscuras del álbum (#1C0050, 380x470) en una sola imagen: una por carta no cabe en los 560 nodos.
const ALBUM_DARK = png("AAAXwAAAHWCAMAAABDvsJwAAAABlBMVEUAAAAcAFDbMLIvAAAAAXRSTlMAQObYZgAAAyJJREFUeNrt2LERAEAERUH6b1p2yRWAsa+CP5sR2VS8Di+ADx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+/H+BJEmSJEmrc9z77cCHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHD3/UAkmSJEmSVue499uBDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx/+gAUFGf1470JHcGIAAAAASUVORK5CYII=");
const list = (a) => (Array.isArray(a) ? a : []);
const lang = (ctx) => (ctx.en ? "en" : "es");
const at = (W, H) => (x, y, w, h) => place(x, y, w, h, W, H);
const black = (width) => ({ border: { width, color: "onPrimary" } });
/** Sin `height`: el texto toma el alto que necesite (la letra no se encoge en pantallas angostas). */
const flow = (x, y, w, W, H) => { const { height, ...p } = place(x, y, w, 0, W, H); return p; };
/** Un letrero en su línea del dibujo; su caja real puede ser más alta que la línea. */
const letter = (ctx, name, x, y, line, H) => {
  const { w, h } = ART[name];
  return art(name, lang(ctx), { positioned: place(x, y - (h - line) / 2, w, h, 412, H) });
};
// Kino no deja pintar un texto de negro: sale negro dentro de una caja con `background: "primary"`.
const ON_GOLD = "primary";
/** Texto negro sobre una pieza que ya es dorada: la caja no se ve. */
const ink = (key, box, node) => ({ type: "Stack", key, positioned: box, background: ON_GOLD, children: [{ ...node, positioned: ALL }] });
const event = (name, arg) => ({ event: name, arg: String(arg) });
const card = (c) => ({ ref: c.ref, kind: c.kind, id: c.id, title: c.title });
const open = (c) => ({ go: { title: card(c) } });
const stopsOf = (ids) => list(ids).map((tmdb) => ({ tmdb }));
const poster = (url, box, extra) => pic(url, "2:3", { positioned: box, ...extra });
const scroll = (key, children, row, extra) => ({
  type: "SingleChildScrollView", key, direction: "horizontal", ...extra,
  children: [{ type: "Row", gap: 8, padding: { start: 16, end: 16 }, ...row, children }],
});
/** Ficha de ancho libre: tapón, texto sobre fondo y tapón. Blanco y negro no son roles: van como imagen. */
const chip = (ctx, key, name, shape, onTap) => {
  const body = { type: "Column", key: key + "-body", h: 48, mainAxisAlignment: "center", padding: { start: 8, end: 8 }, children: [txt(name[0], name[1], { style: "label", bold: true, maxLines: 1 })] };
  const flat_ = { WHITE: art("WHITE", "es").url, BLACK }[shape];
  const middle = flat_
    ? { type: "Stack", key: key + "-flat", ...(shape === "WHITE" ? { background: ON_GOLD } : {}), children: [pic(flat_, "1:1", { positioned: ALL }), body] }
    : { ...body, background: shape === "GOLD" ? ON_GOLD : "surface" };
  return { type: "Row", key, onTap, children: [art("CAP_L_" + shape, lang(ctx), { h: 48 }), middle, art("CAP_R_" + shape, lang(ctx), { h: 48 })] };
};

const duration = (m) => [m >= 60 ? `${Math.floor(m / 60)}\u00a0h` : "", m % 60 ? `${m % 60}\u00a0min` : ""].filter(Boolean).join("\u00a0");

// ---------- modo historia ----------

/** La primera saga a medias; si no hay, la primera de 5 partes o más; si tampoco, la primera. */
function featured(sagas) {
  return sagas.find((s) => { const p = progressOf(stopsOf(s.ids)); return p.seen > 0 && !p.done; })
    || sagas.find((s) => s.ids.length >= 5) || sagas[0];
}

/** La cadena de afiches: hasta tres antes de la parada actual, que va grande. */
function chain(parts, H) {
  const p = at(412, H);
  const current = parts.findIndex((s) => !progressOf([s]).done);
  const c = current < 0 ? parts.length - 1 : current;
  const out = [], seen = [];
  let x = 16, curX = 16;
  for (let i = Math.max(0, c - 3); i < parts.length && x < 412; i++) {
    const cur = i === c, w = cur ? 104 : 64, h = cur ? 156 : 96, y = cur ? 273 : 303, done = progressOf([parts[i]]).done;
    if (cur) { curX = x; out.push(pic(GOLD, "2:3", { positioned: p(x - 4, y - 4, w + 8, h + 8) })); }
    out.push(poster(parts[i].poster, p(x, y, w, h), { key: "story-part-" + i }));
    if (done && !cur) seen.push(pic(DIM, "2:3", { positioned: p(x, y, w, h) }));
    const tag = done ? "STEP_OK" : `STEP_${cur ? "" : "N_"}${i + 1}`;
    if (ART[tag]) seen.push(art(tag, "es", { positioned: p(x + w / 2 - 15, y + h - 13, 30, 22) }));
    x += w + 10;
  }
  const gold = Math.max(0, curX - 24);
  return [
    pic(GOLD, "1:1", { positioned: p(0, 348, gold, 6) }),
    pic(LINE, "1:1", { positioned: p(gold, 348, 412 - gold, 6) }),
    ...out, ...seen,
  ];
}

/** La tarjeta ya viene dibujada de famili (foto, número y nombre); sin ella, la foto y el nombre. */
function sagaCard(ctx, s) {
  const card = s.card?.[lang(ctx)];
  const photo = pic(imgUrl(card || s.img), "128:150", { alt: s.title, altEn: s.titleEn });
  return {
    type: "Stack", key: "saga-" + s.id, w: 120, border: { width: 3, color: "surfaceVariant" }, onTap: event("tPath", s.id),
    children: card ? [photo] : [photo, txt(s.title, s.titleEn, { style: "label", bold: true, maxLines: 2, positioned: { left: 10, right: 4, bottom: 9 } })],
  };
}

export function storySection(ctx, data) {
  const sagas = list(data?.sagas);
  if (!sagas.length) return [];
  const saga = featured([...sagas, ...allSagas().filter((s) => !sagas.some((x) => x.id === s.id))]);
  const camino = caminoOf(saga.id);
  const parts = camino ? camino.stops : [];
  const H = parts.length ? 520 : 350, p = at(412, H);
  const { seen } = progressOf(stopsOf(saga.ids));
  const total = saga.ids.length;
  const left = parts.length ? progressOf(parts).left : 0;
  const time = left ? duration(left) : "";
  const line = seen === total ? [`La terminaste: ${seen} de ${total}.`, `You finished it: ${seen} of ${total}.`]
    : seen ? [`Llevas ${seen} de ${total}.${time ? ` Te faltan ${time}.` : ""}`, `You're at ${seen} of ${total}.${time ? ` ${time} to go.` : ""}`]
      : [`${total} películas${time ? `, ${time}` : ""}`, `${total} movies${time ? `, ${time}` : ""}`];
  const button = parts.length ? 452 : 282;
  const others = sagas.filter((s) => s !== saga).slice(0, 9);
  return [
    framed(scene("story", 412, H, [
      pic(imgUrl(saga.head || saga.img), "412:290", { focus: "top", positioned: p(0, 0, 412, 290) }),
      art("SHADE_STORY", "es", { positioned: p(0, 0, 412, 291) }),
      letter(ctx, "L_STORY", 16, 18, 36, H),
      txt(saga.title, saga.titleEn, { style: "h2", bold: true, maxLines: 1, positioned: flow(16, 196, 380, 412, H) }),
      txt(line[0], line[1], { style: "label", maxLines: 2, positioned: flow(16, 232, 380, 412, H) }),
      ...(parts.length ? [...chain(parts, H)] : []),
      press("story-go", p(16, button, 380, 50), event("tPath", saga.id), [
        art("BTN_GOLD_380", lang(ctx), { positioned: ALL }),
        ink("story-go-label", at(380, 50)(20, 14, 340, 22), { type: "Row", key: "story-go-row", gap: 8, mainAxisAlignment: "center", crossAxisAlignment: "center",
          children: [playMark(lang(ctx), "story-go"), txt("Ver el camino", "See the path", { style: "h4", bold: true, maxLines: 1 })] }),
      ]),
    ])),
    // Dos filas que se deslizan juntas, llenadas por columnas como en el dibujo.
    ...(others.length ? [{
      type: "SingleChildScrollView", key: "sagas", direction: "horizontal",
      children: [{ type: "Column", gap: 8, padding: { top: 8, bottom: 24, start: 16, end: 16 }, children: [0, 1].map((r) => (
        { type: "Row", key: "sagas-" + r, gap: 8, children: others.filter((_, i) => i % 2 === r).map((s) => sagaCard(ctx, s)) }
      )) }],
    }] : []),
  ];
}

// ---------- ponte al día ----------

const COUNT = [["Una", "One"], ["Dos", "Two"], ["Tres", "Three"], ["Cuatro", "Four"], ["Cinco", "Five"], ["Seis", "Six"], ["Siete", "Seven"], ["Ocho", "Eight"], ["Nueve", "Nine"], ["Diez", "Ten"]];
const hasCatch = (data) => !!(data?.ponte?.estreno && list(data.ponte.ids).length);

/** La franja de 326: foto de la saga, texto y afiches. [H] es el alto de la escena que la lleva. */
function catchParts(ctx, data, H) {
  const { saga: id, estreno, ids, min } = data.ponte;
  const saga = list(data.sagas).find((s) => String(s.id) === String(id));
  const stops = list(caminoOf(id)?.stops);
  const before = ids.map((n) => stops.find((s) => s.tmdb === n)).filter(Boolean).slice(-3);
  const p = at(412, H), local = at(412, 326);
  const n = ids.length, word = COUNT[n - 1] || [String(n), String(n)];
  const time = min ? duration(min) : "";
  const es = `${word[0]} película${n === 1 ? "" : "s"} antes de ${estreno.title}.${time ? ` Son ${time}.` : ""}`;
  const en = `${word[1]} movie${n === 1 ? "" : "s"} before ${estreno.title}.${time ? ` ${time} in all.` : ""}`;
  // Tres previas solo caben más angostas: el estreno no se sale.
  const w = before.length > 2 ? 60 : 96, h = w * 1.5;
  const NEW = 263; // el estreno va siempre a la derecha: mientras cargan las previas no puede caer sobre el texto
  const row = before.flatMap((s, i) => {
    const box = [19 + i * (w + 10), 282 - h, w, h];
    const inner = at(w + 6, h + 6)(3, 3, w, h);
    return [press("catch-" + i, local(box[0] - 3, box[1] - 3, w + 6, h + 6), open(s), [poster(s.poster, inner, { alt: s.title, altEn: s.title })], black(3))];
  });
  if (before.length) row.push(txt("❯", "❯", { style: "h1", bold: true, maxLines: 1, textAlign: "center", positioned: flow(NEW - 32, 190, 22, 412, 326) }));
  const back = saga?.head || saga?.img || estreno.backdrop || estreno.poster;
  const [w_, h_] = [ART.L_CATCH.w, ART.L_CATCH.h];
  // Foto clara: todo va sobre dorado tapado por ella y el texto sale en negro. Si no, en blanco sobre la foto apagada.
  const light = data.ponte.light === true;
  return [{
    type: "Stack", key: "catch-photo", positioned: p(0, 0, 412, 326), ...(light ? { background: ON_GOLD } : {}),
    children: [
      pic(imgUrl(back), "412:326", { positioned: ALL, ...(light ? {} : { opacity: 0.5 }) }),
      art("EDGE_CATCH_TOP", "es", { positioned: local(0, 0, 412, 26) }),
      art(light ? "L_CATCH" : "L_CATCH_W", lang(ctx), { positioned: local(16, 34 - (h_ - 34) / 2, w_, h_) }),
      txt(es, en, { style: "label", bold: true, maxLines: 3, positioned: flow(16, 70, 222, 412, 326) }),
      ...row,
      press("catch-new", local(NEW - 4, 74, 144, 212), open(estreno), [poster(estreno.poster, at(144, 212)(4, 4, 136, 204), { alt: estreno.title, altEn: estreno.title })], black(4)),
      art("TAG_BLACK", lang(ctx), { positioned: local(NEW - 4, 260, 84, 26) }),
      txt("Estreno", "New", { style: "label", bold: true, color: "primary", maxLines: 1, positioned: flow(NEW + 6, 264, 70, 412, 326) }),
    ],
  }];
}

/** Ponte al día; con anime, las dos van en una sola escena porque sus diagonales se montan 26 dp. */
export function catchSection(ctx, data, state = {}) {
  if (!hasCatch(data)) return [];
  const anime = hasAnime(data) ? animeHeight(data, state) : 0;
  const H = anime ? 300 + anime : 326;
  return [framed(scene("catch", 412, H, [
    ...catchParts(ctx, data, H),
    ...(anime ? animeParts(ctx, data, state, 300, H) : [art("EDGE_CATCH_END", "es", { positioned: place(0, 300, 412, 26, 412, H) })]),
  ]))];
}

// ---------- anime ----------

const DAYS = [["domingo", "Sunday"], ["lunes", "Monday"], ["martes", "Tuesday"], ["miércoles", "Wednesday"], ["jueves", "Thursday"], ["viernes", "Friday"], ["sábado", "Saturday"]];
const MONTHS = [["enero", "January"], ["febrero", "February"], ["marzo", "March"], ["abril", "April"], ["mayo", "May"], ["junio", "June"], ["julio", "July"], ["agosto", "August"], ["septiembre", "September"], ["octubre", "October"], ["noviembre", "November"], ["diciembre", "December"]];
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "El E13 llega el domingo", a la hora del teléfono; null sin próximo capítulo. */
function arrives(c) {
  const ep = /E(\d+)/.exec(c.ep || "");
  const next = new Date(c.next || "");
  if (!ep || Number.isNaN(next.getTime())) return null;
  const days = Math.round((midnight(next) - midnight(new Date(Date.now()))) / 86400000);
  if (days < 0) return null;
  const n = Number(ep[1]) + 1;
  const [es, en] = days === 0 ? ["hoy", "today"]
    : days <= 6 ? DAYS[next.getDay()].map((d, i) => (i ? d : "el " + d))
      : [`el ${next.getDate()} de ${MONTHS[next.getMonth()][0]}`, `${MONTHS[next.getMonth()][1]} ${next.getDate()}`];
  return [`El E${n} llega ${es}`, `E${n} arrives ${en}`];
}

/** El capítulo en letras violetas; null donde no hay pieza (el espacio solo avanza). */
function epDigits(ep, x, y, p) {
  let next = x;
  return String(ep || "").split("").flatMap((ch) => {
    const piece = ART["VIO_" + ch];
    const left = next;
    // Las cajas sobran unos puntos: se montan para que las letras queden juntas como en el dibujo.
    next += piece ? piece.w - 4 : 8;
    return piece ? [art("VIO_" + ch, "es", { positioned: p(left, y, piece.w, 38) })] : [];
  });
}

function newEpisode(c, i) {
  const p = at(240, 160), sub = arrives(c);
  const top = c.title.length > 12 ? 22 : 32;
  return {
    type: "Stack", key: "anime-new-" + i, w: 240, h: 160, onTap: open(c),
    children: [
      { type: "Stack", key: "anime-new-poster-" + i, positioned: p(0, 0, 110, 160), ...black(3), children: [poster(c.poster, at(110, 160)(3, 3, 104, 154))] },
      ...epDigits(c.ep, 119, top, p),
      { type: "Column", key: "anime-new-text-" + i, positioned: flow(119, top + 38, 120, 240, 160), gap: 4, children: [
        txt(c.title, c.title, { style: "h4", bold: true, maxLines: 2 }),
        ...(sub ? [txt(sub[0], sub[1], { style: "label", maxLines: 2 })] : []),
      ] },
    ],
  };
}

// Las cuatro viñetas de la página (constante V del dibujo), como cajas que no se montan.
const ZONES = [[0, 0, 380, 189], [0, 189, 197, 191], [197, 189, 183, 191], [0, 390, 380, 150]];

const hasAnime = (data) => list(data?.anime?.items).length > 0;
const chosen = (data, state) => list(data.anime.tipos).find((t) => t.id === state.tAnime);
const newOf = (data) => list(data.anime.nuevos).slice(0, 4);
/** Dónde acaba la página (o la fila de la ficha elegida) y el alto de la sección. */
const pageEnd = (data, state) => 176 + (chosen(data, state) ? 170 : 540);
const animeHeight = (data, state) => pageEnd(data, state) + (newOf(data).length ? 294 : 60);

/** La sección de anime desde [y0] dentro de una escena de alto [H]. */
function animeParts(ctx, data, state, y0, H) {
  const anime = data.anime;
  const tipo = chosen(data, state);
  const news = newOf(data);
  const end = y0 + pageEnd(data, state), p = at(412, H);
  const chips = [{ id: "", title: "Todo", titleEn: "All" }, ...list(anime.tipos)].map((t) => {
    const on = t.id === (tipo ? tipo.id : "");
    return chip(ctx, "anime-tipo-" + (t.id || "todo"), [t.title, t.titleEn || t.title], on ? "BLACK" : "WHITE", event("tAnime", t.id));
  });
  const page = tipo
    ? [scroll("anime-" + tipo.id, list(tipo.items).slice(0, 8).map((c) => (
      { type: "Stack", key: "anime-item-" + c.id, w: 96, onTap: open(c), children: [pic(c.poster, "2:3", { alt: c.title, altEn: c.title })] }
    )), {}, { positioned: p(0, y0 + 176, 412, 170) })]
    : [
      pic(imgUrl(anime.page[lang(ctx)]), "380:540", { key: "anime-page", positioned: p(16, y0 + 176, 380, 540) }),
      ...anime.items.slice(0, 4).map((c, i) => {
        const [x, y, w, h] = ZONES[i];
        return press("anime-zone-" + i, p(16 + x, y0 + 176 + y, w, h), open(c), [pic(CLEAR, "1:1", { positioned: ALL, alt: c.title, altEn: c.title })]);
      }),
    ];
  return [
    pic(LILAC, "1:1", { positioned: p(0, y0 + 188, 412, H - 26 - (y0 + 188)) }),
    // Lo de abajo va sobre dorado tapado por el lila: así sale en negro.
    ...(news.length ? [{ type: "Stack", key: "anime-week", positioned: p(0, end + 8, 412, 228), background: ON_GOLD, children: [
      pic(LILAC, "1:1", { positioned: ALL }),
      txt("Salió capítulo esta semana", "New episodes this week", { style: "h3", bold: true, maxLines: 1, positioned: flow(16, 8, 380, 412, 228) }),
      scroll("anime-news", news.map(newEpisode), {}, { positioned: at(412, 228)(0, 39, 412, 189) }),
    ] }] : []),
    art("BAND_ANIME_TOP", "es", { positioned: p(0, y0, 412, 190) }),
    art("L_ANIME", lang(ctx), { positioned: p(16, y0 + 34 - (ART.L_ANIME.h - 70) / 2, ART.L_ANIME.w, ART.L_ANIME.h) }),
    // La caja sobra de alto: las fichas no se encogen con la pantalla.
    scroll("anime-tipos", chips, {}, { positioned: p(0, y0 + 116, 412, 56) }),
    ...page,
    art("EDGE_ANIME_END", "es", { positioned: p(0, H - 26, 412, 26) }),
  ];
}

/** Anime sola; detrás de «Ponte al día» ya la dibuja [catchSection]. */
export function animeSection(ctx, data, state = {}) {
  if (!hasAnime(data) || hasCatch(data)) return [];
  const H = animeHeight(data, state);
  return [framed(scene("anime", 412, H, animeParts(ctx, data, state, 0, H)))];
}

// ---------- en vivo ----------

const two = (n) => String(n).padStart(2, "0");
/** La hora del teléfono sin Intl, o el marcador si ya empezó. */
function when(ctx, m) {
  if (m.elapsed != null) return `${m.gh ?? 0}-${m.ga ?? 0} (${m.elapsed}')`;
  const d = new Date(m.date);
  if (Number.isNaN(d.getTime())) return "";
  const pm = d.getHours() >= 12;
  return `${d.getHours() % 12 || 12}:${two(d.getMinutes())} ${ctx.en ? (pm ? "PM" : "AM") : pm ? "p. m." : "a. m."}`;
}

const goMatch = (m) => ({ event: "go", arg: "match:" + matchQuery(m) });
const logo = (team, x, y, size, p) => (/^https:\/\//.test(team.logo || "") ? [pic(team.logo, "1:1", { fit: "contain", positioned: p(x, y, size, size) })] : []);
/** Escudo sobre su círculo blanco. */
const crest = (team, x, p) => {
  const badge = logo(team, x + 8, 26, 52, p);
  return badge.length ? [pic(art("WHITE", "es").url, "1:1", { radius: "full", positioned: p(x, 18, 68, 68) }), ...badge] : [];
};

function bigMatch(ctx, m, H) {
  // La placa mide 380 desde x = 16; la caja es de 412 para que los nombres queden centrados bajo su escudo.
  const p = (x, y, w, h) => place(16 + x, y, w, h, 412, 132), mid = (y, w, x) => flow(16 + x, y, w, 412, 132);
  const name = (team, centre) => {
    const long = team.name.length > 13;
    return txt(team.name, team.name, { style: long ? "label" : "h4", bold: true, maxLines: 2, textAlign: "center", positioned: mid(long ? 90 : 96, 112, centre - 56) }); // 112: el segundo escudo queda a 58 del borde
  };
  return press("match-0", place(0, 0, 412, 132, 412, H), goMatch(m), [
    art("MATCH", "es", { positioned: p(0, 0, 380, 132) }),
    ...crest(m.home, 24, p),
    ...crest(m.away, 288, p),
    name(m.home, 58),
    name(m.away, 322),
    art("MATCH_TIME", "es", { positioned: p(116, 24, 148, 72) }),
    txt(when(ctx, m), when(ctx, m), { style: "h2", bold: true, color: "primary", maxLines: 1, textAlign: "center", positioned: mid(31, 148, 116) }),
    txt(m.league, m.league, { style: "p", maxLines: 1, textAlign: "center", positioned: mid(65, 148, 116) }),
  ]);
}

function smallMatch(ctx, m, i, H) {
  const p = at(380, 56), time = when(ctx, m);
  return press("match-" + i, place(16, 138 + (i - 1) * 62, 380, 56, 412, H), goMatch(m), [
    pic(CRESTS, "74:34", { positioned: p(14, 11, 74, 34) }),
    ...logo(m.home, 18, 15, 26, p),
    ...logo(m.away, 58, 15, 26, p),
    txt(`${m.home.name} y ${m.away.name}`, `${m.home.name} and ${m.away.name}`, { style: "label", bold: true, maxLines: 1, positioned: flow(98, 19, 180, 380, 56) }),
    txt(time, time, { style: "label", bold: true, color: "primary", maxLines: 1, textAlign: "end", positioned: flow(280, 19, 86, 380, 56) }),
  ], { background: "surface" });
}

function matchBlock(ctx, matches) {
  const H = 132 + (matches.length - 1) * 62;
  return framed(scene("matches", 412, H, matches.map((m, i) => (i ? smallMatch(ctx, m, i, H) : bigMatch(ctx, m, H))), { margin: { bottom: 24 } }));
}

function channels(ctx, canales, state, matches) {
  const chosen = Math.floor(Number(state.tChannel ?? -1));
  const on = canales[chosen] ? chosen : 0;
  const c = canales[on];
  const H = 272, p = at(412, H);
  // La placa va en su proporción (84x26 a 32 de alto = 103): más ancha se alarga con negro por la izquierda, y más
  // angosta se corre a la izquierda (sobre el negro).
  const tag = Math.min(280, Math.max(87, 32 + c.title.length * 8.5));
  // "~f": pasar a pantalla completa no es un corte (parseLiveRef, src/liveFailover.js).
  const full = { go: { play: { ref: c.ref + "~f", kind: "live", id: c.id, title: c.title } } };
  const start = ctx.video ? event("tChannel", on) : full;
  const screen = ctx.video && canales[chosen]
    ? [{ type: "video", key: "live-video", source: { ref: c.ref }, aspect: "16:9", positioned: p(16, 58, 380, 214) }]
    : [press("live-start", p(16, 58, 380, 214), start, [art("PITCH", "es", { alt: "Ver " + c.title, altEn: "Watch " + c.title, positioned: ALL })]),
      button(ctx, "live-go", p(118, 142, 176, 46), "BTN_GOLD_176", start, ["Ver ahora", "Watch now"], undefined, true)];
  return [
    framed(scene("live", 412, H, [
      letter(ctx, "L_LIVE", 16, 14, 32, H),
      ...screen,
      ...(tag > 103 ? [pic(BLACK, "1:1", { positioned: p(16, 240, tag - 102, 32) })] : []),
      art("TAG_BLACK", lang(ctx), { positioned: p(16 + tag - 103, 240, 103, 32) }),
      txt(c.title, c.title, { style: "label", bold: true, maxLines: 1, positioned: flow(28, 247, tag - 16, 412, H) }),
      press("live-full", p(348, 224, 48, 48), full, [
        pic(FULL_SCREEN, "1:1", { positioned: ALL, alt: "Ver en pantalla completa", altEn: "Watch full screen" }),
      ]),
    ])),
    scroll("channels", canales.map((x, i) => chip(ctx, "channel-" + i, [x.title, x.title], i === on ? "GOLD" : "DARK", event("tChannel", i))), {}, { padding: { top: 8, bottom: matches ? 0 : 24 } }),
  ];
}

export function liveSection(ctx, data, state = {}) {
  const canales = list(data?.canales).slice(0, 8);
  const matches = list(ctx.matches).slice(0, 3);
  if (!canales.length && !matches.length) return [];
  return [
    ...(canales.length ? channels(ctx, canales, state, matches.length) : []),
    ...(matches.length ? [
      { type: "Column", key: "matches-title", padding: { top: 24, start: 16, end: 16, bottom: 8 }, children: [txt("Partidos de hoy", "Today's matches", { style: "h3", bold: true, maxLines: 1 })] },
      matchBlock(ctx, matches),
    ] : []),
  ];
}

// ---------- capítulo nuevo ----------

export function epSection(ctx, data) {
  const caps = list(data?.caps).slice(0, 8);
  if (!caps.length) return [];
  const p = at(240, 182);
  return [
    { type: "Stack", key: "eps-title", w: 240, h: 32, margin: { start: 16, bottom: 12 }, children: [art("L_EP", lang(ctx), { positioned: place(0, 0, ART.L_EP.w, 32, 240, 32) })] },
    scroll("eps", caps.map((c, i) => {
      const sub = arrives(c);
      return {
        type: "Stack", key: "ep-" + i, w: 240, onTap: open(c),
        children: [
          pic(art("WHITE", "es").url, "240:182", { opacity: 0 }),
          pic(c.backdrop || c.poster, "16:9", { positioned: p(0, 0, 240, 135) }),
          art("TAG_GOLD", lang(ctx), { positioned: p(0, 109, 70, 26) }),
          ink("ep-tag-" + i, p(4, 113, 58, 18), txt(c.ep, c.ep, { style: "label", bold: true, maxLines: 1 })),
          txt(c.title, c.title, { style: "h4", bold: true, maxLines: 1, positioned: flow(0, 143, 240, 240, 182) }),
          ...(sub ? [txt(sub[0], sub[1], { style: "label", color: "muted", maxLines: 1, positioned: flow(0, 163, 240, 240, 182) })] : []),
        ],
      };
    }), {}, { padding: { bottom: 24 } }),
  ];
}

// ---------- el álbum ----------

export function albumSection(ctx, data) {
  const cartas = list(data?.cartas);
  if (!cartas.length || data.filas) return []; // el álbum es de caminos: sin archivo no hay
  const H = 700, p = at(412, H), c = at(120, 150);
  // Las que no salieron de primeras en el mazo: desde la octava, y se completa con las primeras.
  const nine = [...cartas.slice(7), ...cartas.slice(0, 7)].slice(0, 9);
  const total = cartas.length + list(data.peleadores).length;
  return [framed({ type: "Stack", key: "album", fill: true, alignSelf: "center", maxWidth: { medium: 480, expanded: 480 }, children: [
    art("BAND_ALBUM", "es"),
    letter(ctx, "L_ALBUM", 16, 34, 46, H),
    txt("Termina un camino y su carta queda dorada.", "Finish a path and its card turns gold.", { style: "h4", maxLines: 2, positioned: flow(16, 84, 380, 412, H) }),
    pic(ALBUM_DARK, "380:470", { positioned: p(16, 124, 380, 470) }),
    ...nine.map((g, i) => {
      const gold = progressOf(stopsOf(g.ids)).done;
      return press("album-" + g.id, p(16 + (i % 3) * 130, 124 + Math.floor(i / 3) * 160, 120, 150), event("tPath", g.id), [
        pic(imgUrl(g.img), "110:92", { positioned: c(5, 5, 110, 92) }),
        { type: "Column", key: `album-${g.id}-name`, positioned: c(8, 99, 108, 50), mainAxisAlignment: "center",
          children: [txt(g.title, g.titleEn, { style: "label", bold: true, maxLines: 2 })] },
      ], gold ? { background: ON_GOLD } : {});
    }),
    press("album-all", p(16, 615, 380, 50), { event: "tAlbum" }, [
      art("BTN_GOLD_380", lang(ctx), { positioned: ALL }),
      ink("album-all-label", at(380, 50)(20, 14, 340, 22), txt(`Ver las ${total} cartas`, `See all ${total} cards`, { style: "h4", bold: true, maxLines: 1, textAlign: "center" })),
    ]),
  ] })];
}

// ---------- más secciones ----------

export const MORE = [["Netflix"], ["HBO Max"], ["Disney+"], ["Apple TV+"], ["En 4K", "In 4K"], ["Terror", "Horror"], ["Comedia", "Comedy"], ["Para niños", "Kids"], ["Todas", "All"]];

export function moreSection(ctx, data) {
  if (!list(data?.estrenos).length && !list(data?.cartas).length) return [];
  const H = 178, p = at(412, H), w = 368 / 3;
  return [framed({ type: "Stack", key: "more", fill: true, alignSelf: "center", maxWidth: { medium: 480, expanded: 480 }, children: [
    pic(MORE_GRID, "412:178"),
    ...MORE.map(([es, en = es], i) => press("more-" + i, p(16 + (i % 3) * (w + 6), 22 + Math.floor(i / 3) * 54, w, 48), event("tMore", es), [
      txt(es, en, { style: "label", bold: true, maxLines: 1, textAlign: "center", positioned: flow(0, 15, w, w, 48) }),
    ])),
  ] })];
}

export function torneoMas(ctx, data, state = {}) {
  return [storySection, catchSection, animeSection, liveSection, epSection, albumSection, moreSection]
    .flatMap((section) => section(ctx, data, state));
}
