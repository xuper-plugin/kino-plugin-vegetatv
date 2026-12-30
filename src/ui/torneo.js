// La primera mitad del Inicio "El torneo" en el celular (dibujo Main): portada, colecciones, seguir viendo, duelo,
// peleadores y Top 10. Cada sección es (ctx, data, state) => nodos; los números son los dp del dibujo de 412. PURO.
import { CLEAR, FILL, place, pic, txt, same, scene, press, space } from "./scene.js";
import { ART, art } from "./torneoArt.js";
import { LOGO_DATA } from "../logo.js";
import { twin } from "../i18n.js";
import { imgUrl } from "../torneo.js";
import { isSeen } from "../vistas.js";
import { SOLID, framed, playMark } from "./camino.js";
import { abre, verCategoria } from "./torneoFilas.js";

const BLACK = "onPrimary"; // como fondo: el negro del tema

const list = (a) => (Array.isArray(a) ? a : []);
const clamp = (v, n) => Math.min(Math.max(0, Math.floor(Number(v)) || 0), n - 1);
const lang = (ctx) => (ctx.en ? "en" : "es");
const at = (W, H) => (x, y, w, h) => place(x, y, w, h, W, H);
/** Sin `height`: el texto toma el alto que necesite (la letra no se encoge en pantallas angostas). */
const flow = (x, y, w, W, H) => { const { height, ...p } = place(x, y, w, 0, W, H); return p; };
/** Un letrero en su línea del dibujo; su caja real puede ser más alta que la línea. */
const letter = (ctx, name, x, y, line, W, H) => {
  const { w, h } = ART[name];
  return art(name, lang(ctx), { positioned: place(x, y - (h - line) / 2, w, h, W, H) });
};
const card = (c) => ({ ref: c.ref, kind: c.kind, id: c.id, title: c.title });
const open = (c) => ({ go: { title: card(c) } });
const play = (c) => ({ go: { play: card(c) } });
const event = (name, arg) => (arg === undefined ? { event: name } : { event: name, arg: String(arg) });
const image = (url, extra) => pic(url, "2:3", extra);
const big = (url) => String(url || "").replace("/t/p/w342/", "/t/p/w780/");

// Kino no deja pintar un texto de negro: dentro de una caja con `background: "primary"` sale solo en negro. Sobre
// blanco, la imagen WHITE tapa el dorado de la caja (`white` es su proporción, la de la propia caja).
const inked = (ctx, key, box, children, white) => ({ type: "Stack", key, background: "primary", positioned: box,
  children: [...(white ? [art("WHITE", lang(ctx), { aspect: white, positioned: FILL })] : []), ...children] });

/** Un botón del dibujo: la placa inclinada y encima su contenido centrado. `ink`: texto negro sobre "gold" o "white". */
const button = (ctx, key, shape, box, onTap, label, { ink, play } = {}) => {
  const { w, h } = ART[shape];
  const row = { type: "Row", key: key + "-label", positioned: FILL, gap: 8, mainAxisAlignment: "center", crossAxisAlignment: "center",
    children: [...(play ? [playMark(lang(ctx), key)] : []), label] };
  // La caja del texto negro cabe entera dentro de la placa inclinada: no asoma por las puntas.
  return press(key, box, onTap, [art(shape, lang(ctx), { positioned: FILL }),
    ink ? inked(ctx, key + "-ink", place(12, h / 4, w - 24, h / 2, w, h), [row], ink === "white" ? `${w - 24}:${h / 2}` : null) : row]);
};
const label = (es, en, extra) => txt(es, en, { style: "h4", bold: true, maxLines: 1, ...extra });

// Un ListView de Kino descarta el `alignSelf` de sus hijos, y la escena se centra con él: va dentro de una columna.
const block = (key, H, children) => framed(scene(key, 412, H, children));

// ---------- portada ----------

const chipAt = at(204, 44);
/** La marca, buscar, menú y el aviso del servidor. A la derecha quedan 58 dp para la X de Kino. */
export function topBar(ctx, H) {
  const p = at(412, H), top = Math.min(100, Math.max(0, Number(ctx.insets?.top) || 0));
  const s = ctx.server;
  const flag = s && /^[a-z]{2}$/.test(s.flag || "") ? [pic(`https://flagcdn.com/w80/${s.flag}.png`, "12:7", { key: "srv-flag", w: 24 })] : [];
  return [
    pic(LOGO_DATA, "1:1", { key: "brand", positioned: p(14, 11 + top, 42, 42) }),
    letter(ctx, "L_BRAND", 63, 21 + top, 22, 412, H),
    { type: "IconButton", key: "search", icon: "search", ...twin("search", "labelText"), onPressed: "openSearch", positioned: p(260, 10 + top, 44, 44) },
    press("menu", p(308, 8 + top, 48, 48), event("tMenu"),
      [art("ICON_MENU", lang(ctx), { alt: "Menú", altEn: "Menu", positioned: place(12, 12, 24, 24, 48, 48) })]),
    ...(s ? [press("server", p(0, 60 + top, 204, 44), event("tServers"), [
      art("CHIP_SERVER", lang(ctx), { positioned: FILL }),
      { type: "Row", key: "srv-row", positioned: chipAt(14, 0, 184, 44), gap: 8, crossAxisAlignment: "center", children: [
        ...flag,
        txt(`Servidor ${s.n}`, `Server ${s.n}`, { style: "label", bold: true, maxLines: 1 }),
        txt("Cambiar", "Change", { style: "label", bold: true, color: "primary", maxLines: 1 }),
      ] },
    ])] : []),
  ];
}

const duration = (m) => `${Math.floor(m / 60)}\u00a0h${m % 60 ? "\u00a0" + (m % 60) : ""}`;
function bars(e) {
  const out = [];
  if (e.nota > 0) out.push(["nota", "Nota", "Score", e.nota * 10, e.nota.toFixed(1), e.nota.toFixed(1)]);
  if (e.fama > 0) out.push(["fama", "Fama", "Rank", 104 - 4 * e.fama, `n.º ${e.fama}`, `#${e.fama}`]);
  if (e.min > 0) out.push(["dura", "Dura", "Length", e.min / 1.8, duration(e.min), duration(e.min)]);
  return out;
}

export function heroSection(ctx, data, state = {}) {
  const items = list(data?.estrenos).slice(0, 10);
  if (!items.length) return [block("hero", 208, topBar(ctx, 208))]; // sin portada, el servidor, buscar y el menú siguen
  const H = 832, p = at(412, H), picked = clamp(state.tPick, items.length), e = items[picked];
  const rows = bars(e);
  const barsTop = 516 - (rows.length * 25 - 7);

  const cells = items.map((x, i) => {
    const cx = 10 + (i % 5) * 75.5, cy = 630 + Math.floor(i / 5) * 100;
    const dim = i === picked ? {} : { opacity: 0.82 };
    // Sin recorte inclinado, el afiche va angosto para no montarse sobre sus vecinos.
    const named = { alt: x.title, altEn: x.title, ...dim };
    const photo = x.thumb ? pic(imgUrl(x.thumb), "90:96", { positioned: FILL, ...named })
      : image(x.poster, { positioned: place(10, 0, 70, 96, 90, 96), ...named });
    return press("pick-" + x.id, p(cx, cy, 90, 96), event("tPick", i),
      [photo, ...(i !== picked ? [] : x.thumb ? [art("FRAME_THUMB", lang(ctx), { positioned: FILL })]
      // El marco inclinado cruzaría un afiche recto: su borde va recto, del mismo grosor (4).
      : [{ type: "Stack", key: "pick-frame", positioned: photo.positioned, border: { width: 4, color: "primary" }, children: [pic(CLEAR, undefined, { h: 16, positioned: FILL })] }])]);
  });

  return [block("hero", H, [
    image(e.art ? imgUrl(e.art) : big(e.poster), { key: "hero-art", focus: "top", alt: e.title, altEn: e.title, aspect: "412:600", positioned: p(0, 0, 412, 600) }),
    art("SHADE_HERO", lang(ctx), { positioned: p(0, 0, 412, 601) }),
    ...topBar(ctx, H),
    { type: "Column", key: "hero-title", positioned: p(16, 300, 380, barsTop - 312), mainAxisAlignment: "end",
      children: [same(e.title, { style: e.title.length > 30 ? "h2" : "h1", bold: true, maxLines: 2 })] },
    ...rows.flatMap(([k, es, en, value, shownEs, shownEn], i) => {
      const y = barsTop + i * 25;
      return [
        txt(es, en, { key: `bar-${k}`, style: "label", maxLines: 1, positioned: flow(16, y, 52, 412, H) }),
        art(`BAR_${Math.round(Math.min(100, Math.max(0, value)) / 5)}`, lang(ctx), { key: `bar-${k}-fill`, positioned: p(68, y + 4, 250, 10) }),
        txt(shownEs, shownEn, { key: `bar-${k}-value`, style: "label", bold: true, maxLines: 1, textAlign: "end", positioned: flow(322, y, 74, 412, H) }),
      ];
    }),
    button(ctx, "hero-play", "BTN_GOLD_232", p(16, 532, 232, 50), play(e), label("Ver ahora", "Watch now"), { ink: "gold", play: true }),
    { type: "Row", key: "hero-info", positioned: p(252, 532, 148, 50), mainAxisAlignment: "center", crossAxisAlignment: "center", onTap: open(e),
      children: [txt("Más información", "More info", { style: "label", bold: true, maxLines: 1 })] },
    letter(ctx, "L_PICK", 16, 594, 30, 412, H),
    ...cells,
  ])];
}

// ---------- colecciones ----------

function deckCard(ctx, c, i, slot, total, next, prev) {
  const front = slot === "front";
  // x, y, ancho y alto de la caja con su borde negro; las de los lados salen de la pantalla, así que van recortadas.
  const [x, y, w, h] = front ? [83, 143, 246, 382] : slot === "left" ? [0, 185, 159, 298] : [253, 185, 159, 298];
  const rel = (ax, ay, aw, ah) => place(ax - x, ay - y, aw, ah, w, h);
  const [fill, photo] = front ? [[88, 148, 236, 372], [96, 156, 220, 249]]
    : slot === "left" ? [[0, 190, 154, 288], [0, 198, 146, 190]] : [[258, 190, 154, 288], [266, 198, 146, 190]];
  const ids = list(c.ids).slice(0, 20);
  const seen = front ? ids.filter((n) => isSeen(n)).length : 0;
  const long = c.title.length > 17;
  const title = txt(c.title, c.titleEn || c.title, { style: front ? "h2" : "label", bold: true, maxLines: 2 });
  const [tx, ty, tw, th] = front ? [102, 406, 220, long ? 92 : 66] : [slot === "left" ? 4 : 338, 393, slot === "left" ? 76 : 72, 82];
  const gap = 3, tick = (208 - gap * (ids.length - 1)) / ids.length;
  // Un color plano como imagen: un nodo en vez de caja y relleno (la página va justa de nodos).
  const solid = (key, url, box, extra) => pic(url, "1:1", { key, positioned: box, ...extra });
  return press("card-" + c.id, place(x, y, w, h, 412, 650), front ? abre(c) : event("tCard", i), [
    solid(`card-${c.id}-edge`, SOLID.black, FILL),
    front ? solid(`card-${c.id}-fill`, SOLID.gold, rel(...fill)) : art("WHITE", lang(ctx), { key: `card-${c.id}-fill`, positioned: rel(...fill) }),
    ...(c.img ? [pic(imgUrl(c.img), "220:250", { key: `card-${c.id}-photo`, focus: "top", positioned: rel(...photo) })] : []),
    inked(ctx, `card-${c.id}-ink`, rel(tx, ty, tw, th), [{ type: "Column", key: `card-${c.id}-text`, gap: 4, mainAxisAlignment: "center", positioned: FILL,
      children: [title, ...(!front ? [] : [c.ref ? verCategoria({ style: "label", maxLines: 1 }) : txt(seen ? `Llevas ${seen} de ${ids.length}` : `${ids.length} películas`,
        seen ? `You've seen ${seen} of ${ids.length}` : `${ids.length} movies`, { style: "label", maxLines: 1 })])] }], front ? null : `${tw}:${th}`),
    ...(front ? ids.map((n, k) => solid(`card-${c.id}-tick-${n}`, SOLID.black, rel(102 + k * (tick + gap), long ? 499 : 483, tick, 8),
      k < seen ? {} : { opacity: 0.22 })) : []),
  ], { animate: { duration: 250 }, ...(total > 1 ? { onSwipeLeft: event("tCard", next), onSwipeRight: event("tCard", prev) } : {}) });
}

export function colsSection(ctx, data, state = {}) {
  const cards = list(data?.cartas);
  const n = cards.length;
  if (n < 3) return [];
  const H = 650, p = at(412, H), k = clamp(state.tCard, n), next = (k + 1) % n, prev = (k - 1 + n) % n;
  const total = n + list(data?.peleadores).length;
  const deck = [[prev, "left"], [next, "right"], [k, "front"]].map(([i, slot]) => deckCard(ctx, cards[i], i, slot, n, next, prev));
  return [block("cols", H, [
    art("BAND_COLS", lang(ctx), { positioned: FILL }),
    letter(ctx, "L_COLS", 16, 46, 52, 412, H),
    txt(...(data.filas ? ["Abre una carta y mira toda su categoría.", "Open a card to see its whole category."] : ["Abre una carta y sigue su camino de principio a fin.", "Open a card and follow its path from start to finish."]),
      { key: "cols-line", style: "p", maxLines: 1, positioned: flow(16, 102, 390, 412, H) }),
    ...deck,
    button(ctx, "cols-open", "BTN_BLACK_246", p(16, 542, 246, 52), abre(cards[k]),
      cards[k].ref ? verCategoria({ style: "h4", bold: true, maxLines: 1, color: "primary" }) : label("Abrir el camino", "Open the path", { color: "primary" })),
    ...(data.filas ? [] : [button(ctx, "cols-all", "BTN_WHITE_124", p(272, 542, 124, 52), event("tAlbum"),
      label(`Ver las ${total}`, `See all ${total}`), { ink: "white" })]),
  ])];
}

// ---------- seguir viendo ----------

export function keepSection(ctx) {
  const recent = list(ctx?.recent).slice(0, 5);
  if (!recent.length) return [];
  return [
    { type: "Row", key: "keep-head", padding: { top: 16, bottom: 8, start: 16, end: 16 },
      // El letrero es más ancho que 5:1 y Kino no le deja `aspect`: va en una caja con medidas.
      children: [{ type: "Stack", key: "keep-title", w: 200, h: 32, children: [letter(ctx, "L_KEEP", 0, 1, 30, 200, 32)] }] },
    { type: "SingleChildScrollView", key: "keep", direction: "horizontal", gap: 12, padding: { top: 0, bottom: 16, start: 16, end: 16 },
      children: recent.map((c) => ({ type: "Stack", key: "keep-" + c.id, w: 240, onTap: open(c), children: [
        pic(c.backdrop || c.poster || CLEAR, "16:9", { alt: c.title, altEn: c.title }),
        // Recortado a 16:9 queda su franja del medio: de transparente a casi negro, como el dibujo.
        art("SHADE_HERO", lang(ctx), { aspect: "16:9", positioned: FILL }),
        { type: "Column", key: `keep-${c.id}-text`, positioned: { left: 12, right: 12, bottom: 11 }, children: [
          same(c.title, { style: "h4", bold: true, maxLines: 1 }),
          ...(c.ep ? [txt(c.ep, c.epEn || c.ep, { style: "p", maxLines: 1 })] : []),
        ] },
      ] })) },
  ];
}

// ---------- duelo ----------

const kindLine = (c) => {
  const nota = c.nota > 0 ? Number(c.nota).toFixed(1) : "";
  const [es, en] = c.kind === "series" ? ["Serie", "Series"] : ["Película", "Movie"];
  return [nota ? `${es}, nota ${nota}` : es, nota ? `${en}, rated ${nota}` : en];
};

export function duelSection(ctx, data, state = {}) {
  const items = list(data?.duelo).slice(0, 4);
  if (items.length < 2) return [];
  const H = 520, p = at(412, H), s = state.tDuel || {};
  const win = Number.isInteger(s.win) && s.win >= 0 ? clamp(s.win, items.length) : -1;
  const marks = items.length - 1;
  const round = clamp((s.next ?? 2) - 2, marks) + 1;
  const head = [
    art("BAND_DUEL", lang(ctx), { positioned: FILL }),
    letter(ctx, "L_DUEL", 16, 44, 34, 412, H),
    art(`DUEL_TICKS_${round}`, lang(ctx), { key: "rounds", positioned: p(304, 52, 98, 16) }),
  ];

  if (win >= 0) {
    const c = items[win], long = c.title.length > 30, by = long ? 457 : 427;
    return [block("duel", H, [...head,
      press("champ-" + c.id, p(103, 82, 206, 299), open(c), [
        { type: "Stack", key: "champ-edge", background: BLACK, positioned: FILL, children: [pic(CLEAR, "2:3")] },
        { type: "Stack", key: "champ-ring", background: "primary", positioned: place(4, 4, 198, 291, 206, 299), children: [pic(CLEAR, "2:3")] },
        image(c.poster, { alt: c.title, altEn: c.title, positioned: place(10, 10, 186, 279, 206, 299) }),
      ]),
      { type: "Stack", key: "champ-plate", background: BLACK, positioned: p(16, 383, 380, long ? 66 : 34), children: [pic(CLEAR, "5:1")] },
      txt(`Ganó ${c.title}`, `${c.title} wins`, { key: "champ-name", style: "h2", bold: true, maxLines: 2, textAlign: "center", positioned: flow(20, 384, 372, 412, H) }),
      button(ctx, "champ-play", "BTN_GOLD_176", p(52, by, 176, 46), play(c), label("Ver ahora", "Watch now"), { ink: "gold" }),
      button(ctx, "champ-again", "BTN_DARK_122", p(238, by, 122, 46), event("tDuelAgain"), label("Otra pelea", "Another fight", { style: "label" })),
    ])];
  }

  const side = (c, key, x, y, align) => {
    const [es, en] = kindLine(c), W = 184, h = 346, rel = (ax, ay, aw, ah) => place(ax, ay, aw, ah, W, h);
    return press("duel-" + c.id, p(x - 4, y - 4, W, h), event("tDuel", key), [
      { type: "Stack", key: `duel-${c.id}-edge`, background: BLACK, positioned: rel(0, 0, 184, 272), children: [pic(CLEAR, "2:3")] },
      image(c.poster, { alt: c.title, altEn: c.title, positioned: rel(4, 4, 176, 264) }),
      { type: "Column", key: `duel-${c.id}-text`, positioned: flow(4, 280, 176, W, h), children: [
        // fill: un texto que no ocupa el ancho no tiene dónde alinearse
        same(c.title, { style: "h4", bold: true, maxLines: 2, textAlign: align, fill: true }),
        txt(es, en, { style: "label", maxLines: 1, textAlign: align, fill: true }),
      ] },
    ]);
  };
  const a = clamp(s.a ?? 0, items.length), b = clamp(s.b ?? 1, items.length);
  const vs = ART.VS;
  return [block("duel", H, [...head,
    side(items[a], "a", 14, 98, "start"),
    side(items[b], "b", 222, 126, "end"),
    art("VS", lang(ctx), { positioned: p(206 - vs.w / 2, 236 - vs.h / 2, vs.w, vs.h) }),
  ])];
}

// ---------- peleadores ----------

export function fightSection(ctx, data, state = {}) {
  const people = list(data?.peleadores).slice(0, 10);
  if (people.length < 5) return [];
  const H = 630, p = at(412, H), k = clamp(state.tFight, people.length), who = people[k];
  const films = who.total || list(who.ids).length;
  // La imagen `stage` ya trae la banda, el retrato y el nombre; sin ella, banda y nombre propios.
  const stage = who.stage ? [pic(imgUrl(who.stage), "412:330", { key: "stage", alt: who.name, altEn: who.name, positioned: p(0, 72, 412, 330) })] : [
    { type: "Stack", key: "stage", background: "primary", positioned: p(0, 72, 412, 330), children: [pic(CLEAR, "412:330")] },
    inked(ctx, "stage-name", p(16, 138, 190, 44), [same(who.name, { style: "h1", bold: true, maxLines: 1, positioned: FILL })]),
  ];
  return [block("fight", H, [
    letter(ctx, "L_FIGHT", 16, 24, 36, 412, H),
    ...stage,
    inked(ctx, "stage-films", p(16, 197, 130, 66), [
      txt(`${films} películas en este servidor`, `${films} movies on this server`, { style: "label", bold: true, maxLines: 3, positioned: FILL }),
    ]),
    button(ctx, "fight-open", "BTN_BLACK_166", p(16, 334, 166, 48), event("tPath", who.id), label("Abrir su camino", "Open their path")),
    ...people.map((x, i) => {
      const face = i === k ? x.faceG : x.faceV;
      return press("face-" + x.id, p(10 + (i % 5) * 75.5, 412 + Math.floor(i / 5) * 102, 90, 98), event("tFight", i), [
        ...(face ? [pic(imgUrl(face), "90:98", { alt: x.name, altEn: x.name, positioned: FILL })] : [
          { type: "Stack", key: `face-${x.id}-back`, background: "surface", positioned: place(10, 0, 70, 98, 90, 98), children: [pic(CLEAR, "5:7")] },
          same(x.name, { key: `face-${x.id}-name`, style: "caption", maxLines: 2, textAlign: "center", positioned: flow(14, 32, 62, 90, 98) }),
        ]),
        ...(i === k ? [art("FRAME_FACE", lang(ctx), { positioned: FILL })] : []),
      ]);
    }),
  ])];
}

// ---------- top 10 ----------

export function topSection(ctx, data) {
  const top = list(data?.top10);
  if (top.length !== 10) return [];
  const H = 366, p = at(412, H);
  // [puesto, x, ancho, alto del escalón]: el podio va 2, 1, 3 y apoyado en la misma línea.
  const podium = [[2, 16, 116, 62], [1, 138, 136, 92], [3, 280, 116, 40]].map(([n, x, w, step]) => {
    const c = top[n - 1], ph = w * 1.5, h = ph + step;
    return press("top-" + c.id, p(x, H - h, w, h), open(c), [
      image(c.poster, { alt: `${n}, ${c.title}`, altEn: `${n}, ${c.title}`, positioned: place(0, 0, w, ph, w, h) }),
      art(`POD_${n}`, lang(ctx), { positioned: place(0, ph, w, step, w, h) }),
    ]);
  });
  return [
    block("top", H, [letter(ctx, "L_TOP", 16, 22, 32, 412, H), ...podium]),
    { type: "SingleChildScrollView", key: "top-rest", direction: "horizontal", gap: 8, padding: { top: 16, bottom: 16, start: 16, end: 16 },
      children: top.slice(3).map((c, i) => {
        const n = i + 4, { w, h } = ART[`N_${n}`];
        return { type: "Stack", key: "top-" + c.id, w: 96, onTap: open(c), children: [
          pic(CLEAR, "92:164"),
          image(c.poster, { alt: `${n}, ${c.title}`, altEn: `${n}, ${c.title}`, positioned: place(0, 0, 92, 138, 92, 164) }),
          art(`N_${n}`, lang(ctx), { positioned: place(2, 164 - h, w, h, 92, 164) }),
        ] };
      }) },
  ];
}

// ---------- la página ----------

export function torneoPhone(ctx, data, state = {}, more = []) {
  return { type: "ListView", key: "torneo", gap: 0, items: [
    ...heroSection(ctx, data, state), ...[colsSection, keepSection, duelSection, fightSection, topSection].flatMap((f) => f(ctx, data, state)), ...more,
    // Lo último no queda bajo la barra del teléfono ni bajo el botón flotante.
    space("end", (Number(ctx.insets?.bottom) || 0) + 88),
  ] };
}
