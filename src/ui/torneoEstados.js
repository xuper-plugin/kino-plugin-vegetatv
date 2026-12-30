// El diseño sin títulos todavía: la carga (bandas, letreros y bloques grises donde irán fotos y textos, con la barra ya
// viva) y la página de «no llegó nada» con su Reintentar. Mismas raíces que la página llena. PURO.
import { CLEAR, FILL, place, pic, txt, scene, press, space, PLACES } from "./scene.js";
import { ART, art } from "./torneoArt.js";
import { topBar } from "./torneo.js";
import { bar } from "./torneoTv.js";

const GREY = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMIDUr7DwAEGgINHV3UCQAAAABJRU5ErkJggg==";
const SENTENCE = ["No pudimos cargar el Inicio. Revisa tu conexión.", "We couldn't load Home. Check your connection."];
const lang = (ctx) => (ctx.en ? "en" : "es");
const grey = (key, x, y, w, h, W, H) => pic(GREY, undefined, { key, h: 16, positioned: place(x, y, w, h, W, H) });
const greys = (id, boxes, W, H) => boxes.map(([x, y, w, h], i) => grey(`${id}-${i}`, x, y, w, h, W, H));
/** Un letrero del diseño puesto por su línea, a [h] de alto (por defecto, el suyo). */
const sign = (ctx, name, key, x, y, line, W, H, h = ART[name].h) =>
  art(name, lang(ctx), { key, positioned: place(x, y - (h - line) / 2, (h * ART[name].w) / ART[name].h, h, W, H) });

/** El botón dorado con su letra negra (dentro de una caja `primary` el texto sale en negro). */
const retry = (ctx, key, shape, box, W, H, extra) => press(key, place(...box, W, H), { event: "retry" }, [
  art(shape, lang(ctx), { positioned: FILL }),
  { type: "Stack", key: key + "-ink", background: "primary", positioned: place(20, box[3] / 4, box[2] - 40, box[3] / 2, box[2], box[3]), children: [
    txt("Reintentar", "Retry", { key: key + "-t", style: "label", bold: true, maxLines: 1, textAlign: "center", positioned: { left: 0, right: 0, top: 0 } })] },
], extra);

function phonePage(ctx, key, blocks) {
  return { type: "Scaffold", immersive: true, ...PLACES, body: { type: "ListView", key: "torneo", gap: 0, items: [
    ...blocks, space("end", (Number(ctx.insets?.bottom) || 0) + 88),
  ] } };
}

export function cargandoPhone(ctx) {
  const thumbs = Array.from({ length: 10 }, (_, i) => [20 + (i % 5) * 75.5, 630 + Math.floor(i / 5) * 100, 70, 96]);
  return phonePage(ctx, "cargando", [
    { type: "Column", key: "cargando", fill: true, children: [scene("hero", 412, 832, [
      ...greys("g-hero", [[16, 350, 280, 38], [16, 404, 190, 38], [16, 470, 380, 10], [16, 495, 380, 10], [16, 532, 232, 50], [260, 532, 136, 50], ...thumbs], 412, 832),
      ...topBar(ctx, 832),
      sign(ctx, "L_PICK", "l-pick", 16, 594, 30, 412, 832),
    ])] },
    { type: "Column", key: "cargando-cols", fill: true, children: [scene("cols", 412, 650, [
      art("BAND_COLS", lang(ctx), { positioned: FILL }),
      sign(ctx, "L_COLS", "l-cols", 16, 46, 52, 412, 650),
      ...greys("g-cols", [[16, 106, 320, 14], [0, 190, 75, 288], [337, 190, 75, 288], [83, 143, 246, 382], [16, 542, 246, 52], [272, 542, 124, 52]], 412, 650),
    ])] },
    { type: "Column", key: "cargando-filas", fill: true, children: [scene("filas", 412, 420, greys("g-filas",
      [[16, 20, 180, 30], ...[0, 1, 2, 3].map((i) => [16 + i * 108, 62, 96, 144]), [16, 232, 180, 30], ...[0, 1, 2, 3].map((i) => [16 + i * 108, 274, 96, 144])], 412, 420))] },
  ]);
}

export function errorPhone(ctx) {
  const H = 560;
  return phonePage(ctx, "sin-inicio", [{ type: "Column", key: "sin-inicio", fill: true, children: [scene("hero", 412, H, [
    art("BAND_COLS", lang(ctx), { positioned: place(0, 130, 412, 430, 412, H) }),
    ...topBar(ctx, H),
    txt(...SENTENCE, { key: "sin-inicio-t", style: "h3", bold: true, maxLines: 4, textAlign: "center", positioned: { left: "8%", width: "84%", top: "40%" } }),
    retry(ctx, "reintentar", "BTN_GOLD_232", [90, 360, 232, 50], 412, H),
  ])] }]);
}

/** La barra de la TV con el foco puesto en «Inicio», si [focus]. */
function tvBar(ctx, Hbox, focus) {
  const nodes = bar(ctx, Hbox, null);
  if (focus) nodes.at(-1).children.at(-1).children.find((n) => n.key === "tv-nav-home").autofocus = true;
  return nodes;
}

const tvPage = (children) => ({ type: "Scaffold", immersive: true, body: { type: "Stack", key: "tv-torneo", children: [
  { type: "SingleChildScrollView", key: "tv-page", positioned: FILL, children },
] } });

export function cargandoTv(ctx) {
  const W = 960, H = 540;
  return tvPage([
    { type: "Stack", key: "tv-hero", fill: true, children: [
      pic(CLEAR, `${W}:${H}`),
      ...tvBar(ctx, H, true),
      ...greys("g-hero", [[48, 130, 380, 44], [48, 186, 280, 44], [48, 250, 240, 16], [48, 306, 142, 46], [198, 306, 178, 46],
        ...Array.from({ length: 10 }, (_, i) => [52 + 89 * i, 400, 80, 118])], W, H),
      sign(ctx, "L_PICK", "cargando", 48, 366, 28, W, H, 28),
    ] },
    { type: "Stack", key: "tv-cols", fill: true, children: [
      pic(CLEAR, `${W}:404`),
      art("BAND_COLS_TV", "es", { key: "tv-band", positioned: FILL }),
      sign(ctx, "L_COLS", "l-cols", 48, 23, 48, W, 404, 48),
      ...greys("g-cols", [[48, 90, 212, 270], ...[0, 1, 2, 3].map((i) => [268 + i * 164, 126, 156, 214])], W, 404),
    ] },
  ]);
}

export function errorTv(ctx) {
  const W = 960, H = 540;
  return tvPage([{ type: "Stack", key: "tv-hero", fill: true, children: [
    pic(CLEAR, `${W}:${H}`),
    art("BAND_COLS_TV", "es", { key: "tv-band", positioned: place(0, 136, W, 404, W, H) }),
    ...tvBar(ctx, H, false),
    txt(...SENTENCE, { key: "sin-inicio", style: "h2", bold: true, maxLines: 3, textAlign: "center", positioned: { left: "15%", width: "70%", top: "36%" } }),
    retry(ctx, "reintentar", "BTN_GOLD_TV", [396, 330, 168, 46], W, H, { radius: "small", autofocus: true }),
  ] }]);
}
