// Las imágenes con forma del Inicio "El torneo": el MISMO CSS del dibujo, capturado a 2x con fondo transparente, en WebP.
// Un solo Chrome/Edge sin ventana para todo el lote (protocolo de depuración, con el WebSocket de Node).
//   node scripts/torneo-img.mjs <jobs.json> <dir de salida> [<dir de imágenes anteriores>]
// Job: { name, kind: "thumb" | "face" | "band" | "page" | "carta" | "saga" | "sagacard" | "ficha", title?, n?, nota?, fama?, min?, src?, pos?, tint?: "n" | "g", lang?, items?: [{ src, title, eps }] }
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SIZE = { thumb: [90, 96], face: [90, 98], band: [412, 330], page: [380, 540], carta: [220, 250], saga: [122, 144], ficha: [430, 208], sagacard: [128, 150] };
const BATCH = 40, SHEET = 1240;

// Las dos tintas: [gris 0..1, color].
const TINTS = {
  n: [[0, "000000"], [1, "EFEFEF"]], // blanco y negro: iguala fotos de fondos distintos y deja el dorado para la elegida
  g: [[0, "0A0400"], [0.45, "C47000"], [0.76, "FFC92E"], [1, "FFF8DE"]],
};

// Viñetas de la página de anime (constante V de TorneoAbajo.dc.html).
const V = [
  { x: 0, y: 0, w: 380, h: 200, pos: "50% 40%", cx: 12, cy: 12, out: [[0, 0], [380, 0], [380, 166], [0, 196]], in: [[3, 3], [377, 3], [377, 163], [3, 193]] },
  { x: 0, y: 186, w: 212, h: 196, pos: "46% 50%", cx: 12, cy: 324, out: [[0, 206], [208, 189], [176, 380], [0, 380]], in: [[3, 209], [204, 193], [173, 377], [3, 377]] },
  { x: 184, y: 172, w: 196, h: 210, pos: "52% 50%", cx: 236, cy: 324, out: [[218, 188], [380, 175], [380, 380], [186, 380]], in: [[221, 191], [377, 178], [377, 377], [190, 377]] },
  { x: 0, y: 388, w: 380, h: 152, pos: "50% 42%", cx: 12, cy: 478, out: [[0, 390], [380, 390], [380, 540], [0, 540]], in: [[3, 393], [377, 393], [377, 537], [3, 537]] },
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const poly = (l) => `polygon(${l.map(([x, y]) => `${x}px ${y}px`).join(",")})`;
const CELL_OUT = "polygon(18px 0, 100% 0, calc(100% - 18px) 100%, 0 100%)";
const CELL_IN = "polygon(17px 0, 100% 0, calc(100% - 17px) 100%, 0 100%)";
const cell = (src, pos, filter, tint) => `<div style="position:absolute;inset:0;background:#000;clip-path:${CELL_OUT}"><img ${tint ? `data-tint="${tint}" ` : ""}src="${src}" style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;object-position:${pos};clip-path:${CELL_IN};filter:${filter}"></div>`;

// Kino recorta centrado: el encuadre del dibujo va horneado.
const cover = (j, data) => `<img src="${data(j.src)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${j.pos} 0">`;

// Título y barras de la TV (TorneoTV.dc.html), pegados abajo. Sin duración conocida no hay barra «Dura»; fuera de tendencia, tampoco «Fama».
function ficha(j) {
  const en = j.lang === "en";
  const bars = [[en ? "Score" : "Nota", j.nota * 10, j.nota.toFixed(1)]];
  if (j.fama) bars.push([en ? "Rank" : "Fama", 104 - j.fama * 4, (en ? "#" : "n.º ") + j.fama]);
  if (j.min) bars.push([en ? "Runtime" : "Dura", j.min / 1.8, `${Math.floor(j.min / 60)} h${j.min % 60 ? " " + (j.min % 60) : ""}`]);
  return `<div style="position:absolute;left:0;bottom:0;width:430px;display:flex;flex-direction:column;gap:14px;color:#fff"><h1 data-fit style="margin:0;font-size:42px;line-height:45px;font-weight:900;text-wrap:balance">${esc(j.title)}</h1><div style="display:flex;flex-direction:column;gap:7px;width:372px">`
    + bars.map(([name, w, val]) => `<div style="display:grid;grid-template-columns:46px minmax(0,1fr) 66px;align-items:center;gap:12px;font-size:15px;line-height:19px"><span>${name}</span><span style="display:block;height:11px;transform:skewX(-26deg);background:#3A2E63"><span style="display:block;height:11px;width:${Math.max(0, Math.min(100, w))}%;background:#FFC92E"></span></span><span style="font-weight:700;text-align:right">${val}</span></div>`).join("")
    + "</div></div>";
}

// Corre en la página: un título que no cabe en dos líneas baja a 34/38 (y ahí se corta en la segunda).
function fitTitles() {
  for (const h of document.querySelectorAll("h1[data-fit]")) {
    if (h.offsetHeight <= 90) continue;
    Object.assign(h.style, { fontSize: "34px", lineHeight: "38px", display: "-webkit-box", webkitBoxOrient: "vertical", webkitLineClamp: "2", overflow: "hidden" });
  }
}

// Tarjeta de «Modo historia» (TorneoAbajo.dc.html) sin el borde: los 3 px quedan libres para el marco de la vista.
const sagacard = (j, data) => `<img src="${data(j.src)}" style="position:absolute;left:3px;top:3px;width:122px;height:144px;object-fit:cover;object-position:${j.pos} 0"><span style="position:absolute;left:3px;right:3px;bottom:3px;height:104px;background:linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,.94) 70%)"></span><span style="position:absolute;left:11px;right:6px;bottom:10px;color:#fff;font-size:15px;line-height:18px;font-weight:700"><span style="display:block;font-family:Kanit,Arial,sans-serif;font-style:italic;font-weight:900;font-size:34px;line-height:34px;color:#FFC92E">${j.n}</span>${esc(j.title)}</span>`;

const DRAW = {
  ficha,
  sagacard,
  carta: cover,
  saga: cover,
  thumb: (j, data) => cell(data(j.src), "50% 30%", "none"),
  face: (j, data) => cell(data(j.src), "50% 18%", "none", j.tint),
  band: (j, data) => `<div style="position:absolute;left:0;top:0;width:412px;height:330px;background:#FFC92E;clip-path:polygon(0 40px,100% 0,100% 100%,0 100%)"></div><img data-tint="g" src="${data(j.src)}" style="position:absolute;left:150px;top:0;width:262px;height:330px;object-fit:cover;object-position:50% 12%;clip-path:polygon(74px 22px,100% 0,100% 100%,0 100%)"><div style="position:absolute;left:16px;top:66px;width:190px;color:#000;font-family:Kanit,Arial,sans-serif;font-style:italic;font-weight:900;font-size:${j.title.length > 9 ? 42 : 50}px;line-height:.98">${esc(j.title)}</div>`,
  page: (j, data) => j.items.slice(0, 4).map((it, i) => {
    const v = V[i];
    const sub = `${it.eps} ${j.lang === "en" ? (it.eps === 1 ? "episode" : "episodes") : it.eps === 1 ? "capítulo" : "capítulos"}`;
    return `<div style="position:absolute;left:0;top:0;width:380px;height:540px;background:#000;clip-path:${poly(v.out)}"><span style="position:absolute;inset:0;clip-path:${poly(v.in)}"><img src="${data(it.src)}" style="position:absolute;left:${v.x}px;top:${v.y}px;width:${v.w}px;height:${v.h}px;object-fit:cover;object-position:${v.pos}"></span><span style="position:absolute;left:${v.cx}px;top:${v.cy}px;padding:5px 10px;background:#fff;color:#000;border:3px solid #000;font-size:15px;line-height:18px;font-weight:900">${esc(it.title)}<span style="display:block;font-size:13px;line-height:17px;font-weight:500">${esc(sub)}</span></span></div>`;
  }).join(""),
};

// Corre en la página: gris, autocontraste 1 %, contraste 1.12 y el mapa a dos tintas, sobre un recorte 3:4 del retrato.
function tintAll(tints) {
  return Promise.all([...document.querySelectorAll("img[data-tint]")].map(async (img) => {
    await img.decode();
    const c = document.createElement("canvas"); c.width = 330; c.height = 440;
    const g = c.getContext("2d");
    const k = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
    g.drawImage(img, (c.width - w) / 2, (c.height - h) * 0.25, w, h);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data, n = p.length / 4;
    const gray = new Uint8Array(n), hist = new Array(256).fill(0);
    for (let i = 0; i < n; i++) { gray[i] = (p[4 * i] * 299 + p[4 * i + 1] * 587 + p[4 * i + 2] * 114) / 1000; hist[gray[i]]++; }
    let lo = 0, hi = 255;
    for (let s = 0; lo < 255 && (s += hist[lo]) <= n * 0.01; lo++);
    for (let s = 0; hi > 0 && (s += hist[hi]) <= n * 0.01; hi--);
    const auto = (v) => Math.max(0, Math.min(255, hi > lo ? ((v - lo) * 255) / (hi - lo) : v));
    let mean = 0;
    for (let v = 0; v < 256; v++) mean += auto(v) * hist[v];
    mean = Math.round(mean / n);
    const stops = tints[img.dataset.tint].map(([at, hex]) => [at, [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))]);
    const lut = Array.from({ length: 256 }, (_, v) => {
      const t = Math.max(0, Math.min(255, mean + 1.12 * (auto(v) - mean))) / 255;
      let i = 1; while (i < stops.length - 1 && t > stops[i][0]) i++;
      const [a, ca] = stops[i - 1], [b, cb] = stops[i], f = (t - a) / (b - a);
      return [...ca.map((x, j) => Math.round(x + (cb[j] - x) * f)), 255];
    });
    for (let i = 0; i < n; i++) p.set(lut[gray[i]], 4 * i);
    g.putImageData(d, 0, 0);
    img.src = c.toDataURL("image/png");
    await img.decode();
  }));
}

const browserPath = () => process.env.CHROME || (process.platform === "win32" ? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" : "/usr/bin/google-chrome");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openBrowser(dir) {
  const proc = spawn(browserPath(), ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--remote-debugging-port=0", "--user-data-dir=" + join(dir, "profile"), "about:blank"], { stdio: "ignore" });
  let failed = null;
  proc.on("error", (e) => { failed = e; });
  let port = "";
  for (let i = 0; i < 300 && !port; i++) {
    if (failed) throw failed;
    try { port = readFileSync(join(dir, "profile", "DevToolsActivePort"), "utf8").split("\n")[0].trim(); } catch (_) { /* aún no */ }
    if (!port) await sleep(100);
  }
  let page = null;
  for (let i = 0; i < 100 && port && !page; i++) {
    page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
    if (!page) await sleep(100);
  }
  if (!page) { proc.kill(); throw new Error("el navegador no abrió"); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("sin conexión con el navegador")); });
  let next = 0;
  const waiting = new Map(), events = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const w = waiting.get(d.id); waiting.delete(d.id); if (w) d.error ? w.rej(new Error(d.error.message)) : w.res(d.result); }
    else events.get(d.method)?.();
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++next;
    const timer = setTimeout(() => rej(new Error("el navegador no respondió: " + method)), 60000);
    waiting.set(id, { res: (v) => { clearTimeout(timer); res(v); }, rej: (e) => { clearTimeout(timer); rej(e); } });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const once = (method) => new Promise((res) => events.set(method, res));
  const close = async () => {
    const gone = new Promise((res) => proc.once("exit", res));
    try { await send("Browser.close"); } catch (_) { proc.kill(); }
    ws.close();
    await Promise.race([gone, sleep(3000)]);
  };
  return { send, once, close };
}

/** `src` (https, data: o ruta local) -> data: URL, o null si no se pudo bajar (3 intentos: un corte suelto deja un hueco). */
async function dataUrl(src, fetchImpl, tries = 3) {
  if (src.startsWith("data:")) return src;
  try {
    if (!src.startsWith("http")) return "data:image/jpeg;base64," + readFileSync(src).toString("base64");
    const r = await fetchImpl(src, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(String(r.status));
    return `data:${r.headers.get("content-type") || "image/jpeg"};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
  } catch (_) { return tries > 1 ? dataUrl(src, fetchImpl, tries - 1) : null; }
}

/** Luminancia media (0..255) de la zona del texto de «Ponte al día» (x 16..240, y 20..110 de la foto recortada a 412x326), o null. */
export async function lumaOf(src, { fetch: fetchImpl = globalThis.fetch } = {}) {
  const data = await dataUrl(src, fetchImpl); // como data: el canvas no queda bloqueado
  if (!data) return null;
  const dir = mkdtempSync(join(tmpdir(), "veg-img-"));
  let browser = null;
  try {
    browser = await openBrowser(dir);
    const ran = await browser.send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `(${textZone})(${JSON.stringify(data)})` });
    return typeof ran.result?.value === "number" ? ran.result.value : null;
  } finally {
    if (browser) await browser.close();
    drop(dir);
  }
}

// Corre en la página.
async function textZone(data) {
  const img = new Image();
  img.src = data;
  await img.decode();
  const c = document.createElement("canvas"); c.width = 412; c.height = 326;
  const g = c.getContext("2d");
  const k = Math.max(412 / img.naturalWidth, 326 / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
  g.drawImage(img, (412 - w) / 2, (326 - h) / 2, w, h);
  const p = g.getImageData(16, 20, 224, 90).data;
  let sum = 0;
  for (let i = 0; i < p.length; i += 4) sum += (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000;
  return sum / (p.length / 4);
}

const drop = (dir) => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (_) { /* el perfil sigue tomado: queda en temp */ } };

/** Escribe cada job en outDir (copia la de prevDir si ya existe). -> Set con los nombres que quedaron. */
export async function renderImages({ jobs, outDir, prevDir = null, fetch: fetchImpl = globalThis.fetch, log = () => {}, open = openBrowser }) {
  mkdirSync(outDir, { recursive: true });
  const done = new Set(), todo = [];
  for (const job of new Map(jobs.map((j) => [j.name, j])).values()) {
    const old = prevDir && join(prevDir, job.name);
    if (old && existsSync(old)) { copyFileSync(old, join(outDir, job.name)); done.add(job.name); } else todo.push(job);
  }
  if (!todo.length) return done;
  const dir = mkdtempSync(join(tmpdir(), "veg-img-"));
  let browser = null;
  try {
    browser = await open(dir);
    await browser.send("Page.enable");
    await browser.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
    const lots = [];
    for (let at = 0; at < todo.length; at += BATCH) lots.push(todo.slice(at, at + BATCH));
    for (const lot of lots) { // crece: un lote que sale mal se repite de a una imagen, y solo se pierde la dañada
      const pieces = [];
      let x = 0, y = 0, row = 0;
      for (const job of lot) {
        const srcs = job.kind === "page" ? job.items.map((i) => i.src) : job.src ? [job.src] : []; // la ficha es solo texto
        const loaded = new Map();
        for (const s of srcs) loaded.set(s, await dataUrl(s, fetchImpl));
        if ([...loaded.values()].includes(null)) { log(`imagen sin fuente: ${job.name}`); continue; }
        const [w, h] = SIZE[job.kind];
        if (x + w > SHEET) { x = 0; y += row + 4; row = 0; }
        pieces.push({ name: job.name, x, y, w, h, html: DRAW[job.kind](job, (s) => loaded.get(s)) });
        x += w + 4;
        row = Math.max(row, h);
      }
      if (!pieces.length) continue;
      const height = y + row;
      const file = join(dir, "sheet.html");
      writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Kanit:ital,wght@1,900&family=Roboto:wght@400;500;700;900&display=swap"><style>html,body{margin:0;background:transparent;font-family:Roboto,Arial,sans-serif}</style></head><body>`
        + pieces.map((p) => `<div style="position:absolute;left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;overflow:hidden">${p.html}</div>`).join("")
        + "</body></html>");
      await browser.send("Emulation.setDeviceMetricsOverride", { width: SHEET, height, deviceScaleFactor: 2, mobile: false });
      const loadedPage = browser.once("Page.loadEventFired");
      await browser.send("Page.navigate", { url: pathToFileURL(file).href });
      await loadedPage;
      const ran = await browser.send("Runtime.evaluate", { awaitPromise: true, expression: `(${tintAll})(${JSON.stringify(TINTS)}).then(() => document.fonts.ready).then(() => document.fonts.load("italic 900 20px Kanit")).then((l) => { if (!l.length) throw new Error("sin letras"); }).then(${fitTitles}).then(() => Promise.all([...document.images].map((i) => i.decode()))).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))` });
      if (ran.exceptionDetails) {
        if (lot.length > 1) lots.push(...lot.map((job) => [job]));
        else log(`imagen dañada o sin letra, queda para la próxima corrida: ${lot[0].name}`);
        continue;
      }
      for (const p of pieces) {
        const shot = await browser.send("Page.captureScreenshot", { format: "webp", quality: 85, captureBeyondViewport: true, clip: { x: p.x, y: p.y, width: p.w, height: p.h, scale: 1 } });
        writeFileSync(join(outDir, p.name), Buffer.from(shot.data, "base64"));
        done.add(p.name);
      }
    }
  } finally {
    if (browser) await browser.close();
    drop(dir);
  }
  return done;
}

if (process.argv[1] && process.argv[1].endsWith("torneo-img.mjs")) {
  const [jobsFile, outDir, prevDir] = process.argv.slice(2);
  if (!jobsFile || !outDir) { console.error("usage: node scripts/torneo-img.mjs <jobs.json> <out dir> [<prev img dir>]"); process.exit(2); }
  const done = await renderImages({ jobs: JSON.parse(readFileSync(jobsFile, "utf8")), outDir, prevDir, log: (s) => console.log(s) });
  console.log(`${done.size} imágenes en ${outDir}`);
}
