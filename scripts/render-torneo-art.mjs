// Las piezas del Inicio "El torneo" que Kino no sabe pintar (letra Kanit, diagonales, puntos, SVG):
// el CSS del dibujo, capturado con Chrome/Edge sin ventana a PNG de paleta, y empacado en src/ui/torneoArt.js.
//   node scripts/render-torneo-art.mjs          captura y empaca   (CHROME=<ruta> si no está en su sitio)
//   node scripts/render-torneo-art.mjs --pack   solo vuelve a empacar art/torneo/
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { crc32, deflateSync, inflateSync } from "node:zlib";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const ART_DIR = join(ROOT, "art", "torneo");
export const OUT = join(ROOT, "src", "ui", "torneoArt.js");

// ---------------------------------------------------------------- empaquetado

export function pack(dir = ART_DIR) {
  const meta = JSON.parse(readFileSync(join(dir, "art.json"), "utf8"));
  const data = (file) => "data:image/png;base64," + readFileSync(join(dir, file)).toString("base64");
  const rows = Object.entries(meta).map(([name, { en, w, h, ...rest }]) =>
    `  ${name}: ${JSON.stringify({ es: data(name + ".png"), ...(en ? { en: data(name + ".en.png") } : {}), w, h, ...rest })},`);
  return `// Generado por scripts/render-torneo-art.mjs desde art/torneo/. No editar a mano.
import { pic } from "./scene.js";

export const ART = {
${rows.join("\n")}
};

export const art = (name, lang, extra) => {
  const { es, en, w, h } = ART[name];
  // Kino solo admite aspect entre 0.2 y 5; una pieza más ancha lleva h (con positioned llena su caja).
  const wide = w / h > 5;
  return pic((lang === "en" && en) || es, wide ? undefined : \`\${w}:\${h}\`, { ...(wide ? { h: 16 } : {}), ...extra });
};
`;
}

// ---------------------------------------------------------------- PNG

function decodePng(buf) {
  let w, h, channels;
  const idat = [];
  for (let i = 8; i < buf.length; ) {
    const len = buf.readUInt32BE(i), type = buf.toString("latin1", i + 4, i + 8), body = buf.subarray(i + 8, i + 8 + len);
    if (type === "IHDR") {
      w = body.readUInt32BE(0); h = body.readUInt32BE(4); channels = body[9] === 6 ? 4 : body[9] === 2 ? 3 : 0;
      if (body[8] !== 8 || !channels) throw new Error("captura en un PNG que no es RGB(A) de 8 bits");
    }
    if (type === "IDAT") idat.push(body);
    i += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), line = w * channels, px = Buffer.alloc(line * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (line + 1)];
    for (let x = 0; x < line; x++) {
      const i = y * line + x;
      const a = x >= channels ? px[i - channels] : 0, b = y ? px[i - line] : 0, c = y && x >= channels ? px[i - line - channels] : 0;
      let pred = 0;
      if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[i] = (raw[y * (line + 1) + 1 + x] + pred) & 255;
    }
  }
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    px.copy(rgba, i * 4, i * channels, i * channels + 3);
    rgba[i * 4 + 3] = channels === 4 ? px[i * 4 + 3] : 255;
  }
  return { w, h, rgba };
}

// Corte por la mitad sobre los colores distintos (premultiplicados): los niveles de transparencia quedan parejos.
function quantize(rgba, max) {
  const seen = new Map();
  for (let i = 0; i < rgba.length; i += 4) {
    const key = rgba[i + 3] ? rgba.readUInt32BE(i) : 0;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  const colors = [...seen].filter(([k]) => k).map(([key, n]) => {
    const a = key & 255;
    return { key, n, v: [((key >>> 24) * a) / 255, (((key >>> 16) & 255) * a) / 255, (((key >>> 8) & 255) * a) / 255, a] };
  });
  const measure = (list) => {
    let channel = 0, range = -1;
    for (let c = 0; c < 4; c++) {
      let lo = 256, hi = -1;
      for (const col of list) { lo = Math.min(lo, col.v[c]); hi = Math.max(hi, col.v[c]); }
      if (hi - lo > range) { range = hi - lo; channel = c; }
    }
    return { list, channel, score: list.length > 1 ? range * Math.log2(2 + list.reduce((s, c) => s + c.n, 0)) : -1 };
  };
  const room = max - (seen.has(0) ? 1 : 0);
  const boxes = colors.length ? [measure(colors)] : [];
  while (boxes.length < Math.min(room, colors.length)) {
    let best = 0;
    for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[best].score) best = i;
    const { list, channel } = boxes[best];
    list.sort((a, b) => a.v[channel] - b.v[channel]);
    const half = list.length >> 1;
    boxes.splice(best, 1, measure(list.slice(0, half)), measure(list.slice(half)));
  }
  const palette = seen.has(0) ? [[0, 0, 0, 0]] : [];
  const index = new Map([[0, 0]]);
  for (const { list } of boxes) {
    const sum = [0, 0, 0, 0];
    let n = 0;
    for (const col of list) { n += col.n; for (let c = 0; c < 4; c++) sum[c] += col.v[c] * col.n; index.set(col.key, palette.length); }
    const a = sum[3] / n;
    palette.push([...[0, 1, 2].map((c) => Math.min(255, Math.round((sum[c] / n) * (255 / a)))), Math.round(a)]);
  }
  return { palette, index };
}

const chunk = (type, body) => {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, "latin1");
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
};

function encodePng({ w, h, rgba }, max) {
  const { palette, index } = quantize(rgba, max);
  const depth = palette.length <= 2 ? 1 : palette.length <= 4 ? 2 : palette.length <= 16 ? 4 : 8;
  const line = Math.ceil((w * depth) / 8), rows = Buffer.alloc(line * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const v = index.get(rgba[i + 3] ? rgba.readUInt32BE(i) : 0);
      rows[y * line + ((x * depth) >> 3)] |= v << (8 - depth - ((x * depth) % 8));
    }
  const squeeze = (up) => {
    const raw = Buffer.alloc((line + 1) * h);
    for (let y = 0; y < h; y++) {
      raw[y * (line + 1)] = up ? 2 : 0;
      for (let x = 0; x < line; x++) raw[y * (line + 1) + 1 + x] = (rows[y * line + x] - (up && y ? rows[(y - 1) * line + x] : 0)) & 255;
    }
    return deflateSync(raw, { level: 9 });
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = depth; ihdr[9] = 3;
  const [plain, up] = [squeeze(false), squeeze(true)];
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("PLTE", Buffer.from(palette.flatMap((c) => c.slice(0, 3)))),
    chunk("tRNS", Buffer.from(palette.map((c) => c[3]))),
    chunk("IDAT", up.length < plain.length ? up : plain),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- el dibujo

const GOLD = "#FFC92E", LILA = "#D8A8F0", VIOLET = "#5F00D0", BLUE = "#0762E8";
const fill = (css) => `<div style="position:absolute;inset:0;${css}"></div>`;
const shape = (bg, points) => fill(`background:${bg};clip-path:polygon(${points})`);
const slant = (k) => `${k}px 0, 100% 0, calc(100% - ${k}px) 100%, 0 100%`;
const tail = (k) => `0 0, 100% 0, calc(100% - ${k}px) 100%, 0 100%`;
const svg = (w, h, body) => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;left:0;top:0">${body}</svg>`;
const dots = (color, r, edge, step, mask) =>
  `background-image:radial-gradient(circle, ${color} ${r}px, transparent ${edge}px);background-size:${step}px ${step}px;-webkit-mask-image:${mask};mask-image:${mask}`;

// Letreros: [texto es, texto en, peso, cuerpo, línea, color, borde]
const LETTERS = {
  L_BRAND: ["Vegeta TV", null, 800, 22, 22, "#E9CCFA"],
  L_PICK: ["Elige tu estreno", "Pick your premiere", 800, 24, 30],
  L_COLS: ["Colecciones", "Collections", 900, 50, 52],
  L_KEEP: ["Seguir viendo", "Keep watching", 800, 24, 30],
  L_DUEL: ["¿Cuál ves hoy?", "Which one today?", 800, 32, 34],
  L_FIGHT: ["Elige tu peleador", "Pick your fighter", 800, 32, 36],
  L_TOP: ["Top 10 de hoy", "Today's Top 10", 800, 28, 32],
  L_STORY: ["Modo historia", "Story mode", 800, 32, 36],
  L_CATCH: ["Ponte al día", "Catch up", 800, 30, 34, "#000"],
  L_CATCH_W: ["Ponte al día", "Catch up", 800, 30, 34], // para fotos oscuras
  L_ANIME: ["Anime", "Anime", 900, 70, 70, "#000"],
  L_LIVE: ["En vivo", "Live", 800, 28, 32],
  L_EP: ["Capítulo nuevo", "New episode", 800, 28, 32],
  L_ALBUM: ["El álbum", "The album", 900, 44, 46],
  L_ALBUM_BIG: ["El álbum", "The album", 900, 54, 56],
  L_SERVER: ["Cambia de servidor", "Switch server", 800, 34, 38],
  L_PATHS: ["Otros caminos", "Other paths", 800, 26, 30],
  VS: ["VS", null, 900, 92, 100, "#fff", 14],
};
const NUMBERS = {};
for (let n = 4; n <= 10; n++) NUMBERS[`N_${n}`] = [String(n), null, 900, 52, 54, "#E9CCFA", 9];
for (let n = 0; n <= 9; n++) NUMBERS[`GOLD_${n}`] = [String(n), null, 900, 34, 34, GOLD];
for (const c of ["T", "S", "E", ..."0123456789"]) NUMBERS[`VIO_${c}`] = [c, null, 900, 34, 38, VIOLET];

const textDiv = (text, weight, size, line, color, stroke, x, y) =>
  `<div style="position:absolute;left:${x}px;top:${y}px;font:italic ${weight} ${size}px/${line}px Kanit,Arial,sans-serif;white-space:nowrap;color:${color}${stroke ? `;-webkit-text-stroke:${stroke}px #000;paint-order:stroke fill` : ""}">${text}</div>`;

// Un tramo del camino (tangentes verticales en el celular, horizontales en la TV): puntas planas, y la línea punteada con un número entero de periodos que
// empieza y acaba en mitad de un hueco, para que cualquier tramo empalme con cualquiera sin costura.
function road(w, h, [ax, ay], [bx, by], color, dash, flat = false, wide = 42) {
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const pts = flat ? [[ax, ay], [mx, ay], [mx, by], [bx, by]] : [[ax, ay], [ax, my], [bx, my], [bx, by]];
  let length = 0, prev = pts[0];
  for (let i = 1; i <= 400; i++) {
    const t = i / 400, u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    const p = [0, 1].map((c) => k.reduce((s, q, j) => s + q * pts[j][c], 0));
    length += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
  }
  const period = length / Math.round(length / 30), on = (period * 14) / 30;
  const d = `M${pts[0]} C${pts[1]} ${pts[2]} ${pts[3]}`;
  return svg(w, h, `<g fill="none"><path d="${d}" stroke="${color}" stroke-width="${wide}"/><path d="${d}" stroke="${dash}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${on} ${period - on}" stroke-dashoffset="${on + (period - on) / 2}"/></g>`);
}
const LIT = [GOLD, "#000"], DARK = ["#2A2147", "#7A66C4"];

// Todo lo que no es letrero: nombre -> { w, h, html, scale (2), colors (64), x0?, x1? }
function shapes() {
  const P = {};
  const add = (name, w, h, html, more = {}) => { P[name] = { w, h, html, scale: 2, colors: 64, ...more }; };

  add("BAND_COLS", 412, 650, `<div style="position:absolute;inset:0;background:${BLUE};clip-path:polygon(0 28px, 100% 0, 100% calc(100% - 28px), 0 100%)">${fill(dots("#0A2FB0", 2.6, 3, 12, "linear-gradient(180deg, transparent 30%, #000 100%)"))}</div>`, { colors: 32 });
  add("BAND_COLS_TV", 960, 404, `<div style="position:absolute;inset:0;background:${BLUE};clip-path:polygon(0 0, 100% 0, 100% 100%, 0 calc(100% - 40px))">${fill(dots("#0A2FB0", 2.6, 3, 12, "linear-gradient(180deg, transparent 30%, #000 100%)"))}</div>`, { colors: 32 });
  add("BAND_DUEL", 412, 520, `<div style="position:absolute;inset:0;background:linear-gradient(101deg, ${VIOLET} 0 50%, ${BLUE} 50% 100%);clip-path:polygon(0 30px, 100% 0, 100% calc(100% - 30px), 0 100%)">${svg(412, 520, `<path d="M262 0 212 170 236 164 186 330 212 322 150 520 178 520 246 296 220 303 268 140 243 147 288 0z" fill="${GOLD}"/>`)}</div>`);
  add("BAND_ALBUM", 412, 700, shape(VIOLET, "0 0, 100% 28px, 100% calc(100% - 28px), 0 100%"));
  add("BAND_ANIME_TOP", 412, 190, `<div style="position:absolute;inset:0;background:#EBD5FA;clip-path:polygon(0 0, 100% 26px, 100% 100%, 0 100%)"><div style="position:absolute;left:180px;top:0;width:232px;height:190px;${dots(VIOLET, 2.4, 2.8, 10, "linear-gradient(255deg, #000 0, transparent 82%)")}"></div></div>`, { colors: 128 });
  add("EDGE_ANIME_END", 412, 26, shape("#EBD5FA", "0 0, 100% 0, 100% 100%"));
  add("EDGE_CATCH_TOP", 412, 26, shape("#000", "0 0, 100% 0, 100% 100%"));
  add("EDGE_CATCH_END", 412, 26, shape("#000", "0 0, 100% 100%, 0 100%"));
  add("SHEET_SERVER", 412, 843, shape(GOLD, "0 30px, 100% 0, 100% 100%, 0 100%") +
    `<div style="position:absolute;left:0;top:8px;width:412px;height:835px;background:#120C24;clip-path:polygon(0 30px, 100% 0, 100% 100%, 0 100%)"></div>`);

  const shade = (name, w, h, gradient) => add(name, w, h, fill(`background:${gradient}`), { scale: 1, colors: 256 });
  shade("SHADE_HERO", 412, 601, "linear-gradient(180deg, rgba(0,0,0,.66) 0, rgba(0,0,0,0) 104px, rgba(0,0,0,0) 236px, rgba(0,0,0,.78) 392px, #000 566px)");
  shade("SHADE_STORY", 412, 291, "linear-gradient(180deg, rgba(0,0,0,.72) 0, rgba(0,0,0,.1) 90px, rgba(0,0,0,0) 130px, #000 100%)");
  shade("SHADE_PATH", 412, 312, "linear-gradient(180deg, rgba(0,0,0,.6) 0, rgba(0,0,0,0) 90px, rgba(0,0,0,.1) 130px, #000 290px)");
  shade("SHADE_TV", 960, 424, "linear-gradient(90deg, #000 22%, rgba(0,0,0,.72) 42%, rgba(0,0,0,0) 72%), linear-gradient(180deg, rgba(0,0,0,.7) 0, rgba(0,0,0,0) 90px, rgba(0,0,0,0) 64%, #000 100%)");
  shade("SHADE_PATH_TV", 960, 356, "linear-gradient(90deg, #000 34%, rgba(0,0,0,.5) 52%, rgba(0,0,0,0) 78%), linear-gradient(180deg, rgba(0,0,0,0) 50%, #000 100%)");

  const button = (name, w, h, color, k) => add(name, w, h, shape(color, slant(k)), { colors: 16 });
  button("BTN_GOLD_232", 232, 50, GOLD, 16);
  button("BTN_GOLD_380", 380, 50, GOLD, 16);
  button("BTN_GOLD_160", 160, 48, GOLD, 14);
  button("BTN_GOLD_176", 176, 46, GOLD, 14);
  button("BTN_BLACK_246", 246, 52, "#000", 16);
  button("BTN_WHITE_124", 124, 52, "#fff", 16);
  button("BTN_BLACK_166", 166, 48, "#000", 14);
  button("BTN_DARK_176", 176, 44, "#2A2147", 14);
  button("BTN_DARK_122", 122, 46, "#000", 14); // "Otra pelea", negro en el dibujo
  button("BTN_GOLD_TV", 142, 46, GOLD, 15);
  button("BTN_DARK_TV", 178, 46, "#2A2147", 15);
  add("CHIP_SERVER_TV", 210, 40, shape("#000", slant(12)), { colors: 16 });
  add("CHIP_SERVER", 204, 44, shape("#000", tail(13)), { colors: 16 });
  add("BACK", 62, 44, shape("#000", tail(13)) +
    `<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" style="position:absolute;left:16px;top:11px"><path d="M19 11H4M10 4.5 3.5 11l6.500 6.500"/></svg>`);
  add("TAG_GOLD", 70, 26, shape(GOLD, tail(10)), { colors: 16 });
  add("TAG_BLACK", 84, 26, shape("#000", tail(9)), { colors: 16 });
  for (const [c, color] of Object.entries({ GOLD, DARK: "#1B1530", BLACK: "#000", WHITE: "#fff" })) {
    add(`CAP_L_${c}`, 10, 44, shape(color, "10px 0, 10px 100%, 0 100%"), { colors: 16 });
    add(`CAP_R_${c}`, 10, 44, shape(color, "0 0, 10px 0, 0 100%"), { colors: 16 });
  }

  const LEAN = Math.tan((26 * Math.PI) / 180), lean = (h) => h * LEAN;
  for (let k = 0; k <= 20; k++) {
    const inner = 250 - lean(10);
    add(`BAR_${k}`, 250, 10, `<div style="position:absolute;left:${lean(10) / 2}px;top:0;width:${inner}px;height:10px;transform:skewX(-26deg);background:#3A2E63"><div style="width:${k * 5}%;height:10px;background:${GOLD}"></div></div>`, { colors: 16 });
  }
  for (let n = 3; n <= 20; n++) {
    // una barrita de una fila de n en 372 con hueco de 4 (dibujo Camino), con la inclinación dentro de la caja
    const w = Math.round((372 - 4 * (n - 1)) / n);
    for (const [state, color] of [["ON", GOLD], ["OFF", "#3A2E63"]])
      add(`TICK_${state}_${n}`, w, 10, shape(color, slant(lean(10))), { colors: 16 });
  }

  const podium = (name, w, h, bg, size, n) => add(name, w, h,
    `<div style="position:absolute;inset:0;background:${bg};color:#000;display:flex;align-items:center;justify-content:center;font:italic 900 ${size}px/1 Kanit">${n}</div>`, { scale: 3, colors: 32 });
  podium("POD_1", 136, 92, GOLD, 84, 1);
  podium("POD_2", 116, 62, LILA, 54, 2);
  podium("POD_3", 116, 40, "#6FA8FF", 38, 3);
  // 30x22 en total, inclinación de 14 grados incluida
  const step = (name, bg, label) => add(name, 30, 22, shape(bg, slant(22 * Math.tan((14 * Math.PI) / 180))) +
    `<div style="position:absolute;inset:0;color:#000;text-align:center;font:italic 800 16px/22px Kanit,Arial,sans-serif;transform:skewX(-14deg)">${label}</div>`, { scale: 3, colors: 16 });
  step("STEP_OK", GOLD, "✓");
  for (let n = 1; n <= 20; n++) { step(`STEP_${n}`, GOLD, n); step(`STEP_N_${n}`, LILA, n); }

  // Celular: cada tramo ocupa los 412 de ancho; x0 y x1 son los centros de arriba y de abajo (Camino.dc.html).
  const segment = (name, x0, x1, h, [color, dash]) =>
    add(name, 412, h, road(412, h, [x0, 0], [x1, h], color, dash), { colors: 32, x0, x1 });
  [[288, 112, 148], [172, 288], [92, 172], [210, 92], [318, 210], [288, 318]].forEach(([a, b, h = 122], i) => segment(`ROAD_UP_${i}`, a, b, h, LIT));
  [[112, 288, 164], [288, 316], [316, 196], [196, 92], [92, 152], [152, 288]].forEach(([a, b, h = 122], i) => segment(`ROAD_DN_${i}`, a, b, h, DARK));
  // TV (CaminoTV.dc.html): tramos sueltos entre centros. Paradas cada 112 alternando y 404/376; la actual en 386, a 134.
  // y0 e y1 son los centros (izquierdo y derecho) dentro de la caja, que es el alto justo del trazo.
  const tv = (name, w, from, to, [color, dash]) => {
    const y0 = from - Math.min(from, to) + 18, y1 = to - Math.min(from, to) + 18, h = Math.abs(to - from) + 36;
    add(name, w, h, road(w, h, [0, y0], [w, y1], color, dash, true, 36), { colors: 32, y0, y1 });
  };
  for (const [state, paint, c, d] of [["UP", LIT, [404, 386], [376, 386]], ["DN", DARK, [386, 404], [386, 376]]]) {
    tv(`ROAD_TV_${state}_A`, 112, 404, 376, paint);
    tv(`ROAD_TV_${state}_B`, 112, 376, 404, paint);
    tv(`ROAD_TV_${state}_C`, 134, ...c, paint);
    tv(`ROAD_TV_${state}_D`, 134, ...d, paint);
  }

  const ring = (name, d, rings) => {
    const out = rings.at(-1)[0];
    add(name, d + 2 * out, d + 2 * out, `<div style="position:absolute;left:${out}px;top:${out}px;width:${d}px;height:${d}px;border-radius:50%;box-shadow:${rings.map(([r, c]) => `0 0 0 ${r}px ${c}`).join(",")}"></div>`, { colors: 32 });
  };
  ring("RING_DONE", 82, [[5, GOLD]]);
  ring("RING_NEXT", 82, [[5, "#4B3C7D"]]);
  ring("RING_NOW", 136, [[6, "#000"], [13, GOLD]]);
  add("VEIL_DONE", 82, 82, fill("border-radius:50%;background:rgba(0,0,0,.34)"), { colors: 32 });

  // Marco dorado de la celda elegida: el recorte de fuera menos el hueco (a 4 px) donde va la foto.
  const frame = (name, h, w = 90, k = 18, i = 4) => add(name, w, h, svg(w, h, `<path fill="${GOLD}" fill-rule="evenodd" d="M${k} 0H${w}L${w - k} ${h}H0ZM${i + k - 1} ${i}H${w - i}L${w - i - k + 1} ${h - i}H${i}Z"/>`), { colors: 16 });
  frame("FRAME_THUMB", 96);
  frame("FRAME_FACE", 98);
  frame("FRAME_THUMB_TV", 118, 106, 21, 5);
  frame("FRAME_FOCUS_FACE_TV", 124, 106, 21, 5);
  // Las tres rondas del duelo (Main.dc.html: marcas de 26x12 cada 30, borde de 2): doradas hasta la que va.
  for (const round of [1, 2, 3])
    add(`DUEL_TICKS_${round}`, 98, 16, [1, 2, 3].map((n) =>
      `<span style="position:absolute;left:${6 + (n - 1) * 30}px;top:2px;width:26px;height:12px;transform:skewX(-26deg);background:${n <= round ? GOLD : "#fff"};box-shadow:0 0 0 2px #000"></span>`).join(""), { scale: 3, colors: 32 });
  for (const [name, color] of [["PLAY", "#000"], ["PLAY_WHITE", "#fff"]])
    add(name, 15, 17, svg(15, 17, `<path d="M1 0 15 8.5 1 17z" fill="${color}"/>`), { scale: 3, colors: 16 });
  add("ICON_MENU", 24, 24, svg(24, 24, `<path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`), { scale: 3, colors: 16 });
  add("WHITE", 16, 16, fill("background:#fff"));
  add("PITCH", 380, 214, svg(380, 214, `<path d="M0 40h380v174H0z" fill="#1F8A3B"/><path d="M0 40h380v18H0zM0 82h380v24H0zM0 134h380v34H0z" fill="#2A9C49"/><path d="M0 0h380v40H0z" fill="#141033"/><path d="M0 32h380v8H0z" fill="${LILA}"/><g fill="none" stroke="#fff" stroke-width="3"><path d="M190 40v174M-60 214 40 40M440 214 340 40"/><ellipse cx="190" cy="118" rx="62" ry="30"/></g><circle cx="222" cy="126" r="5" fill="#fff"/><g fill="#E3262E"><circle cx="150" cy="96" r="7"/><circle cx="238" cy="112" r="8"/><circle cx="96" cy="150" r="9"/></g><g fill="#0C5A2A"><circle cx="205" cy="140" r="9"/><circle cx="282" cy="92" r="7"/><circle cx="176" cy="74" r="6"/></g>`), { colors: 32 });
  add("MATCH", 380, 132, fill(`background:linear-gradient(101deg, ${VIOLET} 0 50%, ${BLUE} 50% 100%)`));
  add("MATCH_TIME", 148, 72, shape("#000", slant(14)), { colors: 16 });
  return P;
}

// ---------------------------------------------------------------- el navegador

async function openBrowser(html) {
  const exe = process.env.CHROME ?? ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome"].find(existsSync);
  if (!exe) throw new Error("no encuentro Edge ni Chrome: pon CHROME=<ruta>");
  const profile = mkdtempSync(join(tmpdir(), "torneo-art-"));
  const page = join(profile, "p.html");
  writeFileSync(page, html);
  const child = spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "--force-color-profile=srgb", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const url = await new Promise((ok, fail) => {
    let log = "";
    child.on("error", fail);
    child.on("exit", () => fail(new Error("el navegador se cerró al arrancar")));
    child.stderr.on("data", (d) => { log += d; const m = /DevTools listening on (ws:\S+)/.exec(log); if (m) ok(m[1]); });
  });
  const ws = new WebSocket(url);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  const waiting = new Map();
  let id = 0, session;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data), w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    m.error ? w.fail(new Error(m.error.message)) : w.ok(m.result);
  };
  const send = (method, params = {}) => new Promise((ok, fail) => {
    waiting.set(++id, { ok, fail });
    ws.send(JSON.stringify({ id, method, params, sessionId: session }));
  });
  const run = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const close = async () => {
    const gone = new Promise((ok) => child.once("exit", ok));
    session = undefined;
    await send("Browser.close").catch(() => child.kill());
    await gone;
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* el perfil temporal puede seguir tomado en Windows */ }
  };
  session = (await send("Target.attachToTarget", { targetId: (await send("Target.getTargets")).targetInfos.find((t) => t.type === "page").targetId, flatten: true })).sessionId;
  await send("Page.enable");
  await send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
  await send("Page.navigate", { url: pathToFileURL(page).href });
  await run("new Promise((ok) => (document.readyState === 'complete' ? ok() : addEventListener('load', ok)))");
  await run("Promise.all([...document.fonts].map((f) => f.load())).then(() => true)");
  return { send, run, close };
}

async function render() {
  const face = (weight, file) => `@font-face{font-family:Kanit;font-style:italic;font-weight:${weight};src:url(data:font/ttf;base64,${readFileSync(join(ROOT, "art", "fonts", file)).toString("base64")})}`;
  const browser = await openBrowser(`<!doctype html><meta charset="utf-8"><style>${face(800, "Kanit-ExtraBoldItalic.ttf")}${face(900, "Kanit-BlackItalic.ttf")}html,body{margin:0;background:transparent}#box{position:relative;overflow:hidden}</style><body><div id="box"></div>`);
  try {
    // La caja de un letrero: su avance (o la tinta si sobresale) y su línea (crecida parejo si la tinta no cabe).
    const measure = (spec) => browser.run(`(() => { const [es, en, weight, size, line, , stroke = 0] = ${JSON.stringify(spec)};
      const c = document.createElement("canvas").getContext("2d"); c.font = "italic " + weight + " " + size + "px Kanit";
      let w = 0, extra = 0, x = 0;
      for (const t of [es, en].filter(Boolean)) {
        const m = c.measureText(t), base = (line - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
        x = Math.max(x, stroke / 2, Math.ceil(m.actualBoundingBoxLeft + stroke / 2));
        w = Math.max(w, m.width + stroke / 2, m.actualBoundingBoxRight + stroke / 2);
        extra = Math.max(extra, Math.ceil(m.actualBoundingBoxAscent + stroke / 2 - base), Math.ceil(base + m.actualBoundingBoxDescent + stroke / 2 - line));
      }
      return { w: Math.ceil(w + x), h: line + 2 * extra, x, y: extra }; })()`);

    const pieces = [];
    for (const [name, spec] of Object.entries({ ...LETTERS, ...NUMBERS })) {
      const [es, en, weight, size, line, color = "#fff", stroke] = spec;
      const { w, h, x, y } = await measure(spec);
      const html = (t) => textDiv(t, weight, size, line, color, stroke, x, y);
      pieces.push({ name, w, h, html: html(es), en: en && html(en), scale: 3, colors: stroke ? 32 : 16 });
    }
    for (const [name, p] of Object.entries(shapes())) pieces.push({ name, ...p });

    rmSync(ART_DIR, { recursive: true, force: true });
    mkdirSync(ART_DIR, { recursive: true });
    const meta = {};
    // Una sola captura por escala, con las piezas en estantes, y el recorte de cada una aquí.
    for (const scale of new Set(pieces.map((p) => p.scale))) {
      const cells = pieces.filter((p) => p.scale === scale)
        .flatMap((p) => [[p.name, p.html, p], ...(p.en ? [[p.name + ".en", p.en, p]] : [])])
        .sort((a, b) => b[2].h - a[2].h);
      let x = 0, y = 0, row = 0;
      const placed = cells.map(([file, html, p]) => {
        const w = Math.ceil(p.w), h = Math.ceil(p.h);
        if (x + w > 1000) { x = 0; y += row + 2; row = 0; }
        const cell = { file, html, p, x, y };
        x += w + 2;
        row = Math.max(row, h);
        return cell;
      });
      const height = y + row;
      await browser.send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 900, deviceScaleFactor: scale, mobile: false });
      const body = placed.map((c) => `<div style="position:absolute;left:${c.x}px;top:${c.y}px;width:${c.p.w}px;height:${c.p.h}px;overflow:hidden">${c.html}</div>`).join("");
      await browser.run(`new Promise((ok) => { const b = document.getElementById("box"); b.style.width = "1000px"; b.style.height = "${height}px"; b.innerHTML = ${JSON.stringify(body)}; requestAnimationFrame(() => requestAnimationFrame(ok)); })`);
      const shot = await browser.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1000, height, scale: 1 } });
      const sheet = decodePng(Buffer.from(shot.data, "base64"));
      if (sheet.w !== 1000 * scale || sheet.h !== height * scale) throw new Error(`captura de ${sheet.w}x${sheet.h}, esperaba ${1000 * scale}x${height * scale}`);
      for (const c of placed) {
        const w = Math.round(c.p.w * scale), h = Math.round(c.p.h * scale), rgba = Buffer.alloc(w * h * 4);
        for (let line = 0; line < h; line++) {
          const from = ((c.y * scale + line) * sheet.w + c.x * scale) * 4;
          sheet.rgba.copy(rgba, line * w * 4, from, from + w * 4);
        }
        writeFileSync(join(ART_DIR, c.file + ".png"), encodePng({ w, h, rgba }, c.p.colors));
      }
    }
    // El orden de art.json es el de declaración, no el de captura.
    for (const { name, w, h, en, x0, x1, y0, y1 } of pieces) meta[name] = { w, h, ...(en ? { en: true } : {}), x0, x1, y0, y1 };
    writeFileSync(join(ART_DIR, "art.json"), "{\n" + Object.entries(meta).map(([k, v]) => `  "${k}": ${JSON.stringify(v)}`).join(",\n") + "\n}\n");
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes("--pack")) await render();
  writeFileSync(OUT, pack());
  const files = readdirSync(ART_DIR).filter((f) => f.endsWith(".png"));
  console.log(`${files.length} piezas, torneoArt.js ${Buffer.byteLength(readFileSync(OUT))} bytes`);
}
