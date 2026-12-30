// "El torneo" en la TV: un fondo fijo y, encima, una página que baja: la portada de los estrenos (con la barra adentro),
// Colecciones y peleadores, y las filas. Vista pura, en los 960 x 540 dp del dibujo. Lo que manda es el foco: cada parada es
// una caja con clave propia, hija de un Row de verdad, y lo que abre algo deja primero el foco en ella.
import { CLEAR, FILL, place, pct, pic, txt, same, countNodes, lighter, channelColor } from "./scene.js";
import { ART, art } from "./torneoArt.js";
import { LOGO_DATA } from "../logo.js";
import { imgUrl } from "../torneo.js";
import { progressOf } from "../vistas.js";
import { matchQuery } from "../football.js";
import { SOLID } from "./camino.js";
import { MORE } from "./torneoMas.js"; // las nueve del celular; `tMore` recibe el nombre en español
import { filasTv, abre } from "./torneoFilas.js";

const W = 960, H = 540, SIDE = 48, ROW_MAX = 12, BUDGET = 589; // screen.js suma después la fila escondida de fichas

const cut = (s) => (s.length > 80 ? s.slice(0, 79) + "…" : s); // el tope de Kino para el tooltip
// Las celdas van por posición (`tv-est-0`), no por título: Kino guarda el foco por la key, y cuando la lista cambia debajo
// (llegan las filas del servidor o un archivo más nuevo) una key que desaparece lo manda a la barra.
/** Pulsar deja primero el foco en la caja pulsada (u otra): al volver queda donde estaba. */
const press = (key, action, focus = key) => ({ ui: [{ focus }], ...action });
const titleGo = (c) => ({ go: { title: { ref: c.ref, kind: c.kind, id: c.id, title: c.title } } });
const lang = (ctx) => (ctx.en ? "en" : "es");

/** Nota, puesto y duración, solo lo que haya. */
function lineOf(c) {
  const m = Math.round(Number(c.min)) || 0;
  const time = m ? [m >= 60 ? `${Math.floor(m / 60)} h` : "", m % 60 ? `${m % 60}${m < 60 ? " min" : ""}` : ""].filter(Boolean).join(" ") : "";
  const nota = Number(c.nota) > 0 ? Number(c.nota).toFixed(1) : "";
  return [
    [nota && "Nota " + nota, c.fama && `n.º ${c.fama} hoy`, time].filter(Boolean).join(", "),
    [nota && "Rated " + nota, c.fama && `#${c.fama} today`, time].filter(Boolean).join(", "),
  ];
}

const focusData = (title, es, en, backdrop) => ({ ...(backdrop ? { backdrop } : {}), title, titleEn: title,
  subtitle: es || "", subtitleEn: en || "" });
// Kino agranda la letra 1,25 en la TV: cada estilo es el más cercano a los px del dibujo (caption 15, label 17.5, p 16.25).
// Con ficha, la línea no puede quedar encima: un campo vacío deja en Kino el texto anterior, así que va un espacio de ancho cero.
const NONE = "\u200b";
/** La ficha del estreno (título y barras en una imagen de famili), si Kino sabe mostrarla al enfocar. */
const fichaOf = (ctx, c) => (ctx.caps?.includes("focusLogo") && c.ficha?.[lang(ctx)] ? imgUrl(c.ficha[lang(ctx)]) : null);
function estrenoData(ctx, c) {
  const logo = fichaOf(ctx, c);
  return logo ? { ...ofCard(c, [NONE, NONE]), logo } : ofCard(c, lineOf(c));
}
const ofCard = (c, [es, en] = [c.year ? String(c.year) : "", c.year ? String(c.year) : ""]) => focusData(c.title, es, en, c.backdrop || c.poster);

/** Un letrero de ART puesto en el dibujo por su alto; el ancho sale de la pieza. */
const letter = (name, ctx, key, x, y, h, Hbox) =>
  art(name, lang(ctx), { key, positioned: place(x, y, (h * ART[name].w) / ART[name].h, h, W, Hbox) });
const text = (key, es, en, box, extra) => txt(es, en, { key, style: "caption", maxLines: 1, positioned: box, ...extra });

/** La barra, dentro de la página (se va al bajar): el servidor a un lado y las secciones al otro, en un solo Row. */
export function bar(ctx, Hbox, animeKey) {
  const tab = (id) => ({ event: "tab", arg: id });
  const items = [
    ["search", "Buscar", "Search", { event: "openSearch" }],
    ["home", "Inicio", "Home", tab("home")],
    ["movies", "Películas", "Movies", tab("movies")],
    ["series", "Series", "Series", tab("series")],
    ...(animeKey ? [["anime", "Anime", "Anime", {}]] : []),
    ["live", "En vivo", "Live", tab("live")],
    ["menu", "Menú", "Menu", { event: "go", arg: "settings" }],
  ];
  const nav = { type: "Row", key: "tv-nav", gap: 4, children: items.map(([id, es, en, action]) => {
    const key = "tv-nav-" + id;
    return { type: "Stack", key, radius: "small", onTap: press(key, action, id === "anime" ? animeKey : key), children: [
      { type: "Row", key: key + "-p", padding: { x: 4, y: 8 }, children: [
        txt(es, en, { key: key + "-t", style: "caption", maxLines: 1, ...(id === "home" ? { bold: true, color: "primary" } : {}) })] },
    ] };
  }) };
  const s = ctx.server;
  const half = (k) => pic(CLEAR, "105:40", { key: k, h: 40 });
  const chip = s ? [{ type: "Stack", key: "tv-nav-server", radius: "small", onTap: press("tv-nav-server", { event: "tServers" }), children: [
    { type: "Row", key: "tv-srv-w", children: [half("tv-srv-w1"), half("tv-srv-w2")] },
    art("CHIP_SERVER_TV", lang(ctx), { key: "tv-srv-b", h: 40, positioned: FILL }),
    { type: "Row", key: "tv-srv", gap: 8, justify: "center", align: "center", positioned: { left: 0, right: 0, top: 10 }, children: [
      ...(s.flag ? [pic(`https://flagcdn.com/w40/${s.flag}.png`, "24:14", { key: "tv-srv-f", w: 24 })] : []),
      txt(`Servidor ${s.n}`, `Server ${s.n}`, { key: "tv-srv-n", style: "caption", bold: true, maxLines: 1 }),
      txt("Cambiar", "Change", { key: "tv-srv-c", style: "caption", bold: true, color: "primary", maxLines: 1 }),
    ] },
  ] }] : [];
  return [
    pic(LOGO_DATA, "1:1", { key: "tv-logo", positioned: place(48, 20, 40, 40, W, Hbox) }),
    letter("L_BRAND", ctx, "tv-brand", 95, 28, 24, Hbox),
    // sin chip, el Row queda solo con la barra, a la derecha
    { type: "Row", key: "tv-bar", justify: s ? "spaceBetween" : "end", align: "center", positioned: place(221, 20, W - 221 - 44, 40, W, Hbox), children: [...chip, nav] },
  ];
}

/**
 * Las diez inclinadas del dibujo: las piezas, montadas unas sobre otras, se ponen a mano (no toman foco) y encima va un Row de
 * verdad con una caja transparente por celda, del ancho del paso (89 dp). `straight`: afiches rectos no se montan; van
 * separados 8 dp dentro del margen de la página, y cada caja justo sobre el suyo.
 */
function inclined(key, y, h, Hbox, items, straight = false) {
  const gap = 8, w = straight ? (W - 2 * SIDE - gap * 9) / 10 : 106;
  const [x0, step] = straight ? [SIDE, w + gap] : [40, 89];
  const pics = items.map((it, i) => pic(it.url, `${w}:${h}`, { key: `${it.key}-i`, alt: it.name, altEn: it.name, positioned: place(x0 + step * i, y, w, h, W, Hbox) }));
  const at = straight ? [SIDE, step * items.length - gap] : [48.5, 89 * items.length];
  const row = { type: "Row", key, ...(straight ? { gap } : {}), positioned: place(at[0], y, at[1], h, W, Hbox), children: items.map((it) => ({
    type: "Stack", key: it.key, weight: 1, radius: "small", onTap: press(it.key, it.action), focusData: it.data,
    ...(it.hint ? { tooltip: cut(it.name) } : {}), ...(it.autofocus ? { autofocus: true } : {}), children: [pic(CLEAR, `${straight ? w : 89}:${h}`)],
  })) };
  return [...pics, row];
}

function hero(ctx, list, pick, animeKey, focusFirst) {
  const c = list[pick];
  if (!c) return { type: "Stack", key: "tv-hero", fill: true, children: [pic(CLEAR, undefined, { h: 80 }), ...bar(ctx, 80, animeKey)] };
  const data = estrenoData(ctx, c);
  const [es, en] = data.logo ? [NONE, NONE] : lineOf(c);
  const ficha = list.map((e) => fichaOf(ctx, e));
  const column = place(48, 0, 430, 0, W, H);
  return { type: "Stack", key: "tv-hero", fill: true, children: [
    pic(CLEAR, `${W}:${H}`),
    ...bar(ctx, H, animeKey),
    // anclado por el pie: el título se sienta sobre su línea. Con ficha, Kino no dibuja el título y la imagen ocupa el sitio
    { type: "Column", key: "tv-head", gap: 12, positioned: { left: column.left, width: column.width, bottom: pct((H - 292) / H) }, children: [
      same(c.title, { key: "tv-title", style: "h1", bold: true, maxLines: 2, focusSlot: "title" }),
      txt(es || NONE, en || NONE, { key: "tv-line", style: "caption", maxLines: 1, focusSlot: "subtitle" }),
    ] },
    ...(ficha.some(Boolean) ? [pic(data.logo || CLEAR, "430:208", { key: "tv-ficha", focusSlot: "logo", positioned: place(48, 84, 430, 208, W, H) })] : []),
    // 142 y 178 dp: 4 y 5 partes de 328 con 8 de separación
    { type: "Row", key: "tv-actions", gap: 8, positioned: place(48, 306, 328, 46, W, H), children: [
      // el texto negro solo sale dentro de una caja dorada: una pequeña, del mismo color de la pieza
      { type: "Stack", key: "tv-watch", weight: 4, radius: "small", onTap: press("tv-watch", { go: { play: titleGo(c).go.title } }), focusData: data, children: [
        art("BTN_GOLD_TV", lang(ctx), { key: "tv-watch-b" }),
        { type: "Stack", key: "tv-watch-g", background: "primary", positioned: { left: 20, right: 20, top: 11, height: 25 }, children: [
          txt("Ver ahora", "Watch now", { key: "tv-watch-t", style: "label", bold: true, maxLines: 1, textAlign: "center", positioned: { left: 0, right: 0, top: 0 } })] },
      ] },
      { type: "Stack", key: "tv-info", weight: 5, radius: "small", onTap: press("tv-info", titleGo(c)), focusData: data, children: [
        art("BTN_DARK_TV", lang(ctx), { key: "tv-info-b" }),
        txt("Más información", "More info", { key: "tv-info-t", style: "p", bold: true, maxLines: 1, textAlign: "center", positioned: { left: 0, right: 0, top: 11 } }),
      ] },
    ] },
    letter("L_PICK", ctx, "tv-pick", 48, 366, 28, H),
    ...inclined("tv-estrenos", 400, 118, H, list.map((e, i) => ({
      key: "tv-est-" + i, name: e.title, url: e.thumb ? imgUrl(e.thumb) : e.poster,
      action: titleGo(e), data: estrenoData(ctx, e), autofocus: focusFirst && i === 0 })), list.every((e) => !e.thumb)),
  ] };
}

/**
 * Una carta. Kino solo pinta texto negro dentro de una caja dorada, así que la carta entera lo es y encima van, sueltos, el borde
 * negro, la cara (dorada o blanca), la foto y una Column con el nombre. Su medida sale de una imagen transparente y un separador.
 */
function cartaNode(ctx, g, i) {
  const key = "tv-carta-" + i, big = i === 0;
  const { seen, total } = progressOf(g.ids.map((tmdb) => ({ tmdb })));
  const count = g.ref ? ["Ver la categoría", "See the category"] : seen ? [`Llevas ${seen} de ${total}`, `${seen} of ${total} watched`] : [`${total} películas`, `${total} movies`];
  const [W_, base, gap, ph] = big ? [212, 240, 32, 172] : [156, 200, 16, 136];
  const H_ = base + gap;
  const at = (x, y, w, h) => place(x, y, w, h, W_, H_);
  const face = at(4, 4, W_ - 8, H_ - 8);
  const name = (style) => txt(g.title, g.titleEn, { key: key + "-t", style, bold: true, maxLines: 2 });
  return { type: "Stack", key, radius: "small", background: "primary", onTap: press(key, abre(g)),
    focusData: focusData(g.title, ...count, g.head ? imgUrl(g.head) : undefined), children: [
      { type: "Column", key: key + "-s", children: [pic(CLEAR, `${W_}:${base}`, { h: base }), { type: "Spacer", key: key + "-s2", h: gap }] },
      pic(SOLID.black, "1:1", { key: key + "-b", positioned: FILL }),
      big ? pic(SOLID.gold, "1:1", { key: key + "-g", positioned: face }) : art("WHITE", "es", { key: key + "-w", positioned: face }),
      pic(g.img ? imgUrl(g.img) : CLEAR, `${W_ - 22}:${ph}`, { key: key + "-i", focus: "top", alt: g.title, altEn: g.titleEn, positioned: at(11, 11, W_ - 22, ph) }),
      big
        ? { type: "Column", key: key + "-c", mainAxisAlignment: "end", positioned: at(11, 187, W_ - 22, H_ - 187 - 6), children: [
          name("h4"), txt(...count, { key: key + "-s3", style: "caption", maxLines: 1 })] }
        : { type: "Column", key: key + "-c", mainAxisAlignment: "center", positioned: at(11, 149, W_ - 22, H_ - 149 - 6), children: [name("p")] },
    ] };
}

const scrollRow = (key, gap, cells, extra) => ({ type: "SingleChildScrollView", key: key + "-row", direction: "horizontal", ...extra, children: [
  { type: "Row", key: key + "-strip", gap, align: "center", padding: { start: SIDE, end: SIDE }, children: cells }] });

function collections(ctx, data) {
  const cartas = data.cartas.length >= 3 ? data.cartas.slice(0, ROW_MAX) : [];
  const fighters = data.peleadores.length >= 5 ? data.peleadores.slice(0, 10) : [];
  if (!cartas.length && !fighters.length) return null;
  const h = cartas.length ? (fighters.length ? H : 404) : 200; // 200: el menor alto que Kino admite para un aspect de 960
  const y = cartas.length ? 378 : 0;
  const band = cartas.length ? [
    art("BAND_COLS_TV", "es", { key: "tv-band", positioned: place(0, 0, W, 404, W, h) }),
    letter("L_COLS", ctx, "tv-cols-l", 48, 23, 48, h),
    text("tv-cols-p", ...(data.filas ? ["Abre una carta y mira toda su categoría.", "Open a card to see its whole category."] : ["Abre una carta y sigue su camino de principio a fin.", "Open a card and follow its path from start to finish."]), place(360, 40, 560, 30, W, h), { style: "label" }),
    scrollRow("tv-cartas", 8, [
      ...cartas.map((g, i) => cartaNode(ctx, g, i)),
      ...(data.filas ? [] : [{ type: "Stack", key: "tv-album", radius: "small", onTap: press("tv-album", { event: "tAlbum" }),
        focusData: focusData(ctx.en ? "The album" : "El álbum"), children: [
          { type: "Column", key: "tv-album-s", children: [pic(CLEAR, "156:200", { h: 200 }), { type: "Spacer", key: "tv-album-s2", h: 16 }] },
          pic(SOLID.violet, "1:1", { key: "tv-album-bg", positioned: FILL }), // el color de la pantalla que abre
          art("L_ALBUM", lang(ctx), { key: "tv-album-l", positioned: place(10, 84, 136, (136 * ART.L_ALBUM.h) / ART.L_ALBUM.w, 156, 214) }),
          text("tv-album-t", "Todas las cartas", "All the cards", { left: 0, right: 0, bottom: 24 }, { textAlign: "center" }),
        ] }]),
    ], { positioned: place(0, 88, W, 272, W, h) }),
  ] : [];
  const faces = fighters.length ? [
    letter("L_FIGHT", ctx, "tv-fight", 48, y, 29, h),
    ...inclined("tv-caras", y + 39, 123, h, fighters.map((p, i) => ({
      key: "tv-pele-" + i, name: p.name, hint: true, url: p.faceV ? imgUrl(p.faceV) : CLEAR,
      action: { event: "tPath", arg: String(p.id) }, data: focusData(p.name, `${p.total || p.ids.length} películas`, `${p.total || p.ids.length} movies`),
    }))),
  ] : [];
  return { type: "Stack", key: "tv-cols", fill: true, children: [pic(CLEAR, `${W}:${h}`), ...band, ...faces] };
}

/** Afiche (2:3, 160 de alto) sin nombre: el aviso de Kino tapaba los letreros. `over`: lo que va encima (el número, la etiqueta). */
function poster(key, c, url, aspect = "2:3", over = []) {
  return { type: "Stack", key, radius: "medium", onTap: press(key, titleGo(c)), focusData: ofCard(c), children: [
    pic(url, aspect, { key: key + "-i", h: 160, radius: "medium", alt: c.title, altEn: c.title }),
    ...over,
  ] };
}

/** Ancha (214 x 120): su imagen (o el color de superficie) y hasta dos líneas al pie. */
function wide(key, action, data, url, lines, over = []) {
  const [name, sub] = lines;
  return { type: "Stack", key, radius: "medium", background: "surface", onTap: press(key, action), focusData: data, children: [
    pic(url || CLEAR, "214:120", { key: key + "-i", h: 120, radius: "medium", ...(url ? { opacity: 0.75 } : {}) }),
    { type: "Column", key: key + "-c", positioned: { left: 12, right: 8, bottom: 8 }, children: [
      txt(name[0], name[1], { key: key + "-t", style: "caption", bold: true, maxLines: sub ? 1 : 2 }),
      ...(sub ? [txt(sub[0], sub[1], { key: key + "-s", style: "caption", maxLines: 1 })] : []),
    ] },
    ...over,
  ] };
}

/** El letrero de la fila, pegado a sus tarjetas. */
function heading(ctx, key, name, es, en) {
  if (!name) return txt(es, en, { key, style: "h3", bold: true, maxLines: 1, padding: { top: 12, start: SIDE } });
  const w = Math.round((32 * ART[name].w) / ART[name].h);
  // negro sobre blanco en el arte (Anime): va sobre su placa blanca
  const plate = name === "L_ANIME" ? [art("BTN_WHITE_124", "es", { key: key + "-p", aspect: `${w + 32}:40`, positioned: { left: SIDE - 16, top: 8, width: w + 32, height: 40 } })] : [];
  return { type: "Stack", key, fill: true, children: [
    pic(CLEAR, undefined, { h: 48 }),
    ...plate,
    art(name, lang(ctx), { key: key + "-l", positioned: { left: SIDE, top: 12, width: w, height: 32 } }),
  ] };
}

const row = (ctx, id, name, es, en, cells) => (cells.length ? [{ type: "Column", key: "tv-row-" + id, gap: 4, children: [
  heading(ctx, "tv-row-" + id + "-h", name, es, en), scrollRow("tv-row-" + id, 12, cells),
] }] : []);

const uniq = (list) => [...new Map(list.map((c) => [c.id, c])).values()].slice(0, ROW_MAX);
const enEp = (ep) => String(ep || "").replace(/^T(?=\d)/, "S");

function seenCard(c) {
  const ep = c.ep ? [c.ep, c.epEn || enEp(c.ep)] : null;
  return wide("tv-seen-" + c.id, titleGo(c), ofCard(c, ep || undefined), c.backdrop || c.poster, [[c.title, c.title], ep]);
}

function topCard(c, i) {
  const key = "tv-top-" + i;
  const digits = String(i + 1).split("");
  return poster(key, c, c.poster, "2:3", [
    { type: "Row", key: key + "-n", background: "onPrimary", radius: "small", padding: { x: 8 }, positioned: { left: 0, bottom: 0 },
      children: digits.map((d, k) => art("GOLD_" + d, "es", { key: `${key}-n${k}`, h: 32 })) },
  ]);
}

/** La tarjeta ya viene dibujada de famili; sin ella, la foto y el nombre. */
function sagaCard(ctx, g, i) {
  const key = "tv-saga-" + i;
  const card = g.card?.[lang(ctx)];
  const photo = pic(card || g.img ? imgUrl(card || g.img) : CLEAR, "128:150", { key: key + "-i", h: 160, radius: "medium", alt: g.title, altEn: g.titleEn });
  return { type: "Stack", key, radius: "medium", background: "surface", onTap: press(key, { event: "tPath", arg: String(g.id) }),
    focusData: focusData(g.title, `${g.ids.length} películas`, `${g.ids.length} movies`, g.head ? imgUrl(g.head) : undefined),
    children: card ? [photo] : [photo, txt(g.title, g.titleEn, { key: key + "-t", style: "caption", bold: true, maxLines: 2, positioned: { left: 8, right: 8, bottom: 6 } })] };
}

function epCard(c, i) {
  const key = "tv-ep-" + i;
  return wide(key, titleGo(c), ofCard(c, c.ep ? [c.ep, enEp(c.ep)] : undefined), c.backdrop || c.poster, [[c.title, c.title]], c.ep ? [
    { type: "Row", key: key + "-g", background: "primary", radius: "small", padding: { x: 8 }, positioned: { left: 8, top: 8 },
      children: [txt(c.ep, enEp(c.ep), { key: key + "-gt", style: "caption", bold: true, maxLines: 1 })] },
  ] : []);
}

/** El canal sobre su color de marca, con el nombre grande abajo. */
function channelCard(c, i) {
  const key = "tv-ch-" + i;
  return { type: "Stack", key, radius: "medium", onTap: press(key, { go: { play: { ref: c.ref, kind: "live", id: c.id, title: c.title } } }),
    focusData: focusData(c.title, "En vivo", "Live"), children: [
      pic(channelColor(c.title), "214:120", { key: key + "-i", h: 120, radius: "medium" }),
      txt(c.title, c.title, { key: key + "-t", style: "h4", bold: true, maxLines: 2, positioned: { left: 12, right: 8, bottom: 8 } }),
    ] };
}

function matchCard(m) {
  const key = "tv-match-" + String(m.id).replace(/[^A-Za-z0-9_-]/g, "_");
  const name = [`${m.home.name} y ${m.away.name}`, `${m.home.name} vs ${m.away.name}`];
  const at = Date.parse(m.date);
  const live = m.elapsed !== null || m.short !== "NS";
  const over = live || !(at > 0)
    ? txt(`En vivo ${m.gh ?? 0} - ${m.ga ?? 0}`, `Live ${m.gh ?? 0} - ${m.ga ?? 0}`, { key: key + "-w", style: "label", bold: true, color: "primary", maxLines: 1, positioned: { left: 12, top: 12 } })
    : { type: "Text", key: key + "-w", style: "label", bold: true, color: "primary", maxLines: 1, time: at, timeFormat: "clock", positioned: { left: 12, top: 12 } };
  return wide(key, { event: "go", arg: "match:" + matchQuery(m) }, focusData(name[0], m.league, m.league), null, [name, m.league ? [m.league, m.league] : null], [over]);
}

/** Ficha inclinada de 200 x 52, como las del celular. */
function moreChip(ctx, [es, en = es], i) {
  const key = "tv-more-" + i;
  return { type: "Stack", key, w: 200, radius: "small", onTap: press(key, { event: "tMore", arg: es }), focusData: focusData(ctx.en ? en : es), children: [
    art("BTN_DARK_TV", lang(ctx), { key: key + "-b", aspect: "200:52" }),
    txt(es, en, { key: key + "-t", style: "caption", bold: true, maxLines: 1, textAlign: "center", positioned: { left: 0, right: 0, top: 16 } }),
  ] };
}

export function torneoTv(ctx, data, state = {}) {
  const list = data.estrenos.slice(0, 10);
  const pick = list[state.tPick] ? state.tPick : 0;
  const rowsOf = (data, per) => {
    const anime = data.anime ? uniq([...data.anime.items, ...(data.anime.tipos || []).flatMap((t) => t.items)]) : [];
    const animeCells = anime.map((c, i) => poster("tv-anime-" + i, c, c.poster));
    const channels = data.canales.slice(0, 8).map(channelCard);
    const matches = uniq(ctx.matches || []).map(matchCard);
    return [
      ...row(ctx, "seen", "L_KEEP", "", "", uniq(ctx.recent || []).slice(0, 5).map(seenCard)),
      ...row(ctx, "top", "L_TOP", "", "", data.top10.map(topCard)),
      ...(data.filas ? filasTv(data, per) : []),
      ...row(ctx, "saga", "L_STORY", "", "", uniq(data.sagas).map((g, i) => sagaCard(ctx, g, i))),
      ...row(ctx, "anime", "L_ANIME", "", "", animeCells),
      ...row(ctx, "ep", "L_EP", "", "", uniq(data.caps).slice(0, 8).map(epCard)),
      ...row(ctx, "live", "L_LIVE", "", "", [...channels, ...matches].slice(0, data.filas ? channels.length + 6 : ROW_MAX)),
      ...row(ctx, "more", null, "Más secciones", "More sections", MORE.map((m, i) => moreChip(ctx, m, i))),
    ];
  };
  let rows = rowsOf(data);
  const cols = collections(ctx, data);
  const first = list[pick];
  const c = first && (first.backdrop || first.poster);
  const build = (n) => ({ type: "Scaffold", immersive: true, body: { type: "Stack", key: "tv-torneo", children: [
    ...(c ? [
      pic(c, "750:422", { key: "tv-back", focusSlot: "backdrop", positioned: place(210, 0, 750, 422, W, H) }),
      art("SHADE_TV", "es", { key: "tv-shade", positioned: place(0, 0, W, 424, W, H) }),
    ] : []),
    { type: "SingleChildScrollView", key: "tv-page", positioned: FILL, children: [
      hero(ctx, list, pick, rows.slice(0, n).some((r) => r.key === "tv-row-anime") ? "tv-anime-0" : null, true),
      ...(cols ? [cols] : []),
      ...rows.slice(0, n),
    ] },
  ] } });
  let n = rows.length, out = build(n);
  if (countNodes(out) > BUDGET) { rows = rowsOf(lighter(data)); out = build(n); }
  for (let per = 16; data.filas && per >= 6 && countNodes(out) > BUDGET; per -= 2) { rows = rowsOf(data, per); out = build(n); }
  while (n > 0 && countNodes(out) > BUDGET) out = build(--n); // Kino corta en silencio: mejor una fila menos
  // sin estrenos no hay primera celda: el autofocus va a la primera parada de la página
  const stops = stopsOf(out.body);
  if (!list.length) firstStop(stops).autofocus = true;
  // Al volver de un camino, el álbum o los servidores Kino da el foco al `autofocus`: va en lo que los abrió, no arriba.
  const opened = stops.find((s) => state.back?.main === [s.onTap.event, s.onTap.arg].filter(Boolean).join(":"));
  if (opened) { for (const s of stops) delete s.autofocus; opened.autofocus = true; }
  return out;
}

/** La primera caja que toma foco después de la barra (o la primera de la barra, si no hay más). */
const firstStop = (stops) => stops.find((s) => !s.key.startsWith("tv-nav-")) || stops[0];

/** Las cajas que toman foco, en orden. */
function stopsOf(tree) {
  const stops = [];
  const walk = (n) => {
    if (!n || typeof n !== "object") return;
    if (n.type && n.onTap) stops.push(n);
    for (const [k, v] of Object.entries(n)) if (k !== "onTap" && k !== "focusData") walk(v);
  };
  walk(tree);
  return stops;
}
