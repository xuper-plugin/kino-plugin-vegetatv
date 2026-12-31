// src/store.js
var SOFT_CAP = 200 * 1024;
var CLASSES = {
  servers: { match: (k) => k === "srvs" || k === "vcode", budget: 8 * 1024, keep: true },
  // The person's choices: nothing else can evict them (they used to share the 2 KB "misc" class with avail:v1 and the health
  // result, and about 13 plays were enough to push srvChosen:v1 out).
  prefs: { match: (k) => k === "srvChosen:v1" || k === "browseTab" || k === "browseLang" || k === "seed:v1" || k === "pin1", budget: 256, keep: true },
  health: { match: (k) => k === "health:v1", budget: 3 * 1024, keep: true },
  panels: { match: (k) => k === "panels:v1", budget: 4 * 1024, keep: true },
  acct: { match: (k) => k === "acct:v1", budget: 2 * 1024, keep: true },
  // The live failover's last switch (live:v1): the account it moved a channel to survives a runtime restart.
  live: { match: (k) => k === "live:v1", budget: 512, keep: true },
  // Which server has which title (the "Servidor" menu's learning): its own class, trimmed by bytes in catalog.js.
  avail: { match: (k) => k === "avail:v1", budget: 16 * 1024 },
  cats: { match: (k) => k.startsWith("cats:"), budget: 60 * 1024 },
  hero: { match: (k) => k.startsWith("vinfo:"), budget: 30 * 1024 },
  hist: { match: (k) => k.startsWith("searchHist:"), budget: 10 * 1024 },
  recent: { match: (k) => k.startsWith("recent:"), budget: 30 * 1024, keep: true },
  idx: { match: (k) => k.startsWith("idx:"), budget: 6 * 1024 },
  tmdb: { match: (k) => k.startsWith("tmdb:"), budget: 24 * 1024 },
  // Snapshots de las pestañas (Inicio/Películas/Series/En vivo, una entrada por servidor+pestaña+idioma): pintan al instante al reabrir.
  homeSnap: { match: (k) => k.startsWith("homeSnap:"), budget: 24 * 1024 },
  // El Inicio del torneo (una copia, del último servidor) y lo que la persona ya vio de las colecciones.
  torneo: { match: (k) => k.startsWith("torneo:"), budget: 48 * 1024 },
  vistas: { match: (k) => k.startsWith("vistas:"), budget: 12 * 1024, keep: true },
  football: { match: (k) => k === "football:v1", budget: 16 * 1024 },
  misc: { match: () => true, budget: 2 * 1024 }
};
var ORDER = ["servers", "prefs", "health", "panels", "acct", "live", "avail", "cats", "hero", "hist", "recent", "idx", "tmdb", "homeSnap", "torneo", "vistas", "football", "misc"];
var IDX = "_idx";
var TOUCH_MS = 60 * 60 * 1e3;
var IDX_REFRESH_MS = 10 * 60 * 1e3;
var classOf = (key) => ORDER.find((c) => CLASSES[c].match(key));
function utf8Len(s) {
  let n = 0;
  const str3 = String(s);
  for (let i = 0; i < str3.length; i++) {
    const c = str3.charCodeAt(i);
    if (c < 128) n += 1;
    else if (c < 2048) n += 2;
    else if (c >= 55296 && c <= 56319) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}
function jsonSize(s) {
  const str3 = String(s);
  let n = utf8Len(str3) + 2;
  for (let i = 0; i < str3.length; i++) {
    const c = str3.charCodeAt(i);
    if (c === 34 || c === 92 || c === 47 || c === 9 || c === 10 || c === 13 || c === 8 || c === 12) n += 1;
    else if (c < 32) n += 5;
  }
  return n;
}
var sizeOf = (key, value) => jsonSize(key) + jsonSize(value) + 2;
var mem = null;
function load() {
  let storage = null;
  try {
    storage = kino.storage;
  } catch (_) {
    storage = null;
  }
  if (mem && mem.storage === storage) return mem;
  let raw = {};
  try {
    const o = JSON.parse(storage.get(IDX) || "null");
    if (o && typeof o === "object" && !Array.isArray(o)) raw = o;
  } catch (_) {
    raw = {};
  }
  mem = { storage, idx: {}, dirty: false, keys: false, at: 0 };
  for (const k of Object.keys(raw)) {
    const e = raw[k];
    if (Array.isArray(e) && Number.isFinite(e[0]) && Number.isFinite(e[1])) mem.idx[k] = [e[0], e[1]];
    else mem.idx[k] = [Number(e) || 0, -1];
  }
  return mem;
}
function sync(m) {
  let keys = [];
  try {
    keys = m.storage.keys();
  } catch (_) {
    return m;
  }
  const present = new Set(keys);
  for (const k of Object.keys(m.idx)) if (!present.has(k)) {
    delete m.idx[k];
    m.dirty = true;
    m.keys = true;
  }
  for (const k of keys) {
    if (k === IDX) continue;
    const e = m.idx[k];
    if (e && e[1] >= 0) continue;
    let v = null;
    try {
      v = m.storage.get(k);
    } catch (_) {
      v = null;
    }
    if (v === null || v === void 0) continue;
    if (!e) m.keys = true;
    m.idx[k] = [e ? e[0] : 0, sizeOf(k, v)];
    m.dirty = true;
  }
  return m;
}
var idxText = (m) => JSON.stringify(m.idx);
function flush() {
  try {
    const m = mem;
    if (!m || !m.dirty) return;
    if (!m.keys && m.at && Date.now() - m.at < IDX_REFRESH_MS) return;
    let same2 = false;
    try {
      same2 = m.storage === kino.storage;
    } catch (_) {
      same2 = false;
    }
    if (!same2) return;
    m.storage.set(IDX, idxText(m));
    m.dirty = false;
    m.keys = false;
    m.at = Date.now();
  } catch (_) {
  }
}
function entries(m) {
  return Object.keys(m.idx).map((k) => ({ key: k, klass: classOf(k), bytes: m.idx[k][1], ts: m.idx[k][0] }));
}
function evict(m, list5, key) {
  try {
    m.storage.remove(key);
  } catch (_) {
  }
  delete m.idx[key];
  m.dirty = true;
  m.keys = true;
  const i = list5.findIndex((e) => e.key === key);
  if (i >= 0) list5.splice(i, 1);
}
function put(key, value) {
  try {
    const text3 = String(value);
    const klass = classOf(key);
    const need = sizeOf(key, text3);
    if (need > CLASSES[klass].budget) return false;
    const m = sync(load());
    let stored = null;
    try {
      stored = m.storage.get(key);
    } catch (_) {
      stored = null;
    }
    if (stored === text3) {
      const e = m.idx[key];
      if (!e || e[1] !== need || Date.now() - e[0] > TOUCH_MS) {
        m.idx[key] = [Date.now(), need];
        m.dirty = true;
      }
      return true;
    }
    const list5 = entries(m).filter((e) => e.key !== key);
    const oldest = (pred) => list5.filter(pred).sort((a, b) => a.ts - b.ts)[0];
    let used = list5.filter((e) => e.klass === klass).reduce((n, e) => n + e.bytes, 0);
    while (used + need > CLASSES[klass].budget) {
      const victim = oldest((e) => e.klass === klass);
      if (!victim) return false;
      used -= victim.bytes;
      evict(m, list5, victim.key);
    }
    let total = list5.reduce((n, e) => n + e.bytes, 0) + need + 2 + 32 * (list5.length + 1) + 512;
    while (total > SOFT_CAP) {
      const victim = oldest((e) => !CLASSES[e.klass].keep && e.klass !== klass) || oldest((e) => !CLASSES[e.klass].keep);
      if (!victim) return false;
      total -= victim.bytes + 32;
      evict(m, list5, victim.key);
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        m.storage.set(key, text3);
        if (!m.idx[key]) m.keys = true;
        m.idx[key] = [Date.now(), need];
        m.dirty = true;
        return true;
      } catch (_) {
        const victim = oldest((e) => !CLASSES[e.klass].keep);
        if (!victim) return false;
        evict(m, list5, victim.key);
      }
    }
    return false;
  } catch (_) {
    return false;
  }
}
function get(key) {
  try {
    return kino.storage.get(key);
  } catch (_) {
    return null;
  }
}
function remove(key) {
  try {
    kino.storage.remove(key);
  } catch (_) {
  }
  if (mem && mem.idx[key]) {
    delete mem.idx[key];
    mem.dirty = true;
    mem.keys = true;
  }
}

// src/homeFeed.js
var REPO = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-vegetatv/";
var DATA_BRANCH = "data";
var MAIN_BRANCH = "main";
var DATA_MISS_KEY = "feedData:v1";
var DATA_MISS_TTL_MS = 6 * 60 * 60 * 1e3;
var MIN_REQUEST_MS = 1e3;
var MAX_AGE_MS = 3 * 24 * 60 * 60 * 1e3;
var dataMissAt;
function dataMissing() {
  if (dataMissAt === void 0) {
    let o = null;
    try {
      o = JSON.parse(kino.storage.get(DATA_MISS_KEY) || "null");
    } catch (_) {
      o = null;
    }
    dataMissAt = o && typeof o.at === "number" ? o.at : 0;
  }
  const age = Date.now() - dataMissAt;
  return dataMissAt > 0 && age >= 0 && age < DATA_MISS_TTL_MS;
}
function noteDataMissing() {
  dataMissAt = Date.now();
  put(DATA_MISS_KEY, JSON.stringify({ at: dataMissAt }));
}
var canGunzip = () => {
  try {
    return typeof kino.crypto.gunzip === "function";
  } catch (_) {
    return false;
  }
};
function openBox(text3) {
  let box2 = null;
  try {
    box2 = JSON.parse(text3);
  } catch (_) {
    return null;
  }
  if (!box2 || typeof box2 !== "object" || box2.v !== 1 && box2.v !== 2 || typeof box2.iv !== "string" || typeof box2.data !== "string") return null;
  try {
    const opts = { key: kino.secret("feedKey"), iv: box2.iv, ivEncoding: "base64", data: box2.data };
    if (box2.v === 1) return JSON.parse(kino.crypto.decrypt("aes-256-gcm", opts));
    if (!canGunzip()) return null;
    return JSON.parse(kino.crypto.gunzip(kino.crypto.decrypt("aes-256-gcm", { ...opts, outputEncoding: "base64" })));
  } catch (_) {
    return null;
  }
}
var v2Path = (path) => path.replace(/\.enc\.json$/, ".v2.enc.json");
async function fetchSealed(path, v, accept, until) {
  const dataPath = canGunzip() ? v2Path(path) : path;
  const one = async (branch, file) => {
    const init = { headers: { Accept: "application/json" } };
    if (until) {
      const left = until - Date.now();
      if (left < MIN_REQUEST_MS) return { late: true };
      init.timeoutMs = left;
    }
    const r = await kino.fetch(`${REPO}${branch}/${file}?v=${v}`, init);
    if (!r.ok) {
      console.log("[dbg] feed: HTTP " + r.status + " " + branch + "/" + file.split("/")[0]);
      return { status: r.status };
    }
    const text3 = r.text();
    const d = openBox(text3);
    if (!d) {
      console.log("[dbg] feed: NO ABRE " + branch + "/" + file.split("/")[0]);
      return { status: r.status };
    }
    return { d, kb: Math.round(text3.length / 1024) };
  };
  if (!dataMissing()) {
    const a = await one(DATA_BRANCH, dataPath);
    if (a.d) return accept(a.d, a.kb);
    if (a.late) return null;
    const b2 = await one(MAIN_BRANCH, path);
    const out = b2.d ? accept(b2.d, b2.kb) : null;
    if (out && a.status === 404) noteDataMissing();
    return out;
  }
  const b = await one(MAIN_BRANCH, path);
  return b.d ? accept(b.d, b.kb) : null;
}
var META_FILE = "data-meta.json";
var metaRun = null;
function publishedFeeds(opts = {}) {
  if (!metaRun || metaRun.of !== kino) metaRun = { of: kino, p: readMeta(opts).catch(() => null) };
  return metaRun.p;
}
async function readMeta(opts) {
  const init = { headers: { Accept: "application/json" }, ...opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {} };
  const r = await kino.fetch(`${REPO}${DATA_BRANCH}/${META_FILE}?v=${Math.floor(Date.now() / 36e5)}`, init);
  if (!r.ok) return null;
  const m = r.json();
  if (!m || m.v !== 1 || !m.files || typeof m.files !== "object") return null;
  const maxAge = Math.min(Number(m.maxAgeMs) || MAX_AGE_MS, MAX_AGE_MS);
  const out = /* @__PURE__ */ new Set();
  for (const [path, f] of Object.entries(m.files)) {
    const age = Date.now() - Number(f && f.builtAt);
    if (age >= 0 && age < maxAge) out.add(path.replace(/\.v2\.enc\.json$/, ".enc.json"));
  }
  return out;
}
function hasHomeFeed(paths, key, lang5) {
  if (!paths || !key) return false;
  if ((lang5 === "es-419" || lang5 === "es-ES") && paths.has(`home/${key}.${lang5}.enc.json`)) return true;
  return paths.has(`home/${key}.enc.json`);
}
function tabOf(t) {
  if (!t || !Array.isArray(t.rows)) return null;
  const rows2 = t.rows.filter((r) => r && typeof r.id === "string" && typeof r.title === "string" && Array.isArray(r.items) && r.items.length);
  if (!rows2.length) return null;
  return { slides: Array.isArray(t.slides) ? t.slides : [], rows: rows2, cats: Array.isArray(t.cats) ? t.cats : [] };
}
async function fetchHomeFeed(serverKey2, lang5, opts) {
  if (!serverKey2) return null;
  const until = opts && opts.until || 0;
  if (lang5 === "es-419" || lang5 === "es-ES") {
    const own = await fetchFeedFile(serverKey2, serverKey2 + "." + lang5, until);
    if (own && own.lang === lang5) return own;
  }
  return fetchFeedFile(serverKey2, serverKey2, until);
}
async function fetchFeedFile(serverKey2, name, until) {
  try {
    return await fetchSealed(`home/${encodeURIComponent(name)}.enc.json`, Math.floor(Date.now() / 36e5), (d, kb) => {
      if (d.v !== 1 || d.serverKey !== serverKey2 || !Array.isArray(d.rows) || !d.rows.length) {
        console.log("[dbg] homefeed: contenido no valido v=" + d.v + " serverKey=" + d.serverKey + " esperado=" + serverKey2 + " rows=" + (Array.isArray(d.rows) ? d.rows.length : "n/a"));
        return null;
      }
      if (typeof d.at === "number" && Date.now() - d.at > MAX_AGE_MS) {
        console.log("[dbg] homefeed: VIEJO " + Math.round((Date.now() - d.at) / 36e5) + " h");
        return null;
      }
      const home3 = tabOf({ slides: d.slides, rows: d.rows });
      if (!home3) {
        console.log("[dbg] homefeed: tabOf(home) vacio");
        return null;
      }
      console.log("[dbg] homefeed: OK key=" + serverKey2 + " lang=" + d.lang + " home=" + home3.rows.length + " movies=" + (d.movies && d.movies.rows ? d.movies.rows.length : 0) + " series=" + (d.series && d.series.rows ? d.series.rows.length : 0) + " " + kb + "KB");
      return {
        lang: typeof d.lang === "string" ? d.lang : null,
        langs: Array.isArray(d.langs) ? d.langs : [],
        slides: home3.slides,
        rows: home3.rows,
        movies: tabOf(d.movies),
        // null en feeds v1
        series: tabOf(d.series)
      };
    }, until);
  } catch (e) {
    console.log("[dbg] homefeed: EXCEPCION " + (e && e.message));
    return null;
  }
}
async function fetchLiveFeed(serverKey2, opts) {
  if (!serverKey2) return null;
  try {
    return await fetchSealed(`live/${encodeURIComponent(serverKey2)}.enc.json`, Math.floor(Date.now() / 864e5), (d) => {
      if (d.v !== 1 || d.serverKey !== serverKey2 || !Array.isArray(d.rails) || !d.rails.length) return null;
      if (typeof d.at === "number" && Date.now() - d.at > MAX_AGE_MS) return null;
      const rails = d.rails.filter((r2) => r2 && typeof r2.id === "string" && typeof r2.title === "string" && Array.isArray(r2.items) && r2.items.length);
      return rails.length ? { rails } : null;
    }, opts && opts.until || 0);
  } catch (_) {
    return null;
  }
}

// src/recent.js
var KEY = "recent:v1";
var MAX_RECENT = 12;
var MAX_TOTAL = 36;
function readAll() {
  try {
    const o = JSON.parse(kino.storage.get(KEY) || "null");
    return Array.isArray(o) ? o.filter((e) => e && typeof e.id === "string" && typeof e.srv === "string") : [];
  } catch (_) {
    return [];
  }
}
function writeAll(list5) {
  let kept = list5.slice(0, MAX_TOTAL);
  let text3 = JSON.stringify(kept);
  while (jsonSize(text3) > 26 * 1024 && kept.length > 1) {
    kept = kept.slice(0, -1);
    text3 = JSON.stringify(kept);
  }
  put(KEY, text3);
}
function noteRecent(streamId, ext, srv) {
  const id = String(streamId);
  const all = readAll();
  const mine = all.filter((e) => e.srv === srv);
  if (mine[0] && mine[0].id === id) return;
  const prev = mine.find((e) => e.id === id);
  const entry = { id, srv, ext: String(ext || "mp4"), ...prev && prev.card ? { card: prev.card } : {} };
  const others2 = all.filter((e) => e.srv !== srv);
  writeAll([entry, ...mine.filter((e) => e.id !== id).slice(0, MAX_RECENT - 1), ...others2]);
}
function noteSeries(seriesId, srv, card5) {
  const id = "series-" + seriesId;
  const all = readAll();
  const mine = all.filter((e) => e.srv === srv);
  if (mine[0] && mine[0].id === id && mine[0].card && mine[0].card.ep === card5.ep) return;
  const others2 = all.filter((e) => e.srv !== srv);
  writeAll([{ id, srv, card: card5 }, ...mine.filter((e) => e.id !== id).slice(0, MAX_RECENT - 1), ...others2]);
}
var recentEntriesAll = () => readAll();
function rememberCard(srv, id, card5) {
  writeAll(readAll().map((e) => e.srv === srv && e.id === id ? { ...e, card: card5 } : e));
}

// src/names.js
var LANG_ORDER = ["es", "es-419", "es-ES", "en"];
var isLang = (l) => LANG_ORDER.includes(l) || /^x-[a-z0-9]+$/.test(String(l));
var CODE_NAMES = { nl: "Nederlands", ar: "\xC1rabe", de: "Deutsch", fr: "Fran\xE7ais", it: "Italiano", pt: "Portugu\xEAs", br: "Brasil", tr: "T\xFCrk\xE7e", ru: "\u0420\u0443\u0441\u0441\u043A\u0438\u0439", pl: "Polski", multi: "Multi-idioma", hi: "Hindi", in: "India", pk: "Pakist\xE1n", ro: "Rom\xE2n\u0103", al: "Shqip", gr: "\u0395\u03BB\u03BB\u03B7\u03BD\u03B9\u03BA\u03AC", se: "Svenska", no: "Norsk", dk: "Dansk", fi: "Suomi", cz: "\u010Ce\u0161tina", hu: "Magyar", bg: "\u0411\u044A\u043B\u0433\u0430\u0440\u0441\u043A\u0438", rs: "Srpski", hr: "Hrvatski", ex: "Ex-Yu", ir: "\u0641\u0627\u0631\u0633\u06CC", af: "Afrikaans", kr: "\uD55C\uAD6D\uC5B4", jp: "\u65E5\u672C\u8A9E", cn: "\u4E2D\u6587", th: "\u0E44\u0E17\u0E22", vn: "Ti\u1EBFng Vi\u1EC7t", ca: "Canad\xE1", au: "Australia", ie: "Irlanda", mx: "M\xE9xico" };
function langLabel(l) {
  if (LANG_LABELS[l]) return LANG_LABELS[l];
  const code = String(l).replace(/^x-/, "");
  const n = CODE_NAMES[code] || code.toUpperCase();
  return [n, n];
}
function displayTitle(raw) {
  const s = String(raw || "");
  const out = s.replace(/^\s*\|[^|]{1,24}\|\s*/, "").replace(/\s*\[[^\]]*\]/g, "").replace(/\s*\(\s*(?:(?:19|20)\d\d|LAT|CAST|ENG|SUB|DUAL|4K|UHD|FHD|HD)\s*\)/gi, "").replace(/^\s*(?:MULTI|LAT|CAST|ENG|SUB|DUAL)\s*[:\-–]\s+/i, "").replace(/(?:\s+[-–]?\s*(?:2160p|1080p|720p|480p|4K|UHD|FHD|HDR\d*|HD|WEB-?DL|BluRay|BDRip|HDRip|x26[45]|HEVC))+\s*$/i, "").replace(/^[\s|:·•★☆▪■●–—-]+|[\s|:·•★☆–—-]+$/g, "").replace(/\s+/g, " ").trim();
  return out || s.trim();
}
var SUFFIX_LANG = { LAT: "es-419", CAST: "es-ES", ENG: "en" };
var PREFIX_LANG = { LAT: "es-419", LATINO: "es-419", LATAM: "es-419", ES: "es-ES", ESP: "es-ES", CAST: "es-ES", EN: "en", ENG: "en", US: "en", UK: "en", USA: "en" };
function prefixedCategory(raw) {
  const m = raw.match(/^\s*\|\s*([^|]{1,30}?)\s*\|\s*(.+)$/);
  if (!m) return null;
  const code = m[1].replace(/\s*\/.*$/, "").trim();
  const rest = m[2].split("|").map((p) => p.trim()).filter(Boolean).join(" \xB7 ");
  const lang5 = PREFIX_LANG[code.toUpperCase()] || "x-" + (code.toLowerCase().replace(/[^a-z0-9]/g, "") || "otros");
  return { lang: lang5, title: rest };
}
function cleanCategoryName(name) {
  const raw = String(name || "").trim();
  const pre = prefixedCategory(raw);
  if (pre) return pre;
  const m = raw.match(/[\s\-–]*\(\s*(LAT|CAST|ENG)\s*\)\s*$/i);
  const title2 = (m ? raw.slice(0, m.index) : raw).replace(/[\s\-–]+$/, "").trim();
  return { title: title2 || raw, lang: m ? SUFFIX_LANG[m[1].toUpperCase()] : "es-419" };
}
var ORNAMENT = "[\\s\\p{So}\uFE0F\u200D\u2190-\u21FF|\u2502\u2503\u258E\u258F\u258D\u2551\xA6\xBB\xAB\u203A\u2039\u2022\xB7]";
var LEADING = new RegExp(`^(?:${ORNAMENT}|([-=_~*+#:<>.])\\1+|[-=_~*#:](?=\\s))+`, "u");
var TRAILING = new RegExp(`(?:${ORNAMENT}|([-=_~*+#:<>.])\\1+|\\s[-=_~*#:])+$`, "u");
var bareName = (name) => String(name || "").replace(LEADING, "").replace(TRAILING, "") || String(name || "");
var ADULT = /(\bxxx\b|\badult[oa]?s?\b|\bporn\w*|\ber[oó]tic\w*|\bsex(o|y)?\b|\bhentai\b|\beros\b|\+\s?18|18\s?\+|\b18\s?plus\b)/i;
var isAdultName = (name) => ADULT.test(String(name || ""));
var KEEP_UPPER = /* @__PURE__ */ new Set(["NBA", "NFL", "NHL", "MLB", "UFC", "WNBA", "NCAAB", "PPV", "DAZN", "RFEF", "ESPN", "HBO", "CNN", "LMP", "VIX", "USA", "UK", "TV", "FHD", "HD", "LAT", "DC", "ABC", "NBC", "CBS", "TNT", "AMC", "SVT", "ITV", "BBC", "RAI", "ZDF", "CBC", "RTVE", "NHK"]);
var LOWER_WORDS = /* @__PURE__ */ new Set(["Y", "E", "O", "A", "DE", "DEL", "LA", "LAS", "LOS", "EL", "EN", "THE", "OF", "AND"]);
function titleCase(text3) {
  const s = String(text3 || "");
  if (/\p{Ll}/u.test(s)) return s;
  let first = true;
  return s.split(/([\s\-/]+)/).map((w) => {
    if (w === "" || /^[\s\-/]+$/.test(w)) return w;
    const letters = w.replace(/[^\p{L}]/gu, "");
    const atStart = first;
    first = false;
    if (/\d/.test(w) || KEEP_UPPER.has(letters)) return w;
    if (!atStart && LOWER_WORDS.has(letters)) return w.toLowerCase();
    if (letters.length <= 2 && letters === w) return w;
    return w.charAt(0) + w.slice(1).toLocaleLowerCase();
  }).join("");
}
function prettyLiveTitle(raw) {
  const original = String(raw || "").trim();
  let s = original.replace(/[︎️‍]/g, "");
  s = s.replace(/[^\p{L}\p{N}\s&+./'|,:()-]/gu, " ").replace(/\|/g, "   |   ");
  const chunks2 = s.split(/\s{3,}/).map((c) => c.trim()).filter(Boolean).map((c) => {
    if (c === "|") return "\xB7";
    return /^(?:[\p{L}\p{N}] ){2,}[\p{L}\p{N}]$/u.test(c) ? c.replace(/ /g, "") : c.replace(/\s+/g, " ");
  });
  const out = chunks2.join(" ").replace(/^[\s\-·|:]+|[\s\-·|:]+$/g, "").trim();
  return out ? titleCase(out) : original;
}
var norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
var COUNTRY_PHRASES = [
  ["ARGENTINA", "AR"],
  ["BRASIL", "BR"],
  ["BRAZIL", "BR"],
  ["BOLIVIA", "BO"],
  ["CHILE", "CL"],
  ["COLOMBIA", "CO"],
  ["COSTA RICA", "CR"],
  ["CUBA", "CU"],
  ["CURACAO", "CW"],
  ["ECUADOR", "EC"],
  ["EL SALVADOR", "SV"],
  ["GUATEMALA", "GT"],
  ["HAITI", "HT"],
  ["HONDURAS", "HN"],
  ["JAMAIKA", "JM"],
  ["JAMAICA", "JM"],
  ["MEXICO", "MX"],
  ["NICARAGUA", "NI"],
  ["PANAMA", "PA"],
  ["PARAGUAY", "PY"],
  ["PERU", "PE"],
  ["PUERTO RICO", "PR"],
  ["R DOMINICANA", "DO"],
  ["REPUBLICA DOMINICANA", "DO"],
  ["DOMINICANA", "DO"],
  ["URUGUAY", "UY"],
  ["VENEZUELA", "VE"],
  ["ESPANA", "ES"],
  ["CANADA", "CA"],
  ["USA", "US"],
  ["ESTADOS UNIDOS", "US"],
  ["FRANCE", "FR"],
  ["GERMANY", "DE"],
  ["ITALY", "IT"],
  ["PORTUGAL", "PT"],
  ["UK", "GB"],
  ["NETHERLANDS", "NL"],
  ["MARRUECOS", "MA"]
].sort((a, b) => b[0].length - a[0].length);
function countryMatch(title2) {
  const t = norm(title2);
  const padded = ` ${t} `;
  for (const [phrase, cc] of COUNTRY_PHRASES) {
    if (padded.includes(` ${phrase} `)) return { cc, exact: t === phrase || t.replace(/ \d+$/, "") === phrase, starts: t.startsWith(phrase + " ") };
  }
  return null;
}
var countryOf = (title2) => {
  const m = countryMatch(title2);
  return m ? m.cc : null;
};
function liveGenreOf(title2) {
  const t = norm(title2);
  if (/\b(RADIO|MUSICA|MUSIC)\b/.test(t)) return "musica";
  if (/\b(KIDS|INFANTIL|INFANTILES|CARTOON|CARTOONS|ANIMACION|DIBUJOS)\b/.test(t)) return "infantil";
  if (/\bANIME\b/.test(t)) return "anime";
  if (/\b(DOCUMENTARY|DOCUMENTALES|DOCUMENTAL|SCIENCE|CULTURA)\b/.test(t)) return "documentales";
  if (/\b(NEWS|NOTICIAS)\b/.test(t)) return "noticias";
  if (/\b(SPORTS|SPORT|DEPORTES|FUTBOL|LEAGUE|LIGA|NBA|NFL|NHL|MLB|WNBA|UFC|NCAAB|F1|FORMULA|MOTOR|TENIS|BEISBOL|BASEBALL|CHAMPIONS|LIBERTADORES|SUDAMERICANA|PPV|EVENTOS|EVENTS|EVENT)\b/.test(t)) return "deportes";
  if (/\b(MOVIES|CINE|PELICULAS|FILM)\b/.test(t)) return "peliculas";
  if (/\b(SERIES|REALITY|NOVELAS)\b/.test(t)) return "series";
  if (/\b(ENTRETENIMIENTO|ENTERTAINMENT)\b/.test(t)) return "entretenimiento";
  return null;
}
var LANG_LABELS = {
  es: ["Espa\xF1ol", "Spanish"],
  "es-419": ["Latino", "Latin"],
  "es-ES": ["Espa\xF1a", "Spain"],
  en: ["English", "English"]
};

// src/titleIndex.js
var BASE = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-vegetatv-data/data/";
var FORMAT = 1;
var STATE_KEY = "idx:state";
var DAY_MS = 24 * 3600 * 1e3;
var BATCH_MIN = 25;
var BATCH_MAX = 500;
var TARGET_MS = 300;
var batchSize = 100;
var lastBatchMs = 0;
var timed = async (st, rows2, fn) => {
  const t0 = Date.now();
  await fn();
  const ms = Date.now() - t0;
  lastBatchMs = ms;
  if (ms < TARGET_MS / 2) batchSize = Math.min(BATCH_MAX, batchSize * 2);
  else if (ms > TARGET_MS * 1.5) batchSize = Math.max(BATCH_MIN, Math.floor(batchSize / 2));
  const p = st.perf || (st.perf = { b: 0, ms: 0, rows: 0 });
  p.b++;
  p.ms += ms;
  p.rows += rows2;
};
var partCache = null;
var deltaCache = null;
var MIN_COVERAGE = 0.9;
var MAX_TITLE = 300;
var REV = /^\d{8}T\d{6}Z$/;
var RETRY_FIRST_MS = 60 * 1e3;
var RETRY_LATER_MS = 10 * 60 * 1e3;
var fetchBase = BASE;
function cleanTitle(raw, yearField) {
  let name = String(raw || "").replace(/[\r\n\t]+/g, " ");
  let year = 0;
  for (let i = 0; i < 6; i++) {
    const before = name;
    name = name.replace(/\s*\(\s*(LAT|CAST|ENG|SUB|DUAL|4K|UHD|FHD|HD)\s*\)\s*$/i, "").replace(/\s*\[\s*(LAT|CAST|ENG|SUB)\s*\]\s*$/i, "");
    const y = name.match(/\s*\(\s*((?:19|20)\d\d)\s*\)\s*$/);
    if (y) {
      if (!year) year = Number(y[1]);
      name = name.slice(0, y.index);
    }
    if (name === before) break;
  }
  if (/^(19|20)\d\d$/.test(String(yearField || "").trim())) year = Number(String(yearField).trim());
  name = name.replace(/\s+/g, " ").trim();
  if (name.length > MAX_TITLE) name = name.slice(0, MAX_TITLE).replace(/[\uD800-\uDBFF]$/, "").trim();
  return { name, year };
}
var findKey = (text3) => String(text3 || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function h32(s, seed) {
  let h = seed;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
function idOf(kind, find, year) {
  const k = `${find}|${year || 0}`;
  return (kind === "movies" ? "m-" : "s-") + h32(k, 2166136261).toString(36) + h32(k, 2538058380).toString(36);
}
var hasCatalog = () => {
  try {
    return typeof kino !== "undefined" && !!kino.catalog && typeof kino.catalog.search === "function";
  } catch (_) {
    return false;
  }
};
function readState() {
  try {
    const o = JSON.parse(get(STATE_KEY) || "null");
    return o && typeof o === "object" && o.v === FORMAT ? o : null;
  } catch (_) {
    return null;
  }
}
function writeState(st) {
  put(STATE_KEY, JSON.stringify(st));
}
async function safeCount() {
  try {
    const r = await kino.catalog.count();
    return typeof r === "number" ? r : r && typeof r.count === "number" ? r.count : -1;
  } catch (_) {
    return -1;
  }
}
var sleep = async (ms) => {
  try {
    if (typeof kino.sleep === "function") await kino.sleep(ms);
  } catch (_) {
  }
};
async function fetchJson(file, hash, tries, timeoutMs) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await kino.fetch(`${fetchBase}${file}?v=${hash || Date.now()}`, { headers: { Accept: "application/json" }, ...timeoutMs ? { timeoutMs } : {} });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    } catch (e) {
      last = e;
      if (i < tries - 1) await sleep(1500 * (i + 1));
    }
  }
  throw last || new Error("descarga fallida");
}
var isList = (x) => Array.isArray(x);
function validManifest(m) {
  if (!m || typeof m !== "object" || m.v !== FORMAT || typeof m.generated !== "string" || typeof m.hash !== "string") return false;
  if (typeof m.revision !== "string" || !REV.test(m.revision)) return false;
  if (!(m.coverage >= MIN_COVERAGE && m.coverage <= 1)) return false;
  for (const k of ["movies", "series"]) {
    const s = m[k];
    if (!s || !isList(s.parts) || !isList(s.hashes) || s.parts.length !== s.hashes.length || !Number.isInteger(s.count)) return false;
    if (s.parts.some((f) => typeof f !== "string" || !new RegExp(`^${k}-\\d+\\.json$`).test(f))) return false;
    if (s.hashes.some((h) => typeof h !== "string")) return false;
  }
  return m.movies.parts.length + m.series.parts.length > 0;
}
function chainFor(rev, m) {
  const list5 = isList(m.deltas) ? m.deltas.filter((d) => d && REV.test(d.from) && REV.test(d.to) && d.file === `delta-${d.from}-${d.to}.json`) : [];
  const i = list5.findIndex((d) => d.from === rev);
  if (i < 0) return null;
  const chain2 = list5.slice(i);
  for (let j = 1; j < chain2.length; j++) if (chain2[j].from !== chain2[j - 1].to) return null;
  return chain2[chain2.length - 1].to === m.revision && chain2.length <= 7 ? chain2.map((d) => ({ file: d.file, to: d.to })) : null;
}
function validPart(p) {
  if (!p || typeof p.name !== "string" || !isList(p.year) || !isList(p.tmdb) || !isList(p.cats)) throw new Error("trozo inv\xE1lido");
  const names = p.name === "" ? [] : p.name.split("\n");
  if (p.year.length !== names.length || p.tmdb.length !== names.length || p.cats.length !== names.length) throw new Error("listas desalineadas");
  return { names, year: p.year, tmdb: p.tmdb, cats: p.cats };
}
function validDelta(d, from, to) {
  if (!d || d.from !== from || d.to !== to || !Number.isInteger(d.total) || !isList(d.added) || !isList(d.removed)) throw new Error("delta inv\xE1lido");
  for (const e of d.added) {
    if (!e || e.k !== "m" && e.k !== "s" || typeof e.n !== "string" || !e.n || e.n.length > MAX_TITLE || !Number.isInteger(e.y) || !Number.isInteger(e.t) || !isList(e.c)) throw new Error("delta: entrada inv\xE1lida");
  }
  if (d.removed.some((id) => typeof id !== "string" || !/^[ms]-[a-z0-9]{2,26}$/.test(id))) throw new Error("delta: id inv\xE1lido");
  return d;
}
var rowOf = (kindLetter, name, year, tmdb, cats, r) => ({
  id: idOf(kindLetter === "m" ? "movies" : "series", findKey(name), year),
  title: name,
  sort: year,
  data: { y: year, t: tmdb, c: (isList(cats) ? cats.filter((x) => Number.isInteger(x)) : []).slice(0, 8), r }
});
var dataOf = (row3) => {
  const d = row3 && row3.data;
  if (d && typeof d === "object") return d;
  try {
    return JSON.parse(d || "{}") || {};
  } catch (_) {
    return {};
  }
};
async function upsertKeeping(rows2, existing) {
  if (existing && rows2.length) {
    let have = [];
    try {
      have = await kino.catalog.get(rows2.map((r) => r.id)) || [];
    } catch (_) {
      have = [];
    }
    const byId = new Map(have.map((x) => [x.id, dataOf(x)]));
    for (const r of rows2) {
      const old = byId.get(r.id);
      if (old && !r.data.t && old.t) r.data.t = old.t;
      if (old && old.a && !r.data.t) r.data.a = old.a;
    }
  }
  return kino.catalog.upsert(rows2);
}
var running = null;
var sourceTag = (base) => h32(String(base), 2166136261).toString(36);
function indexFitsServer(url2) {
  const st = readState();
  if (!st || !st.src) return true;
  return st.src === sourceTag(url2);
}
var indexSource = () => {
  const st = readState();
  return st && st.src ? String(st.src) : "";
};
async function indexLabel(serverUrl) {
  if (!hasCatalog()) return "No cargada: este Kino no trae cat\xE1logo, la b\xFAsqueda va en vivo";
  const st = readState();
  const n = await safeCount();
  const fmt = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const ago = (ts) => {
    const m = Math.max(0, Math.round((Date.now() - ts) / 6e4));
    return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
  };
  if (st && st.stage) return `Descargando\u2026 ${fmt(Math.max(n, 0))}${st.stage.total ? " de " + fmt(st.stage.total) : ""} t\xEDtulos`;
  if (st && st.done && st.rev && n > 0) {
    const parts = ["Cargada", st.mc ? `${fmt(st.mc)} pel\xEDculas \xB7 ${fmt(st.sc || 0)} series` : `${fmt(n)} t\xEDtulos`];
    const gen = st.gen ? String(st.gen).replace("T", " ").slice(0, 16) + " UTC" : "";
    if (gen) parts.push("lista del " + gen);
    if (st.checked) parts.push("comprobada hace " + ago(st.checked));
    parts.push("en el aparato: " + fmt(n));
    if (serverUrl && !indexFitsServer(serverUrl)) parts.push("de otro servidor, pero la b\xFAsqueda lo usa igual (los resultados se abren en el servidor activo)");
    if (st.perf && st.perf.b) parts.push(`lote medio ${Math.round(st.perf.ms / st.perf.b)} ms (${Math.round(st.perf.rows / st.perf.b)} filas)`);
    return parts.join(" \xB7 ");
  }
  if (st && st.done && n === 0) return "Vac\xEDa: se volver\xE1 a descargar al abrir Inicio";
  if (st && st.retryAt && Date.now() < st.retryAt) return "No se pudo descargar; se reintenta sola (sin red o GitHub no responde)";
  return "No cargada todav\xEDa: se descarga al abrir Inicio";
}
function indexNeeded() {
  if (!hasCatalog()) return false;
  const st = readState();
  if (!st || !st.done) return !(st && st.retryAt && Date.now() < st.retryAt && !st.stage);
  if (st.stage) return true;
  return st.src === void 0 || Date.now() - (st.checked || 0) >= DAY_MS;
}
function indexStep(opts = {}) {
  if (!hasCatalog()) return Promise.resolve("unsupported");
  if (running) return running;
  running = step(opts).catch(() => "error").then((r) => {
    running = null;
    return r;
  });
  return running;
}
var stats = { downloads: 0, upserted: 0, removed: 0 };
async function download(file, hash, tries) {
  stats.downloads++;
  return fetchJson(file, hash, tries);
}
function snapshotStage(m, fresh) {
  return {
    mode: "snapshot",
    src: m.src || "",
    target: m.revision,
    hash: m.hash,
    gen: m.generated,
    mc: m.movies.count,
    sc: m.series.count,
    total: m.movies.count + m.series.count,
    fresh,
    files: [...m.movies.parts.map((f, i) => [f, m.movies.hashes[i]]), ...m.series.parts.map((f, i) => [f, m.series.hashes[i]])],
    next: 0,
    offset: 0,
    fails: 0,
    purge: null
  };
}
var did = false;
var late = (needMs, deadline) => did && Date.now() + needMs > deadline;
async function step({ budgetMs = 6e3 } = {}) {
  const deadline = Date.now() + budgetMs;
  did = false;
  let st = readState();
  const now = Date.now();
  if (st && st.rev) {
    const c = await safeCount();
    if (c === 0) st = null;
  }
  if (st && st.done && !st.stage && st.src !== void 0 && now - (st.checked || 0) < DAY_MS) return "fresh";
  if (st && st.retryAt && now < st.retryAt && !st.stage) return "wait";
  if (!st || !st.stage) {
    const first = !st || !st.done;
    let m;
    try {
      m = await download("index.json", "", first ? 3 : 1);
      did = true;
      if (!validManifest(m)) throw new Error("manifiesto inv\xE1lido");
    } catch (_) {
      const keep2 = st || { v: FORMAT, done: false, snap: 0 };
      keep2.retryAt = Date.now() + (first ? RETRY_FIRST_MS : RETRY_LATER_MS);
      writeState(keep2);
      return "error";
    }
    if (st && st.done && st.rev === m.revision) {
      st.checked = now;
      st.retryAt = 0;
      st.src = m.src || "";
      writeState(st);
      return "fresh";
    }
    const usable2 = !!st && st.done && await safeCount() > 0;
    const chain2 = usable2 ? chainFor(st.rev, m) : null;
    if (usable2 && chain2) {
      st.stage = { mode: "delta", src: m.src || "", target: m.revision, hash: m.hash, gen: m.generated, mc: m.movies.count, sc: m.series.count, chain: chain2, next: 0, offA: 0, offR: 0, fails: 0, snap: snapshotStage(m, false) };
    } else if (usable2) {
      st.stage = snapshotStage(m, false);
    } else {
      try {
        await kino.catalog.clear();
      } catch (_) {
        return "error";
      }
      st = { v: FORMAT, done: false, snap: st && st.snap ? st.snap : 0, checked: 0 };
      st.stage = snapshotStage(m, true);
    }
    if (st.stage.mode === "snapshot") st.snap = (st.snap || 0) + 1;
    st.retryAt = 0;
    writeState(st);
  }
  for (let guard = 0; guard < 4 && st.stage; guard++) {
    const out = st.stage.mode === "delta" ? await runDelta(st, deadline) : await runSnapshot(st, deadline);
    if (out !== "again") return out;
  }
  return "paused";
}
async function runDelta(st, deadline) {
  const sg = st.stage;
  const toSnapshot = () => {
    st.stage = sg.snap;
    st.snap = (st.snap || 0) + 1;
    writeState(st);
    return "again";
  };
  while (sg.next < sg.chain.length) {
    if (late(2e3, deadline)) {
      writeState(st);
      return "paused";
    }
    const { file, to } = sg.chain[sg.next];
    const from = sg.next === 0 ? st.rev : sg.chain[sg.next - 1].to;
    let d;
    try {
      if (deltaCache && deltaCache.file === file) d = deltaCache.d;
      else {
        d = validDelta(await download(file, to, 1), from, to);
        deltaCache = { file, d };
        did = true;
      }
    } catch (e) {
      sg.fails++;
      if (sg.fails >= 2 || /inválid|desaline/.test(String(e && e.message))) return toSnapshot();
      writeState(st);
      return "error";
    }
    try {
      for (let off = sg.offA; off < d.added.length; ) {
        if (late(lastBatchMs, deadline)) {
          sg.offA = off;
          writeState(st);
          return "paused";
        }
        const n = batchSize;
        const rows2 = d.added.slice(off, off + n).map((e) => rowOf(e.k, e.n, e.y, e.t, e.c, st.snap));
        await timed(st, rows2.length, () => upsertKeeping(rows2, true));
        did = true;
        stats.upserted += rows2.length;
        off += n;
      }
      sg.offA = d.added.length;
      for (let off = sg.offR; off < d.removed.length; ) {
        if (late(lastBatchMs, deadline)) {
          sg.offR = off;
          writeState(st);
          return "paused";
        }
        const n = batchSize;
        const ids = d.removed.slice(off, off + n);
        await timed(st, ids.length, () => kino.catalog.remove(ids));
        did = true;
        stats.removed += ids.length;
        off += n;
      }
    } catch (e) {
      if (e && e.code === "limit") {
        st.capped = true;
      } else {
        writeState(st);
        return "error";
      }
    }
    if (!st.capped) {
      const c = await safeCount();
      if (c >= 0 && c !== d.total) return toSnapshot();
    }
    deltaCache = null;
    st.rev = to;
    st.total = d.total;
    sg.next++;
    sg.offA = 0;
    sg.offR = 0;
    sg.fails = 0;
    writeState(st);
  }
  st.hash = sg.hash;
  st.gen = sg.gen;
  st.mc = sg.mc || 0;
  st.sc = sg.sc || 0;
  st.src = sg.src || "";
  st.done = true;
  st.checked = Date.now();
  st.retryAt = 0;
  st.stage = null;
  writeState(st);
  return "done";
}
async function runSnapshot(st, deadline) {
  const sg = st.stage;
  while (sg.next < sg.files.length) {
    if (!(partCache && sg.offset > 0) && late(1200, deadline)) {
      writeState(st);
      return "paused";
    }
    const [file, hash] = sg.files[sg.next];
    const kind = file.startsWith("movies") ? "m" : "s";
    let part;
    try {
      if (partCache && partCache.file === file && partCache.hash === hash) part = partCache.part;
      else {
        part = validPart(await download(file, hash, 1));
        partCache = { file, hash, part };
        did = true;
      }
    } catch (_) {
      sg.fails++;
      if (sg.fails >= 3) {
        st.stage = null;
        st.retryAt = Date.now() + RETRY_LATER_MS;
        writeState(st);
        return "error";
      }
      writeState(st);
      return "error";
    }
    for (let off = sg.offset; off < part.names.length; ) {
      if (late(lastBatchMs, deadline)) {
        sg.offset = off;
        writeState(st);
        return "paused";
      }
      const n = batchSize;
      const rows2 = [];
      for (let i = off; i < Math.min(off + n, part.names.length); i++) {
        const title2 = part.names[i];
        if (title2 && title2.length <= MAX_TITLE) rows2.push(rowOf(kind, title2, Number(part.year[i]) || 0, Number(part.tmdb[i]) || 0, part.cats[i], st.snap));
      }
      try {
        await timed(st, rows2.length, () => upsertKeeping(rows2, !sg.fresh));
        did = true;
        stats.upserted += rows2.length;
        off += n;
      } catch (e) {
        if (e && e.code === "limit") {
          st.capped = true;
          sg.next = sg.files.length;
          break;
        }
        sg.offset = off;
        writeState(st);
        return "error";
      }
    }
    if (st.capped) break;
    partCache = null;
    sg.next++;
    sg.offset = 0;
    sg.fails = 0;
    writeState(st);
  }
  if (!sg.fresh && !st.capped) {
    if (!sg.purge) sg.purge = { offset: 0 };
    for (; ; ) {
      if (late(1500, deadline)) {
        writeState(st);
        return "paused";
      }
      let page;
      try {
        page = await kino.catalog.search({ q: "", limit: 100, offset: sg.purge.offset, order: "title" });
      } catch (_) {
        writeState(st);
        return "error";
      }
      const items = page && isList(page.items) ? page.items : [];
      if (!items.length) break;
      const stale = items.filter((r) => dataOf(r).r !== st.snap).map((r) => r.id);
      did = true;
      if (stale.length) {
        try {
          await kino.catalog.remove(stale);
          stats.removed += stale.length;
        } catch (_) {
          writeState(st);
          return "error";
        }
      }
      sg.purge.offset += items.length - stale.length;
      if (items.length < 100) break;
    }
  }
  st.rev = sg.target;
  st.hash = sg.hash;
  st.gen = sg.gen;
  st.mc = sg.mc || 0;
  st.sc = sg.sc || 0;
  st.src = sg.src || "";
  st.total = sg.total;
  st.done = true;
  st.checked = Date.now();
  st.retryAt = 0;
  st.stage = null;
  writeState(st);
  return "done";
}
var indexStale = () => {
  const st = readState();
  return !!st && st.done && !st.stage && (st.src === void 0 || Date.now() - (st.checked || 0) >= DAY_MS);
};
var indexReady = () => {
  const st = readState();
  return hasCatalog() && !!st && st.done;
};
function itemOfRow(row3) {
  const movie = String(row3.id).startsWith("m-");
  const d = dataOf(row3);
  const year = Number(d.y) || Number(row3.sort) || 0;
  const cats = Array.isArray(d.c) ? d.c : [];
  const t = Number(d.t) || 0;
  return {
    id: row3.id,
    ref: `idx:${movie ? "m" : "s"}:${findKey(row3.title)}|${year}|${cats.join(",")}`,
    title: displayTitle(row3.title),
    kind: movie ? "movie" : "series",
    year: year ? String(year) : void 0,
    ...t > 0 ? { ids: { tmdb: t } } : {}
  };
}
var idxRefFor = (kind, title2, year) => title2 && Number(year) ? `idx:${kind === "series" ? "s" : "m"}:${findKey(title2)}|${Number(year)}|` : null;
async function indexSearch(q, type = "any", limit = 60) {
  if (!hasCatalog()) return null;
  const st = readState();
  if (!st || !st.done) return null;
  let res;
  try {
    res = await kino.catalog.search({ q: String(q || "").slice(0, 250), limit: 100, order: "newest" });
  } catch (_) {
    return null;
  }
  if (!res || !isList(res.items)) return null;
  if (!res.items.length && await safeCount() === 0) {
    writeState({ ...st, done: false, rev: "", stage: null, checked: 0, hash: "" });
    return null;
  }
  const want = type === "movie" ? "m-" : type === "series" ? "s-" : "";
  const items = res.items.filter((r) => !want || String(r.id).startsWith(want)).slice(0, limit).map(itemOfRow);
  return { items, total: res.total || items.length };
}
function parseIdxRef(ref) {
  const m = /^idx:([ms]):([^|]*)\|(\d*)\|([\d,]*)$/.exec(String(ref || ""));
  if (!m) return null;
  return { kind: m[1] === "m" ? "movies" : "series", find: m[2], year: Number(m[3]) || 0, cats: m[4] ? m[4].split(",").map(Number).filter((n) => n > 0).slice(0, 4) : [] };
}
var catNames = null;
async function indexCategoryNames(opts = {}) {
  if (catNames) return catNames;
  try {
    const j = await fetchJson("categories.json", "", 1, opts.timeoutMs);
    catNames = { vod: j && j.vod || {}, series: j && j.series || {} };
  } catch (_) {
    if (opts.cacheMiss === false) return { vod: {}, series: {} };
    catNames = { vod: {}, series: {} };
  }
  return catNames;
}
async function resolveIdxRef(ref, fetchCategory2, moreCats) {
  const p = parseIdxRef(ref);
  if (!p) throw kino.error("not_found", "ref desconocido");
  const action3 = p.kind === "movies" ? "get_vod_streams" : "get_series";
  let failed = 0;
  let tried = 0;
  const seen = /* @__PURE__ */ new Set();
  const look = async (cat) => {
    if (seen.has(String(cat))) return null;
    seen.add(String(cat));
    tried++;
    let data;
    try {
      data = await fetchCategory2(action3, cat);
    } catch (_) {
      failed++;
      return null;
    }
    let fallback = null;
    for (const x of data) {
      const { name, year } = cleanTitle(x.name || x.title, x.year || (x.release_date ? String(x.release_date).slice(0, 4) : ""));
      if (findKey(name) !== p.find) continue;
      const out = p.kind === "movies" ? `vod:${x.stream_id}:${x.container_extension || "mp4"}` : `series:${x.series_id}`;
      if (p.year && year) {
        if (year === p.year) return out;
        continue;
      }
      if (!fallback) fallback = out;
    }
    return fallback;
  };
  let list5 = [];
  if (typeof moreCats === "function") {
    const names = (await indexCategoryNames())[p.kind === "movies" ? "vod" : "series"];
    const wanted = p.cats.map((id) => names[id]).filter(Boolean).map((e) => [String(e[0]), String(e[1])]);
    try {
      list5 = await moreCats(p.kind, wanted);
    } catch (_) {
      list5 = [];
    }
    const same2 = Number(list5.matched) || 0;
    for (const cat of list5.slice(0, same2)) {
      const r = await look(cat);
      if (r) return r;
    }
  }
  for (const cat of p.cats) {
    const r = await look(cat);
    if (r) return r;
  }
  if (typeof moreCats === "function") {
    const deadline = Date.now() + 12e3;
    const rest = list5.filter((c) => !seen.has(String(c))).slice(0, 16);
    for (let i = 0; i < rest.length && Date.now() < deadline; i += 3) {
      const found2 = await Promise.all(rest.slice(i, i + 3).map(look));
      const r = found2.find(Boolean);
      if (r) return r;
    }
  }
  if (failed === tried && failed > 0) throw kino.error("unavailable", "no se pudo consultar el cat\xE1logo", { userMessage: "No se pudo abrir el t\xEDtulo. Int\xE9ntalo de nuevo." });
  throw kino.error("not_found", "el t\xEDtulo ya no est\xE1 en el cat\xE1logo", { userMessage: "Este t\xEDtulo ya no est\xE1 disponible." });
}

// src/tmdbLazy.js
var DAY_MS2 = 864e5;
var RETRY_DAYS = 14;
var CONCURRENCY = 3;
var MAP_KEY = "tmdb:cache";
var MAP_MAX_BYTES = 22 * 1024;
var disabled = false;
var stats2 = { queries: 0, cached: 0, skippedFresh: 0, found: 0, missed: 0, errors: 0, rateLimited: 0 };
var today = () => Math.floor(Date.now() / DAY_MS2);
var tmdbAvailable = () => {
  try {
    return !disabled && typeof kino !== "undefined" && typeof kino.tmdb === "function";
  } catch (_) {
    return false;
  }
};
var yearOfResult = (r) => {
  const d = r.release_date || r.first_air_date || "";
  return /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : 0;
};
function pickTmdbFull(results, entry) {
  const list5 = Array.isArray(results) ? results : [];
  const okYear = (r) => !entry.year || !yearOfResult(r) || Math.abs(yearOfResult(r) - entry.year) <= 1;
  const same2 = list5.filter((r) => [r.title, r.name, r.original_title, r.original_name].some((t) => t && findKey(t) === entry.find) && okYear(r));
  if (same2.length) return same2[0];
  if (list5.length === 1 && okYear(list5[0]) && entry.year) return list5[0];
  return null;
}
var POSTER = "https://image.tmdb.org/t/p/w342";
var posterUrl = (p) => p && p !== "-" ? POSTER + p : void 0;
function readMap() {
  try {
    const o = JSON.parse(get(MAP_KEY) || "{}");
    return o && typeof o === "object" && !Array.isArray(o) ? o : {};
  } catch (_) {
    return {};
  }
}
function writeMap(map) {
  let ids = Object.keys(map);
  let text3 = JSON.stringify(map);
  while (jsonSize(text3) > MAP_MAX_BYTES && ids.length > 1) {
    delete map[ids.shift()];
    text3 = JSON.stringify(map);
  }
  put(MAP_KEY, text3);
}
async function queryOne(c) {
  const params = { query: c.name, language: "es-MX", include_adult: false };
  if (c.year) params[c.tv ? "first_air_date_year" : "year"] = c.year;
  const res = await kino.tmdb(c.tv ? "/search/tv" : "/search/movie", params);
  const r = pickTmdbFull(res && res.results, c);
  return r ? { id: r.id, p: typeof r.poster_path === "string" ? r.poster_path : "" } : { id: 0, p: "" };
}
var hasCatalogGet = () => {
  try {
    return typeof kino.catalog === "object" && kino.catalog && typeof kino.catalog.get === "function";
  } catch (_) {
    return false;
  }
};
async function enrichTmdb(items, { max = 24, budgetMs = 2500 } = {}) {
  try {
    if (!tmdbAvailable() || !Array.isArray(items) || !items.length) return 0;
    const deadline = Date.now() + budgetMs;
    const cands = [];
    const seen = /* @__PURE__ */ new Set();
    for (const it of items.slice(0, 48)) {
      if (!it || it.poster || it.kind !== "movie" && it.kind !== "series" || !it.title) continue;
      const { name, year } = cleanTitle(it.title, it.year);
      const find = findKey(name);
      if (!find) continue;
      const tv = it.kind === "series";
      const id = /^[ms]-/.test(String(it.id)) ? String(it.id) : idOf(tv ? "series" : "movies", find, year);
      const shown2 = displayTitle(name);
      if (seen.has(id)) continue;
      seen.add(id);
      cands.push({ item: it, id, name: shown2, find: findKey(shown2), year, tv, kind: tv ? "series" : "movies" });
    }
    if (!cands.length) return 0;
    const rows2 = /* @__PURE__ */ new Map();
    if (hasCatalogGet()) {
      try {
        for (const r of await kino.catalog.get(cands.map((c) => c.id)) || []) rows2.set(r.id, r);
      } catch (_) {
      }
    }
    const map = readMap();
    const now = today();
    const queue = [];
    for (const c of cands) {
      const row3 = rows2.get(c.id);
      const d = row3 ? dataOf(row3) : null;
      const t = d ? Number(d.t) || 0 : map[c.id] && map[c.id][0] || 0;
      const tried = d ? Number(d.a) || 0 : map[c.id] && map[c.id][1] || 0;
      const p = d ? typeof d.p === "string" ? d.p : "" : map[c.id] && typeof map[c.id][2] === "string" ? map[c.id][2] : "";
      if (t > 0 && p) {
        c.item.ids = { ...c.item.ids || {}, tmdb: t };
        if (!c.item.poster) c.item.poster = posterUrl(p);
        stats2.cached++;
        continue;
      }
      if (t > 0) {
        c.item.ids = { ...c.item.ids || {}, tmdb: t };
      }
      if (tried && now - tried < RETRY_DAYS) {
        stats2.skippedFresh++;
        continue;
      }
      queue.push(c);
    }
    const work = queue.slice(0, max);
    const done = [];
    let stop = false;
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, work.length) }, async () => {
      while (!stop && next < work.length && Date.now() < deadline) {
        const c = work[next++];
        try {
          stats2.queries++;
          const r = await queryOne(c);
          const id = r.id;
          done.push([c, id, r.p]);
          if (id) {
            stats2.found++;
            c.item.ids = { ...c.item.ids || {}, tmdb: id };
            if (r.p && !c.item.poster) c.item.poster = posterUrl(r.p);
          } else stats2.missed++;
        } catch (e) {
          stats2.errors++;
          const code = e && e.code;
          if (code === "rate_limited") {
            stats2.rateLimited++;
            stop = true;
          } else if (code === "no_tmdb_key") {
            disabled = true;
            stop = true;
          } else if (code === "timeout") stop = true;
        }
      }
    }));
    if (done.length) {
      const upserts = [];
      let mapDirty = false;
      for (const [c, id, p] of done) {
        const row3 = rows2.get(c.id);
        if (row3) upserts.push({ id: row3.id, title: row3.title, sort: row3.sort, data: { ...dataOf(row3), t: id, ...id ? { p: p || "-" } : {}, ...id ? { a: 0 } : { a: now } } });
        else {
          delete map[c.id];
          map[c.id] = id ? [id, now, p || "-"] : [id, now];
          mapDirty = true;
        }
      }
      if (upserts.length) {
        try {
          await kino.catalog.upsert(upserts);
        } catch (_) {
        }
      }
      if (mapDirty) writeMap(map);
    }
    return cands.filter((c) => c.item.ids && c.item.ids.tmdb).length;
  } catch (_) {
    return 0;
  }
}

// src/categoryTable.js
var VOD = {
  "1147": ["Estrenos 2026", "es-419", "estrenos", 0, "H"],
  "1102": ["Estrenos 2026", "es-ES", "estrenos", 25, ""],
  "1125": ["New Releases 2026", "en", "estrenos", 48, ""],
  "1149": ["Cine 2025", "es-419", "estrenos", 102, "H"],
  "1151": ["Cine 2025", "es-ES", "estrenos", 126, ""],
  "1154": ["Movies 2025", "en", "estrenos", 149, ""],
  "1150": ["Cine 2024", "es-419", "estrenos", 203, ""],
  "1152": ["Cine 2024", "es-ES", "estrenos", 227, ""],
  "1153": ["Movies 2024", "en", "estrenos", 250, ""],
  "1126": ["Acci\xF3n", "es-419", "generos", 10004, "H"],
  "1055": ["Acci\xF3n", "es-ES", "generos", 10028, ""],
  "1104": ["Action", "en", "generos", 10051, ""],
  "1129": ["Comedia", "es-419", "generos", 10109, "H"],
  "1058": ["Comedia", "es-ES", "generos", 10133, ""],
  "1107": ["Comedy", "en", "generos", 10155, ""],
  "1136": ["Terror", "es-419", "generos", 10223, "H"],
  "1065": ["Terror", "es-ES", "generos", 10246, ""],
  "1114": ["Horror", "en", "generos", 10261, ""],
  "1128": ["Animaci\xF3n", "es-419", "generos", 10305, "H"],
  "1132": ["Drama", "es-419", "generos", 10312, "H"],
  "1057": ["Animaci\xF3n", "es-ES", "generos", 10329, ""],
  "1061": ["Drama", "es-ES", "generos", 10336, ""],
  "1110": ["Drama", "en", "generos", 10357, ""],
  "1127": ["Aventura", "es-419", "generos", 10406, "H"],
  "1056": ["Aventura", "es-ES", "generos", 10430, ""],
  "1106": ["Animation", "en", "generos", 10453, ""],
  "1146": ["Ciencia Ficci\xF3n", "es-419", "generos", 10508, ""],
  "1101": ["Ciencia Ficci\xF3n", "es-ES", "generos", 10532, ""],
  "1105": ["Adventure", "en", "generos", 10552, ""],
  "1141": ["Suspenso", "es-419", "generos", 10622, ""],
  "1070": ["Suspenso", "es-ES", "generos", 10645, ""],
  "1118": ["Science Fiction", "en", "generos", 10665, ""],
  "1139": ["Romance", "es-419", "generos", 10721, ""],
  "1068": ["Romance", "es-ES", "generos", 10744, ""],
  "1117": ["Romance", "en", "generos", 10764, ""],
  "1120": ["Thriller", "en", "generos", 10766, ""],
  "1133": ["Familia", "es-419", "generos", 10813, ""],
  "1062": ["Familia", "es-ES", "generos", 10837, ""],
  "1111": ["Family", "en", "generos", 10854, ""],
  "1130": ["Crimen", "es-419", "generos", 10910, ""],
  "1059": ["Crimen", "es-ES", "generos", 10934, ""],
  "1108": ["Crime", "en", "generos", 10956, ""],
  "1134": ["Fantas\xEDa", "es-419", "generos", 11014, ""],
  "1063": ["Fantas\xEDa", "es-ES", "generos", 11038, ""],
  "1112": ["Fantasy", "en", "generos", 11059, ""],
  "1138": ["Misterio", "es-419", "generos", 11116, ""],
  "1067": ["Misterio", "es-ES", "generos", 11140, ""],
  "1116": ["Mystery", "en", "generos", 11163, ""],
  "1142": ["B\xE9lica", "es-419", "generos", 11207, ""],
  "1071": ["B\xE9lica", "es-ES", "generos", 11231, ""],
  "1121": ["War", "en", "generos", 11268, ""],
  "1131": ["Documental", "es-419", "generos", 11311, ""],
  "1060": ["Documental", "es-ES", "generos", 11335, ""],
  "1109": ["Documentary", "en", "generos", 11358, ""],
  "1135": ["Historia", "es-419", "generos", 11415, ""],
  "1064": ["Historia", "es-ES", "generos", 11439, ""],
  "1113": ["History", "en", "generos", 11460, ""],
  "1137": ["M\xFAsica", "es-419", "generos", 11518, ""],
  "1066": ["M\xFAsica", "es-ES", "generos", 11541, ""],
  "1115": ["Music", "en", "generos", 11562, ""],
  "1143": ["Western", "es-419", "generos", 11624, ""],
  "1072": ["Western", "es-ES", "generos", 11647, ""],
  "1122": ["Western", "en", "generos", 11669, ""],
  "1155": ["Cine Cam", "es-419", "otros", 48901, "h"],
  "1253": ["Religion", "es-419", "otros", 48917, ""],
  "1144": ["Otros", "es-419", "otros", 48919, ""],
  "1140": ["Pelicula de TV", "es-419", "otros", 48920, ""],
  "1089": ["Others", "es-ES", "otros", 48942, ""],
  "1069": ["Pel\xEDcula de TV", "es-ES", "otros", 48943, ""],
  "1119": ["TV Movie", "en", "otros", 48967, ""],
  "1047": ["Eros +18", "es-419", "otros", 48970, "a"],
  "1158": ["TestApp", "es-419", "otros", 48971, "h"]
};
var SERIES = {
  "684": ["Netflix", "es-419", "plataformas", 0, "H"],
  "1053": ["Netflix", "es-ES", "plataformas", 75, ""],
  "687": ["Disney+", "es-419", "plataformas", 101, "H"],
  "1052": ["Disney", "es-ES", "plataformas", 165, ""],
  "688": ["HBO", "es-419", "plataformas", 204, "H"],
  "1197": ["HBO Max", "es-ES", "plataformas", 270, ""],
  "1017": ["Amazon Prime", "es-419", "plataformas", 303, "H"],
  "1051": ["Amazon", "es-ES", "plataformas", 357, ""],
  "1213": ["Amazon", "en", "plataformas", 385, ""],
  "1021": ["Apple TV+", "es-419", "plataformas", 402, ""],
  "1189": ["Apple TV", "es-ES", "plataformas", 461, ""],
  "1054": ["Paramount", "es-419", "plataformas", 506, ""],
  "778": ["Max", "es-419", "plataformas", 628, ""],
  "704": ["Hulu", "es-419", "plataformas", 724, ""],
  "698": ["Peacock", "es-419", "plataformas", 833, ""],
  "729": ["Showtime", "es-419", "plataformas", 943, ""],
  "1205": ["Skyshowtime", "es-ES", "plataformas", 1079, ""],
  "748": ["Starz", "es-419", "plataformas", 1146, ""],
  "730": ["Mgm+", "es-419", "plataformas", 1229, ""],
  "1192": ["Crunchyroll", "es-ES", "plataformas", 1364, ""],
  "1195": ["Filmin", "es-ES", "plataformas", 1468, ""],
  "711": ["Movistar Plus+", "es-419", "plataformas", 1530, ""],
  "1201": ["Movistar", "es-ES", "plataformas", 1574, ""],
  "777": ["VIX Premium", "es-419", "plataformas", 1654, ""],
  "1208": ["Tivify", "es-ES", "plataformas", 1782, ""],
  "720": ["Quibi", "es-419", "plataformas", 1834, ""],
  "742": ["Youtube", "es-419", "plataformas", 1955, ""],
  "1016": ["Otras Plataformas", "es-419", "plataformas", 2032, ""],
  "1040": ["Novelas", "es-419", "generos", 20005, ""],
  "1206": ["Telenovelas", "es-ES", "generos", 20180, ""],
  "1207": ["Telenovelas Latinas", "es-ES", "generos", 20181, ""],
  "1041": ["Series Animadas", "es-419", "generos", 20238, ""],
  "1187": ["Animadas", "es-ES", "generos", 20359, ""],
  "1042": ["Series Anime", "es-419", "generos", 20439, ""],
  "1188": ["Anime", "es-ES", "generos", 20560, ""],
  "1043": ["Series Documentales", "es-419", "generos", 20640, ""],
  "1193": ["Docuseries", "es-ES", "generos", 20766, ""],
  "1044": ["Series Dramas", "es-419", "generos", 20841, ""],
  "1198": ["K-Dramas", "es-ES", "generos", 20971, ""],
  "1209": ["Turkas", "es-ES", "generos", 21083, ""],
  "1199": ["Latinas", "es-ES", "generos", 21172, ""],
  "1045": ["Series Retro", "es-419", "generos", 21242, ""],
  "1050": ["Variadas", "es-ES", "generos", 21384, ""],
  "696": ["ABC", "es-419", "canales", 30007, ""],
  "717": ["ABC TV", "es-419", "canales", 30008, ""],
  "697": ["Fox", "es-419", "canales", 30119, ""],
  "707": ["NBC", "es-419", "canales", 30231, ""],
  "725": ["CBS", "es-419", "canales", 30315, ""],
  "718": ["TNT", "es-419", "canales", 30451, ""],
  "769": ["AMC", "es-419", "canales", 30509, ""],
  "1186": ["AMC", "es-ES", "canales", 30558, ""],
  "716": ["FX", "es-419", "canales", 30622, ""],
  "745": ["The CW", "es-419", "canales", 30750, ""],
  "686": ["Syfy", "es-419", "canales", 30848, ""],
  "780": ["USA Network", "es-419", "canales", 30952, ""],
  "804": ["Freeform", "es-419", "canales", 31021, ""],
  "868": ["Lifetime", "es-419", "canales", 31127, ""],
  "874": ["Discovery", "es-419", "canales", 31218, ""],
  "744": ["History", "es-419", "canales", 31323, ""],
  "1018": ["BBC", "es-419", "canales", 31412, ""],
  "1019": ["ITV", "es-419", "canales", 31525, ""],
  "714": ["Channel 4", "es-419", "canales", 31616, ""],
  "1020": ["SVT", "es-419", "canales", 31747, ""],
  "756": ["ZDF", "es-419", "canales", 31856, ""],
  "690": ["Das Erste", "es-419", "canales", 31917, ""],
  "773": ["Rte One", "es-419", "canales", 32036, ""],
  "1022": ["CBC", "es-419", "canales", 32114, ""],
  "1023": ["RTVE", "es-419", "canales", 32237, ""],
  "1202": ["RTVE", "es-ES", "canales", 32276, ""],
  "1024": ["France TV", "es-419", "canales", 32320, ""],
  "1025": ["RAI", "es-419", "canales", 32435, ""],
  "821": ["Sky", "es-419", "canales", 32544, ""],
  "708": ["Telecinco", "es-419", "canales", 32649, ""],
  "760": ["Antena 3", "es-419", "canales", 32710, ""],
  "721": ["Atresplayer", "es-419", "canales", 32811, ""],
  "1191": ["Atresplayer", "es-ES", "canales", 32863, ""],
  "1190": ["Atresmedia", "es-ES", "canales", 32962, ""],
  "764": ["Canal+", "es-419", "canales", 33013, ""],
  "855": ["Las Estrellas", "es-419", "canales", 33126, ""],
  "723": ["Viaplay", "es-419", "canales", 33253, ""],
  "757": ["Stan", "es-419", "canales", 33345, ""],
  "1194": ["Eventos Deportivos", "es-ES", "otros", 48967, ""],
  "1196": ["Formula 1", "es-ES", "otros", 48969, ""],
  "1200": ["Moto GP", "es-ES", "otros", 48973, ""],
  "1203": ["Series 4K", "es-ES", "otros", 48977, ""],
  "1204": ["Series TV", "es-ES", "otros", 48978, ""]
};
var LIVE = {
  "eventos diarios 03 11": ["Eventos Diarios 03/11", "", "deportes", "premium", 0, ""],
  "eventos diarios exclusivos": ["Eventos Diarios \xB7 Exclusivos", "", "deportes", "premium", 1, ""],
  "cine premium": ["Cine Premium", "", "peliculas", "premium", 2, ""],
  "deportes premium": ["Deportes Premium", "", "deportes", "premium", 4, ""],
  "movies channels usa": ["Movies Channels - USA", "US", "peliculas", "paises", 10003, ""],
  "documentary science usa": ["Documentary & Science - USA", "US", "documentales", "paises", 10007, ""],
  "entertainment usa": ["Entertainment - USA", "US", "entretenimiento", "paises", 10009, ""],
  "news usa": ["News - USA", "US", "noticias", "paises", 10013, ""],
  "kids cartoons usa": ["Kids & Cartoons - USA", "US", "infantil", "paises", 10015, ""],
  "usa 24 7 mix": ["USA - 24/7 - Mix", "US", "", "paises", 10029, ""],
  "cine box 24 7 usa": ["Cine Box - 24/7 - USA", "US", "peliculas", "paises", 10032, ""],
  "argentina": ["Argentina", "AR", "", "paises", 10047, ""],
  "brasil": ["Brasil", "BR", "", "paises", 10048, ""],
  "bolivia": ["Bolivia", "BO", "", "paises", 10050, ""],
  "bolivia 2 test": ["Bolivia 2 (test)", "BO", "", "paises", 10051, "h"],
  "canada general": ["Canada - General", "CA", "", "paises", 10052, ""],
  "canada cinema entertainment": ["Canada - Cinema - Entertainment", "CA", "entretenimiento", "paises", 10053, ""],
  "canada french": ["Canada - French", "CA", "", "paises", 10055, ""],
  "canada local": ["Canada - Local", "CA", "", "paises", 10056, ""],
  "canada kids": ["Canada - Kids", "CA", "infantil", "paises", 10057, ""],
  "chile": ["Chile", "CL", "", "paises", 10058, ""],
  "colombia": ["Colombia", "CO", "", "paises", 10059, ""],
  "colombia 2": ["Colombia 2", "CO", "", "paises", 10060, ""],
  "costa rica": ["Costa Rica", "CR", "", "paises", 10061, ""],
  "curacao": ["Cura\xE7ao", "CW", "", "paises", 10062, ""],
  "cuba": ["Cuba", "CU", "", "paises", 10063, ""],
  "ecuador": ["Ecuador", "EC", "", "paises", 10064, ""],
  "el salvador": ["EL Salvador", "SV", "", "paises", 10066, ""],
  "guatemala": ["Guatemala", "GT", "", "paises", 10067, ""],
  "haiti": ["Haiti", "HT", "", "paises", 10068, ""],
  "honduras": ["Honduras", "HN", "", "paises", 10069, ""],
  "jamaika": ["Jamaika", "JM", "", "paises", 10071, ""],
  "mexico": ["Mexico", "MX", "", "paises", 10072, ""],
  "vix mexico": ["VIX - Mexico", "MX", "", "paises", 10073, ""],
  "nicaragua": ["Nicaragua", "NI", "", "paises", 10075, ""],
  "panama": ["Panama", "PA", "", "paises", 10076, ""],
  "paraguay": ["Paraguay", "PY", "", "paises", 10077, ""],
  "peru": ["Peru", "PE", "", "paises", 10078, ""],
  "puerto rico": ["Puerto Rico", "PR", "", "paises", 10080, ""],
  "r dominicana": ["R. Dominicana", "DO", "", "paises", 10081, ""],
  "uruguay": ["Uruguay", "UY", "", "paises", 10083, ""],
  "uruguay 2": ["Uruguay 2", "UY", "", "paises", 10084, ""],
  "abc local usa": ["ABC - Local - USA", "US", "", "paises", 10085, ""],
  "cbs local usa": ["CBS Local - USA", "US", "", "paises", 10086, ""],
  "cw local usa": ["CW - Local - USA", "US", "", "paises", 10087, ""],
  "fox local usa": ["Fox - Local - USA", "US", "", "paises", 10089, ""],
  "nbc local usa": ["NBC - Local - USA", "US", "", "paises", 10090, ""],
  "venezuela": ["Venezuela", "VE", "", "paises", 10091, ""],
  "espana": ["Espa\xF1a", "ES", "", "paises", 10092, ""],
  "cine y series espana": ["Cine y Series Espa\xF1a", "ES", "peliculas", "paises", 10093, ""],
  "documentales espana": ["Documentales Espa\xF1a", "ES", "documentales", "paises", 10098, ""],
  "dazn espana": ["DAZN Espa\xF1a", "ES", "", "paises", 10099, ""],
  "espana autonomicos": ["Espa\xF1a - Autonomicos", "ES", "", "paises", 10101, ""],
  "france": ["France", "FR", "", "paises", 10102, ""],
  "germany": ["Germany", "DE", "", "paises", 10104, ""],
  "italy": ["Italy", "IT", "", "paises", 10105, ""],
  "marruecos": ["Marruecos", "MA", "", "paises", 10106, ""],
  "netherlands": ["Netherlands", "NL", "", "paises", 10107, ""],
  "portugal": ["Portugal", "PT", "", "paises", 10108, ""],
  "uk": ["UK", "GB", "", "paises", 10110, ""],
  "sports usa": ["Sports - USA", "US", "deportes", "deportes", 20005, ""],
  "directv sports ar co ec pe ch ur": ["Directv Sports AR-CO-EC-PE-CH-UR", "", "deportes", "deportes", 20016, ""],
  "champions league": ["Champions League", "", "deportes", "deportes", 20036, ""],
  "formula 1": ["Formula 1", "", "deportes", "deportes", 20037, ""],
  "motor event": ["Motor - Event", "", "deportes", "deportes", 20038, ""],
  "nba eventos": ["NBA Eventos", "", "deportes", "deportes", 20039, ""],
  "nhl eventos": ["NHL Eventos", "", "deportes", "deportes", 20040, ""],
  "nfl eventos": ["NFL Eventos", "", "deportes", "deportes", 20041, ""],
  "peacock events": ["Peacock Events", "", "deportes", "deportes", 20042, ""],
  "ppv events": ["PPV Events", "", "deportes", "deportes", 20043, ""],
  "tenis padel": ["Tenis / Padel", "", "deportes", "deportes", 20044, ""],
  "ufc eventos": ["UFC Eventos", "", "deportes", "deportes", 20045, ""],
  "wnba events": ["WNBA Events", "", "deportes", "deportes", 20046, ""],
  "brasil sports": ["Brasil Sports", "BR", "deportes", "deportes", 20049, ""],
  "canada sports": ["Canada - Sports", "CA", "deportes", "deportes", 20054, ""],
  "liga pro ec": ["Liga Pro EC", "", "deportes", "deportes", 20065, ""],
  "deportes honduras": ["Deportes Honduras", "HN", "deportes", "deportes", 20070, ""],
  "liga mexicana baseball lmp": ["Liga Mexicana Baseball - LMP", "", "deportes", "deportes", 20074, ""],
  "deportes peru": ["Deportes Peru", "PE", "deportes", "deportes", 20079, ""],
  "beisbol r dominicana": ["Beisbol R. Dominicana", "DO", "deportes", "deportes", 20082, ""],
  "liga endesa": ["Liga Endesa", "", "deportes", "deportes", 20094, ""],
  "futbol espana": ["Futbol Espa\xF1a", "ES", "deportes", "deportes", 20095, ""],
  "deportes espana": ["Deportes Espa\xF1a", "ES", "deportes", "deportes", 20097, ""],
  "france sports": ["France Sports", "FR", "deportes", "deportes", 20103, ""],
  "portugal sports": ["Portugal Sports", "PT", "deportes", "deportes", 20109, ""],
  "uk sports": ["UK Sports", "GB", "deportes", "deportes", 20111, ""],
  "deportes arabes": ["Deportes Arabes", "", "deportes", "deportes", 20112, ""],
  "conference league": ["Conference League", "", "deportes", "deportes", 20113, ""],
  "copa sudamericana": ["Copa Sudamericana", "", "deportes", "deportes", 20114, ""],
  "europa league": ["Europa League", "", "deportes", "deportes", 20115, ""],
  "libertadores": ["Libertadores", "", "deportes", "deportes", 20116, ""],
  "mlb eventos": ["MLB Eventos", "", "deportes", "deportes", 20117, ""],
  "ncaab solo eventos": ["NCAAB - Solo Eventos", "", "deportes", "deportes", 20118, ""],
  "nfl teams only events": ["NFL Teams - Only Events", "", "deportes", "deportes", 20119, ""],
  "premier league": ["Premier League", "", "deportes", "deportes", 20120, ""],
  "todo motor": ["Todo Motor", "", "deportes", "deportes", 20121, ""],
  "cultura": ["Cultura", "", "documentales", "tematicos", 30006, ""],
  "entretenimiento": ["Entretenimiento", "", "entretenimiento", "tematicos", 30008, ""],
  "noticias": ["Noticias", "", "noticias", "tematicos", 30012, ""],
  "infantiles": ["Infantiles", "", "infantil", "tematicos", 30014, ""],
  "24 7 animacion": ["24/7 - Animacion", "", "infantil", "tematicos", 30017, ""],
  "24 7 dibujos animados n": ["24/7 - Dibujos Animados-N", "", "infantil", "tematicos", 30020, ""],
  "24 7 series y reality n": ["24/7 - Series y Reality-N", "", "series", "tematicos", 30021, ""],
  "24 7 peliculas n": ["24/7 - Peliculas-N", "", "peliculas", "tematicos", 30022, ""],
  "24 7 anime": ["24/7 Anime", "", "anime", "tematicos", 30023, ""],
  "24 7 documentales": ["24/7 - Documentales", "", "documentales", "tematicos", 30024, ""],
  "extra cine": ["Extra Cine", "", "peliculas", "tematicos", 30026, ""],
  "novelas y novelas": ["Novelas y Novelas", "", "series", "tematicos", 30027, ""],
  "musica": ["Musica", "", "musica", "tematicos", 30033, ""],
  "radio 60 70": ["Radio 60,70", "", "musica", "radio", 40122, ""],
  "radio 80 90": ["Radio 80,90", "", "musica", "radio", 40123, ""],
  "radio alternativo": ["Radio Alternativo", "", "musica", "radio", 40124, ""],
  "radio cristiana": ["Radio Cristiana", "", "musica", "radio", 40125, ""],
  "radio clasica": ["Radio Clasica", "", "musica", "radio", 40126, ""],
  "radio club": ["Radio Club", "", "musica", "radio", 40127, ""],
  "radio pop": ["Radio Pop", "", "musica", "radio", 40128, ""],
  "radio retro": ["Radio Retro", "", "musica", "radio", 40129, ""],
  "radio dance": ["Radio Dance", "", "musica", "radio", 40130, ""],
  "radio disco": ["Radio Disco", "", "musica", "radio", 40131, ""],
  "radio electronica": ["Radio Electronica", "", "musica", "radio", 40132, ""],
  "radio hard rock": ["Radio Hard Rock", "", "musica", "radio", 40133, ""],
  "radio hip hop": ["Radio Hip Hop", "", "musica", "radio", 40134, ""],
  "radio jazz": ["Radio Jazz", "", "musica", "radio", 40135, ""],
  "radio latino": ["Radio Latino", "", "musica", "radio", 40136, ""],
  "radio reggae": ["Radio Reggae", "", "musica", "radio", 40137, ""],
  "radio salsa": ["Radio Salsa", "", "musica", "radio", 40138, ""],
  "radio sinfonica": ["Radio Sinfon\xEDca", "", "musica", "radio", 40139, ""],
  "radio techno": ["Radio Techno", "", "musica", "radio", 40140, ""],
  "radio metal": ["Radio Metal", "", "musica", "radio", 40141, ""],
  "telemundo unimas univision galavision": ["Telemundo-Unimas-Univision-Galavision", "", "", "otros", 50010, ""],
  "telemundo unimas univision galavision opc2": ["Telemundo - Unimas - Univision - Galavision OPC2", "", "", "otros", 50011, ""],
  "24 7 comedia": ["24/7 - Comedia", "", "", "otros", 50018, ""],
  "24 7 programas de tv": ["24/7 - Programas de TV", "", "", "otros", 50019, ""],
  "24 7 temporal": ["24/7 - Temporal", "", "", "otros", 50025, "h"],
  "vix": ["VIX", "", "", "otros", 50028, ""],
  "gran hermano uy": ["Gran Hermano UY", "", "", "otros", 50030, ""],
  "la granja vip": ["LA Granja Vip", "", "", "otros", 50031, ""],
  "religion": ["Religion", "", "", "otros", 50034, ""],
  "club fight": ["Club Fight", "", "", "otros", 50035, ""],
  "testapp": ["Testapp", "", "", "otros", 50088, "h"],
  "rfef tv": ["RFEF TV", "", "", "otros", 50100, ""],
  "adultos": ["Adultos", "", "", "otros", 50142, "a"]
};

// src/categoryRules.js
var GROUPS = ["estrenos", "generos", "plataformas", "canales", "otros"];
var GROUP_ORDER = { vod: GROUPS, series: ["plataformas", "estrenos", "generos", "canales", "otros"] };
var LIVE_GROUPS = ["premium", "paises", "deportes", "tematicos", "radio", "otros"];
var normKey = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
var ESTRENOS = /\b(estrenos?|new releases?)\b|\b(cine|movies?|peliculas?) (19|20)\d\d\b/;
var PLATFORMS = ["netflix", "disney", "hbo", "amazon", "apple", "paramount", "max", "hulu", "peacock", "showtime", "skyshowtime", "starz", "mgm", "crunchyroll", "filmin", "movistar", "vix", "tivify", "quibi", "youtube", "otras plataformas"];
var CHANNELS = ["abc", "fox", "nbc", "cbs", "tnt", "amc", "fx", "the cw", "syfy", "usa network", "freeform", "lifetime", "discovery", "history", "bbc", "itv", "channel 4", "svt", "zdf", "das erste", "rte one", "cbc", "rtve", "france tv", "rai", "sky", "telecinco", "antena 3", "atresplayer", "atresmedia", "canal", "las estrellas", "viaplay", "stan"];
var VOD_GENRES = ["accion", "action", "comedia", "comedy", "terror", "horror", "drama", "animacion", "animation", "aventura", "adventure", "ciencia ficcion", "science fiction", "suspenso", "thriller", "romance", "familia", "family", "crimen", "crime", "fantasia", "fantasy", "misterio", "mystery", "belica", "war", "documental", "documentary", "historia", "history", "musica", "music", "western"];
var SERIES_GENRES = ["novelas", "telenovelas", "series animadas", "animadas", "series anime", "anime", "series documentales", "docuseries", "series dramas", "k dramas", "turkas", "latinas", "series retro", "variadas"];
var hasWord = (t, w) => (" " + t + " ").includes(" " + w + " ");
var indexIn = (list5, t) => list5.findIndex((w) => hasWord(t, w));
function groupOf(kind, title2) {
  const t = normKey(title2);
  if (ESTRENOS.test(t)) {
    if (/\b(estrenos?|new releases?)\b/.test(t)) return { group: "estrenos", rank: 0 };
    const year = Number((t.match(/(?:19|20)\d\d/) || [2025])[0]);
    return { group: "estrenos", rank: 1 + Math.abs(2025 - year) };
  }
  if (kind === "series") {
    let i = indexIn(PLATFORMS, t);
    if (i >= 0) return { group: "plataformas", rank: i };
    i = indexIn(SERIES_GENRES, t);
    if (i >= 0) return { group: "generos", rank: i };
    i = indexIn(CHANNELS, t);
    if (i >= 0) return { group: "canales", rank: i };
    return { group: "otros", rank: 400 };
  }
  const g = indexIn(VOD_GENRES, t);
  if (g >= 0) return { group: "generos", rank: Math.floor(g / 2) };
  return { group: "otros", rank: 400 };
}
function liveGroupOf(title2, country, genre) {
  const t = normKey(title2);
  if (/\b(premium|eventos diarios|exclusivos)\b/.test(t)) return "premium";
  if (/^radio\b/.test(t)) return "radio";
  if (genre === "deportes") return "deportes";
  if (country) return "paises";
  if (genre) return "tematicos";
  return "otros";
}
function fallbackVod(kind, id, name, i) {
  const { title: title2, lang: lang5 } = cleanCategoryName(name);
  const { group } = groupOf(kind, title2);
  return { id: String(id), name, title: titleCase(title2), lang: lang5, group, order: GROUP_ORDER[kind].indexOf(group) * 1e4 + 9e3 + Math.min(i, 999), home: false, adult: isAdultName(name), known: false };
}
function fallbackLive(name, i) {
  const title2 = prettyLiveTitle(name);
  const country = countryOf(title2) || countryOf(name) || "";
  const genre = liveGenreOf(title2) || liveGenreOf(name) || "";
  const group = liveGroupOf(title2, country, genre);
  return { name, title: title2, country, genre, group, order: LIVE_GROUPS.indexOf(group) * 1e4 + 9e3 + Math.min(i, 999), adult: isAdultName(name), known: false };
}

// src/categories.js
var langRank = (l) => {
  const i = LANG_ORDER.indexOf(l);
  return i < 0 ? LANG_ORDER.length : i;
};
var SEARCH_GROUPS = ["generos", "estrenos", "plataformas", "canales", "otros"];
function mergeVod(kind, list5, { showAdult: showAdult2 = false, table = null } = {}) {
  const T = table || (kind === "vod" ? VOD : SERIES);
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  (Array.isArray(list5) ? list5 : []).forEach((c, i) => {
    const id = String(c.category_id || "");
    const name = String(c.category_name || "").trim();
    if (!id || !name) return;
    const e = T[id];
    let cat;
    if (e && normKey(cleanCategoryName(name).title) === normKey(e[0])) {
      const [title2, lang5, group, order, flags] = e;
      if (flags.includes("h")) return;
      cat = { id, name, title: title2, lang: lang5, group, order, home: flags.includes("H"), adult: flags.includes("a"), known: true };
      if (/^\s*\|/.test(name)) {
        const p = cleanCategoryName(name);
        cat.lang = p.lang;
        cat.title = p.title;
        cat.home = false;
      }
    } else cat = fallbackVod(kind, id, name, i);
    if (cat.adult && !showAdult2) return;
    const key = cat.lang + "|" + normKey(cat.title);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(cat);
  });
  return out.sort((a, b) => Number(a.adult) - Number(b.adult) || langRank(a.lang) - langRank(b.lang) || a.order - b.order);
}
var searchOrder = (cats) => [...cats].sort((a, b) => Number(a.adult) - Number(b.adult) || langRank(a.lang) - langRank(b.lang) || SEARCH_GROUPS.indexOf(a.group) - SEARCH_GROUPS.indexOf(b.group) || a.order - b.order);
var homeOrder = (cats) => [...cats.filter((c) => c.home && !c.adult), ...cats.filter((c) => !(c.home && !c.adult) && !c.adult)];
function mergeLive(list5, { showAdult: showAdult2 = false } = {}) {
  const seen = /* @__PURE__ */ new Map();
  const out = [];
  (Array.isArray(list5) ? list5 : []).forEach((c, i) => {
    const id = String(c.category_id || "");
    const name = String(c.category_name || "").trim();
    if (!id || !name) return;
    const key = normKey(prettyLiveTitle(name));
    const e = LIVE[key];
    let cat;
    if (e) {
      const [title2, country, genre, group, order, flags] = e;
      if (flags.includes("h")) return;
      cat = { id, name, title: title2, country, genre, group, order, adult: flags.includes("a"), known: true };
    } else cat = { id, ...fallbackLive(name, i) };
    if (cat.adult && !showAdult2) return;
    const n = (seen.get(key) || 0) + 1;
    seen.set(key, n);
    if (n > 1) cat.title = `${cat.title} (${n})`;
    out.push(cat);
  });
  return out.sort((a, b) => a.order - b.order);
}

// src/i18n.js
var TEXTS = Object.freeze({
  tabHome: ["Inicio", "Home"],
  tabMovies: ["Pel\xEDculas", "Movies"],
  tabSeries: ["Series", "Series"],
  tabLive: ["En vivo", "Live"],
  watch: ["Ver", "Watch"],
  info: ["Detalles", "Details"],
  search: ["Buscar", "Search"],
  searchTitle: ["Buscar", "Search"],
  searchHint: ["Pel\xEDcula o serie", "Movie or series"],
  searchFailed: ["La b\xFAsqueda fall\xF3.", "The search failed."],
  noResults: ["No encontramos nada con esas palabras.", "Nothing found for those words."],
  searchedBefore: ["Buscado antes", "Searched before"],
  retry: ["Reintentar", "Retry"],
  category: ["Categor\xEDa", "Category"],
  allCats: ["Todas las categor\xEDas", "All categories"],
  more: ["Cargar m\xE1s categor\xEDas", "Load more categories"],
  back: ["Atr\xE1s", "Back"],
  close: ["Cerrar", "Close"],
  settings: ["Ajustes", "Settings"],
  pin: ["Agregar a la pantalla de inicio", "Add to home screen"],
  featured: ["Destacados", "Featured"],
  menu: ["Men\xFA", "Menu"],
  live: ["En vivo", "Live"],
  liveSearchHint: ["Buscar un canal", "Search a channel"],
  liveCategory: ["Categor\xEDa", "Category"],
  liveEmpty: ["No hay canales para mostrar.", "No channels to show."],
  matchLooking: ["Buscando este partido\u2026", "Looking for this match\u2026"],
  matchHere: ["Este partido", "This match"],
  matchNone: ["No encontr\xE9 este partido en este servidor.", "I could not find this match on this server."],
  matchMaybe: ["Puede estar en estos canales", "It may be on these channels"],
  seeSports: ["Ver canales de deportes", "See sports channels"],
  changeServer: ["Cambiar de servidor", "Change server"],
  liveMore: ["Se muestran los primeros {n}. Usa la b\xFAsqueda para encontrar otros.", "Showing the first {n}. Use search to find others."],
  seeLive: ["Ver todo En vivo", "See all Live"],
  partial: ["Algunas filas no cargaron.", "Some rows did not load."],
  searchPartial: ["Resultados parciales: no se revisaron todas las categor\xEDas (el servidor limita las peticiones).", "Partial results: not every category was checked (the server limits requests)."],
  verifying: ["Verificando servidores\u2026", "Checking servers\u2026"],
  firstPickTitle: ["Elige tu servidor", "Choose your server"],
  firstPickHint: ["Elige desde d\xF3nde ver. El primero ya est\xE1 listo; puedes elegir otro. Luego lo cambias cuando quieras con el bot\xF3n \u{1F310}.", "Pick where to watch from. The first one is ready; you can choose another. Change it anytime later with the \u{1F310} button."],
  empty: ["Todav\xEDa no hay nada para mostrar.", "Nothing to show yet."],
  failed: ["No se pudo cargar. Revisa tu conexi\xF3n.", "Could not load. Check your connection."],
  setTitle: ["Ajustes de Vegeta TV", "Vegeta TV settings"],
  setConnection: ["Conexi\xF3n", "Connection"],
  setConnectionHint: ["Los servidores se obtienen solos. Aqu\xED puedes cambiar de uno si va mal.", "Servers are picked automatically. Switch here if one misbehaves."],
  setServer: ["Servidor activo", "Active server"],
  setServerOk: ["Responde", "Online"],
  setServerDown: ["Sin respuesta", "No answer"],
  setServerNone: ["Sin servidores", "No servers"],
  setServerPos: ["{i} de {n} en la lista", "{i} of {n} in the list"],
  setPick: ["Elegir servidor", "Choose server"],
  setPickHint: ["Cada servidor muestra su pa\xEDs. Elige el tuyo; si uno no responde o no trae buenos canales o logos, prueba otro.", "Each server shows its country. Pick yours; if one does not answer or has poor channels or logos, try another."],
  srvSelected: ["Servidor fijado: {server}", "Server set: {server}"],
  srvSelectFail: ["No respondi\xF3 {server}. Prueba otro.", "{server} did not answer. Try another."],
  setSwitch: ["Cambiar servidor", "Switch server"],
  setSwitchHint: ["Prueba el siguiente servidor de la lista.", "Tries the next server in the list."],
  setRefresh: ["Actualizar lista de servidores", "Update server list"],
  setRefreshHint: ["Vuelve a pedir la lista al servicio.", "Asks the service for the list again."],
  setCheck: ["Comprobar", "Check"],
  setAdultTitle: ["Contenido 18+", "18+ content"],
  setAdultHint: ["Apagado, las categor\xEDas para adultos no aparecen. Encendido, salen marcadas y Kino las muestra solo con tu c\xF3digo 18+.", "Off, adult categories are hidden. On, they appear marked and Kino shows them only with your 18+ code."],
  setLiveTitle: ["En vivo", "Live"],
  setLiveHint: ["Formato de los canales. Si uno no carga, prueba el otro.", "Channel format. If one will not play, try the other."],
  setHomeTitle: ["Inicio", "Home"],
  setHomeHint: ["Una fila con los canales en vivo de tu pa\xEDs al final de Inicio.", "A row with your country's live channels at the end of Home."],
  setAbout: ["Acerca de", "About"],
  aboutPlugin: ["Plugin", "Plugin"],
  aboutKino: ["Kino", "Kino"],
  aboutDevice: ["Aparato", "Device"],
  switched: ["Servidor cambiado a {server}", "Server switched to {server}"],
  noOther: ["No hay otro servidor disponible ahora.", "No other server is available now."],
  refreshed: ["Lista actualizada: {n} servidores.", "List updated: {n} servers."],
  refreshFail: ["No se pudo actualizar la lista.", "Could not update the list."],
  checking: ["Comprobando\u2026", "Checking\u2026"],
  titleGone: ["Ese t\xEDtulo ya no est\xE1 en este servidor.", "That title is no longer on this server."],
  noCategory: ["Este servidor no tiene esa categor\xEDa.", "This server does not have that category."],
  noPath: ["Este servidor no tiene esa colecci\xF3n.", "This server does not have that collection."],
  liveNoServer: ["Este canal no responde ahora en ning\xFAn servidor. Int\xE9ntalo en unos minutos.", "This channel isn't answering on any server right now. Try again in a few minutes."]
});
var fill = (s, vars) => vars ? s.replace(/\{(\w+)\}/g, (_, k) => k in vars ? String(vars[k]) : "") : s;
function twin(key, prop = "text", vars) {
  const [es, en] = TEXTS[key] || [key, key];
  return { [prop]: fill(es, vars), [prop + "En"]: fill(en, vars) };
}
var say = (key, lang5, vars) => {
  const [es, en] = TEXTS[key] || [key, key];
  return fill(lang5 === "en" ? en : es, vars);
};

// src/version.js
var PLUGIN_VERSION = "0.3.5";

// src/panels.js
var PANELS_KEY = "panels:v1";
var ACCT_KEY = "acct:v1";
var DAY = 24 * 60 * 60 * 1e3;
var DEAD_TTL_MS = DAY;
var KEEP_OFFLINE_MS = 7 * DAY;
var MIN_SHARED = 8;
var MIN_SHARE = 0.8;
var djb2 = (text3) => {
  let h = 5381;
  for (let i = 0; i < text3.length; i++) h = (h << 5) + h + text3.charCodeAt(i) | 0;
  return (h >>> 0).toString(36);
};
function keyOf(srv) {
  if (!srv || !srv.url) return "";
  return djb2(srv.url + "|" + srv.username);
}
var credOf = (srv) => djb2(String(srv.url) + "|" + srv.username + "|" + srv.password).slice(0, 6);
var fnv = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
var normName = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function pairHashes(cats) {
  const out = /* @__PURE__ */ new Set();
  for (const c of Array.isArray(cats) ? cats : []) {
    const id = String(c && c.category_id || "");
    if (id) out.add(fnv(id + "|" + normName(c.category_name)));
  }
  return out;
}
function linked(a, b) {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  if (small.size < MIN_SHARED) return false;
  let n = 0;
  for (const h of small) if (large.has(h)) n++;
  return n >= MIN_SHARED && n >= MIN_SHARE * small.size;
}
function groupPanels(sets, prev, now) {
  const prevG = prev && prev.g || {};
  const prevT = prev && prev.t || {};
  const keys = [...sets.keys()].filter((k) => sets.get(k).size >= MIN_SHARED).sort((a, b) => sets.get(b).size - sets.get(a).size || (a < b ? -1 : a > b ? 1 : 0));
  const groups2 = [];
  const unknown = /* @__PURE__ */ new Set();
  for (const k of keys) {
    const hits = groups2.filter((gr) => linked(sets.get(k), sets.get(gr.anchor)));
    if (!hits.length) groups2.push({ anchor: k, members: [k] });
    else if (hits.length === 1) hits[0].members.push(k);
    else unknown.add(k);
  }
  const g = {};
  const t = {};
  const used = /* @__PURE__ */ new Set();
  const remap = {};
  for (const gr of groups2) {
    const votes = {};
    for (const m of gr.members) if (prevG[m]) votes[prevG[m]] = (votes[prevG[m]] || 0) + 1;
    const old = Object.keys(votes).filter((l) => !used.has(l)).sort((a, b) => votes[b] - votes[a] || (a < b ? -1 : 1))[0];
    const label2 = old || (used.has(gr.anchor) ? gr.anchor + "~" : gr.anchor);
    used.add(label2);
    for (const m of gr.members) {
      g[m] = label2;
      t[m] = now;
      if (prevG[m] && !(prevG[m] in remap)) remap[prevG[m]] = label2;
    }
  }
  for (const k of Object.keys(prevG)) {
    if (k in g || unknown.has(k) || sets.has(k)) continue;
    if (now - (Number(prevT[k]) || 0) >= KEEP_OFFLINE_MS) continue;
    g[k] = remap[prevG[k]] || prevG[k];
    t[k] = prevT[k];
  }
  return { v: 1, at: now, g, t };
}
function readPanels() {
  try {
    const o = JSON.parse(kino.storage.get(PANELS_KEY) || "null");
    return o && o.v === 1 && o.g && typeof o.g === "object" ? o : null;
  } catch (_) {
    return null;
  }
}
var writePanels = (map) => put(PANELS_KEY, JSON.stringify(map));
function panelOf(k, map = readPanels()) {
  return map && k && map.g[k] || null;
}
function membersOf(label2, map = readPanels(), now = Date.now(), maxAgeMs = KEEP_OFFLINE_MS) {
  if (!map || !label2) return [];
  return Object.keys(map.g).filter((k) => map.g[k] === label2 && now - (Number(map.t && map.t[k]) || 0) < maxAgeMs);
}
function readAcct() {
  try {
    const o = JSON.parse(kino.storage.get(ACCT_KEY) || "null");
    if (o && o.v === 1 && o.dead && o.blocked) return o;
  } catch (_) {
  }
  return { v: 1, dead: {}, blocked: {} };
}
function writeAcct(o, now) {
  for (const k of Object.keys(o.dead)) if (now - (Number(o.dead[k][0]) || 0) >= DEAD_TTL_MS) delete o.dead[k];
  for (const k of Object.keys(o.blocked)) if (o.blocked[k] !== PLUGIN_VERSION) delete o.blocked[k];
  put(ACCT_KEY, JSON.stringify(o));
}
function noteDead(srv, now = Date.now()) {
  const k = keyOf(srv);
  if (!k) return;
  const o = readAcct();
  o.dead[k] = [now, credOf(srv)];
  writeAcct(o, now);
}
function noteBlocked(srv, now = Date.now()) {
  const k = keyOf(srv);
  if (!k) return;
  const o = readAcct();
  if (o.blocked[k] === PLUGIN_VERSION) return;
  o.blocked[k] = PLUGIN_VERSION;
  writeAcct(o, now);
}
function noteAlive(srv) {
  const k = keyOf(srv);
  if (!k) return;
  const o = readAcct();
  if (!(k in o.dead) && !(k in o.blocked)) return;
  delete o.dead[k];
  delete o.blocked[k];
  put(ACCT_KEY, JSON.stringify(o));
}
function isDead(srv, now = Date.now()) {
  const d = readAcct().dead[keyOf(srv)];
  return !!d && d[1] === credOf(srv) && now - (Number(d[0]) || 0) < DEAD_TTL_MS;
}
var isBlocked = (srv) => readAcct().blocked[keyOf(srv)] === PLUGIN_VERSION;
var usable = (srv, now = Date.now()) => !!srv && !isBlocked(srv) && !isDead(srv, now);
function accountVerdict(data, now = Date.now()) {
  if (!data || typeof data !== "object" || Array.isArray(data) || !data.user_info || typeof data.user_info !== "object") return null;
  const u = data.user_info;
  if (u.auth !== void 0 && String(u.auth) === "0") return "dead";
  if (/^(expired|banned|disabled)$/i.test(String(u.status || ""))) return "dead";
  const exp = Number(u.exp_date);
  if (u.exp_date !== null && u.exp_date !== void 0 && u.exp_date !== "" && Number.isFinite(exp) && exp > 0 && exp * 1e3 < now) return "dead";
  return null;
}

// src/channelMatch.js
var strip = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
var CODES = {
  es: "es",
  esp: "es",
  mx: "mx",
  mex: "mx",
  ar: "ar",
  arg: "ar",
  co: "co",
  col: "co",
  cl: "cl",
  pe: "pe",
  ve: "ve",
  ec: "ec",
  uy: "uy",
  py: "py",
  bo: "bo",
  cr: "cr",
  pa: "pa",
  gt: "gt",
  hn: "hn",
  sv: "sv",
  ni: "ni",
  do: "do",
  pr: "pr",
  cu: "cu",
  us: "us",
  usa: "us",
  ca: "ca",
  br: "br",
  pt: "pt",
  uk: "gb",
  gb: "gb",
  fr: "fr",
  de: "de",
  it: "it",
  nl: "nl",
  be: "be",
  ch: "ch",
  at: "at",
  pl: "pl",
  ro: "ro",
  tr: "tr",
  gr: "gr",
  al: "al",
  hr: "hr",
  rs: "rs",
  se: "se",
  no: "no",
  dk: "dk",
  fi: "fi",
  ie: "ie",
  au: "au",
  in: "in",
  pk: "pk",
  sa: "sa",
  ma: "ma",
  ru: "ru",
  bg: "bg",
  hu: "hu",
  cz: "cz"
};
var REGIONS = { lat: "lat", latam: "lat", latino: "lat", latinos: "lat", latina: "lat", int: "int", multi: "multi", en: "en" };
var NAMES = {
  argentina: "ar",
  brasil: "br",
  brazil: "br",
  bolivia: "bo",
  chile: "cl",
  colombia: "co",
  "costa rica": "cr",
  cuba: "cu",
  ecuador: "ec",
  "el salvador": "sv",
  guatemala: "gt",
  honduras: "hn",
  mexico: "mx",
  nicaragua: "ni",
  panama: "pa",
  paraguay: "py",
  peru: "pe",
  "puerto rico": "pr",
  "republica dominicana": "do",
  "r dominicana": "do",
  dominicana: "do",
  uruguay: "uy",
  venezuela: "ve",
  espana: "es",
  spain: "es",
  canada: "ca",
  usa: "us",
  "estados unidos": "us",
  france: "fr",
  francia: "fr",
  germany: "de",
  alemania: "de",
  deutschland: "de",
  italy: "it",
  italia: "it",
  portugal: "pt",
  uk: "gb",
  "reino unido": "gb",
  england: "gb",
  netherlands: "nl",
  holanda: "nl",
  marruecos: "ma",
  polonia: "pl",
  poland: "pl",
  rumania: "ro",
  romania: "ro",
  turquia: "tr",
  turkey: "tr",
  grecia: "gr",
  albania: "al",
  belgica: "be",
  suecia: "se"
};
var REGION_WORDS = { latino: "lat", latinos: "lat", latina: "lat", latinas: "lat", latam: "lat", latinoamerica: "lat" };
var isConcrete = (cc) => typeof cc === "string" && /^[a-z]{2}$/.test(cc) && cc !== "en";
var QUALITY = { "4k": "4k", uhd: "4k", "2160p": "4k", fhd: "fhd", "1080p": "fhd", "1080": "fhd", hd: "hd", "720p": "hd", "720": "hd", sd: "sd", "480p": "sd" };
var NOISE = /* @__PURE__ */ new Set(["hevc", "h265", "h264", "raw", "backup", "bk", "alt", "op1", "op2", "audio", "vip"]);
var EVENT_WORD = /^(eventos?|events?|ppv|jornadas?|partidos?|match(es)?|agenda)$/;
var PREFIX = /^\s*[┃|▎[(]?\s*([A-Za-z]{2,6})\s*(?:[┃|▎\])]|:|\s-\s|-)\s*/;
function normChannel(raw) {
  let s = strip(raw);
  let cc = "";
  const m = s.match(PREFIX);
  if (m) {
    const code = m[1].toLowerCase();
    if (CODES[code] || REGIONS[code]) {
      cc = CODES[code] || REGIONS[code];
      s = s.slice(m[0].length);
    }
  }
  s = s.toLowerCase().replace(/\+/g, " plus ").replace(/[^a-z0-9]+/g, " ").trim();
  let q = "";
  const key = [];
  let event3 = false;
  for (const t of s.split(" ")) {
    if (!t) continue;
    if (QUALITY[t]) {
      if (!q) q = QUALITY[t];
      continue;
    }
    if (NOISE.has(t) || /^\d+fps$/.test(t)) continue;
    if (EVENT_WORD.test(t)) event3 = true;
    key.push(t);
  }
  return { cc, q, key: key.join(" "), event: event3 };
}
var MAX_TOK = 56;
function channelTok(raw) {
  const n = normChannel(raw);
  if (n.event || !n.key) return "";
  const tok = [isConcrete(n.cc) ? n.cc : "_", n.q || "_", ...n.key.split(" ")].join(".");
  return tok.length <= MAX_TOK ? tok : "";
}
function parseChannelTok(tok) {
  const p = String(tok || "").split(".");
  if (p.length < 3 || !/^[a-z0-9._]+$/.test(String(tok)) || !/^(_|[a-z]{2})$/.test(p[0]) || !/^(_|4k|fhd|hd|sd)$/.test(p[1])) return null;
  return { cc: p[0] === "_" ? "" : p[0], q: p[1] === "_" ? "" : p[1], key: p.slice(2).join(" ") };
}
var LADDER = { sd: 0, hd: 1, fhd: 2, "4k": 3 };
var NO_Q_ORDER = ["", "fhd", "hd", "4k", "sd"];
function matchChannel(tok, list5) {
  const src = parseChannelTok(tok);
  if (!src || !src.key) return { why: "bad" };
  const cands = [];
  for (const s of Array.isArray(list5) ? list5 : []) {
    const id = String(s && s.stream_id || "");
    if (!/^\d+$/.test(id)) continue;
    const n = normChannel(s.name);
    if (n.event || n.key !== src.key) continue;
    if (src.cc && isConcrete(n.cc) && n.cc !== src.cc) continue;
    cands.push({ id, name: String(s.name || ""), q: n.q });
  }
  if (!cands.length) return { why: "none" };
  const have = new Set(cands.map((c) => c.q));
  let q;
  if (!src.q) q = NO_Q_ORDER.find((x) => have.has(x));
  else if (have.has(src.q)) q = src.q;
  else {
    const want = LADDER[src.q];
    q = [...have].sort((a, b) => Math.abs(LADDER[a || "hd"] - want) - Math.abs(LADDER[b || "hd"] - want) || LADDER[b || "hd"] - LADDER[a || "hd"])[0];
  }
  const pool2 = cands.filter((c) => c.q === q);
  if (new Set(pool2.map((c) => c.id)).size > 1) return { why: "ambiguous" };
  return { id: pool2[0].id, name: pool2[0].name };
}
var STOP = /* @__PURE__ */ new Set(["general", "generales", "canales", "channels", "tv", "hd", "fhd", "sd", "uhd", "4k", "vip", "y", "and", "de", "del", "la", "el", "los", "las", "plus"]);
var CAT_EVENT = /^(eventos?|events?|ppv|jornadas?|partidos?|match(es)?|agenda|replays?)$/;
var stem = (t) => /[lrnd]es$/.test(t) && t.length > 5 ? t.slice(0, -2) : t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t;
function normCategory(raw) {
  const s = strip(raw).toLowerCase().replace(/la\s+liga/g, "laliga").replace(/\+/g, " plus ").replace(/[^a-z0-9]+/g, " ").trim();
  const toks = s.split(" ").filter(Boolean);
  let cc = "";
  let event3 = false;
  const topic = /* @__PURE__ */ new Set();
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (i === 0 && (CODES[t] || REGIONS[t])) {
      cc = CODES[t] || REGIONS[t];
      continue;
    }
    const two = i + 1 < toks.length ? t + " " + toks[i + 1] : "";
    if (two && NAMES[two]) {
      if (!cc) cc = NAMES[two];
      i++;
      continue;
    }
    if (NAMES[t]) {
      if (!cc) cc = NAMES[t];
      continue;
    }
    if (REGION_WORDS[t]) {
      if (!cc) cc = REGION_WORDS[t];
      continue;
    }
    if (CAT_EVENT.test(t)) event3 = true;
    if (STOP.has(t)) continue;
    topic.add(stem(t));
  }
  return { cc, topic, event: event3 };
}
var MAX_CAT_TOK = 32;
var EVENT_STEMS = /* @__PURE__ */ new Set(["evento", "event", "ppv", "jornada", "partido", "match", "matche", "agenda", "replay"]);
function categoryTok(raw) {
  const n = normCategory(raw);
  const tok = [n.cc && /^[a-z]{2,5}$/.test(n.cc) ? n.cc : "_", ...[...n.topic].sort()].join(".");
  return tok.length <= MAX_CAT_TOK && /^[a-z0-9._]+$/.test(tok) ? tok : "";
}
function parseCategoryTok(tok) {
  const t = String(tok || "");
  if (!t || !/^[a-z0-9._]+$/.test(t)) return null;
  const p = t.split(".");
  const topic = new Set(p.slice(1).filter(Boolean));
  return { cc: p[0] === "_" ? "" : p[0], topic, event: [...topic].some((w) => EVENT_STEMS.has(w)) };
}
var sameCategory = (tok, name) => !!tok && categoryTok(name) === tok;
function matchCategory(tok, list5) {
  const src = parseCategoryTok(tok);
  if (!src || src.event || !isConcrete(src.cc)) return null;
  let best = null;
  for (const c of Array.isArray(list5) ? list5 : []) {
    const id = String(c && c.category_id || "");
    if (!id) continue;
    const n = normCategory(c.category_name);
    if (n.event || n.cc !== src.cc) continue;
    let inter = 0;
    for (const t of src.topic) if (n.topic.has(t)) inter++;
    const uni = (/* @__PURE__ */ new Set([...src.topic, ...n.topic])).size;
    const score = uni ? inter / uni : 1;
    if (score >= 0.6 && (!best || score > best.score)) best = { id, name: String(c.category_name || ""), score };
  }
  return best;
}

// src/matchNames.js
var LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", $: "s", "\u20AC": "e", "@": "a" };
var LETTERS = { \u00E6: "ae", \u00F8: "o", \u00DF: "ss", \u0142: "l", \u0111: "d", \u0131: "i" };
var plain = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f'’`´]/g, "").toLowerCase().replace(/[æøßłđı]/g, (c) => LETTERS[c]).replace(/\b([a-z])\.(?=[a-z]\b)/g, "$1");
var unmask = (s) => /[013457$€@]/.test(s) ? s.replace(/[a-z0-9$€@]*[a-z][a-z0-9$€@]*/g, (w) => w.replace(/[013457$€@]/g, (c) => LEET[c])) : s;
var words = (s) => s.split(/[^a-z0-9$€@]+/).filter((w) => /[a-z0-9]/.test(w)).map((w) => [w, unmask(w)]);
var clear = (s) => unmask(plain(s)).replace(/[^a-z0-9]+/g, " ").trim();
var set = (s) => new Set(s.split(" "));
var MONTHS = [
  "jan(?:uary)?|ene(?:ro)?",
  "feb(?:ruary|rero)?",
  "mar(?:ch|zo)?",
  "apr(?:il)?|abr(?:il)?",
  "mayo?",
  "june?|junio",
  "july?|julio",
  "aug(?:ust)?|ago(?:sto)?",
  "sept?(?:ember|iembre)?",
  "oct(?:ober|ubre)?",
  "nov(?:ember|iembre)?",
  "dec(?:ember)?|dic(?:iembre)?"
];
var AFFIX = set("fc cf sc ac as afc cfc cd ud sd ca cs cp rc rcd ssc ss us sv vfb vfl tsg fk sk if ff bk club deportivo deportiva deportes futbol futebol football de del la las el los al y and of the e do da dos di");
var NOISE2 = new RegExp("^(?:" + [
  "\\d+(?:am|pm|hs?|hrs?|p|fps)?",
  "am|pm|hs?|hrs?|utc|gmt|es?t|pt|cet",
  ...MONTHS,
  "(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?",
  "lun(?:es)?|mar(?:tes)?|mie(?:rcoles)?|jue(?:ves)?|vie(?:rnes)?|sab(?:ado)?|dom(?:ingo)?",
  "[fuq]?hd[rtv]*|fullhd|sd|hq|lq|low|[48]k|hevc|h26[45]|raw|vip|backup|op\\d*|opc\\d*|opcion|feed|alt",
  "vs?|x|live|vivo|en|directo|hoy|today|ppv|tv|canal|channel|ch|eventos?|events?|partidos?|match(?:es)?|games?|time|jornada|fecha|ronda|round|match(?:week|day)|final|full|epl\\d*|soccer",
  "espn\\d*|dazn\\d*|sky|sports?|fox|tnt\\d*|bein|movistar|m|disney|prime|plus|premium",
  "uefa|conmebol|liga|laliga|ligue|league|lega|serie|premier|bundesliga|champions?|libertadores|sudamericana|copa|cup|coupe|championship|spfl|mls",
  "uk|usa|gb|eng|es|esp|mx|lat|latam|nl|fr|it",
  "english|spanish|italian|german|french|portugal|spain|england|inglesa|espanola",
  "wom[ae]ns?|fem|femen\\w*|femin\\w*|ladies|frauen|wsl|nwsl|uwcl|youth|juvenil(?:es)?|u\\d\\d|sub\\d*"
  // solo llegan aquí si el partido también lo es (kindOf)
].join("|") + ")$");
var spare = (w) => w.some((f) => NOISE2.test(f) || AFFIX.has(f));
var SAME = { utd: "united", atco: "atletico", barca: "barcelona", barcellona: "barcelona", nottm: "nottingham", munchen: "munich", lisboa: "lisbon" };
var ALSO = {
  "internazionale": ["inter milan"],
  "athletic club": ["athletic bilbao"],
  "tottenham hotspur": ["spurs"],
  "wolverhampton wanderers": ["wolves"],
  "borussia monchengladbach": ["gladbach"],
  "fc cologne": ["koln", "colonia"],
  "guadalajara": ["chivas"],
  "manchester united": ["man u"],
  "paris saint germain": ["psg"]
};
var SHARED = set("real atletico athletic inter internacional sporting sport united city town county rovers wanderers albion union racing nacional independiente america central universidad universitario estudiantes gimnasia olimpia olympique santa santo san saint st manchester madrid milan sheffield bristol dundee borussia bayer eintracht red bull star new york los angeles dynamo dinamo lokomotiv spartak cska paris rio sao buenos aires ciudad cali cordoba guadalajara mexico argentina brasil brazil chile colombia peru ecuador uruguay paraguay bolivia venezuela panama honduras guatemala salvador espana spain francia france italia italy alemania germany inglaterra england portugal canada australia japon japan marruecos morocco turquia turkey egipto egypt");
var FILIAL = set("b c ii iii castilla atletic promesas");
var OF_KIND = /^(?:w|f|wom[ae]ns?|fem|femen\w*|femin\w*|ladies|frauen|youth|juvenil|u\d\d|sub\d*)$/;
var teamWords = (name) => {
  const all = clear(name).split(" ").filter((w) => !OF_KIND.test(w));
  const own = all.filter((w) => !AFFIX.has(w) && !/^\d+$/.test(w));
  return own.length ? own : all;
};
var tells = (t, common) => t.length > 2 && !SHARED.has(t) && !common.has(t);
function typo(a, b) {
  if (Math.min(a.length, b.length) < 8 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0;
  while (i < a.length && a[i] === b[i]) i++;
  while (j < a.length - i && j < b.length - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}
function take(want, ws, common) {
  const left = [...want];
  let exact = 0, short2 = Infinity;
  const pass = (list5, find) => list5.filter((w) => {
    const hit = find(w);
    if (hit) left.splice(hit[0], hit[1]);
    return !hit;
  });
  const at3 = (ok) => {
    const i = left.findIndex(ok);
    return i < 0 ? null : [i, 1];
  };
  let rest = pass(ws, (w) => {
    const hit = at3((t) => w.some((f) => f === t || SAME[f] === t || typo(f, t)));
    if (hit) exact++;
    return hit;
  });
  rest = pass(rest, (w) => {
    if (spare(w)) return null;
    const f = w[1];
    let hit = at3((t) => t.startsWith(f));
    for (let i = 0; !hit && f.length > 1 && i + f.length <= left.length; i++) if (left.slice(i, i + f.length).every((t, k) => t[0] === f[k])) hit = [i, f.length];
    if (hit) short2 = Math.min(short2, f.length);
    return hit;
  });
  const abbreviated = short2 < Infinity;
  const whole = !left.length && (!abbreviated || (want.length > 1 ? exact > 0 || short2 > 2 : short2 > 3));
  const part = left.length > 0 && !abbreviated && !left.some((t) => FILIAL.has(t)) && want.some((t) => !left.includes(t) && tells(t, common));
  return { score: whole ? 2 : part ? 1 : 0, rest };
}
var isTeam = (names, ws, common) => Math.max(...names.map((want) => {
  const r = take(want, ws, common);
  return r.rest.every(spare) ? r.score : 0;
}));
var akin = (names, ws, common) => names.some((want) => {
  const { rest } = take(want, ws, common);
  return ws.some((w) => tells(w[1], common) && !spare(w) && want.includes(w[1])) || rest.length < ws.length && rest.every(spare);
});
var together = (a, b, ws, common) => a.some((want) => {
  const r = take(want, ws, common);
  return r.score > 0 && r.score + isTeam(b, r.rest, common) > 2;
});
var MONTH = "(" + MONTHS.join("|") + ")";
var monthOf = (s) => MONTHS.findIndex((m) => new RegExp("^(?:" + m + ")$").test(s));
var DATES = [
  [/\b20\d\d-(\d\d)-(\d\d)\b/, (a, b) => [[b, a - 1]]],
  [/\b(\d\d)-(\d\d)-20\d\d\b/, (a, b) => [[a, b - 1]]],
  [new RegExp("\\b(\\d{1,2})\\.?\\s+(?:de\\s+)?" + MONTH + "\\b"), (a, b) => [[a, monthOf(b)]]],
  [new RegExp("\\b" + MONTH + "\\.?\\s+(\\d{1,2})\\b"), (a, b) => [[b, monthOf(a)]]],
  [/\b(\d{1,2})\/(\d{1,2})\b/, (a, b) => [[a, b - 1], [b, a - 1]]]
];
var NEAR = 42 * 60 * 60 * 1e3;
function otherDay(s, when3) {
  if (!(when3 > 0)) return false;
  for (const [re, read2] of DATES) {
    const m = re.exec(s);
    if (!m) continue;
    const y = new Date(when3).getUTCFullYear();
    return !read2(m[1], m[2]).some(([d, mo]) => [y - 1, y, y + 1].some((yy) => Math.abs(Date.UTC(yy, mo, d, 12) - when3) < NEAR));
  }
  return false;
}
var WOMEN = /\b(?:wom[ae]ns?|fem|femen\w*|femin\w*|ladies|frauen|nwsl|wsl|uwcl|liga f)\b|\((?:w|f)\)/;
var YOUTH = /\b(?:u ?-?(?:1[4-9]|2[0-3])|sub ?-?(?:1[4-9]|2[0-3])|youth|juvenil(?:es)?|reserv\w*|primavera)\b/;
var kindOf = (s) => (WOMEN.test(s) ? 1 : 0) + (YOUTH.test(s) ? 2 : 0);
var OTHER_SPORT = /\b(?:ufc|mma|pfl|bkfc|bellator|box(?:ing|eo)?|fights?|walki|combate|wwe|aew|nba|wnba|nbl|acb|endesa|euroleague|ncaa\w*|nfl|cfl|college football|american football|nhl|ahl|ohl|whl|khl|mlb|milb|lmp|basket\w*|baloncesto|pallavolo|pallamano|vol+ey\w*|voleibol|hand ?ball|balonmano|futsal|hockey|beisbol|baseball|tenn?is|padel|golf|f ?1|formula|moto\w*|mxgp|nascar|rugby|cricket|afl|nrl|gaa\w*|darts|pdc|snooker|cycling|ciclismo|horse|clipmyhorse|esports)\b/;
var OVER = /\b(?:replays?|repeticion|highlights?|resumen)\b|(?:^|[|·])\s*(?:end|ended|finalizado)\s*(?:[|·]|$)/;
var LEAGUES = [
  [/^(english )?premier league$/, /\b(premier league|epl|liga inglesa)\b(?! darts)/, /russia|egypt|india|ukrain|kazakh/],
  [/^uefa champions league$/, /\b(champions( league)?|campeones|ucl)\b/, /\b(afc|caf|concacaf)\b/],
  [/europa league$/, /\beuropa league\b/],
  [/conference league$/, /\bconference league\b/],
  [/libertadores/, /\blibertadores\b/],
  [/sudamericana/, /\bsudamericana\b/],
  [/^(spanish )?la ?liga$/, /\b(la ?liga|liga espanola|liga spagnola)\b(?! (mx|pro|argentina|hypermotion|smartbank))/],
  [/^(italian )?serie a$/, /\b(serie a|liga italiana)\b/, /bras|braz|ecuador/],
  [/^(german )?bundesliga$/, /\b(bundesliga|liga alemana)\b/],
  [/^(french )?ligue 1$/, /\bligue ?1\b/],
  [/liga (bbva )?mx$/, /\bliga (bbva )?(mx|mexico|mexicana)\b/],
  [/^liga portugal$|primeira liga/, /\b(liga portugal|primeira liga)\b/],
  [/^saudi pro league$/, /\b(saudi (pro )?league|roshn)\b/],
  [/^a league( men)?$/, /\ba league\b/],
  [/^(spfl|scottish) premiership$/, /\b(spfl|scottish)\b/],
  [/^(mls|major league soccer)$/, /\b(mls|major league soccer)\b/],
  [/colombian|betplay/, /\b(betplay|liga colombiana|futbol colombiano)\b/],
  [/liga profesional/, /\b(liga profesional|liga argentina|futbol argentino)\b/],
  [/^brazilian serie a$|brasileir/, /\bbrasileir\w*\b/]
];
var SECOND = /\b(?:premier league|la ?liga|bundesliga|liga portugal|primeira liga) 2\b|\b2 bundesliga\b/g;
var speaksOf = ([, re, other], s) => re.test(s) && !(other && other.test(s));
var mixed = (s) => LEAGUES.filter((l) => speaksOf(l, s)).length > 1;
function leagueTest(league) {
  const l = clear(league), known = LEAGUES.find(([re]) => re.test(l));
  if (known) return (s) => speaksOf(known, s);
  return l.split(" ").length > 1 && !/friendly/.test(l) ? (s) => (" " + s + " ").includes(" " + l + " ") : () => false;
}
function readMatch({ home: home3, away, league, date }) {
  const teams = [home3, away].map((t) => [t, ...ALSO[clear(t)] || []].map(teamWords));
  const ours = new Set(teams[0].flat());
  return {
    teams,
    common: new Set(teams[1].flat().filter((w) => ours.has(w))),
    // Casi ningún nombre habla de estos equipos: se descartan por las tres primeras letras antes de leerlos despacio.
    hint: new RegExp("\\b(?:" + [...new Set(teams.flat(2).map((w) => w.slice(0, 3)))].join("|") + ")"),
    league: leagueTest(league),
    known: LEAGUES.some(([re]) => re.test(clear(league))),
    kind: kindOf(plain([league, home3, away].join(" | "))),
    when: Date.parse(date)
  };
}
var EVENTS = /\b(?:eventos?|events?|evenements?|partidos?|match(?:es)?|agenda|futbol|football|soccer|listings?|live only)\b/;
var ON_DEMAND = /\b(?:od|on demand|24 7|series|movies?|cinema|cine|peliculas)\b/;
var PLATFORMS2 = /\b(?:ppv|espn play|dazn|disney|prime video|paramount|peacock|fanatiz|viaplay|stan|optus|shahid)\b|\bespn ?\+/;
function categoryTier({ title: title2, genre }, who) {
  const raw = plain(title2), s = clear(title2), kind = kindOf(raw);
  if (OTHER_SPORT.test(s) || OTHER_SPORT.test(raw) || OVER.test(raw) || kind && kind !== who.kind) return null;
  if (who.league(s)) return who.league(s.replace(SECOND, " ")) ? 0 : null;
  const tier = EVENTS.test(s) || mixed(s) ? 1 : PLATFORMS2.test(raw) && !ON_DEMAND.test(s) ? 2 : genre === "deportes" ? 3 : null;
  return tier !== null && who.known && !mixed(s) && LEAGUES.some((l) => speaksOf(l, s)) ? 4 : tier;
}
var CLOCK = /\b\d{1,2}[:.]\d\d(?::\d\d)?\s*(?:am|pm|hs?)?\b/g;
var FIELD = /[^a-z0-9\s.&+()$€@#!*_–—-]+/;
var VERSUS = /\s+(?:vs?\.?|x|contra|@)\s+|\s+[-–—]+\s*|\s*[-–—]+\s+/;
var CLASH = /\s(?:vs?\.?|x|contra|@)\s/;
var OTHER_MATCH = -1;
function rankOf(name, cat, inLeague, who) {
  const raw = plain(name).replace(/\bv\/s\b/g, "vs"), s = unmask(raw);
  const hinted = who.hint.test(raw) || who.hint.test(s), named = inLeague || who.league(s.replace(/[^a-z0-9]+/g, " "));
  if (!hinted && !named) return 0;
  if (OTHER_SPORT.test(s) || OVER.test(raw) || kindOf(raw + " | " + cat) !== who.kind) return 0;
  if (hinted) {
    if (otherDay(raw, who.when)) return OTHER_MATCH;
    const [home3, away] = who.teams, { common } = who;
    let one = false;
    for (const field of raw.replace(CLOCK, " ").replace(/\((?:w|f)\)/g, " ").split(FIELD)) {
      const sides = field.split(VERSUS).map(words).filter((l) => l.length);
      const h = sides.map((x) => isTeam(home3, x, common)), a = sides.map((x) => isTeam(away, x, common));
      if (h.some((x, i) => x && a.some((y, j) => y && i !== j))) return 1;
      if (sides.length === 1 && (together(home3, away, sides[0], common) || together(away, home3, sides[0], common))) return 1;
      const own = (names, got, other) => got.some((x, i) => {
        const rival = sides.filter((l, j) => j !== i && !l.every(spare));
        return rival.length ? x > 0 && rival.some((l) => akin(other, l, common)) : x > (named ? 0 : 1) && names.some((n) => n.length > 1 || !SHARED.has(n[0]));
      });
      one = one || own(home3, h, away) || own(away, a, home3);
    }
    if (one) return 2;
  }
  if (CLASH.test(raw)) return OTHER_MATCH;
  return /#{3}|☰/.test(name) ? 0 : inLeague ? 3 : named ? 4 : 0;
}
function rankChannels(names, cat, who) {
  const inLeague = who.league(clear(cat)) && !mixed(clear(cat)), context = plain(cat);
  const ranks = names.map((n) => rankOf(n, context, inLeague, who));
  const byMatch = ranks.some((r) => r === 1 || r === 2 || r === OTHER_MATCH) || ranks.includes(4) && names.some((n) => CLASH.test(plain(n)));
  return ranks.map((r) => r === OTHER_MATCH || byMatch && r > 2 ? 0 : r);
}

// src/liveFailover.js
var CHAIN_GAP_MS = 45e3;
var STICKY_MS = 6e5;
var REFUSED_MS = 6e5;
var VERIFIED_MS = 24 * 60 * 60 * 1e3;
var NAME_MS = 30 * 60 * 1e3;
var LIST_MS = 10 * 60 * 1e3;
var CATS_FRESH_MS = 10 * 60 * 1e3;
var DEADLINE_MS = 1e4;
var MAX_PER_RESOLVE = 6;
var MAX_PER_CHANNEL = 12;
var STICKY_KEY = "live:v1";
var UA = "Mozilla/5.0 (compatible; VegetaTVCache/2.0)";
function extrasOf(segs) {
  const out = {};
  for (const s of segs) {
    if (s === "f") {
      out.full = true;
      continue;
    }
    const alts = s.replace(/^!/, "").split(",").map((x) => /^([a-z0-9]+)\.(\d+)$/.exec(x)).filter(Boolean).map(([, k, id]) => ({ k, id }));
    if (alts.length) {
      out.alts = alts;
      out.weak = s[0] === "!";
    }
  }
  return out;
}
function parseLiveRef(ref) {
  const s = String(ref || "");
  if (!s.startsWith("live:")) return null;
  const segs = s.slice(5).split("~");
  if (!/^\d+$/.test(segs[0])) return null;
  if (segs.length >= 4 && /^\d+$/.test(segs[1])) return { id: segs[0], catId: segs[1], catTok: segs[2], tok: segs[3], bare: false, ...extrasOf(segs.slice(4)) };
  return { id: segs[0], catId: "", catTok: "", tok: "", bare: true };
}
var liveRef = (id, catId, catTok, tok) => /^\d+$/.test(String(catId || "")) ? `live:${id}~${catId}~${catTok || ""}~${tok || ""}` : `live:${id}`;
var hostnameOf = (srv) => {
  try {
    return new URL(srv.url).hostname;
  } catch (_) {
    return "";
  }
};
var REFUSAL_IN_MESSAGE = /\b(401|403|406|407|429|509)\b|HTTP_PROXY_AUTH/i;
function classifyProbe(res, err) {
  if (err) {
    if (err.code === "host_not_allowed") return "blocked";
    if (err.code === "rate_limited") return "limited";
    return REFUSAL_IN_MESSAGE.test(String(err.message || "")) ? "refused" : "unreachable";
  }
  const st = Number(res && res.status) || 0;
  if (st >= 300 && st < 400) return res.headers && res.headers.location ? "accepted" : "dead";
  if (st >= 200 && st < 300) {
    let body = "";
    try {
      body = String(res.text() || "");
    } catch (_) {
      body = "";
    }
    return /^\s*#EXTM3U/.test(body) && /#EXTINF|#EXT-X-STREAM-INF/.test(body) ? "ok" : "dead";
  }
  if (st === 404 || st === 400 || st === 410) return "missing";
  return "refused";
}
var isGood = (v) => v === "ok" || v === "accepted";
var isBad = (v) => v === "refused" || v === "dead" || v === "missing" || v === "blocked";
function createLiveFailover(deps) {
  const now = () => deps.now();
  const plays = /* @__PURE__ */ new Map();
  let lastLive = null;
  const refused = /* @__PURE__ */ new Map();
  const preferred = /* @__PURE__ */ new Map();
  const verified = /* @__PURE__ */ new Map();
  const nameHits = /* @__PURE__ */ new Map();
  const negName = /* @__PURE__ */ new Map();
  const lists = /* @__PURE__ */ new Map();
  const catsMemo = /* @__PURE__ */ new Map();
  const refreshed = /* @__PURE__ */ new Map();
  const fresh = (ts, ms) => typeof ts === "number" && now() - ts < ms;
  const trim = (map, max) => {
    while (map.size > max) map.delete(map.keys().next().value);
  };
  const isRefused = (k) => fresh(refused.get(k), REFUSED_MS);
  const isBadFor = (st, k) => fresh(st.bad.get(k), REFUSED_MS);
  const isLabel = (p) => !!p && !/^[kc]:/.test(p);
  function rankWith(active) {
    const online = deps.online();
    const aflag = deps.flag(active);
    const seed = String(deps.seed());
    const tie = (s) => {
      let h = 2166136261;
      const t = seed + keyOf(s);
      for (let i = 0; i < t.length; i++) {
        h ^= t.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };
    return (a, b) => {
      const oa = online ? online.has(a.url) ? 0 : 1 : 0;
      const ob = online ? online.has(b.url) ? 0 : 1 : 0;
      if (oa !== ob) return oa - ob;
      const fa = deps.flag(a) === aflag ? 0 : 1;
      const fb = deps.flag(b) === aflag ? 0 : 1;
      if (fa !== fb) return fa - fb;
      return deps.priority(a) - deps.priority(b) || tie(a) - tie(b);
    };
  }
  const room = (ctx, needMs) => ctx.left > 0 && ctx.st.spent.length < MAX_PER_CHANNEL && ctx.until - now() >= needMs;
  function spend(ctx) {
    ctx.left--;
    ctx.st.spent.push(now());
  }
  async function probe(ctx, srv, id) {
    if (!room(ctx, 1500)) return "skipped";
    spend(ctx);
    const k = keyOf(srv);
    let v;
    try {
      const res = await kino.fetch(deps.playUrl(srv, id, "m3u8"), {
        redirect: "manual",
        cookies: false,
        maxBytes: 2048,
        timeoutMs: Math.max(1e3, Math.min(4e3, ctx.until - now() - 500)),
        headers: { "User-Agent": UA, "Accept": "*/*" }
      });
      v = classifyProbe(res, null);
    } catch (e) {
      v = classifyProbe(null, e);
      if (v === "blocked" && e && e.host && e.host !== hostnameOf(srv)) v = "unreachable";
    }
    if (v === "blocked") noteBlocked(srv);
    if (v === "refused" || v === "dead") refused.set(k, now());
    if (v === "limited") ctx.left = 0;
    ctx.probes.push(v);
    return v;
  }
  async function call(ctx, srv, action3, extra) {
    if (!room(ctx, 2500)) return null;
    spend(ctx);
    try {
      return await deps.callServer(srv, action3, extra || {}, { timeoutMs: Math.max(1e3, Math.min(5e3, ctx.until - now() - 1500)) });
    } catch (e) {
      if (e && e.code === "rate_limited") ctx.left = 0;
      return null;
    }
  }
  async function listOf(ctx, srv, catId) {
    const key = keyOf(srv) + "|" + catId;
    const m = lists.get(key);
    if (m && fresh(m.ts, LIST_MS)) return m.list;
    let data = typeof deps.cachedList === "function" ? deps.cachedList(srv, catId) : null;
    if (!Array.isArray(data)) {
      data = await call(ctx, srv, "get_live_streams", { category_id: String(catId) });
      if (Array.isArray(data) && typeof deps.keepList === "function") deps.keepList(srv, catId, data);
    }
    if (!Array.isArray(data)) return null;
    const list5 = data.map((s) => ({ stream_id: String(s && s.stream_id || ""), name: String(s && s.name || "") }));
    lists.delete(key);
    lists.set(key, { ts: now(), list: list5 });
    trim(lists, 8);
    return list5;
  }
  const catsFrom = (data) => data.map((c) => ({ category_id: String(c && c.category_id || ""), category_name: String(c && c.category_name || "") }));
  function memoCats(k, cats) {
    catsMemo.delete(k);
    catsMemo.set(k, { ts: now(), cats });
    trim(catsMemo, 4);
  }
  async function catsOf(ctx, srv) {
    const k = keyOf(srv);
    const m = catsMemo.get(k);
    if (m && fresh(m.ts, NAME_MS)) return m.cats;
    let cats = deps.cachedCats(srv);
    if (!cats) {
      const data = await call(ctx, srv, "get_live_categories", {});
      if (!Array.isArray(data)) return null;
      cats = catsFrom(data);
    }
    memoCats(k, cats);
    return cats;
  }
  async function refreshCats(ctx, srv) {
    const k = keyOf(srv);
    const at3 = deps.catsAt(srv);
    if (typeof at3 === "number" && now() - at3 < CATS_FRESH_MS) return null;
    if (fresh(refreshed.get(k), CATS_FRESH_MS)) return null;
    if (!room(ctx, 2500)) return null;
    refreshed.set(k, now());
    trim(refreshed, 16);
    const data = await call(ctx, srv, "get_live_categories", {});
    if (!Array.isArray(data) || !data.length) return null;
    deps.storeCats(srv, data);
    const cats = catsFrom(data);
    memoCats(k, cats);
    return cats;
  }
  async function byName(ctx, srv, r) {
    if (!r.tok || !r.catTok) return null;
    const neg = keyOf(srv) + "|" + r.catTok + "|" + r.tok;
    if (fresh(negName.get(neg), NAME_MS)) return null;
    const cats = await catsOf(ctx, srv);
    if (!cats) return null;
    const c = matchCategory(r.catTok, cats);
    const list5 = c ? await listOf(ctx, srv, c.id) : null;
    if (c && !list5) return null;
    const m = c ? matchChannel(r.tok, list5) : { why: "none" };
    if (!m.id) {
      negName.set(neg, now());
      trim(negName, 32);
      return null;
    }
    return { id: m.id, catId: c.id, catName: c.name };
  }
  async function verify(ctx, srv, r, P) {
    const vk = keyOf(srv) + "|" + P;
    if (fresh(verified.get(vk), VERIFIED_MS)) return true;
    const list5 = await listOf(ctx, srv, r.catId);
    if (!list5) return null;
    const entry = list5.find((s) => s.stream_id === r.id);
    if (!entry || r.tok && !matchChannel(r.tok, [entry]).id) return false;
    verified.set(vk, now());
    trim(verified, 64);
    return true;
  }
  const named = (r) => !!r.catTok && r.catTok !== "_";
  function listsCategory(cats, r) {
    const c = cats && cats.find((x) => String(x.category_id) === r.catId);
    return !!c && (!named(r) || sameCategory(r.catTok, c.category_name));
  }
  async function originOf(ctx, r, active, list5, map) {
    const own = deps.cachedCats(active);
    if (!own || listsCategory(own, r)) return { srv: active };
    const ap = panelOf(keyOf(active), map);
    let sure = false;
    if (named(r)) {
      for (const s of list5) {
        if (s === active || !listsCategory(deps.cachedCats(s), r)) continue;
        if (usable(s, now())) return { srv: s };
        const sp2 = panelOf(keyOf(s), map);
        if (sp2 && ap && sp2 === ap) return { srv: active };
        if (sp2 && ap) sure = true;
      }
    }
    if (listsCategory(await refreshCats(ctx, active), r)) return { srv: active };
    return { foreign: true, sure };
  }
  function chainState(pkey, t0, full) {
    const prev = lastLive;
    lastLive = { key: pkey, full, at: t0 };
    let st = plays.get(pkey);
    if (st) plays.delete(pkey);
    else {
      st = { count: 0, moved: null, tried: /* @__PURE__ */ new Set(), triedPanels: /* @__PURE__ */ new Set(), spent: [], bad: /* @__PURE__ */ new Map() };
      try {
        const o = JSON.parse(kino.storage.get(STICKY_KEY) || "null");
        if (o && o.p === pkey && fresh(o.at, STICKY_MS)) st.moved = { k: o.k, id: o.id, a: o.a, at: o.at };
      } catch (_) {
      }
    }
    plays.set(pkey, st);
    trim(plays, 64);
    const chained = !!prev && prev.key === pkey && prev.full === full && t0 - prev.at <= CHAIN_GAP_MS;
    st.count = chained ? st.count + 1 : 1;
    if (!chained) {
      st.tried.clear();
      st.triedPanels.clear();
    }
    st.spent = st.spent.filter((ts) => t0 - ts < STICKY_MS);
    return st;
  }
  function startAccount(st, P, origin, active, byKey, map, rank2, r) {
    const ok = (s) => !!s && usable(s, now()) && !isRefused(keyOf(s)) && !isBadFor(st, keyOf(s));
    const ak = keyOf(active);
    const inP = (s) => {
      const k = keyOf(s);
      return P === "k:" + k || isLabel(P) && panelOf(k, map) === P;
    };
    if (ok(active) && (origin === active || inP(active))) return { srv: active, id: r.id };
    if (ok(origin)) return { srv: origin, id: r.id };
    const pref = preferred.get(P);
    if (pref && fresh(pref.ts, REFUSED_MS) && ok(byKey.get(pref.k))) return { srv: byKey.get(pref.k), id: r.id };
    if (isLabel(P)) {
      const sure = membersOf(P, map, now(), VERIFIED_MS).filter((k) => k !== ak && fresh(verified.get(k + "|" + P), VERIFIED_MS)).map((k) => byKey.get(k)).filter(ok).sort(rank2);
      if (sure.length) return { srv: sure[0], id: r.id };
    }
    return null;
  }
  const backupsOf = (st, r, byKey) => (r.alts || []).filter(({ k }) => {
    const s = byKey.get(k);
    return s && !st.tried.has(k) && usable(s, now()) && !isRefused(k) && !isBadFor(st, k);
  });
  async function toBackup(ctx, st, r, byKey) {
    for (const { k, id } of backupsOf(st, r, byKey)) {
      st.tried.add(k);
      if (isGood(await probe(ctx, byKey.get(k), id))) return { srv: byKey.get(k), id };
    }
    return null;
  }
  async function failover2(ctx, st, P, r, active, byKey, map, rank2, pkey, blamed) {
    if (isLabel(P)) {
      const cands = membersOf(P, map, now(), VERIFIED_MS).map((k) => byKey.get(k)).filter((s) => s && !st.tried.has(keyOf(s)) && usable(s, now()) && !isRefused(keyOf(s)) && !isBadFor(st, keyOf(s))).sort(rank2).slice(0, 2);
      if (cands.length) {
        const results = await Promise.all(cands.map(async (s) => {
          const ok = await verify(ctx, s, r, P);
          return ok ? probe(ctx, s, r.id) : ok === null ? "skipped" : "unverified";
        }));
        for (let i = 0; i < cands.length; i++) {
          if (results[i] !== "skipped") st.tried.add(keyOf(cands[i]));
          if (isGood(results[i])) {
            if (blamed) preferred.set(P, { k: keyOf(cands[i]), ts: now() });
            return { srv: cands[i], id: r.id };
          }
        }
        return null;
      }
    }
    if (!r.tok || !r.catTok) return null;
    const hit = nameHits.get(pkey);
    const foreign = (s) => {
      const k = keyOf(s);
      if (st.tried.has(k) || !usable(s, now()) || isRefused(k) || isBadFor(st, k) || P === "k:" + k) return false;
      const pl = panelOf(k, map);
      return !(isLabel(P) && pl === P) && !(pl && st.triedPanels.has(pl));
    };
    let target = hit && fresh(hit.ts, NAME_MS) && byKey.get(hit.k) && foreign(byKey.get(hit.k)) ? byKey.get(hit.k) : null;
    if (!target) target = [...byKey.values()].filter(foreign).sort((a, b) => a === active ? -1 : b === active ? 1 : rank2(a, b))[0];
    if (!target) return null;
    const tk = keyOf(target);
    st.tried.add(tk);
    st.triedPanels.add(panelOf(tk, map) || "k:" + tk);
    const m = hit && hit.k === tk && fresh(hit.ts, NAME_MS) ? hit : await byName(ctx, target, r);
    if (!m) return null;
    const v = await probe(ctx, target, m.id);
    if (!isGood(v)) return null;
    nameHits.set(pkey, { k: tk, id: m.id, catId: m.catId, catName: m.catName, ts: now() });
    trim(nameHits, 64);
    return { srv: target, id: m.id };
  }
  function alternatives(P, played, r, pkey, byKey, map, rank2) {
    const out = [];
    const seen = /* @__PURE__ */ new Set([keyOf(played.srv)]);
    const add = (s, id) => {
      const k = keyOf(s);
      if (s && !seen.has(k)) {
        seen.add(k);
        out.push({ s, id });
      }
    };
    const online = deps.online();
    if (isLabel(P)) {
      membersOf(P, map, now()).map((k) => byKey.get(k)).filter((s) => s && usable(s, now()) && (!online || online.has(s.url))).sort(rank2).forEach((s) => add(s, r.id));
    } else if (P.startsWith("k:") && keyOf(played.srv) !== P.slice(2)) add(byKey.get(P.slice(2)), r.id);
    const hit = nameHits.get(pkey);
    if (hit && fresh(hit.ts, NAME_MS) && byKey.get(hit.k) && usable(byKey.get(hit.k), now())) add(byKey.get(hit.k), hit.id);
    const countBy = {};
    for (const e of out) {
      const b = deps.label(e.s);
      countBy[b] = (countBy[b] || 0) + 1;
    }
    if (countBy[deps.label(played.srv)]) countBy[deps.label(played.srv)]++;
    return out.slice(0, 8).map((e) => {
      const b = deps.label(e.s);
      return { label: countBy[b] > 1 && deps.host(e.s) ? `${b} \xB7 ${deps.host(e.s)}` : b, ref: `at:${keyOf(e.s)}~l~${e.id}` };
    });
  }
  function answer(st, c, P, r, pkey, byKey, map, rank2, movedFrom) {
    if (movedFrom) {
      st.moved = { k: keyOf(c.srv), id: c.id, a: movedFrom, at: now() };
      st.count = 1;
      put(STICKY_KEY, JSON.stringify({ p: pkey, ...st.moved }));
    }
    const out = { url: deps.playUrl(c.srv, c.id) };
    const alts = alternatives(P, c, r, pkey, byKey, map, rank2);
    if (alts.length) {
      out.alternatives = alts;
      out.label = deps.label(c.srv);
    }
    return out;
  }
  async function resolve3(ref) {
    const t0 = now();
    let r = parseLiveRef(ref);
    if (!r) throw deps.notFound();
    const { list: list5, idx } = await deps.servers();
    if (!Array.isArray(list5) || !list5.length) throw deps.unavailable();
    const active = list5[idx] || list5[0];
    const byKey = new Map(list5.map((s) => [keyOf(s), s]));
    const map = readPanels();
    const rank2 = rankWith(active);
    const ctx = { left: MAX_PER_RESOLVE, until: t0 + DEADLINE_MS, probes: [], st: { spent: [] } };
    if (r.bare) {
      const P2 = panelOf(keyOf(active), map) || "k:" + keyOf(active);
      const st2 = chainState(P2 + "|" + r.id, t0);
      return answer(st2, { srv: active, id: r.id }, P2, r, P2 + "|" + r.id, byKey, map, rank2, null);
    }
    let where = await originOf(ctx, r, active, list5, map);
    if (where.foreign) {
      const fk = "f|" + keyOf(active) + "|" + r.catId + "|" + r.id;
      const hit = nameHits.get(fk);
      const m = hit && fresh(hit.ts, NAME_MS) ? hit : await byName(ctx, active, r);
      if (m) {
        nameHits.set(fk, { ...m, k: keyOf(active), ts: hit && hit.ts ? hit.ts : now() });
        r = { ...r, id: m.id, catId: m.catId, catTok: categoryTok(m.catName) };
      } else if (where.sure) throw deps.notFound();
      where = { srv: active };
    }
    const origin = where.srv;
    const ok = keyOf(origin);
    const P = panelOf(ok, map) || "k:" + ok;
    const pkey = P + "|" + r.id;
    const st = chainState(pkey, t0, !!r.full);
    st.spent.push(...ctx.st.spent);
    ctx.st = st;
    const sticky = st.moved && st.moved.a === keyOf(active) && fresh(st.moved.at, STICKY_MS) ? byKey.get(st.moved.k) : null;
    let cur = sticky && usable(sticky, now()) && !isRefused(st.moved.k) && !isBadFor(st, st.moved.k) ? { srv: sticky, id: st.moved.id } : null;
    if (!cur) cur = startAccount(st, P, origin, active, byKey, map, rank2, r);
    if (!cur && usable(origin, now()) && !st.tried.has(ok)) cur = { srv: origin, id: r.id, recheck: true };
    const R = st.count;
    let curBad = !cur;
    let blamed = !cur && isRefused(ok);
    if (cur) {
      const leave = backupsOf(st, r, byKey).length > 0 && (R > 1 || r.weak && cur.srv === origin);
      if (leave) {
        if (R > 1) st.bad.set(keyOf(cur.srv), now());
        const b = await toBackup(ctx, st, r, byKey);
        if (b) return answer(st, b, P, r, pkey, byKey, map, rank2, keyOf(active));
      }
      if (R === 1 && !cur.recheck) return answer(st, cur, P, r, pkey, byKey, map, rank2, null);
      if (R <= 2 && !leave) {
        const v = await probe(ctx, cur.srv, cur.id);
        if (!isBad(v)) return answer(st, cur, P, r, pkey, byKey, map, rank2, null);
        curBad = true;
        blamed = v === "refused" || v === "dead";
      } else if (R > 1) {
        st.bad.set(keyOf(cur.srv), now());
        trim(st.bad, 32);
      }
      st.tried.add(keyOf(cur.srv));
    }
    const next = await failover2(ctx, st, P, r, active, byKey, map, rank2, pkey, blamed);
    if (next) return answer(st, next, P, r, pkey, byKey, map, rank2, keyOf(active));
    if (curBad && ctx.probes.length && ctx.probes.every(isBad)) throw deps.unavailable();
    if (R >= 3) {
      st.tried.clear();
      st.triedPanels.clear();
      const again = startAccount(st, P, origin, active, byKey, map, rank2, r);
      if (again) return answer(st, again, P, r, pkey, byKey, map, rank2, null);
    }
    if (cur) return answer(st, cur, P, r, pkey, byKey, map, rank2, null);
    throw deps.unavailable();
  }
  return { resolve: resolve3 };
}

// src/channelTitle.js
var PANEL_BAR_CHARS = "\u2503\u2502\u258E\u258D\u258C\u258F\u2595\u2590\u2016\u254E\u254F\u2506\u2507\u250A\u250B\u2758\u2759";
var BAR_CHARS = "|\xA6\u2223\uFF5C" + PANEL_BAR_CHARS;
var BAR = "[" + BAR_CHARS + "]";
var PANEL_BAR = new RegExp("[" + PANEL_BAR_CHARS + "]");
var OPEN = "(?:" + BAR + "|\\[|\\(|!)";
var CLOSE = "(?:" + BAR + "|\\]|\\)|!)";
var TOK = "[A-Z0-9]{2,6}";
var BRACKET_TOKS = TOK + "(?:\\s*[/,+&-]\\s*" + TOK + ")*";
var SEP_TOKS = TOK + "(?:\\s*[/,]\\s*" + TOK + ")*";
var SEP = "(?:\\s*" + BAR + "+\\s*|\\s*:\\s*|\\s*[\u2022\xB7\u25CF\u25AA\u25BA\xBB\u27A4]\\s*|\\s+[-\u2013\u2014]+\\s*|[-\u2013\u2014]+\\s+)";
var LEAD_BRACKET = new RegExp("^\\s*" + OPEN + "\\s*(" + BRACKET_TOKS + ")\\s*" + CLOSE + "\\s*");
var LEAD_SEP = new RegExp("^\\s*(" + SEP_TOKS + ")" + SEP);
var TRAIL_BRACKET = new RegExp("\\s*" + OPEN + "\\s*(" + BRACKET_TOKS + ")\\s*" + CLOSE + "\\s*$");
var TRAIL_SEP = new RegExp("\\s*" + BAR + "+\\s*(" + SEP_TOKS + ")\\s*$");
var MID_BRACKET = new RegExp("\\s*" + BAR + "\\s*(" + BRACKET_TOKS + ")\\s*" + BAR + "\\s*", "g");
var BARS_LEFT = new RegExp("\\s*" + BAR + "+\\s*", "g");
var MAYBE_DECORATED = new RegExp("[" + BAR_CHARS + "\\[\\]()!:\u2022\xB7\u25CF\u25AA\u25BA\xBB\u27A4\u2013\u2014-]");
var JUNK = "[\\s" + BAR_CHARS + "\xB7\u2022\u25CF\u25AA\u25BA\xBB\u27A4:\u2013\u2014-]+";
var LEAD_JUNK = new RegExp("^" + JUNK);
var TRAIL_JUNK = new RegExp(JUNK + "$");
var HAS_TEXT = /[\p{L}\p{N}]/u;
var GROUP = /^[A-Z][A-Z0-9]{1,5}$/;
var NOT_GROUP = /* @__PURE__ */ new Set(["TV"]);
var TWO_LETTERS = /\p{L}{2}/u;
var OPENS_WRAP = new RegExp("^\\s*" + TOK + "\\s*" + BAR);
var COUNTRY = {
  es: "es",
  esp: "es",
  mx: "mx",
  mex: "mx",
  ar: "ar",
  arg: "ar",
  co: "co",
  col: "co",
  cl: "cl",
  pe: "pe",
  ve: "ve",
  ven: "ve",
  ec: "ec",
  ecu: "ec",
  uy: "uy",
  uru: "uy",
  py: "py",
  bo: "bo",
  cr: "cr",
  pa: "pa",
  gt: "gt",
  hn: "hn",
  sv: "sv",
  ni: "ni",
  do: "do",
  pr: "pr",
  cu: "cu",
  us: "us",
  usa: "us",
  ca: "ca",
  br: "br",
  bra: "br",
  pt: "pt",
  uk: "gb",
  gb: "gb",
  ie: "ie",
  sc: "sc",
  fr: "fr",
  fra: "fr",
  de: "de",
  ger: "de",
  it: "it",
  ita: "it",
  nl: "nl",
  be: "be",
  ch: "ch",
  at: "at",
  pl: "pl",
  ro: "ro",
  tr: "tr",
  tur: "tr",
  gr: "gr",
  al: "al",
  alb: "al",
  hr: "hr",
  rs: "rs",
  srb: "rs",
  se: "se",
  no: "no",
  dk: "dk",
  fi: "fi",
  au: "au",
  nz: "nz",
  in: "in",
  pk: "pk",
  sa: "sa",
  ksa: "sa",
  ma: "ma",
  ru: "ru",
  rus: "ru",
  bg: "bg",
  hu: "hu",
  cz: "cz",
  il: "il",
  ua: "ua",
  lu: "lu",
  jp: "jp",
  kr: "kr",
  cn: "cn",
  // the ex-Yugoslav panels' own spellings ("ARENA SPORT 1 HD (SR)", "(SL)", "(BIH)")
  sr: "rs",
  sl: "si",
  slo: "si",
  bih: "ba",
  ba: "ba",
  mkd: "mk",
  mk: "mk",
  mne: "me"
};
var REGION = {
  lat: "lat",
  latam: "lat",
  latino: "lat",
  latin: "lat",
  int: "int",
  multi: "multi",
  en: "en",
  eng: "en",
  exyu: "exyu",
  asia: "asia",
  afr: "afr",
  vip: "vip",
  ppv: "ppv"
};
var QUALITY2 = { "4k": "4K", "8k": "8K", uhd: "UHD", fhd: "FHD", hd: "HD", sd: "SD", hevc: "HEVC" };
var LABELS = {
  es: ["Espa\xF1a", "Spain"],
  mx: ["M\xE9xico", "Mexico"],
  ar: ["AR", "AR"],
  co: ["Colombia", "Colombia"],
  cl: ["Chile", "Chile"],
  pe: ["Per\xFA", "Peru"],
  ve: ["Venezuela", "Venezuela"],
  ec: ["Ecuador", "Ecuador"],
  uy: ["Uruguay", "Uruguay"],
  py: ["Paraguay", "Paraguay"],
  bo: ["Bolivia", "Bolivia"],
  cr: ["Costa Rica", "Costa Rica"],
  pa: ["Panam\xE1", "Panama"],
  gt: ["Guatemala", "Guatemala"],
  hn: ["Honduras", "Honduras"],
  sv: ["El Salvador", "El Salvador"],
  ni: ["Nicaragua", "Nicaragua"],
  do: ["Rep. Dominicana", "Dominican Rep."],
  pr: ["Puerto Rico", "Puerto Rico"],
  cu: ["Cuba", "Cuba"],
  us: ["EE. UU.", "USA"],
  ca: ["Canad\xE1", "Canada"],
  br: ["Brasil", "Brazil"],
  pt: ["Portugal", "Portugal"],
  gb: ["Reino Unido", "UK"],
  ie: ["Irlanda", "Ireland"],
  sc: ["Escocia", "Scotland"],
  fr: ["Francia", "France"],
  de: ["Alemania", "Germany"],
  it: ["Italia", "Italy"],
  nl: ["Pa\xEDses Bajos", "Netherlands"],
  be: ["B\xE9lgica", "Belgium"],
  ch: ["Suiza", "Switzerland"],
  at: ["Austria", "Austria"],
  pl: ["Polonia", "Poland"],
  ro: ["Rumania", "Romania"],
  tr: ["Turqu\xEDa", "Turkey"],
  gr: ["Grecia", "Greece"],
  al: ["Albania", "Albania"],
  hr: ["Croacia", "Croatia"],
  rs: ["Serbia", "Serbia"],
  se: ["Suecia", "Sweden"],
  no: ["Noruega", "Norway"],
  dk: ["Dinamarca", "Denmark"],
  fi: ["Finlandia", "Finland"],
  au: ["Australia", "Australia"],
  nz: ["Nueva Zelanda", "New Zealand"],
  in: ["India", "India"],
  pk: ["Pakist\xE1n", "Pakistan"],
  sa: ["Arabia Saudita", "Saudi Arabia"],
  ma: ["Marruecos", "Morocco"],
  ru: ["Rusia", "Russia"],
  bg: ["Bulgaria", "Bulgaria"],
  hu: ["Hungr\xEDa", "Hungary"],
  cz: ["Chequia", "Czechia"],
  il: ["Israel", "Israel"],
  ua: ["Ucrania", "Ukraine"],
  lu: ["Luxemburgo", "Luxembourg"],
  jp: ["Jap\xF3n", "Japan"],
  kr: ["Corea", "Korea"],
  cn: ["China", "China"],
  si: ["Eslovenia", "Slovenia"],
  ba: ["Bosnia", "Bosnia"],
  mk: ["Macedonia del Norte", "North Macedonia"],
  me: ["Montenegro", "Montenegro"],
  lat: ["Latino", "Latin"],
  int: ["Internacional", "International"],
  multi: ["Multi", "Multi"],
  en: ["Ingl\xE9s", "English"],
  exyu: ["Ex-Yu", "Ex-Yu"],
  asia: ["Asia", "Asia"],
  afr: ["\xC1frica", "Africa"],
  vip: ["VIP", "VIP"],
  ppv: ["PPV", "PPV"]
};
var labelOf = (key, lang5) => {
  if (String(key).startsWith("=")) return String(key).slice(1);
  const l = LABELS[key];
  return l ? l[lang5 === "en" ? 1 : 0] : String(key).toUpperCase();
};
var NAME_SEP = "(?:\\s*" + BAR + "+\\s*|\\s*:\\s*|\\s*[\u2022\xB7\u25CF\u25AA\u25BA\xBB\u27A4]\\s*)";
var LEAD_NAME = new RegExp("^\\s*(?:" + OPEN + "\\s*([\\p{L} .'\u2019]{3,24}?)\\s*" + CLOSE + "\\s*|([\\p{L} .'\u2019]{3,24}?)" + NAME_SEP + ")", "u");
var fold = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.'’]/g, "").replace(/\s+/g, " ").trim();
var COUNTRY_NAME = /* @__PURE__ */ new Map();
for (const [k, names] of Object.entries(LABELS)) if (k.length === 2) {
  for (const n of names) if (n.length > 3) COUNTRY_NAME.set(fold(n), k);
}
for (const [n, k] of [
  ["espana", "es"],
  ["argentina", "ar"],
  ["estados unidos", "us"],
  ["republica dominicana", "do"],
  ["dominicana", "do"],
  ["inglaterra", "gb"],
  ["england", "gb"],
  ["united kingdom", "gb"],
  ["portugal", "pt"]
]) COUNTRY_NAME.set(n, k);
var LATIN_TWO = /\p{Script=Latin}{2}/u;
var countryNamed = (text3) => COUNTRY_NAME.get(fold(text3)) || null;
var startsWithCountry = (rest) => {
  const words2 = fold(rest).split(" ");
  for (let n = Math.min(3, words2.length); n >= 1; n--) if (COUNTRY_NAME.has(words2.slice(0, n).join(" "))) return true;
  return false;
};
var ENTITY = /&(amp|quot|apos|lt|gt|nbsp|#\d{1,6}|#x[0-9a-f]{1,5});/gi;
var NAMED = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
function decodeEntities(text3) {
  let s = text3;
  for (let i = 0; i < 3 && /&(?:[a-z]+|#x?[0-9a-f]+);/i.test(s); i++) {
    s = s.replace(ENTITY, (all, e) => {
      const k = e.toLowerCase();
      if (NAMED[k] != null) return NAMED[k];
      const n = k.startsWith("#x") ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return n > 31 && n < 1114112 && !(n >= 55296 && n <= 57343) ? String.fromCodePoint(n) : all;
    });
  }
  return s;
}
var normName2 = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
function codesOf(text3) {
  const marks = [];
  const quality = [];
  for (const t of String(text3).split(/[\s/,+&-]+/)) {
    if (!t) continue;
    const k = t.toLowerCase();
    if (COUNTRY[k]) marks.push(COUNTRY[k]);
    else if (REGION[k]) marks.push(REGION[k]);
    else if (QUALITY2[k]) quality.push(QUALITY2[k]);
    else return null;
  }
  return marks.length || quality.length ? { marks, quality } : null;
}
var hasWord2 = (s, w) => (" " + s.toUpperCase().replace(/[^A-Z0-9]+/g, " ") + " ").includes(" " + w + " ");
var MEMO_MAX = 2e4;
var memo = /* @__PURE__ */ new Map();
function cleanChannelTitle(raw) {
  const key = String(raw == null ? "" : raw);
  let out = memo.get(key);
  if (!out) {
    if (memo.size >= MEMO_MAX) memo.clear();
    out = clean(key);
    memo.set(key, out);
  }
  return { title: out.title, marks: out.marks.slice() };
}
function clean(raw) {
  const original = decodeEntities(raw).replace(/\s+/g, " ").trim();
  if (!MAYBE_DECORATED.test(original)) return { title: original, marks: [] };
  let s = original;
  const marks = [];
  const quality = [];
  const take2 = (codes) => {
    marks.push(...codes.marks);
    quality.push(...codes.quality);
  };
  const trimmed = (t, re) => {
    const x = t.replace(re, "");
    return HAS_TEXT.test(x) ? x : t;
  };
  for (let i = 0; i < 6; i++) {
    const m = s.match(LEAD_BRACKET) || (s = trimmed(s, LEAD_JUNK)).match(LEAD_SEP);
    const codes = m && codesOf(m[1]);
    const rest = m ? s.slice(m[0].length) : "";
    if (!codes) {
      const n = s.match(LEAD_NAME);
      const key = n && countryNamed(n[1] || n[2]);
      const after = n ? s.slice(n[0].length) : "";
      if (key && LATIN_TWO.test(after) && !startsWithCountry(after)) {
        marks.push(key);
        s = after;
        continue;
      }
    }
    if (m && !codes && PANEL_BAR.test(m[0]) && GROUP.test(m[1]) && !NOT_GROUP.has(m[1]) && TWO_LETTERS.test(rest) && !OPENS_WRAP.test(rest) && !codesOf(rest.replace(TRAIL_JUNK, ""))) {
      marks.push("=" + m[1]);
      s = rest;
      continue;
    }
    if (!codes || !HAS_TEXT.test(rest)) break;
    take2(codes);
    s = rest;
  }
  for (let i = 0; i < 6; i++) {
    const m = s.match(TRAIL_BRACKET) || (s = trimmed(s, TRAIL_JUNK)).match(TRAIL_SEP);
    const codes = m && codesOf(m[1]);
    const front = m ? s.slice(0, m.index) : "";
    if (!codes || !HAS_TEXT.test(front)) break;
    take2(codes);
    s = front;
  }
  s = s.replace(MID_BRACKET, (all, text3, at3, whole) => {
    const codes = codesOf(text3);
    if (!codes || !HAS_TEXT.test(whole.slice(0, at3)) || !HAS_TEXT.test(whole.slice(at3 + all.length))) return all;
    take2(codes);
    return " ";
  });
  s = trimmed(trimmed(s.replace(BARS_LEFT, " \xB7 "), LEAD_JUNK), TRAIL_JUNK).replace(/\s+/g, " ").trim();
  for (const q of quality) if (!hasWord2(s, q)) s += " " + q;
  if (!HAS_TEXT.test(s)) return { title: original, marks: [] };
  return { title: s, marks: [...new Set(marks)] };
}
function channelTitles(names, { cat = "", lang: lang5 = "es" } = {}) {
  const list5 = Array.isArray(names) ? names : [];
  const parsed = list5.map(cleanChannelTitle);
  const out = parsed.map((p) => p.title);
  const groups2 = /* @__PURE__ */ new Map();
  parsed.forEach((p, i) => {
    const k = normName2(p.title);
    const g = groups2.get(k);
    if (g) g.push(i);
    else groups2.set(k, [i]);
  });
  const own = String(cat || "").toLowerCase();
  for (const g of groups2.values()) {
    if (g.length < 2 || new Set(g.map((i) => normName2(list5[i]))).size < 2) continue;
    const common = new Set(parsed[g[0]].marks.filter((k) => g.every((i) => parsed[i].marks.includes(k))));
    const extra = (i) => parsed[i].marks.filter((k) => k !== own && !common.has(k));
    if (new Set(g.map((i) => extra(i).join("+"))).size < 2) continue;
    for (const i of g) {
      const e = extra(i);
      if (e.length) out[i] = parsed[i].title + " \xB7 " + e.map((k) => labelOf(k, lang5)).join(" \xB7 ");
    }
  }
  return out;
}
var categoryKey = (name) => normCategory(name).cc;
function cleanCards(cards2, opts) {
  if (!Array.isArray(cards2) || !cards2.length) return cards2;
  const titles = channelTitles(cards2.map((c) => c && typeof c.title === "string" ? c.title : ""), opts);
  return cards2.map((c, i) => c && typeof c.title === "string" && titles[i] !== c.title ? { ...c, title: titles[i] } : c);
}
function cleanRails(rails, lang5) {
  if (!Array.isArray(rails)) return rails;
  return rails.map((r) => r && Array.isArray(r.items) ? { ...r, items: cleanCards(r.items, { cat: categoryKey(r.title), lang: lang5 }) } : r);
}

// src/catalog.js
var BOOTSTRAP_URL = "http://vegetatvoficial.duckdns.org/bootstrap.php";
var VEGETA_VERSION_CODE = "31";
var CACHE_TTL_MS = 6 * 60 * 60 * 1e3;
var SRVS_V = 2;
var PROBE = "get_vod_categories";
var PROBE_KIND = "vod";
var SRVCHOSEN_KEY = "srvChosen:v1";
var PER_PAGE = 60;
var HOME_PREVIEW = 20;
function cfg(key, fallback) {
  try {
    const v = kino.config.get(key);
    return v === void 0 || v === null ? fallback : v;
  } catch (_) {
    return fallback;
  }
}
var showAdult = () => cfg("showAdult", false) === true;
var liveFormat = () => cfg("liveFormat", "m3u8") === "ts" ? "ts" : "m3u8";
var homeCountry = () => String(cfg("homeCountry", "none"));
function parseServerLine(line) {
  const url2 = line.split(/\s/)[0].trim();
  if (!url2.startsWith("http://") && !url2.startsWith("https://")) return null;
  try {
    const u = new URL(url2);
    const path = u.pathname.toLowerCase();
    if (!path.endsWith("player_api.php") && !path.endsWith("get.php")) return null;
    const username = u.searchParams.get("username") || u.searchParams.get("user") || "";
    const password = u.searchParams.get("password") || u.searchParams.get("pass") || "";
    if (!username) return null;
    const base = (u.protocol + "//" + u.host).replace(/\/+$/, "");
    const name = line.slice(url2.length).trim().replace(/^\[|\]$/g, "").trim().slice(0, 40);
    return { url: base, username, password, ...name ? { name } : {} };
  } catch (_) {
    return null;
  }
}
var vegetaHeaders = (code) => ({
  "X-Vegeta-Version-Code": String(code),
  "X-Vegeta-Servers-Direct": "1",
  "Cache-Control": "no-cache, no-store",
  "Pragma": "no-cache"
});
function readVersionCode() {
  try {
    const v = String(kino.storage.get("vcode") || "");
    return /^\d+$/.test(v) && Number(v) >= Number(VEGETA_VERSION_CODE) ? v : VEGETA_VERSION_CODE;
  } catch (_) {
    return VEGETA_VERSION_CODE;
  }
}
var MAX_SERVERS = 30;
function parseServers(text3) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const line of String(text3).split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const s = parseServerLine(t);
    if (!s) continue;
    const key = s.url + "|" + s.username;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out.sort((a, b) => (b.url.startsWith("https://") ? 1 : 0) - (a.url.startsWith("https://") ? 1 : 0));
}
async function fetchServerList(opts) {
  const t = () => opts && opts.until ? { timeoutMs: Math.max(1, opts.until - Date.now()) } : opts && opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {};
  let code = readVersionCode();
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await kino.fetch(BOOTSTRAP_URL + "?v=" + Date.now(), { headers: { ...vegetaHeaders(code), "Accept": "application/json" }, ...t() });
    let data = null;
    try {
      data = r.json();
    } catch (_) {
      data = null;
    }
    if (!r.ok || !data || data.ok === false) {
      const want = data ? Math.max(Number(data.minimum_version_code) || 0, Number(data.latest_version_code) || 0) : 0;
      if (attempt === 0 && want > Number(code)) {
        code = String(want);
        continue;
      }
      throw kino.error("unavailable", "bootstrap " + r.status, { userMessage: "No se pudo conectar con el servicio." });
    }
    let list5 = [];
    if (typeof data.servers_text === "string" && data.servers_text.trim()) list5 = parseServers(data.servers_text);
    if (!list5.length && typeof data.servers_url === "string" && data.servers_url.trim()) {
      const r2 = await kino.fetch(data.servers_url, { headers: { ...vegetaHeaders(code), "Accept": "text/plain" }, ...t() });
      if (r2.ok) list5 = parseServers(r2.text());
    }
    if (!list5.length) {
      const want = Math.max(Number(data.minimum_version_code) || 0, Number(data.latest_version_code) || 0);
      if (attempt === 0 && want > Number(code)) {
        code = String(want);
        continue;
      }
      throw kino.error("unavailable", "bootstrap: sin servidores", { userMessage: "El servicio no tiene servidores disponibles." });
    }
    put("vcode", String(code));
    return list5.slice(0, MAX_SERVERS);
  }
  throw kino.error("unavailable", "bootstrap: sin servidores", { userMessage: "El servicio no tiene servidores disponibles." });
}
function serverKey() {
  const st = readSrvs();
  const srv = st && Array.isArray(st.list) ? st.list[st.idx] : null;
  return keyOf(srv);
}
function serverNow(i) {
  const st = readSrvs();
  const at3 = i == null ? st && st.idx : Number(i);
  const srv = st && Array.isArray(st.list) ? st.list[at3] : null;
  if (!srv) return null;
  const fi = flagInfo(srv.name);
  return { n: at3 + 1, label: fi ? fi.name : srv.name || "", flag: fi ? fi.code : "" };
}
function serverByKey(k) {
  const st = readSrvs();
  if (!st || !Array.isArray(st.list)) return null;
  return st.list.find((s) => keyOf(s) === k) || null;
}
function readSrvs() {
  try {
    return JSON.parse(kino.storage.get("srvs") || "null");
  } catch (_) {
    return null;
  }
}
function writeSrvs(st) {
  put("srvs", JSON.stringify(st));
}
function migrate(st) {
  if (!st || !Array.isArray(st.list) || st.mig === 1) return st;
  let flag = null;
  try {
    flag = kino.storage.get(SRVCHOSEN_KEY);
  } catch (_) {
    flag = null;
  }
  if (st.chosen === void 0 && (st.pin || flag === "1") && st.list[st.idx]) st.chosen = keyOf(st.list[st.idx]);
  delete st.pin;
  st.mig = 1;
  writeSrvs(st);
  return st;
}
function carryOver(prev, st) {
  if (!prev) {
    st.idx = homeIdx(st);
    return st;
  }
  const keys = st.list.map(keyOf);
  const at3 = (k) => k ? keys.indexOf(k) : -1;
  if (prev.chosen) st.chosen = prev.chosen;
  if (prev.mig) st.mig = prev.mig;
  const c = at3(prev.chosen);
  const a = at3(keyOf(prev.list[prev.idx]));
  st.idx = c >= 0 && usable(st.list[c]) ? c : a >= 0 ? a : homeIdx(st);
  if (st.idx === a) {
    st.ok = !!prev.ok;
    st.okAt = prev.okAt;
    st.homeAt = prev.homeAt;
  }
  return st;
}
var SRVS_STALE_MS = 24 * 60 * 60 * 1e3;
var STALE_OK = { stale: true };
async function loadServers(force, opts) {
  const cached = migrate(readSrvs());
  const usableList = cached && Array.isArray(cached.list) && cached.list.length;
  const ttl = opts && opts.stale ? SRVS_STALE_MS : CACHE_TTL_MS;
  if (!force && usableList && cached.ts && cached.v === SRVS_V && Date.now() - cached.ts < ttl) return cached;
  try {
    const list5 = await fetchServerList(opts);
    const st = carryOver(usableList ? cached : null, { ts: Date.now(), list: list5, idx: 0, ok: false, v: SRVS_V });
    writeSrvs(st);
    return st;
  } catch (e) {
    lastErr = "lista: " + errText(e);
    if (usableList) return cached;
    throw e;
  }
}
function hasChosenServer() {
  const st = migrate(readSrvs());
  return !!(st && st.chosen);
}
function badAnswer(action3, data) {
  if (data === null || typeof data !== "object") return true;
  if (!Array.isArray(data)) {
    const auth = data.user_info && data.user_info.auth;
    return auth !== void 0 && String(auth) === "0";
  }
  return data.length === 0 && action3.endsWith("_categories");
}
var hostnameOf2 = (srv) => {
  try {
    return new URL(srv.url).hostname;
  } catch (_) {
    return "";
  }
};
var quota = /* @__PURE__ */ new Map();
function quotaOf(key, take2 = 0) {
  const now = Date.now(), q = quota.get(key) || { left: 60, at: now };
  const left = Math.max(0, Math.min(60, q.left + Math.max(0, now - q.at) / 1e3) - take2);
  quota.set(key, { left, at: now });
  return left;
}
var aliveAt = /* @__PURE__ */ new Map();
async function callServer(srv, action3, extra, opts) {
  quotaOf(keyOf(srv), 1);
  const params = new URLSearchParams({ username: srv.username, password: srv.password, ...action3 ? { action: action3 } : {}, ...extra });
  let r;
  try {
    r = await kino.fetch(`${srv.url}/player_api.php?${params}`, {
      headers: {
        "Accept": "application/json,text/plain,*/*",
        "Cache-Control": "no-cache",
        "Pragma": "no-cache",
        "User-Agent": "Mozilla/5.0 (compatible; VegetaTVCache/2.0)"
      },
      ...opts && opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}
    });
  } catch (e) {
    if (e && e.code === "host_not_allowed" && e.host && e.host === hostnameOf2(srv)) noteBlocked(srv);
    throw e;
  }
  if (!r.ok) throw new Error("API " + r.status);
  let data;
  try {
    data = r.json();
  } catch (_) {
    throw new Error("respuesta inv\xE1lida");
  }
  if (accountVerdict(data) === "dead") {
    noteDead(srv);
    throw Object.assign(new Error("cuenta no v\xE1lida"), { dead: true });
  }
  if (action3 ? badAnswer(action3, data) : !(data && typeof data === "object" && !Array.isArray(data) && data.user_info)) throw new Error("respuesta inv\xE1lida");
  noteAlive(srv);
  aliveAt.set(keyOf(srv), Date.now());
  return data;
}
function rememberProbeCats(srv, data) {
  const k = keyOf(srv);
  if (!k || !Array.isArray(data) || !data.length) return;
  const list5 = data.map((c) => ({ category_id: String(c.category_id || ""), category_name: String(c.category_name || "").trim() }));
  if (serverKey() === k) catMemo[PROBE_KIND] = { key: k, ts: Date.now(), list: list5 };
  putCats(PROBE_KIND, k, list5);
}
var CATS_REWRITE_MS = 60 * 60 * 1e3;
function putCats(kind, k, list5) {
  const l = list5.map((c) => [c.category_id, c.category_name]);
  try {
    const o = JSON.parse(kino.storage.get("cats:" + kind + ":" + k) || "null");
    if (o && Array.isArray(o.l) && Date.now() - o.ts < CATS_REWRITE_MS && JSON.stringify(o.l) === JSON.stringify(l)) return;
  } catch (_) {
  }
  put("cats:" + kind + ":" + k, JSON.stringify({ ts: Date.now(), l }));
}
function homeIdx(st) {
  const i = st.list.findIndex((s) => indexFitsServer(s.url));
  return i >= 0 ? i : 0;
}
function backTarget(st) {
  if (st.chosen) {
    const i = st.list.findIndex((s) => keyOf(s) === st.chosen);
    if (i >= 0) return i;
  }
  return homeIdx(st);
}
var BACK_HOME_TIMEOUT_MS = 4e3;
var backHomeRun = null;
function backHome() {
  if (!backHomeRun) backHomeRun = goBackHome().finally(() => {
    backHomeRun = null;
  });
  return backHomeRun;
}
async function goBackHome() {
  const st = await loadServers(false, STALE_OK);
  const target = backTarget(st);
  if (st.idx === target || Date.now() - (st.homeAt || 0) < 3e5 || !usable(st.list[target])) return;
  st.homeAt = Date.now();
  try {
    const data = await callServer(st.list[target], PROBE, {}, { timeoutMs: BACK_HOME_TIMEOUT_MS });
    st.idx = target;
    st.ok = true;
    st.okAt = Date.now();
    rememberProbeCats(st.list[target], data);
  } catch (_) {
  }
  writeSrvs(st);
}
function walkOrder(st) {
  const n = st.list.length;
  const map = readPanels();
  const p = panelOf(keyOf(st.list[st.idx]), map);
  const ring = Array.from({ length: n }, (_, j) => (st.idx + j) % n);
  const same2 = p ? ring.filter((i) => i !== st.idx && panelOf(keyOf(st.list[i]), map) === p) : [];
  return [st.idx, ...same2, ...ring.filter((i) => i !== st.idx && !same2.includes(i))].filter((i) => usable(st.list[i]));
}
var OK_WRITE_MS = 10 * 60 * 1e3;
async function api(action3, extra = {}, opts = {}) {
  const until = opts.until || 0;
  let last = "";
  for (let pass = 0; pass < (until ? 1 : 2); pass++) {
    const st = await loadServers(pass === 1, pass === 0 ? { ...STALE_OK, until } : void 0);
    if (pass === 0 && !until) await backHome();
    const st2 = readSrvs();
    if (st2 && pass === 0) {
      st.idx = st2.idx;
      st.ok = st2.ok;
      st.okAt = st2.okAt;
      st.homeAt = st2.homeAt;
    }
    for (const i of walkOrder(st)) {
      const left = until ? until - Date.now() : 0;
      if (until && left < 1e3) break;
      try {
        const data = await callServer(st.list[i], action3, extra, until ? { timeoutMs: left } : void 0);
        if (i !== st.idx || !st.ok || Date.now() - (st.okAt || 0) > OK_WRITE_MS) {
          st.idx = i;
          st.ok = true;
          st.okAt = Date.now();
          writeSrvs(st);
        }
        return data;
      } catch (e) {
        if (e && e.code === "rate_limited") throw e;
        last = String(e && e.message || e).slice(0, 80);
        lastErr = last;
      }
    }
  }
  throw kino.error("unavailable", "ning\xFAn servidor respondi\xF3 (" + action3 + "): " + last, { userMessage: "Error al contactar el servidor." });
}
async function activeServer() {
  let st = await loadServers(false, STALE_OK);
  if (!st.ok) {
    await api(PROBE);
    st = readSrvs();
  }
  return st.list[st.idx];
}
var lastErr = "";
var errText = (e) => String(e && (e.message || e.code) || e).slice(0, 90);
var img = (u) => {
  const s = typeof u === "string" ? u.trim() : "";
  if (!s) return void 0;
  return /^http:\/\//i.test(s) ? "https://" + s.slice(7).replace(/^([^/:]+):80(?=\/|$)/, "$1") : s;
};
var hostOf = (srv) => {
  try {
    return new URL(srv.url).host;
  } catch (_) {
    return "";
  }
};
var labelOf2 = (srv) => srv && srv.name ? srv.name : hostOf(srv);
var FLAG_NAMES = { AR: "Argentina", BO: "Bolivia", BR: "Brasil", CA: "Canad\xE1", CL: "Chile", CO: "Colombia", CR: "Costa Rica", CU: "Cuba", DE: "Alemania", DO: "Rep. Dominicana", EC: "Ecuador", ES: "Espa\xF1a", FR: "Francia", GB: "Reino Unido", GT: "Guatemala", HN: "Honduras", IT: "Italia", MX: "M\xE9xico", NI: "Nicaragua", PA: "Panam\xE1", PE: "Per\xFA", PR: "Puerto Rico", PT: "Portugal", PY: "Paraguay", SV: "El Salvador", US: "EE. UU.", UY: "Uruguay", VE: "Venezuela" };
function flagInfo(s) {
  const cp = [...String(s || "")];
  if (cp.length >= 2) {
    const a = cp[0].codePointAt(0), b = cp[1].codePointAt(0);
    if (a >= 127462 && a <= 127487 && b >= 127462 && b <= 127487) {
      const code = String.fromCharCode(a - 127462 + 65) + String.fromCharCode(b - 127462 + 65);
      return { code: code.toLowerCase(), name: FLAG_NAMES[code] || code };
    }
  }
  return String(s || "").includes("\u{1F310}") ? { code: "", name: "Global" } : null;
}
var niceLabel = (srv) => {
  const fi = flagInfo(labelOf2(srv));
  return fi ? fi.code ? `${fi.code.toUpperCase()} \xB7 ${fi.name}` : fi.name : labelOf2(srv);
};
var okAtOf = (st) => Math.max(Number(st && st.okAt) || 0, st && st.list && aliveAt.get(keyOf(st.list[st.idx])) || 0);
async function serverStatus() {
  const cached = readSrvs();
  if (cached && cached.ok && cached.list && cached.list[cached.idx] && Date.now() - okAtOf(cached) < 2e4) return { ok: true, host: hostOf(cached.list[cached.idx]), index: cached.idx + 1, total: cached.list.length, at: okAtOf(cached) };
  try {
    await api(PROBE);
    const st = readSrvs();
    return { ok: true, host: hostOf(st.list[st.idx]), index: st.idx + 1, total: st.list.length, at: okAtOf(st) };
  } catch (e) {
    lastErr = errText(e);
    const st = readSrvs();
    return { ok: false, host: st && st.list[st.idx] ? hostOf(st.list[st.idx]) : "", index: st ? st.idx + 1 : 0, total: st ? st.list.length : 0 };
  }
}
async function switchServer() {
  const st = await loadServers(false);
  const n = st.list.length;
  const https = st.list.filter((s) => String(s.url).startsWith("https://")).length;
  for (let k = 1; k < n; k++) {
    const i = (st.idx + k) % n;
    if (!usable(st.list[i])) continue;
    try {
      const data = await callServer(st.list[i], PROBE, {});
      st.idx = i;
      st.ok = true;
      st.okAt = Date.now();
      st.chosen = keyOf(st.list[i]);
      writeSrvs(st);
      rememberProbeCats(st.list[i], data);
      return { changed: true, host: hostOf(st.list[i]), index: i + 1, total: n };
    } catch (e) {
      lastErr = errText(e);
    }
  }
  return { changed: false, host: hostOf(st.list[st.idx]), index: st.idx + 1, total: n, https };
}
async function serverList() {
  const st = await loadServers(false);
  return {
    current: st.idx,
    items: itemsWithHealth(st)
  };
}
var LATAM = /* @__PURE__ */ new Set(["ar", "bo", "cl", "co", "cr", "cu", "do", "ec", "gt", "hn", "ni", "pa", "pe", "pr", "py", "sv", "uy", "ve"]);
function srvPriority(x) {
  const code = (x.flag || "").toLowerCase();
  if (code === "es" || code === "mx" || /latino|latam/.test(String(x.label || "").toLowerCase())) return 0;
  if (LATAM.has(code)) return 1;
  if (!code) return 2;
  return 3;
}
var flagOf = (srv) => {
  const fi = flagInfo(labelOf2(srv));
  return fi ? fi.code : "";
};
var priorityOf = (srv) => srvPriority({ flag: flagOf(srv), label: niceLabel(srv) });
function itemsWithHealth(st) {
  const h = onlineNow();
  const online = h ? new Set(h.online) : null;
  let items = (st.list || []).map((s, i) => ({ s, i })).filter(({ s }) => usable(s)).map(({ s, i }) => {
    const fi = flagInfo(labelOf2(s));
    const flag = fi ? fi.code : "";
    const label2 = niceLabel(s);
    return { i, label: label2, host: hostOf(s), https: String(s.url).startsWith("https://"), flag, es: srvPriority({ flag, label: label2 }) <= 1, online: online ? online.has(s.url) : true };
  });
  if (online && online.size > 0) items = items.filter((x) => x.online);
  items.sort((a, b) => srvPriority(a) - srvPriority(b) || a.i - b.i);
  return items;
}
async function selectServer(i) {
  const st = await loadServers(false);
  const n = st.list.length;
  const start = parseInt(i, 10);
  if (!(start >= 0 && start < n)) return { ok: false };
  const wantLabel = labelOf2(st.list[start]);
  const all = Array.from({ length: n }, (_, k) => k);
  const order = [start, ...all.filter((k) => k !== start && labelOf2(st.list[k]) === wantLabel && usable(st.list[k]))].slice(0, 5);
  for (const idx of order) {
    try {
      const data = await callServer(st.list[idx], PROBE, {});
      st.idx = idx;
      st.ok = true;
      st.okAt = Date.now();
      st.chosen = keyOf(st.list[idx]);
      writeSrvs(st);
      rememberProbeCats(st.list[idx], data);
      return { ok: true, host: hostOf(st.list[idx]), label: labelOf2(st.list[idx]), index: idx + 1, total: n, exact: idx === start };
    } catch (e) {
      lastErr = errText(e);
    }
  }
  return { ok: false, host: hostOf(st.list[start]), label: labelOf2(st.list[start]), index: start + 1, total: n };
}
var RACE_PARALLEL = 3;
var RACE_TIMEOUT_MS = 2500;
var RACE_WINDOW_MS = 9e3;
var RACE_RESERVE_MS = 4e3;
var RACE_MIN_MS = 1500;
var RACE_MAX_PROBES = 20;
var PICK_ANSWERS_MS = 2 * 60 * 1e3;
var HOST_SILENT = /* @__PURE__ */ new Set(["timeout", "network", "host_not_allowed"]);
var CALL_SPENT = /* @__PURE__ */ new Set(["rate_limited", "invalid_request"]);
function spreadHosts(items) {
  const seen = /* @__PURE__ */ new Set();
  const first = [];
  const rest = [];
  for (const x of items) {
    if (seen.has(x.host)) rest.push(x);
    else {
      seen.add(x.host);
      first.push(x);
    }
  }
  return [...first, ...rest];
}
function takePick(st, it, data) {
  const srv = st.list[it.i];
  try {
    st.idx = it.i;
    st.ok = true;
    st.okAt = Date.now();
    st.chosen = keyOf(srv);
    writeSrvs(st);
    rememberProbeCats(srv, data);
  } catch (_) {
  }
  return { ok: true, host: hostOf(srv), label: labelOf2(srv), index: it.i + 1, total: st.list.length };
}
function keptPick(st) {
  const srv = st.list[st.idx];
  return { ok: true, kept: true, host: hostOf(srv), label: labelOf2(srv), index: st.idx + 1, total: st.list.length };
}
async function raceFirstServer(opts = {}) {
  const until = opts.until || Date.now() + HEALTH_DEADLINE_MS;
  let hasFeed = null;
  let reorder = () => {
  };
  if (typeof opts.feeds === "function" && !hasChosenServer()) {
    Promise.resolve().then(() => opts.feeds()).then((fn) => {
      if (typeof fn === "function") {
        hasFeed = fn;
        reorder();
      }
    }, () => {
    });
  }
  let st;
  try {
    st = await loadServers(false, { timeoutMs: LIST_TIMEOUT_MS });
  } catch (e) {
    lastErr = errText(e);
    return { ok: false };
  }
  if (st.chosen) return keptPick(st);
  const end = Math.min(Date.now() + RACE_WINDOW_MS, until - RACE_RESERVE_MS);
  if (end - Date.now() < RACE_MIN_MS) return { ok: false, late: true };
  const withFeed = (x) => !!hasFeed && !!hasFeed(keyOf(st.list[x.i]));
  const ordered = (xs) => {
    const es = xs.filter((x) => x.es);
    return [...spreadHosts(es.filter(withFeed)), ...spreadHosts(es.filter((x) => !withFeed(x))), ...spreadHosts(xs.filter((x) => !x.es))];
  };
  const queue = ordered(itemsWithHealth(st));
  if (!queue.length) return { ok: false };
  const hostname = (it) => hostnameOf2(st.list[it.i]) || it.host;
  return new Promise((done) => {
    const flying = /* @__PURE__ */ new Map();
    const silent = /* @__PURE__ */ new Set();
    let sent = 0;
    let best = null;
    let over = false;
    let spent = false;
    const finish = (out) => {
      over = true;
      done(out);
    };
    reorder = () => {
      if (!over) queue.splice(0, queue.length, ...ordered(queue));
    };
    const esFlying = () => [...flying.values()].some((x) => x.es);
    const step2 = () => {
      if (over) return;
      if (best && best.it.es) return finish(takePick(st, best.it, best.data));
      while (!spent && flying.size < RACE_PARALLEL && sent < RACE_MAX_PROBES && end - Date.now() >= RACE_MIN_MS) {
        const k = queue.findIndex((x) => (!best || x.es) && !flying.has(hostname(x)) && !silent.has(hostname(x)));
        if (k < 0) break;
        start(queue.splice(k, 1)[0]);
      }
      if (best && !esFlying()) return finish(takePick(st, best.it, best.data));
      if (!flying.size) finish({ ok: false });
    };
    const start = (it) => {
      const h = hostname(it);
      flying.set(h, it);
      sent++;
      callServer(st.list[it.i], PROBE, {}, { timeoutMs: Math.min(RACE_TIMEOUT_MS, end - Date.now()) }).then((data) => {
        flying.delete(h);
        if (over) return;
        if (!best || it.es && !best.it.es) best = { it, data };
        step2();
      }, (e) => {
        flying.delete(h);
        if (over) return;
        lastErr = errText(e);
        const code = e && e.code;
        if (CALL_SPENT.has(code)) spent = true;
        else if (HOST_SILENT.has(code)) silent.add(h);
        step2();
      });
    };
    step2();
  });
}
var pickAnswers = null;
async function autoPickServer(opts = {}) {
  const memo3 = pickAnswers && Date.now() - pickAnswers.at < PICK_ANSWERS_MS ? pickAnswers : null;
  pickAnswers = null;
  if (memo3 && !memo3.answers.size) return { ok: false };
  let st;
  try {
    st = await loadServers(false, { timeoutMs: LIST_TIMEOUT_MS });
  } catch (e) {
    lastErr = errText(e);
    return { ok: false };
  }
  if (st.chosen) return keptPick(st);
  if (memo3) {
    const it = itemsWithHealth(st).find((x) => memo3.answers.has(keyOf(st.list[x.i])));
    return it ? takePick(st, it, memo3.answers.get(keyOf(st.list[it.i]))) : { ok: false };
  }
  return raceFirstServer(opts);
}
function serverListFresh() {
  const st = readSrvs();
  return !!(st && Array.isArray(st.list) && st.list.length && st.ts && st.v === SRVS_V && Date.now() - st.ts < CACHE_TTL_MS);
}
async function renewServerList() {
  if (serverListFresh()) return true;
  try {
    await loadServers(false, { timeoutMs: LIST_TIMEOUT_MS });
  } catch (_) {
  }
  return serverListFresh();
}
var HEALTH_KEY = "health:v1";
var HEALTH_TTL_MS = 6 * 60 * 60 * 1e3;
var HEALTH_TIMEOUT_MS = 1e4;
var HEALTH_DEADLINE_MS = 15e3;
var HEALTH_PARALLEL = 6;
var LIST_TIMEOUT_MS = 4e3;
var PANELS_STALE_MS = 20 * 60 * 60 * 1e3;
var healthRunning = false;
function readHealth() {
  try {
    const o = JSON.parse(kino.storage.get(HEALTH_KEY) || "null");
    return o && Array.isArray(o.online) && typeof o.ts === "number" ? o : null;
  } catch (_) {
    return null;
  }
}
var within = (h, ms) => h && Date.now() - h.ts >= 0 && Date.now() - h.ts < ms ? h : null;
var HEALTH_EMPTY_TTL_MS = 30 * 60 * 1e3;
var healthFresh = () => {
  const h = readHealth();
  return within(h, h && h.online.length ? HEALTH_TTL_MS : HEALTH_EMPTY_TTL_MS);
};
var healthReady = () => !!healthFresh();
var ONLINE_TRUST_MS = 30 * 60 * 1e3;
var onlineNow = () => within(readHealth(), ONLINE_TRUST_MS);
var PANELS_RETRY_MS = 30 * 60 * 1e3;
var panelsRetryAt = 0;
var panelsStale = () => {
  if (Date.now() < panelsRetryAt) return false;
  const m = readPanels();
  return !m || Date.now() - (Number(m.at) || 0) > PANELS_STALE_MS;
};
var ACTIVE_FRESH_MS = 5 * 60 * 1e3;
function activeConfirmed() {
  const k = serverKey();
  if (!k) return false;
  const at3 = aliveAt.get(k);
  return typeof at3 === "number" && Date.now() - at3 < ACTIVE_FRESH_MS || healthReady();
}
var FIT_MIN = 0.8;
var INDEX_NAMES_TIMEOUT_MS = 4e3;
var sameIndexName = (name, e) => !!name && Array.isArray(e) && normKey(cleanCategoryName(name).title) === normKey(e[0]);
async function indexFitsFrom(answers, list5, prevIx, until) {
  const src = indexSource();
  if (!src) return null;
  const left = until - Date.now();
  const names = left >= 1e3 ? await indexCategoryNames({ timeoutMs: Math.min(INDEX_NAMES_TIMEOUT_MS, left), cacheMiss: false }).catch(() => null) : null;
  const entries2 = Object.entries(names && names.vod || {});
  if (!entries2.length) return prevIx && prevIx.src === src ? prevIx : null;
  const idxKey = keyOf(list5.find((s) => indexFitsServer(s.url)));
  const scored2 = [];
  list5.forEach((s, i) => {
    const data = answers.get(keyOf(s));
    if (!Array.isArray(data)) return;
    const byId = new Map(data.map((c) => [String(c.category_id || ""), String(c.category_name || "")]));
    let n = 0;
    for (const [id, e] of entries2) if (sameIndexName(byId.get(id), e)) n++;
    if (n / entries2.length >= FIT_MIN) scored2.push({ k: keyOf(s), fit: n / entries2.length, full: n === entries2.length, i });
  });
  const seed = installSeed();
  const tie = (k) => {
    let h = 2166136261;
    const t = seed + k;
    for (let j = 0; j < t.length; j++) {
      h ^= t.charCodeAt(j);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  const others2 = scored2.filter((x) => x.k !== idxKey).sort((a, b) => b.fit - a.fit || tie(a.k) - tie(b.k));
  return { src, fits: scored2.map((x) => x.k), full: scored2.filter((x) => x.full).map((x) => x.k), ...others2.length ? { home: others2[0].k } : {} };
}
var ixOf = (map) => map && map.ix && map.ix.src && map.ix.src === indexSource() ? map.ix : null;
function fitsIndex(srv, map) {
  if (!srv) return false;
  if (indexFitsServer(srv.url)) return true;
  const ix = ixOf(map);
  return !!ix && Array.isArray(ix.fits) && ix.fits.includes(keyOf(srv));
}
function fullyFitsIndex(srv, map) {
  const ix = ixOf(map);
  return !!srv && !!ix && Array.isArray(ix.full) && ix.full.includes(keyOf(srv));
}
function storedCats(kind, srv) {
  const k = keyOf(srv);
  const m = catMemo[kind];
  if (k && m && m.key === k && Array.isArray(m.list)) return m.list;
  try {
    const o = JSON.parse(kino.storage.get("cats:" + kind + ":" + k) || "null");
    return o && Array.isArray(o.l) ? o.l.map(([category_id, category_name]) => ({ category_id: String(category_id), category_name: String(category_name) })) : null;
  } catch (_) {
    return null;
  }
}
async function carriesIndexCats(srv, p) {
  if (!p || !p.cats.length) return null;
  const kind = p.kind === "movies" ? "vod" : "series";
  const names = await indexCategoryNames({ timeoutMs: INDEX_NAMES_TIMEOUT_MS }).catch(() => null);
  const idx = names && names[kind] || {};
  const cats = storedCats(kind, srv);
  const ids = p.cats.map(String).filter((id) => idx[id]);
  if (!cats || !ids.length) return null;
  const byId = new Map(cats.map((c) => [String(c.category_id), c.category_name]));
  return ids.every((id) => sameIndexName(byId.get(id), idx[id]));
}
function indexHomeIdx(st, map) {
  const i = st.list.findIndex((s) => indexFitsServer(s.url));
  if (!indexSource()) return i;
  const h = onlineNow();
  const up = (s) => usable(s) && (!h || h.online.includes(s.url));
  if (i >= 0 && up(st.list[i])) return i;
  const ix = ixOf(map);
  if (ix && ix.home) {
    const j = st.list.findIndex((s) => keyOf(s) === ix.home);
    if (j >= 0 && up(st.list[j])) return j;
  }
  return i >= 0 && usable(st.list[i]) ? i : -1;
}
async function healthCheck(opts = {}) {
  if (healthRunning) return 0;
  healthRunning = true;
  const until = Math.min(Date.now() + HEALTH_DEADLINE_MS, opts.until || Infinity);
  try {
    const st = await loadServers(false, { timeoutMs: LIST_TIMEOUT_MS });
    const list5 = st.list || [];
    const sets = /* @__PURE__ */ new Map();
    const answers = /* @__PURE__ */ new Map();
    const answered = /* @__PURE__ */ new Set();
    const unprobed = /* @__PURE__ */ new Set();
    await pool(checkOrder(st), HEALTH_PARALLEL, async (s) => {
      if (!usable(s)) return;
      const left = until - Date.now();
      if (left < 1500) {
        unprobed.add(s.url);
        return;
      }
      try {
        const data = await callServer(s, PROBE, {}, { timeoutMs: Math.min(HEALTH_TIMEOUT_MS, left - 500) });
        sets.set(keyOf(s), pairHashes(data));
        answers.set(keyOf(s), data);
        answered.add(s.url);
      } catch (_) {
      }
    });
    pickAnswers = st.chosen ? null : { at: Date.now(), answers };
    return await afterCheck(st, list5, { sets, answers, answered, unprobed, until });
  } catch (_) {
    try {
      put(HEALTH_KEY, JSON.stringify({ ts: Date.now(), online: [] }));
    } catch (__) {
    }
    const prev = readSrvs();
    pickAnswers = prev && prev.chosen ? null : { at: Date.now(), answers: /* @__PURE__ */ new Map() };
    return 0;
  } finally {
    healthRunning = false;
  }
}
function checkOrder(st) {
  const list5 = st.list || [];
  const first = new Set([keyOf(list5[st.idx]), st.chosen].filter(Boolean));
  return [...list5.filter((s) => first.has(keyOf(s))), ...list5.filter((s) => !first.has(keyOf(s)))];
}
async function afterCheck(st, list5, { sets, answers, answered, unprobed, until }) {
  const online = list5.filter((s) => answered.has(s.url)).map((s) => s.url);
  const now = Date.now();
  put(HEALTH_KEY, JSON.stringify({ ts: now, online: list5.filter((s) => answered.has(s.url) || unprobed.has(s.url)).map((s) => s.url) }));
  let map = readPanels();
  if (sets && !sets.size) panelsRetryAt = now + PANELS_RETRY_MS;
  else if (sets) {
    const prev = map;
    map = groupPanels(sets, prev, now);
    const ix = await indexFitsFrom(answers, list5, prev && prev.ix, until);
    if (ix) map.ix = ix;
    writePanels(map);
    const ixHome = ix && ix.home ? list5.find((s) => keyOf(s) === ix.home) : null;
    if (ixHome && answers.has(ix.home)) rememberProbeCats(ixHome, answers.get(ix.home));
  }
  const fresh = readSrvs() || st;
  const cur = fresh.list && fresh.list[fresh.idx];
  if (cur && online.length && !online.includes(cur.url)) {
    const p = panelOf(keyOf(cur), map);
    const flag = flagOf(cur);
    const score = (s) => [p && panelOf(keyOf(s), map) === p ? 0 : 1, flagOf(s) === flag ? 0 : 1, priorityOf(s)];
    const cands = fresh.list.map((s, i) => ({ s, i, sc: score(s) })).filter((x) => online.includes(x.s.url)).sort((a, b) => a.sc[0] - b.sc[0] || a.sc[1] - b.sc[1] || a.sc[2] - b.sc[2] || a.i - b.i);
    if (cands.length) {
      fresh.idx = cands[0].i;
      fresh.ok = true;
      fresh.okAt = now;
      writeSrvs(fresh);
    }
  }
  return online.length;
}
var LIVE_PROBE_TIMEOUT_MS = 3e3;
var FULL_PROBE_TIMEOUT_MS = 4e3;
var STEP_START_MS = 700;
var ROUND_MAX_MS = 10 * 60 * 1e3;
var round = null;
async function healthStep({ kind = "live" } = {}) {
  if (healthRunning) return "more";
  healthRunning = true;
  try {
    if (!round || Date.now() - round.ts > ROUND_MAX_MS || round.kind !== kind && round.kind !== "full") {
      const st = await loadServers(false, { timeoutMs: LIST_TIMEOUT_MS, stale: true });
      const order = checkOrder(st).filter((s) => usable(s));
      const head = new Set([keyOf(st.list[st.idx]), st.chosen].filter(Boolean));
      round = { kind, ts: Date.now(), st, order, next: 0, head: order.filter((s) => head.has(keyOf(s))).length, sets: /* @__PURE__ */ new Map(), answers: /* @__PURE__ */ new Map(), answered: /* @__PURE__ */ new Set() };
    }
    const r = round;
    const full = r.kind === "full";
    const stop = r.next === 0 && r.head > 0 ? r.head : r.order.length;
    const startUntil = Date.now() + STEP_START_MS;
    await Promise.all(Array.from({ length: HEALTH_PARALLEL }, async () => {
      while (r.next < stop && Date.now() < startUntil) {
        const s = r.order[r.next++];
        try {
          const data = full ? await callServer(s, PROBE, {}, { timeoutMs: FULL_PROBE_TIMEOUT_MS }) : await callServer(s, null, {}, { timeoutMs: LIVE_PROBE_TIMEOUT_MS });
          r.answered.add(s.url);
          if (full) {
            r.sets.set(keyOf(s), pairHashes(data));
            r.answers.set(keyOf(s), data);
          }
        } catch (_) {
        }
      }
    }));
    if (r.next < r.order.length) return "more";
    round = null;
    const list5 = r.st.list || [];
    await afterCheck(r.st, list5, { sets: full ? r.sets : null, answers: r.answers, answered: r.answered, unprobed: /* @__PURE__ */ new Set(), until: Date.now() + INDEX_NAMES_TIMEOUT_MS });
    return "done";
  } catch (_) {
    round = null;
    return "failed";
  } finally {
    healthRunning = false;
  }
}
async function refreshServers() {
  const before = readSrvs();
  const st = await loadServers(true);
  const fresh = !before || st.ts !== before.ts;
  let ok = fresh;
  if (fresh) {
    try {
      await api(PROBE);
    } catch (_) {
    }
  }
  const now = readSrvs() || st;
  return { ok, total: now.list.length, host: hostOf(now.list[now.idx]) };
}
async function settingsStatus() {
  const s = await serverStatus();
  const idx = await indexLabel((() => {
    try {
      const st = readSrvs();
      return st.list[st.idx].url;
    } catch (_) {
      return "";
    }
  })());
  if (!s.ok) return { status: (s.host ? `Sin respuesta de ${s.host}` : "Sin conexi\xF3n con el servicio") + (lastErr ? ` \xB7 ${lastErr}` : ""), indexStatus: idx };
  return { status: `Conectado a ${s.host} (${s.index} de ${s.total}) \xB7 comprobado ${s.at ? "hace " + Math.max(0, Math.round((Date.now() - s.at) / 1e3)) + " s" : "ahora"}`, indexStatus: idx };
}
async function action(key) {
  if (key === "switchServer") {
    const r = await switchServer();
    return { message: r.changed ? `Servidor cambiado a ${r.host}` : "No hay otro servidor que responda ahora" + (lastErr ? ` (${lastErr})` : ""), refresh: true };
  }
  if (key === "refreshServers") {
    const r = await refreshServers();
    return { message: r.ok ? `Lista actualizada: ${r.total} servidores` : "No se pudo actualizar la lista" + (lastErr ? ` (${lastErr})` : ""), refresh: true };
  }
  throw kino.error("not_found");
}
var num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
var INFO_MAX = 80;
var infoMemo = null;
function infoCache() {
  const key = serverKey();
  if (infoMemo && infoMemo.key === key) return infoMemo.map;
  let map = {};
  try {
    map = JSON.parse(kino.storage.get("vinfo:" + key) || "{}") || {};
  } catch (_) {
    map = {};
  }
  infoMemo = { key, map };
  return map;
}
function saveFicha(itemId, ficha) {
  infoCache()[itemId] = ficha;
}
function writeFichas() {
  const map = infoCache();
  const ids = Object.keys(map);
  if (ids.length > INFO_MAX) for (const old of ids.slice(0, ids.length - INFO_MAX)) delete map[old];
  let text3 = JSON.stringify(map);
  while (jsonSize(text3) > 26 * 1024 && Object.keys(map).length > 1) {
    delete map[Object.keys(map)[0]];
    text3 = JSON.stringify(map);
  }
  put("vinfo:" + infoMemo.key, text3);
}
var splitGenres = (g) => String(g || "").split(/[,/|]/).map((x) => x.trim()).filter(Boolean).slice(0, 5);
function extras(m, ficha) {
  const f = ficha || {};
  const out = {};
  const genres = splitGenres(m.genre).length ? splitGenres(m.genre) : f.genres || [];
  if (genres.length) out.genres = genres;
  let backdrop = m.backdrop_path || f.backdrop;
  if (Array.isArray(backdrop)) backdrop = backdrop[0];
  if (typeof backdrop === "string" && backdrop) out.backdrop = backdrop;
  const runtime = Math.round(num(m.duration_secs) / 60) || parseInt(m.episode_run_time, 10) || f.runtime || 0;
  if (runtime > 0) out.runtimeMinutes = runtime;
  if (f.overview) out.overview = f.overview;
  const ids = {};
  const tmdb = parseInt(m.tmdb || m.tmdb_id, 10) || f.tmdb || 0;
  if (tmdb > 0) ids.tmdb = tmdb;
  if (/^tt\d+$/.test(String(m.imdb_id || m.imdb || ""))) ids.imdb = String(m.imdb_id || m.imdb);
  if (Object.keys(ids).length) out.ids = ids;
  return out;
}
var ratingOf = (m) => {
  const r = num(m.rating) || num(m.rating_5based) * 2;
  return r > 0 ? Math.min(10, r) : void 0;
};
function movieNameTok(m) {
  const { name } = cleanTitle(m.name || m.title, "");
  return findKey(name) || "";
}
function vodItem(m, adult) {
  const id = String(m.stream_id || "");
  if (!id) return null;
  const title2 = displayTitle(m.name || m.title);
  if (!title2) return null;
  const ext = String(m.container_extension || "mp4");
  const tok = movieNameTok(m);
  return {
    id: "vod-" + id,
    ref: "vod:" + id + ":" + ext + (tok ? "~" + tok : ""),
    title: title2,
    kind: "movie",
    poster: img(m.stream_icon || m.cover),
    year: m.year ? String(m.year) : m.release_date ? String(m.release_date).slice(0, 4) : void 0,
    rating: ratingOf(m),
    overview: m.plot ? String(m.plot).slice(0, 500) : void 0,
    ...extras(m, infoCache()["vod-" + id]),
    ...adult ? { adult: true } : {}
  };
}
function seriesItem(s, adult) {
  const id = String(s.series_id || "");
  if (!id) return null;
  const title2 = displayTitle(s.name || s.title);
  if (!title2) return null;
  return {
    id: "series-" + id,
    ref: "series:" + id,
    title: title2,
    kind: "series",
    poster: img(s.cover || s.poster),
    year: s.year ? String(s.year) : s.release_date ? String(s.release_date).slice(0, 4) : void 0,
    rating: ratingOf(s),
    overview: s.plot ? String(s.plot).slice(0, 500) : void 0,
    ...extras(s, infoCache()["series-" + id]),
    ...adult ? { adult: true } : {}
  };
}
async function fetchFicha(kind, id) {
  const vod = kind === "vod";
  const data = await api(vod ? "get_vod_info" : "get_series_info", vod ? { vod_id: id } : { series_id: id });
  const info2 = data && data.info || {};
  let backdrop = info2.backdrop_path;
  if (Array.isArray(backdrop)) backdrop = backdrop[0];
  const ficha = {};
  if (typeof backdrop === "string" && /^https:\/\//.test(backdrop)) ficha.backdrop = backdrop;
  if (info2.plot) ficha.overview = String(info2.plot).slice(0, 500);
  const tmdb = parseInt(info2.tmdb_id || info2.tmdb, 10);
  if (tmdb > 0) ficha.tmdb = tmdb;
  const runtime = Math.round(num(info2.duration_secs) / 60) || parseInt(info2.episode_run_time, 10) || 0;
  if (runtime > 0) ficha.runtime = runtime;
  const genres = splitGenres(info2.genre);
  if (genres.length) ficha.genres = genres;
  return ficha;
}
async function enrichFeatured(kind, items, max = 6) {
  const prefix = kind === "vod" ? "vod-" : "series-";
  const todo = items.filter((it) => it && it.id.startsWith(prefix) && !infoCache()[it.id]).slice(0, max);
  let saved = 0;
  let limited = false;
  await pool(todo, 3, async (it) => {
    if (limited) return;
    try {
      const ficha = await fetchFicha(kind, it.id.slice(prefix.length));
      saveFicha(it.id, ficha);
      saved++;
    } catch (e) {
      if (e && e.code === "rate_limited") limited = true;
    }
  });
  if (saved) writeFichas();
  return saved;
}
function genreOf(name) {
  const n = String(name || "").toLowerCase();
  if (/acci[oó]n|action/.test(n)) return "acci\xF3n";
  if (/comedia|comedy/.test(n)) return "comedia";
  if (/drama/.test(n)) return "drama";
  if (/terror|horror/.test(n)) return "terror";
  if (/animaci[oó]n|anime|cartoon/.test(n)) return "animaci\xF3n";
  if (/documenta/.test(n)) return "documentales";
  if (/romance/.test(n)) return "romance";
  if (/thriller|suspen/.test(n)) return "thriller";
  if (/pelic|movie|film|cine/.test(n)) return "pel\xEDculas";
  if (/serie/.test(n)) return "series";
  return void 0;
}
async function pool(list5, limit, fn) {
  const out = new Array(list5.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, list5.length) }, async () => {
    while (next < list5.length) {
      const i = next++;
      out[i] = await fn(list5[i], i);
    }
  }));
  return out;
}
var LIST_MEMO_MS = 3 * 60 * 1e3;
var LIST_MEMO_ITEMS = 8e3;
var listMemo = /* @__PURE__ */ new Map();
function memoList(k, action3, categoryId) {
  const id = k + "|" + action3 + "|" + categoryId;
  const m = listMemo.get(id);
  if (!m) return null;
  if (Date.now() - m.ts >= LIST_MEMO_MS) {
    listMemo.delete(id);
    return null;
  }
  return m.data;
}
function keepList(k, action3, categoryId, data) {
  if (!k || !Array.isArray(data) || data.length > LIST_MEMO_ITEMS) return;
  const id = k + "|" + action3 + "|" + categoryId;
  listMemo.delete(id);
  listMemo.set(id, { ts: Date.now(), data });
  let n = 0;
  for (const m of listMemo.values()) n += m.data.length;
  for (const [key, m] of listMemo) {
    if (n <= LIST_MEMO_ITEMS) break;
    n -= m.data.length;
    listMemo.delete(key);
  }
}
var EXPLICIT_TIMEOUT_MS = 4e3;
async function fetchCategory(action3, categoryId, srv, opts) {
  const extra = { category_id: String(categoryId) };
  const cached = memoList(srv ? keyOf(srv) : serverKey(), action3, String(categoryId));
  if (cached) return cached;
  if (srv) {
    const data = await callServer(srv, action3, extra, { timeoutMs: opts && opts.timeoutMs || EXPLICIT_TIMEOUT_MS });
    if (!Array.isArray(data)) throw new Error("respuesta que no es lista");
    keepList(keyOf(srv), action3, String(categoryId), data);
    return data;
  }
  for (let attempt = 0; ; attempt++) {
    try {
      const data = await api(action3, extra, opts);
      if (!Array.isArray(data)) throw new Error("respuesta que no es lista");
      keepList(serverKey(), action3, String(categoryId), data);
      return data;
    } catch (e) {
      if (attempt >= 1 || opts && opts.until || e && (e.code === "rate_limited" || e.dead)) throw e;
    }
  }
}
var byAddedDesc = (a, b) => num(b.added) - num(a.added);
var CAT_ACTIONS = { vod: "get_vod_categories", series: "get_series_categories", live: "get_live_categories" };
var catMemo = {};
async function categoryList(kind, srv, opts) {
  const key = srv ? keyOf(srv) : serverKey();
  const m = catMemo[kind];
  if (!srv && key && m && m.key === key && Date.now() - m.ts < CACHE_TTL_MS) return m.list;
  if (key) {
    try {
      const o = JSON.parse(kino.storage.get("cats:" + kind + ":" + key) || "null");
      if (o && Array.isArray(o.l) && Date.now() - o.ts < CACHE_TTL_MS) {
        const list6 = o.l.map(([category_id, category_name]) => ({ category_id, category_name }));
        if (!srv) catMemo[kind] = { key, ts: o.ts, list: list6 };
        return list6;
      }
    } catch (_) {
    }
  }
  const data = srv ? await callServer(srv, CAT_ACTIONS[kind], {}, { timeoutMs: opts && opts.timeoutMs || EXPLICIT_TIMEOUT_MS }) : await api(CAT_ACTIONS[kind], {}, opts);
  const list5 = (Array.isArray(data) ? data : []).map((c) => ({ category_id: String(c.category_id || ""), category_name: String(c.category_name || "").trim() }));
  const now = srv ? key : serverKey();
  if (!srv) catMemo[kind] = { key: now, ts: Date.now(), list: list5 };
  putCats(kind, now, list5);
  return list5;
}
function categoriesCached(kind) {
  const key = serverKey();
  const m = catMemo[kind];
  if (!key) return false;
  if (m && m.key === key && Date.now() - m.ts < CACHE_TTL_MS) return true;
  try {
    const o = JSON.parse(kino.storage.get("cats:" + kind + ":" + key) || "null");
    return !!(o && Array.isArray(o.l) && Date.now() - o.ts < CACHE_TTL_MS);
  } catch (_) {
    return false;
  }
}
var mergedVod = async (kind, srv, opts) => mergeVod(kind, await categoryList(kind, srv, opts), { showAdult: showAdult() });
var itemOf = (kind, x, adult) => kind === "vod" ? vodItem(x, adult) : seriesItem(x, adult);
async function loadRailsInfo(kind, maxRails, perRail, opts = {}) {
  const vod = kind === "vod";
  let cats = await mergedVod(kind);
  const hasEs = cats.some((c) => c.lang === "es-419" || c.lang === "es-ES");
  const extra = [...new Set(cats.map((c) => c.lang).filter((l) => /^x-/.test(l)))].sort((a, b) => langLabel(a)[0].localeCompare(langLabel(b)[0]));
  const langs = [...LANG_ORDER.filter((l) => l === "es" ? hasEs : cats.some((c) => c.lang === l)), ...extra];
  const lang5 = opts.lang && langs.includes(opts.lang) ? opts.lang : langs[0] || null;
  let inLang = cats;
  if (lang5 === "es") {
    const seenTitle = /* @__PURE__ */ new Set();
    inLang = cats.filter((c) => (c.lang === "es-419" || c.lang === "es-ES") && !seenTitle.has(c.title.toLowerCase()) && seenTitle.add(c.title.toLowerCase()));
  } else if (lang5) inLang = cats.filter((c) => c.lang === lang5);
  const ordered = opts.home ? homeOrder(inLang) : inLang.filter((c) => !c.adult);
  const offset = Math.max(0, opts.offset || 0);
  const only = opts.only ? String(opts.only) : "";
  const plain2 = only ? inLang.filter((c) => c.id === only && !c.adult).slice(0, 1) : ordered.slice(offset, offset + maxRails);
  const hasMore = !only && ordered.length > offset + maxRails;
  const catsList = inLang.filter((c) => !c.adult).map((c) => ({ id: c.id, title: c.title }));
  const chosen2 = opts.home || offset > 0 ? plain2 : [...plain2, ...inLang.filter((c) => c.adult).slice(0, 1)];
  const fetched = await pool(chosen2, 3, async (cat) => {
    try {
      return { cat, data: await fetchCategory(vod ? "get_vod_streams" : "get_series", cat.id) };
    } catch (_) {
      return { cat, failed: true };
    }
  });
  const seen = /* @__PURE__ */ new Set();
  const rails = [];
  let failed = 0;
  for (const r of fetched) {
    if (r.failed) {
      failed++;
      continue;
    }
    const items = [];
    for (const x of [...r.data].sort(byAddedDesc)) {
      if (items.length >= perRail) break;
      const it = itemOf(kind, x, r.cat.adult);
      if (!it || seen.has(it.id)) continue;
      seen.add(it.id);
      items.push(it);
    }
    if (!items.length) continue;
    rails.push({
      id: (vod ? "vod-" : "series-") + r.cat.id,
      title: r.cat.title,
      genre: genreOf(r.cat.name) || (vod ? "pel\xEDculas" : "series"),
      ref: (vod ? "vod:" : "series:") + r.cat.id + (r.cat.adult ? ":a" : ""),
      lang: r.cat.lang,
      items
    });
  }
  if (!rails.length && failed) throw kino.error("unavailable", "ninguna categor\xEDa carg\xF3", { userMessage: "No se pudo cargar el cat\xE1logo." });
  if (!opts.noEnrich) await enrichTmdb(rails.slice(0, vod ? 2 : 1).flatMap((r) => r.items.slice(0, 8)), { max: vod ? 16 : 8, budgetMs: 2500 });
  return { rails, langs, lang: lang5, failed, hasMore, next: offset + maxRails, cats: catsList };
}
async function homeRailPlan(kind, max, wantLang) {
  const cats = await mergedVod(kind);
  const hasEs = cats.some((c) => c.lang === "es-419" || c.lang === "es-ES");
  const extra = [...new Set(cats.map((c) => c.lang).filter((l) => /^x-/.test(l)))].sort((a, b) => langLabel(a)[0].localeCompare(langLabel(b)[0]));
  const langs = [...LANG_ORDER.filter((l) => l === "es" ? hasEs : cats.some((c) => c.lang === l)), ...extra];
  const lang5 = wantLang && langs.includes(wantLang) ? wantLang : langs[0] || null;
  let inLang = cats;
  if (lang5 === "es") {
    const seen = /* @__PURE__ */ new Set();
    inLang = cats.filter((c) => (c.lang === "es-419" || c.lang === "es-ES") && !seen.has(c.title.toLowerCase()) && seen.add(c.title.toLowerCase()));
  } else if (lang5) inLang = cats.filter((c) => c.lang === lang5);
  const ordered = homeOrder(inLang);
  return { lang: lang5, langs, cats: ordered.slice(0, max).map((c) => ({ id: c.id, title: c.title })) };
}
async function oneRail(kind, catId, perRail, lang5) {
  try {
    const info2 = await loadRailsInfo(kind, 1, perRail, { lang: lang5, only: catId, noEnrich: true });
    return info2.rails[0] || null;
  } catch (_) {
    return null;
  }
}
var COUNTRY_ROW_MS = 3e3;
async function home() {
  const dbgT = Date.now();
  console.log("[dbg] home() de Kino: inicio server=" + serverKey());
  try {
    const feed = await fetchHomeFeed(serverKey(), null);
    if (feed && feed.rows.length) {
      const rows3 = feed.rows.map((r) => ({ id: r.id, title: r.title, ref: r.ref, items: r.items }));
      const live2 = isCountryCode(homeCountry()) ? await countryRow(20, { until: Date.now() + COUNTRY_ROW_MS }).catch(() => null) : null;
      if (live2) rows3.push({ id: live2.id, title: live2.title, genre: "tv", ref: live2.ref, items: live2.items });
      indexStep({ budgetMs: 1500 }).catch(() => {
      });
      console.log("[dbg] home() de Kino: DESDE EL FEED rows=" + rows3.length + " " + (Date.now() - dbgT) + "ms");
      return rows3;
    }
  } catch (_) {
  }
  console.log("[dbg] home() de Kino: sin feed, carga EN VIVO del IPTV");
  const indexing = indexStep({ budgetMs: 1500 });
  const vod = await loadRailsInfo("vod", 7, HOME_PREVIEW, { home: true }).catch(() => ({ rails: [] }));
  const series = await loadRailsInfo("series", 4, HOME_PREVIEW, { home: true }).catch(() => ({ rails: [] }));
  const live = await countryRow().catch(() => null);
  await indexing;
  const rows2 = [...vod.rails, ...series.rails].map(({ lang: lang5, ...r }) => r);
  if (!rows2.length) throw kino.error("unavailable", "sin contenido", { userMessage: "Sin contenido disponible por ahora." });
  if (live) rows2.push({ id: live.id, title: live.title, genre: "tv", ref: live.ref, items: live.items });
  console.log("[dbg] home() de Kino: fin rows=" + rows2.length + " " + (Date.now() - dbgT) + "ms");
  return rows2;
}
async function browse(ref, cursor) {
  const page = Math.max(1, parseInt(cursor, 10) || 1);
  const start = (page - 1) * PER_PAGE;
  const [kindPrefix, catId, flag] = String(ref || "").split(":");
  if (kindPrefix === "lcat" && /^\d+$/.test(catId || "")) {
    const out = await liveChannels({ categoryId: catId, cursor: String(start) });
    const all2 = out.items.map((i) => ({ id: i.id, ref: i.ref, title: i.title, kind: "live", poster: i.logo, ...i.adult ? { adult: true } : {} }));
    return { items: all2.slice(0, PER_PAGE), next: all2.length > PER_PAGE || out.next ? String(page + 1) : void 0 };
  }
  const kind = kindPrefix === "vod" ? "vod" : kindPrefix === "series" ? "series" : null;
  if (!kind || !/^\d+$/.test(catId || "")) return { items: [] };
  const adult = flag === "a";
  if (adult && !showAdult()) return { items: [] };
  const data = await fetchCategory(kind === "vod" ? "get_vod_streams" : "get_series", catId);
  const seen = /* @__PURE__ */ new Set();
  const all = [...data].sort(byAddedDesc).map((x) => itemOf(kind, x, adult)).filter((it) => it && !seen.has(it.id) && seen.add(it.id));
  return { items: all.slice(start, start + PER_PAGE), next: all.length > start + PER_PAGE ? String(page + 1) : void 0 };
}
async function searchKind(kind, cats, q, limit, seen, { maxCats, deadline }) {
  const action3 = kind === "vod" ? "get_vod_streams" : "get_series";
  const items = [];
  let failed = 0;
  let capped = false;
  let scanned = 0;
  for (let i = 0; i < cats.length && items.length < limit; i += 3) {
    if (scanned >= maxCats || Date.now() > deadline) {
      capped = true;
      break;
    }
    const slice = cats.slice(i, i + 3);
    scanned += slice.length;
    const batch = await Promise.all(slice.map(async (cat) => {
      try {
        const data = await fetchCategory(action3, cat.id);
        return { cat, hits: data.filter((x) => String(x.name || x.title || "").toLowerCase().includes(q)) };
      } catch (e) {
        if (e && e.code === "rate_limited") capped = true;
        else failed++;
        return { cat, hits: [] };
      }
    }));
    for (const { cat, hits } of batch) {
      for (const x of hits) {
        if (items.length >= limit) break;
        const it = itemOf(kind, x, cat.adult);
        if (!it || seen.has(it.id)) continue;
        seen.add(it.id);
        items.push(it);
      }
    }
    if (capped) break;
  }
  if (items.length < limit && scanned < cats.length) capped = true;
  return { items, failed, capped };
}
async function viaIndex(q, type) {
  await backHome().catch(() => {
  });
  const ready = indexReady();
  const [found2] = await Promise.all([ready ? indexSearch(q, type) : null, !ready || indexStale() ? indexStep({ budgetMs: 1500 }) : null]);
  const res = found2 || (!ready && indexReady() ? await indexSearch(q, type) : null);
  if (!res || !res.items.length) return null;
  await enrichTmdb(res.items.slice(0, 20), { max: 20, budgetMs: 2500 });
  return { items: res.items, partial: false };
}
async function searchDetailed(query, { budgetMs = 11e3 } = {}) {
  const q = String(query && query.q || "").trim().toLowerCase();
  if (!q) return { items: [], partial: false };
  const type = String(query && query.type || "any");
  const indexed = await viaIndex(q, type).catch(() => null);
  if (indexed) return indexed;
  const deadline = Date.now() + Math.max(3e3, budgetMs - 4e3);
  const wantVod = type === "any" || type === "movie";
  const wantSeries = type === "any" || type === "series";
  const seen = /* @__PURE__ */ new Set();
  let failed = 0;
  let capped = false;
  let items = [];
  if (wantVod) {
    const cats = searchOrder(await mergedVod("vod"));
    const r = await searchKind("vod", cats, q, 40, seen, { maxCats: 24, deadline });
    items = items.concat(r.items);
    failed += r.failed;
    capped = capped || r.capped;
  }
  if (wantSeries) {
    const cats = searchOrder(await mergedVod("series"));
    const r = await searchKind("series", cats, q, 20, seen, { maxCats: 12, deadline });
    items = items.concat(r.items);
    failed += r.failed;
    capped = capped || r.capped;
  }
  if (!items.length && failed) throw kino.error("unavailable", "la b\xFAsqueda no pudo completarse", { userMessage: "No se pudo completar la b\xFAsqueda." });
  return { items: items.slice(0, 60), partial: failed > 0 || capped };
}
async function search(query) {
  return (await searchDetailed(query)).items;
}
async function catalogSearch(query) {
  const q = String(query && query.q || "").trim().toLowerCase();
  if (!q) return [];
  const type = String(query && query.type || "any");
  if (!indexReady() || indexStale()) await indexStep({ budgetMs: 1500 }).catch(() => null);
  if (!indexReady()) return [];
  const res = await indexSearch(q, type, 40).catch(() => null);
  if (!res || !res.items.length) return [];
  await enrichTmdb(res.items.slice(0, 20), { max: 20, budgetMs: 2500 });
  return res.items;
}
var serverCats = async (kind, wanted = [], srv, opts) => {
  const all = searchOrder(await mergedVod(kind === "movies" ? "vod" : "series", srv, opts));
  const key = (title2) => String(title2).toLowerCase().replace(/[^a-z0-9]+/g, "");
  const hit = (c) => wanted.some(([t, l]) => key(t) === key(c.title) && (l === c.lang || !l));
  const same2 = all.filter(hit);
  const out = [...same2, ...all.filter((c) => !hit(c))].map((c) => c.id);
  out.matched = same2.length;
  return out;
};
var epMemo = /* @__PURE__ */ new Map();
async function episodes(ref) {
  if (String(ref || "").startsWith("idx:s:")) ref = await resolveIdxRef(ref, fetchCategory, serverCats);
  const id = String(ref || "").replace(/^series:/, "");
  if (!/^\d+$/.test(id)) throw kino.error("not_found");
  const data = await api("get_series_info", { series_id: id });
  if (!data || typeof data !== "object") throw kino.error("not_found");
  const info2 = data.info || {};
  const seriesInfo = {
    title: info2.name ? String(info2.name) : void 0,
    poster: img(info2.cover || info2.movie_image),
    overview: info2.plot ? String(info2.plot).slice(0, 500) : void 0,
    year: info2.year ? String(info2.year) : void 0,
    rating: info2.rating ? parseFloat(info2.rating) || void 0 : void 0,
    genres: info2.genre ? String(info2.genre).split(/[,/]/).map((g) => g.trim()).filter(Boolean) : void 0
  };
  const tok = findKey(cleanTitle(info2.name || "", "").name);
  const eps = [];
  for (const [season, epList] of Object.entries(data.episodes || {})) {
    const seasonNum = parseInt(season, 10) || 1;
    for (const ep of Array.isArray(epList) ? epList : []) {
      const epId = String(ep.id || "");
      if (!epId) continue;
      const ext = String(ep.info && ep.info.container_extension || ep.container_extension || "mp4");
      eps.push({
        season: seasonNum,
        number: parseInt(ep.episode_num, 10) || 1,
        ref: "ep:" + epId + ":" + ext + (tok ? "~" + id + "~" + tok : ""),
        title: ep.title ? String(ep.title) : void 0,
        overview: ep.info && ep.info.plot ? String(ep.info.plot).slice(0, 300) : void 0,
        still: ep.info && ep.info.movie_image ? String(ep.info.movie_image) : void 0,
        airDate: ep.air_date ? String(ep.air_date) : void 0
      });
    }
  }
  eps.sort((a, b) => a.season - b.season || a.number - b.number);
  const title2 = displayTitle(info2.name);
  if (title2) {
    const aKey = serverKey();
    const year = String(info2.year || info2.releaseDate || info2.release_date || "").slice(0, 4);
    const card5 = { id: "series-" + id, ref: "series:" + id, title: title2, kind: "series", poster: seriesInfo.poster, ...year ? { year } : {} };
    for (const e of eps) epMemo.set(aKey + ":" + e.ref.split(":")[1], { id, card: { ...card5, ep: `T${e.season} E${e.number}`, epEn: `S${e.season} E${e.number}` } });
  }
  return { series: seriesInfo, episodes: eps };
}
var LIVE_PAGE = 500;
var LIVE_CATS_TTL_MS = 10 * 60 * 1e3;
var liveCatsMemo = null;
async function liveCats(opts) {
  const key = serverKey();
  if (liveCatsMemo && key && liveCatsMemo.key === key && Date.now() - liveCatsMemo.ts < LIVE_CATS_TTL_MS) return liveCatsMemo.list;
  const merged = mergeLive(await categoryList("live", null, opts), { showAdult: true });
  liveCatsMemo = { key: serverKey(), ts: Date.now(), list: merged };
  return merged;
}
var visibleLive = (list5) => showAdult() ? list5 : list5.filter((c) => !c.adult);
async function liveCategories() {
  return visibleLive(await liveCats()).map((c) => ({
    id: c.id,
    title: c.title,
    ...c.country ? { country: c.country } : {},
    ...c.genre ? { genre: c.genre } : {},
    ...c.adult ? { adult: true } : {}
  }));
}
var catNames2 = { list: null, map: null };
function catNameOf(catId) {
  const m = catMemo.live;
  if (!m || !Array.isArray(m.list)) return "";
  if (catNames2.list !== m.list) catNames2 = { list: m.list, map: new Map(m.list.map((c) => [String(c.category_id), c.category_name])) };
  return catNames2.map.get(String(catId)) || "";
}
function liveItem(s, categoryId, adult, shown2) {
  const id = String(s.stream_id || "");
  const raw = String(s.name || "").trim();
  if (!id || !raw) return null;
  const catId = String(categoryId || s.category_id || "");
  return {
    id: "live-" + id,
    title: shown2 || raw,
    ref: liveRef(id, catId, categoryTok(catNameOf(catId)), channelTok(raw)),
    logo: img(s.stream_icon),
    number: parseInt(s.num, 10) || void 0,
    categoryId: String(categoryId || s.category_id || ""),
    ...adult ? { adult: true } : {}
  };
}
async function liveChannels({ categoryId, cursor }) {
  const cat = (await liveCats().catch(() => [])).find((c) => c.id === String(categoryId));
  const adult = !!(cat && cat.adult);
  if (adult && !showAdult()) return { items: [] };
  const all = await fetchCategory("get_live_streams", String(categoryId || ""));
  const start = Math.max(0, parseInt(cursor, 10) || 0);
  const catKey = categoryKey(catNameOf(categoryId));
  const seen = shownMemo.get(all);
  const shown2 = seen && seen.cat === catKey && seen.lang === langNow() ? seen.shown : shownTitles(all, catKey);
  if (!seen || seen.shown !== shown2) shownMemo.set(all, { cat: catKey, lang: langNow(), shown: shown2 });
  const items = [];
  for (let i = start; i < Math.min(all.length, start + LIVE_PAGE); i++) {
    const it = liveItem(all[i], categoryId, adult, shown2[i]);
    if (it) items.push(it);
  }
  return { items, next: all.length > start + LIVE_PAGE ? String(start + LIVE_PAGE) : void 0 };
}
var shownMemo = /* @__PURE__ */ new WeakMap();
var shownTitles = (streams, catKey) => channelTitles(streams.map((s) => s && s.name || ""), { cat: catKey, lang: langNow() });
var SHOWN_ONLY = /·|\b(?:4k|8k|uhd|fhd|hd|sd|hevc)\b/;
var nameHas = (s, q) => {
  const raw = String(s && s.name || "");
  return raw.toLowerCase().replace(/\s+/g, " ").includes(q) || SHOWN_ONLY.test(q) && cleanChannelTitle(raw).title.toLowerCase().includes(q);
};
async function liveSearchDetailed({ query }, { budgetMs = 11e3 } = {}) {
  const q = String(query || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (q.length < 2) return { items: [], partial: false };
  const deadline = Date.now() + budgetMs;
  const cats = visibleLive(await liveCats());
  const LIMIT = 100;
  const MAX_CATS = 36;
  const items = [];
  const seen = /* @__PURE__ */ new Set();
  let failed = 0;
  let capped = false;
  let scanned = 0;
  for (let i = 0; i < cats.length && items.length < LIMIT; i += 3) {
    if (scanned >= MAX_CATS || Date.now() > deadline) {
      capped = true;
      break;
    }
    const slice = cats.slice(i, i + 3);
    scanned += slice.length;
    const batch = await Promise.all(slice.map(async (cat) => {
      try {
        const data = await fetchCategory("get_live_streams", cat.id);
        return data.filter((s) => nameHas(s, q)).map((s) => liveItem(s, cat.id, cat.adult)).filter(Boolean).map((it) => ({ ...it, adult: cat.adult === true }));
      } catch (e) {
        if (e && e.code === "rate_limited") capped = true;
        else failed++;
        return [];
      }
    }));
    for (const list5 of batch) for (const it of list5) if (items.length < LIMIT && !seen.has(it.id)) {
      seen.add(it.id);
      items.push(it);
    }
    if (capped) break;
  }
  if (items.length < LIMIT && scanned < cats.length) capped = true;
  if (!items.length && failed) throw kino.error("unavailable", "la b\xFAsqueda no pudo completarse", { userMessage: "No se pudo completar la b\xFAsqueda." });
  const shown2 = shownTitles(items.map((it) => ({ name: it.title })), "");
  const asked = normName2(query);
  items.forEach((it, i) => {
    if (normName2(it.title) !== asked) it.title = shown2[i];
  });
  return { items, partial: failed > 0 || capped };
}
async function liveSearch(args) {
  const { items } = await liveSearchDetailed(args);
  return { items };
}
var MATCH_CATS = 100;
var MATCH_STEP = 6;
var MATCH_SPARE = 12;
var MATCH_MAX = 30;
async function matchChannels(match, run = null) {
  const until = Date.now() + 4e3;
  const cats = visibleLive(await liveCats({ until })).filter((c) => !c.adult);
  const key = serverKey(), srv = serverByKey(key), who = readMatch(match);
  if (!run || run.key !== key) {
    const left2 = cats.map((c) => ({ id: c.id, name: c.name, tier: categoryTier(c, who), tries: 0 })).filter((x) => x.tier !== null).sort((a, b) => a.tier - b.tier);
    run = { key, asked: 0, idle: 0, left: left2, exact: [], maybe: [], done: !left2.length, partial: false };
  }
  if (run.done) return run;
  const ask = run.left.filter((x) => !memoList(key, "get_live_streams", x.id));
  const room = Math.floor(quotaOf(key)) - MATCH_SPARE;
  const wait = new Set(ask.slice(room < Math.min(MATCH_STEP, ask.length) ? 0 : run.asked ? MATCH_STEP : room));
  const turn = run.left.filter((x) => !wait.has(x)).slice(0, MATCH_CATS - run.asked);
  if (!turn.length) return run;
  const read2 = /* @__PURE__ */ new Set();
  let here = false, asked = run.asked;
  const hits = (await pool(turn, 3, async (x) => {
    const left2 = until - Date.now();
    if (here && x.tier > 1 || left2 < 1e3) return [];
    let list5;
    asked++;
    x.tries++;
    try {
      list5 = await fetchCategory("get_live_streams", x.id, srv, { timeoutMs: left2 });
    } catch (_) {
      return [];
    }
    read2.add(x);
    const ranks = rankChannels(list5.map((s) => String(s && s.name || "")), x.name, who);
    if (ranks.includes(1)) here = true;
    return list5.map((s, i) => ({ rank: ranks[i], it: ranks[i] ? liveItem(s, x.id, false) : null })).filter((h) => h.it);
  })).flat().sort((a, b) => a.rank - b.rank);
  if (!run.asked && !read2.size) throw kino.error("unavailable", "el servidor no respondi\xF3 a tiempo");
  const seen = new Set([...run.exact, ...run.maybe].map((it) => it.id));
  const fresh = hits.filter((h) => !seen.has(h.it.id) && seen.add(h.it.id));
  const shown2 = shownTitles(fresh.map((h) => ({ name: h.it.title })), "");
  fresh.forEach((h, i) => {
    h.it.title = shown2[i];
  });
  const more = (had, ok) => [...had, ...fresh.filter((h) => ok(h.rank)).map((h) => h.it)].slice(0, MATCH_MAX);
  const left = run.left.filter((x) => !read2.has(x)).sort((a, b) => a.tries - b.tries);
  const exact = more(run.exact, (r) => r === 1), idle = read2.size ? 0 : run.idle + 1;
  const done = exact.length > 0 || !left.length || asked >= MATCH_CATS || idle > 1;
  return { key, asked, idle, left, exact, maybe: more(run.maybe, (r) => r > 1), done, partial: done && !exact.length && left.length > 0 };
}
async function sportsCategory() {
  const sports = visibleLive(await liveCats({ until: Date.now() + 4e3 })).filter((c) => !c.adult && c.genre === "deportes");
  return (sports.find((c) => /deport|sport/i.test(c.title)) || sports[0] || { id: null }).id;
}
var isCountryCode = (cc) => COUNTRY_PHRASES.some(([, code]) => code === cc);
async function countryRow(limit = 20, opts = {}) {
  const cc = homeCountry();
  if (!isCountryCode(cc)) return null;
  const ranked = visibleLive(await liveCats(opts)).filter((c) => c.country === cc).map((c) => ({ c, m: countryMatch(c.title) })).sort((a, b) => (a.m && a.m.exact ? 0 : a.m && a.m.starts ? 1 : 2) - (b.m && b.m.exact ? 0 : b.m && b.m.starts ? 1 : 2) || a.c.order - b.c.order).slice(0, 3);
  const items = [];
  const seen = /* @__PURE__ */ new Set();
  let refCat = null;
  for (const { c } of ranked) {
    if (items.length >= limit) break;
    if (opts.until && opts.until - Date.now() < 1e3) break;
    const data = await fetchCategory("get_live_streams", c.id, null, opts).catch(() => []);
    for (const s of data) {
      const it = liveItem(s, c.id, c.adult);
      if (!it || items.length >= limit || seen.has(it.id)) continue;
      seen.add(it.id);
      if (!refCat) refCat = c;
      items.push({ id: it.id, ref: it.ref, title: it.title, kind: "live", poster: it.logo, ...c.adult ? { adult: true } : {} });
    }
  }
  const shown2 = shownTitles(items.map((it) => ({ name: it.title })), cc.toLowerCase());
  items.forEach((it, i) => {
    it.title = shown2[i];
  });
  return items.length ? { id: "live-country", title: "Canales en vivo", ref: "lcat:" + refCat.id, items } : null;
}
function b64text(s) {
  const str3 = String(s || "");
  if (!str3) return "";
  try {
    const bin = atob(str3);
    let out = "";
    for (let i = 0; i < bin.length; i++) out += "%" + bin.charCodeAt(i).toString(16).padStart(2, "0");
    return decodeURIComponent(out);
  } catch (_) {
    return str3;
  }
}
var GUIDE_MAX = 50;
var GUIDE_PARALLEL = 4;
var GUIDE_TRY_MS = 2500;
var GUIDE_END_MS = 3500;
var GUIDE_MIN_MS = 500;
async function guide({ channelIds, from, to }) {
  const ids = (Array.isArray(channelIds) ? channelIds : []).slice(0, GUIDE_MAX);
  const st = readSrvs();
  const srv = st && Array.isArray(st.list) ? st.list[st.idx] : null;
  if (!srv || !usable(srv)) return [];
  const until = Date.now() + GUIDE_END_MS;
  let answered = false;
  let silent = false;
  const lists = await pool(ids, GUIDE_PARALLEL, async (cid) => {
    const streamId = String(cid).replace(/^live-/, "");
    if (!/^\d+$/.test(streamId)) return [];
    const left = until - Date.now();
    if (left < GUIDE_MIN_MS || silent) return [];
    let data;
    try {
      data = await callServer(srv, "get_short_epg", { stream_id: streamId, limit: "20" }, { timeoutMs: Math.min(GUIDE_TRY_MS, left) });
      answered = true;
    } catch (e) {
      if (!answered && e && HOST_SILENT.has(e.code)) silent = true;
      return [];
    }
    try {
      const rows2 = Array.isArray(data) ? data : data && (data.epg_listings || data.listings || data.epg) || [];
      return rows2.map((e) => ({
        channelId: String(cid),
        title: decodeEntities(b64text(e.title)),
        description: decodeEntities(b64text(e.description || e.descr)),
        start: (parseInt(e.start_timestamp, 10) || 0) * 1e3,
        end: (parseInt(e.stop_timestamp || e.end_timestamp, 10) || 0) * 1e3
      })).filter((e) => e.title && e.end > e.start && e.end > from && e.start < to);
    } catch (_) {
      return [];
    }
  });
  return lists.flat();
}
var AVAIL_KEY = "avail:v1";
var AVAIL_TTL_MS = 36 * 60 * 60 * 1e3;
var AVAIL_MAX_BYTES = 15 * 1024;
function readAvail() {
  try {
    const o = JSON.parse(kino.storage.get(AVAIL_KEY) || "{}");
    return o && typeof o === "object" ? o : {};
  } catch (_) {
    return {};
  }
}
var AVAIL_SAME_MS = 60 * 60 * 1e3;
function recordAvail(id, k, ext) {
  if (!id || !k) return;
  const all = readAvail();
  const t = all[id] && typeof all[id] === "object" ? all[id] : {};
  const was = t[k];
  if (was && Date.now() - (was.ts || 0) < AVAIL_SAME_MS && (ext ? was.has === 1 && was.ext === ext : was.has === 0)) return;
  t[k] = ext ? { has: 1, ext, ts: Date.now() } : { has: 0, ts: Date.now() };
  t._ts = Date.now();
  all[id] = t;
  const keys = Object.keys(all).sort((a, b) => (all[a]._ts || 0) - (all[b]._ts || 0));
  let drop = 0;
  let text3 = JSON.stringify(all);
  while (jsonSize(text3) > AVAIL_MAX_BYTES && drop < keys.length - 1) {
    const cut2 = Math.max(1, Math.ceil((keys.length - drop) / 10));
    for (const old of keys.slice(drop, drop + cut2)) delete all[old];
    drop += cut2;
    text3 = JSON.stringify(all);
  }
  try {
    put(AVAIL_KEY, text3);
  } catch (_) {
  }
}
function availFor(id, k) {
  const t = readAvail()[id];
  const e = t && t[k];
  if (!e || Date.now() - (e.ts || 0) > AVAIL_TTL_MS) return null;
  return e;
}
function buildAlternatives(availId, activeKey, makeRef) {
  if (!availId) return [];
  const st = readSrvs();
  if (!st || !Array.isArray(st.list)) return [];
  const h = onlineNow();
  const online = h ? new Set(h.online) : null;
  const known = [], unknown = [];
  const countBy = {};
  for (const srv of st.list) {
    const k = keyOf(srv);
    if (!k || k === activeKey) continue;
    if (!usable(srv)) continue;
    if (online && !online.has(srv.url)) continue;
    const av = availFor(availId, k);
    if (av && !av.has) continue;
    const base = niceLabel(srv);
    countBy[base] = (countBy[base] || 0) + 1;
    (av && av.has ? known : unknown).push({ base, host: hostOf(srv), ref: makeRef(k) });
  }
  const label2 = (e) => countBy[e.base] > 1 && e.host ? `${e.base} \xB7 ${e.host}` : e.base;
  return [...known, ...unknown].slice(0, 12).map((e) => ({ label: label2(e), ref: e.ref }));
}
function episodeExtIn(data, epId, hintExt) {
  for (const list5 of Object.values(data && data.episodes || {})) {
    for (const e of Array.isArray(list5) ? list5 : []) {
      if (String(e.id) === epId) return String(e.info && e.info.container_extension || e.container_extension || hintExt || "mp4");
    }
  }
  return "";
}
async function resolveAlt(s) {
  const segs = s.slice(3).split("~");
  const k = segs[0];
  const kind = segs[1];
  const srv = serverByKey(k);
  if (!srv) throw kino.error("not_found", "servidor desconocido");
  if (kind === "m") {
    const id = segs[2] || "";
    const hintExt = segs[3] || "mp4";
    const tok = segs.slice(4).join("~");
    if (!/^\d+$/.test(id)) throw kino.error("not_found", "fuente desconocida");
    const availId = "m:" + id;
    const cached = availFor(availId, k);
    if (cached && cached.has && cached.ext) return { url: `${srv.url}/movie/${srv.username}/${srv.password}/${id}.${cached.ext}` };
    let data;
    try {
      data = await callServer(srv, "get_vod_info", { vod_id: id });
    } catch (_) {
      recordAvail(availId, k, null);
      throw kino.error("not_found", "fuente no disponible");
    }
    const md = data && data.movie_data || {};
    const name = md.name || data && data.info && data.info.name || "";
    if (!name || tok && findKey(cleanTitle(name, "").name) !== tok) {
      recordAvail(availId, k, null);
      throw kino.error("not_found", "el servidor no tiene esta pel\xEDcula");
    }
    const ext = String(md.container_extension || hintExt || "mp4");
    recordAvail(availId, k, ext);
    return { url: `${srv.url}/movie/${srv.username}/${srv.password}/${id}.${ext}` };
  }
  if (kind === "l") {
    const id = segs[2] || "";
    if (!/^\d+$/.test(id)) throw kino.error("not_found", "fuente desconocida");
    return { url: `${srv.url}/live/${srv.username}/${srv.password}/${id}.${liveFormat()}` };
  }
  if (kind === "e") {
    const epId = segs[2] || "";
    const hintExt = segs[3] || "mp4";
    const seriesId = segs[4] || "";
    const tok = segs.slice(5).join("~");
    if (!/^\d+$/.test(epId) || !/^\d+$/.test(seriesId)) throw kino.error("not_found", "fuente desconocida");
    const availId = "e:" + epId;
    const cached = availFor(availId, k);
    if (cached && cached.has && cached.ext) return { url: `${srv.url}/series/${srv.username}/${srv.password}/${epId}.${cached.ext}` };
    let data;
    try {
      data = await callServer(srv, "get_series_info", { series_id: seriesId });
    } catch (_) {
      recordAvail(availId, k, null);
      throw kino.error("not_found", "fuente no disponible");
    }
    const name = data && data.info && (data.info.name || data.info.title) || "";
    if (tok && name && findKey(cleanTitle(name, "").name) !== tok) {
      recordAvail(availId, k, null);
      throw kino.error("not_found", "el servidor no tiene esta serie");
    }
    const ext = episodeExtIn(data, epId, hintExt);
    if (!ext) {
      recordAvail(availId, k, null);
      throw kino.error("not_found", "el episodio no est\xE1 en este servidor");
    }
    recordAvail(availId, k, ext);
    return { url: `${srv.url}/series/${srv.username}/${srv.password}/${epId}.${ext}` };
  }
  throw kino.error("not_found", "fuente desconocida");
}
function cachedLive(srv) {
  const k = keyOf(srv);
  if (!k) return null;
  const m = catMemo.live;
  if (m && m.key === k && Array.isArray(m.list)) return { ts: m.ts, list: m.list };
  try {
    const o = JSON.parse(kino.storage.get("cats:live:" + k) || "null");
    if (o && Array.isArray(o.l)) return { ts: o.ts, list: o.l.map(([category_id, category_name]) => ({ category_id: String(category_id), category_name: String(category_name) })) };
  } catch (_) {
  }
  return null;
}
var cachedCats = (srv) => {
  const c = cachedLive(srv);
  return c ? c.list : null;
};
var cachedCatsAt = (srv) => {
  const c = cachedLive(srv);
  return c && typeof c.ts === "number" ? c.ts : null;
};
function rememberLiveCats(srv, data) {
  const k = keyOf(srv);
  if (!k || !Array.isArray(data) || !data.length) return;
  const list5 = data.map((c) => ({ category_id: String(c.category_id || ""), category_name: String(c.category_name || "").trim() }));
  if (serverKey() === k) catMemo.live = { key: k, ts: Date.now(), list: list5 };
  putCats("live", k, list5);
}
async function liveServers() {
  const st = readSrvs();
  if (st && Array.isArray(st.list) && st.list.length) return st;
  return loadServers(false, { timeoutMs: 4e3 });
}
var seedMemo = "";
function installSeed() {
  if (seedMemo) return seedMemo;
  let v = null;
  try {
    v = kino.storage.get("seed:v1");
  } catch (_) {
    v = null;
  }
  if (!v || !/^\d+$/.test(v)) {
    v = String(Math.floor(Math.random() * 1e9));
    put("seed:v1", v);
  }
  seedMemo = v;
  return v;
}
var langNow = () => {
  try {
    return /^en/i.test(String(kino.lang || "")) ? "en" : "es";
  } catch (_) {
    return "es";
  }
};
var failover = createLiveFailover({
  servers: liveServers,
  cachedCats,
  catsAt: cachedCatsAt,
  storeCats: rememberLiveCats,
  // The category lists of the last minutes (listMemo), shared with the screen's and Kino's listings.
  cachedList: (srv, catId) => memoList(keyOf(srv), "get_live_streams", String(catId)),
  keepList: (srv, catId, data) => keepList(keyOf(srv), "get_live_streams", String(catId), data),
  callServer,
  playUrl: (srv, id, format) => `${srv.url}/live/${srv.username}/${srv.password}/${id}.${format || liveFormat()}`,
  label: niceLabel,
  host: hostOf,
  online: () => {
    const h = onlineNow();
    return h ? new Set(h.online) : null;
  },
  flag: flagOf,
  priority: priorityOf,
  seed: installSeed,
  now: () => Date.now(),
  unavailable: () => kino.error("unavailable", "no account plays this channel now", { userMessage: say("liveNoServer", langNow()) }),
  notFound: () => kino.error("not_found", "channel not found")
});
var IDX_HOME_DEADLINE_MS = 1e4;
var IDX_RESOLVE_BUDGET_MS = 19e3;
async function resolveIdxOnHome(idxRef, { force = false, until = Date.now() + IDX_HOME_DEADLINE_MS } = {}) {
  const st = readSrvs();
  if (!st || !Array.isArray(st.list)) return null;
  const map = readPanels();
  const active = st.list[st.idx];
  if (!force && indexSource() && usable(active) && fitsIndex(active, map)) {
    if (indexFitsServer(active.url)) return { skipped: true };
    const carries = await carriesIndexCats(active, parseIdxRef(idxRef));
    if (carries === true || carries === null && fullyFitsIndex(active, map)) return { skipped: true };
  }
  const homeI = indexHomeIdx(st, map);
  if (homeI < 0 || homeI === st.idx) return null;
  const home3 = st.list[homeI];
  let down = false;
  const onHome = async (ask) => {
    const left = until - Date.now();
    if (down || left < 1e3) throw new Error("index server not answering");
    try {
      return await ask({ timeoutMs: Math.min(EXPLICIT_TIMEOUT_MS, left) });
    } catch (e) {
      if (e && (e.code === "timeout" || e.code === "network" || e.code === "host_not_allowed" || e.dead)) down = true;
      throw e;
    }
  };
  try {
    const direct = await resolveIdxRef(
      idxRef,
      (action3, cat) => onHome((o) => fetchCategory(action3, cat, home3, o)),
      (kind, wanted) => onHome((o) => serverCats(kind, wanted, home3, o))
    );
    return direct ? { srv: home3, direct } : null;
  } catch (_) {
    return null;
  }
}
async function resolve(ref) {
  let s = String(ref || "");
  if (s.startsWith("at:")) return await resolveAlt(s);
  if (s.startsWith("live:")) return failover.resolve(s);
  const t0 = Date.now();
  const active = await activeServer();
  const { url: url2, username, password } = active;
  if (s.startsWith("idx:m:")) {
    const p = parseIdxRef(s);
    const tok = p && p.find || "";
    await indexCategoryNames({ timeoutMs: INDEX_NAMES_TIMEOUT_MS }).catch(() => null);
    let onHome = await resolveIdxOnHome(s);
    if (!onHome || !onHome.direct) {
      try {
        s = await resolveIdxRef(s, fetchCategory, serverCats) + (tok ? "~" + tok : "");
        onHome = null;
      } catch (e) {
        const until = Math.min(Date.now() + IDX_HOME_DEADLINE_MS, t0 + IDX_RESOLVE_BUDGET_MS);
        if (!onHome || !onHome.skipped || !e || e.code !== "not_found" || until - Date.now() < 3e3) throw e;
        onHome = await resolveIdxOnHome(s, { force: true, until });
        if (!onHome || !onHome.direct) throw e;
      }
    }
    const mv = onHome && /^vod:(\d+):(.+)$/.exec(onHome.direct);
    if (mv) {
      const [, id, ext] = mv, srv = onHome.srv, key = keyOf(srv);
      noteRecent(id, ext, key);
      recordAvail("m:" + id, key, ext);
      const out = { url: `${srv.url}/movie/${srv.username}/${srv.password}/${id}.${ext}` };
      const alts = buildAlternatives("m:" + id, key, (k) => `at:${k}~m~${id}~${ext}~${tok}`);
      if (alts.length) {
        out.alternatives = alts;
        out.label = niceLabel(srv);
      }
      return out;
    }
  }
  if (s.startsWith("vod:")) {
    const [core, ...rest] = s.slice(4).split("~");
    const tok = rest.join("~");
    const parts = core.split(":");
    const streamId = parts[0];
    const ext = parts[1] || "mp4";
    if (!/^\d+$/.test(streamId)) throw kino.error("not_found");
    const aKey = serverKey();
    noteRecent(streamId, ext, aKey);
    recordAvail("m:" + streamId, aKey, ext);
    const out = { url: `${url2}/movie/${username}/${password}/${streamId}.${ext}` };
    const alts = buildAlternatives("m:" + streamId, aKey, (k) => `at:${k}~m~${streamId}~${ext}~${tok}`);
    if (alts.length) {
      out.alternatives = alts;
      out.label = niceLabel(active);
    }
    return out;
  }
  if (s.startsWith("ep:")) {
    const [core, ...rest] = s.slice(3).split("~");
    const seriesId = rest[0] || "";
    const tok = rest.slice(1).join("~");
    const parts = core.split(":");
    const epId = parts[0];
    const ext = parts[1] || "mp4";
    if (!/^\d+$/.test(epId)) throw kino.error("not_found");
    const aKey = serverKey();
    recordAvail("e:" + epId, aKey, ext);
    const seen = epMemo.get(aKey + ":" + epId);
    if (seen) noteSeries(seen.id, aKey, seen.card);
    const out = { url: `${url2}/series/${username}/${password}/${epId}.${ext}` };
    const alts = /^\d+$/.test(seriesId) ? buildAlternatives("e:" + epId, aKey, (k) => `at:${k}~e~${epId}~${ext}~${seriesId}~${tok}`) : [];
    if (alts.length) {
      out.alternatives = alts;
      out.label = niceLabel(active);
    }
    return out;
  }
  throw kino.error("not_found", "ref desconocido: " + s.slice(0, 30));
}
async function vodInfoItem(streamId) {
  const data = await api("get_vod_info", { vod_id: String(streamId) });
  const info2 = data && data.info || {};
  const md = data && data.movie_data || {};
  return vodItem({
    stream_id: md.stream_id || streamId,
    name: md.name || info2.name,
    container_extension: md.container_extension,
    stream_icon: info2.movie_image || info2.cover_big,
    plot: info2.plot,
    rating: info2.rating,
    year: info2.releasedate ? String(info2.releasedate).slice(0, 4) : "",
    genre: info2.genre,
    backdrop_path: info2.backdrop_path,
    duration_secs: info2.duration_secs,
    tmdb_id: info2.tmdb_id
  }, false);
}
async function activeHasVod(streamId) {
  const st = readSrvs();
  const d = await callServer(st.list[st.idx], "get_vod_info", { vod_id: String(streamId) }, { timeoutMs: EXPLICIT_TIMEOUT_MS });
  return !!(d.movie_data && d.movie_data.name || d.info && d.info.name);
}
function withFicha(item) {
  const e = extras({}, infoCache()[item.id]);
  const out = { ...item };
  if (!out.backdrop && e.backdrop) out.backdrop = e.backdrop;
  if (!out.overview && e.overview) out.overview = e.overview;
  if (!out.ids && e.ids) out.ids = e.ids;
  if (!out.runtimeMinutes && e.runtimeMinutes) out.runtimeMinutes = e.runtimeMinutes;
  if (!out.genres && e.genres) out.genres = e.genres;
  return out;
}

// src/telegram.js
var CONFIG_URL = "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/config.json";
var TG_URL = "https://t.me/Kinoapptv";
var IMG_TV = "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/telegram/welcome-tv.jpg";
var IMG_PHONE = "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/telegram/welcome-phone.jpg";
var KEY2 = "tgSeen";
var CFG_KEY = "tgConfig";
var CFG_TTL_MS = 5 * 60 * 1e3;
var CFG_TIMEOUT_MS = 8e3;
var CFG_RETRY_MS = 60 * 1e3;
var host = (k) => k || globalThis.kino;
var isHttps = (s) => typeof s === "string" && s.length <= 2048 && /^https:\/\/[^\s/]+\.[^\s/]+\/\S*$/.test(s);
var isTgUrl = (s) => isHttps(s) && (s.startsWith("https://t.me/") || s.startsWith("https://telegram.me/"));
function tgParse(t) {
  if (!t || typeof t !== "object" || Array.isArray(t)) return null;
  if (!isTgUrl(t.url) || !isHttps(t.imageTv) || !isHttps(t.imagePhone)) return null;
  if (!Number.isInteger(t.welcomeVersion) || t.welcomeVersion < 1) return null;
  const exclude = t.exclude === void 0 ? [] : t.exclude;
  if (!Array.isArray(exclude) || !exclude.every((x) => typeof x === "string")) return null;
  return {
    enabled: t.enabled === true,
    welcome: t.welcome === true,
    button: t.button === true,
    welcomeVersion: t.welcomeVersion,
    url: t.url,
    imageTv: t.imageTv,
    imagePhone: t.imagePhone,
    exclude
  };
}
var readCache = (k) => {
  try {
    const o = JSON.parse(host(k).storage.get(CFG_KEY) || "null");
    return o && typeof o === "object" && Number.isFinite(o.at) ? o : null;
  } catch (_) {
    return null;
  }
};
async function tgLoad(k) {
  const now = Date.now();
  const kept = readCache(k);
  if (kept && kept.cfg && now - kept.at >= 0 && now - kept.at < CFG_TTL_MS) return tgParse(kept.cfg);
  if (kept && Number.isFinite(kept.failAt) && now - kept.failAt >= 0 && now - kept.failAt < CFG_RETRY_MS) return kept.cfg ? tgParse(kept.cfg) : null;
  try {
    const r = await host(k).fetch(CONFIG_URL, { timeoutMs: CFG_TIMEOUT_MS });
    if (!r || !r.ok) throw new Error("config " + (r && r.status));
    let o = null;
    try {
      o = JSON.parse(await r.text());
    } catch (_) {
      o = null;
    }
    const cfg2 = tgParse(o && o.telegram);
    try {
      host(k).storage.set(CFG_KEY, JSON.stringify({ at: now, cfg: cfg2 }));
    } catch (_) {
    }
    return cfg2;
  } catch (_) {
    const cfg2 = kept && kept.cfg ? tgParse(kept.cfg) : null;
    try {
      host(k).storage.set(CFG_KEY, JSON.stringify({ at: kept && kept.cfg ? kept.at : 0, cfg: cfg2, failAt: now }));
    } catch (_2) {
    }
    return cfg2;
  }
}
function tgShouldWelcome(cfg2, k) {
  if (!cfg2) return false;
  try {
    const o = JSON.parse(host(k).storage.get(KEY2) || "null");
    const v = o && Number.isInteger(o.v) ? o.v : o ? 0 : -1;
    return v < cfg2.welcomeVersion;
  } catch (_) {
    return false;
  }
}
function tgMarkWelcomed(v, k) {
  try {
    host(k).storage.set(KEY2, JSON.stringify({ at: Date.now(), v }));
  } catch (_) {
  }
}
function tgPlainHome(ev) {
  const r = ev && ev.route;
  return !r || (r.name == null || r.name === "main") && !(r.args && typeof r.args === "object" && Object.keys(r.args).length);
}
async function tgOpen(answer, ev, { id, allowWelcome = true, kino: k } = {}) {
  const base = answer && typeof answer === "object" ? answer : {};
  let tg = null;
  try {
    const cfg2 = typeof id === "string" && id ? await tgLoad(k) : null;
    if (cfg2 && cfg2.enabled && !cfg2.exclude.includes(id)) {
      const welcome = !!allowWelcome && cfg2.welcome && tgShouldWelcome(cfg2, k);
      const tv = !!ev && ev.device === "tv";
      tg = { fab: cfg2.button, welcome, url: cfg2.url, img: tv ? cfg2.imageTv : cfg2.imagePhone };
    }
  } catch (_) {
    tg = null;
  }
  return { ...base, state: { ...base.state || {}, tg } };
}
var tgOf = (ctx) => {
  const t = ctx && ctx.state && ctx.state.tg;
  return t && typeof t === "object" && isTgUrl(t.url) && isHttps(t.img) ? t : null;
};
var LINK_TITLE = { es: "Vas a salir al grupo de Telegram oficial de Kino", en: "You will go to Kino's official Telegram group" };
var goUrl = (url2, lang5) => ({ go: { url: { href: url2, title: lang5 === "en" ? LINK_TITLE.en : LINK_TITLE.es } } });
var JOIN = { event: "tgJoin", arg: "join" };
var CLOSE2 = { event: "tgJoin", arg: "close" };
function tgWelcomeView(ctx) {
  const tv = !!ctx && ctx.device === "tv";
  const t = tgOf(ctx);
  const image3 = {
    type: "Image",
    key: "tgWelcomeImage",
    url: t ? t.img : tv ? IMG_TV : IMG_PHONE,
    aspect: tv ? "16:9" : "3:4",
    fit: "contain",
    alt: "\xDAnete a Kino en Telegram",
    altEn: "Join Kino on Telegram"
  };
  const picture = tv ? { ...image3, maxWidth: 560 } : { type: "Card", key: "tgWelcomeCard", flush: true, maxWidth: 400, onTap: JOIN, children: [image3] };
  const close = {
    type: tv ? "ElevatedButton" : "Button",
    ...tv ? {} : { variant: "secondary" },
    key: "tgClose",
    icon: "arrow_forward",
    labelText: "Continuar",
    labelTextEn: "Continue",
    onPressed: CLOSE2,
    ...tv ? { autofocus: true } : {}
  };
  const corner = {
    type: "IconButton",
    key: "tgCloseX",
    icon: "close",
    labelText: "Cerrar",
    labelTextEn: "Close",
    onPressed: CLOSE2,
    positioned: { top: 8, right: 8 }
  };
  const framed2 = { type: "Stack", key: "tgWelcomeFrame", children: [picture, corner] };
  const buttons = tv ? [close] : [{ type: "ElevatedButton", key: "tgJoinButton", icon: "send", labelText: "Unirme", labelTextEn: "Join", onPressed: JOIN }, close];
  return { type: "SingleChildScrollView", key: "tgWelcome", flex: 1, children: [{
    type: "Column",
    key: "tgWelcomeColumn",
    fill: true,
    padding: { compact: 16, expanded: 24 },
    gap: 16,
    crossAxisAlignment: "center",
    children: [
      framed2,
      { type: "Row", key: "tgWelcomeButtons", gap: 12, mainAxisAlignment: "center", children: buttons }
    ]
  }] };
}
function tgFab(ctx) {
  const t = tgOf(ctx);
  return { type: "FloatingActionButton", key: "tgFab", icon: "send", labelText: "Telegram", labelTextEn: "Telegram", onPressed: goUrl(t ? t.url : TG_URL, ctx && ctx.lang) };
}
function tgHandle(event3, k) {
  const name = event3 && (event3.name != null ? event3.name : event3.event);
  if (name !== "tgJoin") return null;
  const t = tgOf(event3);
  if (!t) return null;
  const closing = event3.arg === "close";
  if (!closing && !t.welcome) return goUrl(t.url, event3.lang);
  const kept = readCache(k);
  const cfg2 = kept && tgParse(kept.cfg);
  if (cfg2) tgMarkWelcomed(cfg2.welcomeVersion, k);
  const state = { state: { tg: { ...t, welcome: false } } };
  return closing ? state : { ...goUrl(t.url, event3.lang), ...state };
}
function tgDecorate(tree, ctx) {
  const t = tgOf(ctx);
  if (!t || !t.fab && !t.welcome || !tree || typeof tree !== "object") return tree;
  if (!t.welcome && ctx && ctx.device === "tv") return tree;
  if (t.welcome) {
    return {
      type: "Scaffold",
      ...tree.type === "Scaffold" && tree.appBar ? { appBar: tree.appBar } : {},
      ...tree.every ? { every: tree.every } : {},
      body: tgWelcomeView(ctx)
    };
  }
  if (tree.type !== "Scaffold") {
    if (Array.isArray(tree.children)) {
      return tree.children.some((n) => n && n.type === "FloatingActionButton") ? tree : { ...tree, children: [...tree.children, tgFab(ctx)] };
    }
    return tgDecorate({ type: "Scaffold", body: tree }, ctx);
  }
  return tree.floatingActionButton ? tree : { ...tree, floatingActionButton: tgFab(ctx) };
}

// src/logo.js
var LOGO_DATA = "data:image/webp;base64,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";

// src/tvArt.js
var SCRIM_DOWN = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABAAAAABACAMAAACz1PXOAAAAilBMVEUHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSSLiGveAAAALnRSTlMABgwRFx0jKC40OkBFS1FXXWJobnR5f4WLkZacoqits7m/xcrQ1tzi5+3z+f7/wVStEAAAAN5JREFUeNrt1As2QgEABcDbo4SE/EL+Esr+t9c2nHNnFjEJ0GsE1MoA1MoBUCuHQK2MgVqZALVyBNTKFKiVY6BWToBaOQVqZQbUyhlQK3OgVs6BWrkAauUSqJUFUCtXQK1cA7VyA9TKLVArd0CtLIFauQdq5QGolUegVlZArTwBtfIM1MoLUCuvQK28AbXyDtTKB1Arn0CtrIFa+QJqZQPUyjdQKz9ArfwCtbIFamUH1MofUGsIUEsAIABAAIAAAAEAAgAEAAgAEAAgAEAAgAAAAQACAAQACAAQAPCP7AGUwi0VwR7qHwAAAABJRU5ErkJggg==";
var SCRIM_RIGHT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAAEACAMAAAA0mIA0AAAAilBMVEUHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSQHDSSLiGveAAAALnRSTlMAAQwXISw3QkxXYm13go2Yoq24w83Y2tzd3+Hi5OXn6ers7e/x8vT19/n6/P3/IHZCjAAAAIZJREFUeNrtzFkCgVAAAMCnSLZQ2Sn77v7XcwCfPps5wITP+/V83G/Xy/l0POzrarfdrFfLxXxWFvl0Ms5Gw0G/l3aTTjuOWuFXFP4kEAgEAoFAIBAIBAKBQCAQCAQCgUAgEAgEAoFAIBAIBAKBQCAQCAQCgUAgEAgEAoFAIBAIBAKBoOnBF57SBgp9IujEAAAAAElFTkSuQmCC";

// src/tvView.js
var ART = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-vegetatv/main/assets/";
var MORE_POSTER = ART + "more-poster.png";
var MORE_BACKDROP = ART + "more-backdrop.png";
var TV_INFO_H = 140;
var ROWS_GAP = 16;
var NAV_CLEAR = 24;
var NODE_BUDGET = 520;
var FILL = { top: 0, left: 0, right: 0, bottom: 0 };
var HTTPS = /^https:\/\//;
var KIND = { movie: ["Pel\xEDcula", "Movie"], series: ["Serie", "Series"] };
var slug = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, "_");
var count = (n) => Array.isArray(n) ? n.reduce((a, x) => a + count(x), 0) : n && typeof n === "object" ? (n.type ? 1 : 0) + Object.values(n).reduce((a, x) => a + count(x), 0) : 0;
function tvLine(c) {
  const [kes, ken] = KIND[c.kind] || KIND.movie;
  const score = Number(c.rating) > 0 ? "\u2605 " + Number(c.rating).toFixed(1) : "";
  const year = /^\d{4}$/.test(String(c.year || "")) ? String(c.year) : "";
  return [[kes, year, score].filter(Boolean).join(" \xB7 "), [ken, year, score].filter(Boolean).join(" \xB7 ")];
}
function tvFocusData(c) {
  const [es, en] = tvLine(c);
  const backdrop = [c.backdrop, c.image, c.poster].find((u) => typeof u === "string" && HTTPS.test(u));
  return { ...backdrop ? { backdrop } : {}, title: c.title, titleEn: c.title, subtitle: es, subtitleEn: en, ref: c.ref, kind: c.kind, id: c.id };
}
var slim = ({ overview, ...rest }) => rest;
var slideItem = (s) => ({ id: s.id, ref: s.ref, kind: s.kind, title: s.title, ...s.image ? { poster: s.image, backdrop: s.image } : {} });
var moreCard = (key, r) => ({
  type: "titleCard",
  key: key + "-more",
  size: "medium",
  onTap: { go: { browse: { ref: r.ref, title: r.title, titleEn: r.title } } },
  item: { id: key + "-more", ref: key + "-more", title: "Ver m\xE1s", kind: "movie", poster: MORE_POSTER, backdrop: MORE_BACKDROP }
});
var focused = (n) => ({ ...n, onTap: { ui: [{ focus: n.key }], ...n.onTap } });
function rowNode(key, heading2, items, focusOf, { size = "medium", more = null, keyOf: keyOf2 = (it) => key + "-" + slug(it.id) } = {}) {
  const seen = /* @__PURE__ */ new Set();
  const cards2 = items.filter((it) => it && it.id && it.ref && !seen.has(it.id) && seen.add(it.id));
  if (!cards2.length) return null;
  return { type: "Column", key, gap: 8, children: [
    { type: "Text", key: key + "-title", style: "h5", bold: true, ...heading2 },
    { type: "SingleChildScrollView", key: key + "-row", direction: "horizontal", gap: 12, children: [
      ...cards2.map((it, j) => ({ type: "titleCard", key: keyOf2(it, j), item: slim(it), size, focusData: focusOf(it), onTap: { go: { title: { ref: it.ref, kind: it.kind, id: it.id } } } })),
      ...more ? [more] : []
    ].map(focused) }
  ] };
}
function tvBody({ data, tail = [] }) {
  const slides = data && data.slides || [];
  const rails = (data && data.rails || []).filter((r) => r && Array.isArray(r.items) && r.items.length);
  const lead = slides[0] || rails[0] && rails[0].items[0] || null;
  if (!lead) return null;
  const f = tvFocusData(lead.image ? slideItem(lead) : lead);
  const back = [
    ...f.backdrop ? [{ type: "Image", key: "tvBackdrop", url: f.backdrop, fit: "cover", alt: f.title, altEn: f.title, positioned: FILL, focusSlot: "backdrop" }] : [],
    { type: "Image", key: "tvScrimRight", url: SCRIM_RIGHT, fit: "cover", alt: "", altEn: "", positioned: FILL },
    { type: "Image", key: "tvScrimDown", url: SCRIM_DOWN, fit: "cover", h: 320, alt: "", altEn: "", positioned: { left: 0, right: 0, bottom: 0, height: 320 } }
  ];
  const head = { type: "Column", key: "tvHead", padding: { top: 0, bottom: 0, start: 48, end: 0 }, positioned: { top: 0, left: 0, right: 0, height: TV_INFO_H }, children: [
    { type: "Spacer", key: "tvHeadTop", h: NAV_CLEAR },
    { type: "Column", key: "tvHeadText", w: 560, gap: 8, children: [
      { type: "Text", key: "tvName", style: "h1", bold: true, maxLines: 1, text: f.title, textEn: f.title, focusSlot: "title" },
      { type: "Text", key: "tvSub", style: "caption", color: "muted", maxLines: 2, text: f.subtitle, textEn: f.subtitleEn, focusSlot: "subtitle" }
    ] }
  ] };
  const rows2 = [
    slides.length ? rowNode("tvRail-hero", twin("featured"), slides.map(slideItem), tvFocusData, { size: "large" }) : null,
    ...rails.map((r) => {
      const key = "tvRail-" + slug(r.id);
      return rowNode(key, { text: r.title, textEn: r.title }, r.items, tvFocusData, { more: r.ref ? moreCard(key, r) : null });
    })
  ].filter(Boolean);
  if (rows2[0]) rows2[0].children[1].children[0].autofocus = true;
  const build = (n2) => [...back, head, {
    type: "SingleChildScrollView",
    key: "tvRows",
    gap: ROWS_GAP,
    padding: { top: 0, bottom: 24, start: 48, end: 16 },
    positioned: { top: TV_INFO_H, left: 0, right: 0, bottom: 0 },
    children: [...rows2.slice(0, n2), ...tail]
  }];
  let n = rows2.length, out = build(n);
  while (n > 1 && count(out) > NODE_BUDGET) out = build(--n);
  return out;
}

// src/phoneView.js
var HERO_H = 480;
var PILL_TOP = 8;
var PILL_H = 48;
var SEARCH_RIGHT = 56;
var FILL2 = { top: 0, left: 0, right: 0, bottom: 0 };
var SIZES = [16, 24, 32, 40, 48, 64, 80, 96, 120, 160, 200, 240, 320, 400, 480, 560, 640];
var SPACES = [0, 4, 8, 12, 16, 24, 32, 48];
var snap = (n) => SIZES.find((x) => x >= n) || SIZES[SIZES.length - 1];
var sp = (n) => {
  const v = SPACES.find((x) => x >= n);
  return v === void 0 ? 48 : v;
};
var KIND2 = { movie: ["Pel\xEDcula", "Movie"], series: ["Serie", "Series"] };
var TABS = [["home", "home"], ["movies", "movie"], ["series", "play"], ["live", "tv"]];
var TAB_KEYS = { home: "tabHome", movies: "tabMovies", series: "tabSeries", live: "tabLive" };
var dp = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 400) : 0;
};
function phoneCaps(caps, insets) {
  const i = insets && typeof insets === "object" ? insets : {};
  return { immersive: Array.isArray(caps) && caps.includes("immersive"), insets: { top: dp(i.top), bottom: dp(i.bottom), left: dp(i.left), right: dp(i.right) } };
}
var titleGo = (s) => ({ ref: s.ref, kind: s.kind, id: s.id, title: s.title });
function lineOf(s, rails) {
  const card5 = rails.flatMap((r) => r.items || []).find((c) => c && c.id === s.id) || s;
  const [kes, ken] = KIND2[s.kind] || KIND2.movie;
  const year = /^\d{4}$/.test(String(card5.year || "")) ? String(card5.year) : "";
  const score = Number(card5.rating) > 0 ? "\u2605 " + Number(card5.rating).toFixed(1) : "";
  return [[kes, year, score].filter(Boolean).join(" \xB7 "), [ken, year, score].filter(Boolean).join(" \xB7 ")];
}
function slide(s, i, rails, insets) {
  const [sub, subEn] = lineOf(s, rails);
  return { type: "Stack", key: "slide-" + s.id, h: HERO_H, onTap: { go: { title: titleGo(s) } }, children: [
    { type: "Image", key: "slideImage-" + s.id, url: s.image, fit: "cover", h: HERO_H, alt: s.title, altEn: s.title, positioned: FILL2 },
    { type: "Image", key: "slideScrim-" + s.id, url: SCRIM_DOWN, fit: "cover", h: 240, alt: "", altEn: "", positioned: { left: 0, right: 0, bottom: 0, height: 240 } },
    { type: "Column", key: "slideText-" + s.id, gap: 12, positioned: { left: 20 + insets.left, right: 20 + insets.right, bottom: 16 }, children: [
      { type: "Row", key: "slideTagBox-" + s.id, alignSelf: "start", padding: { x: 8, y: 4 }, radius: "small", background: "primary", children: [
        { type: "Text", key: "slideTag-" + s.id, style: "label", bold: true, text: `DESTACADO #${i + 1}`, textEn: `FEATURED #${i + 1}` }
      ] },
      { type: "Text", key: "slideTitle-" + s.id, style: "h1", bold: true, maxLines: 2, text: s.title, textEn: s.title },
      ...sub ? [{ type: "Text", key: "slideSub-" + s.id, style: "caption", color: "muted", maxLines: 1, text: sub, textEn: subEn }] : [],
      { type: "Row", key: "slideButtons-" + s.id, gap: 8, crossAxisAlignment: "center", children: [
        { type: "ElevatedButton", key: "watch-" + s.id, flex: 1, icon: "play", ...twin("watch", "labelText"), onPressed: { go: { play: titleGo(s) } } },
        { type: "TextButton", key: "info-" + s.id, ...twin("info", "labelText"), onPressed: { go: { title: titleGo(s) } } }
      ] }
    ] }
  ] };
}
function phoneHero(slides, rails, insets) {
  const nodes = slides.map((s, i) => slide(s, i, rails, insets));
  return nodes.length === 1 ? nodes[0] : { type: "PageView", key: "hero" + nodes.length, autoPlayMs: 6e3, h: HERO_H, children: nodes };
}
var holder = (key, top, right, button3) => ({ type: "Stack", key, w: PILL_H, h: PILL_H, radius: "full", background: "surface", positioned: { top, right }, children: [button3] });
var iconBtn = (key, icon, labelKey, onPressed) => ({ type: "IconButton", key, icon, ...twin(labelKey, "labelText"), ...twin(labelKey, "tooltip"), onPressed });
function menuSheet(active) {
  const close = [{ close: "menuSheet" }];
  const tile = (key, icon, title2, onTap, here) => ({
    type: "ListTile",
    key,
    leading: { type: "Icon", key: key + "-icon", name: icon },
    ...title2,
    onTap,
    ...here ? { selected: true, trailing: { type: "Icon", key: key + "-here", name: "check" } } : {}
  });
  return { type: "BottomSheet", key: "menuSheet", text: "Vegeta TV", textEn: "Vegeta TV", children: [{ type: "ListView", key: "menuList", items: [
    ...TABS.map(([id, icon]) => tile("menu-" + id, icon, twin(TAB_KEYS[id], "title"), { ui: close, event: "tab", arg: id }, id === active)),
    tile("menu-server", "language", twin("setPick", "title"), { ui: close, event: "openServers" }, false),
    tile("menu-pin", "add", twin("pin", "title"), { ui: close, go: { addShortcut: true } }, false),
    tile("menu-settings", "settings", twin("settings", "title"), { ui: close, event: "go", arg: "settings" }, false)
  ] }] };
}
function phoneShell({ active, hero: hero3, rows: rows2, insets, search: search3, root = {} }) {
  const top = insets.top + PILL_TOP;
  const content = { type: "SingleChildScrollView", key: "browse-" + active, positioned: FILL2, children: [
    hero3 || { type: "Spacer", key: "heroGap", h: snap(top + PILL_H + PILL_TOP) },
    { type: "Column", key: "phoneRows", gap: 16, padding: { top: 16, bottom: 0, start: sp(12 + insets.left), end: sp(12 + insets.right) }, children: rows2 },
    { type: "Spacer", key: "phoneEnd", h: snap(insets.bottom + 16) }
  ] };
  const pill = {
    type: "Row",
    key: "menuPill",
    gap: 8,
    crossAxisAlignment: "center",
    padding: { top: 0, bottom: 0, start: 12, end: 8 },
    h: PILL_H,
    radius: "full",
    background: "surface",
    onTap: { ui: [{ open: "menuSheet" }] },
    ...twin("menu", "tooltip"),
    positioned: { top, left: insets.left + 12 },
    children: [
      { type: "Image", key: "pillLogo", url: LOGO_DATA, aspect: "1:1", fit: "contain", h: 32, alt: "Vegeta TV", altEn: "Vegeta TV" },
      { type: "Text", key: "pillText", style: "label", bold: true, text: "Vegeta TV", textEn: "Vegeta TV" },
      { type: "Icon", key: "pillChevron", name: "expand_more" }
    ]
  };
  return { type: "Scaffold", immersive: true, ...root, body: { type: "Stack", key: "ultra", children: [
    content,
    pill,
    holder("liveHolder", top, insets.right + SEARCH_RIGHT + PILL_H + 8, iconBtn("liveButton", "tv", "live", { event: "go", arg: "live" })),
    holder("searchHolder", top, insets.right + SEARCH_RIGHT, iconBtn("searchButton", "search", "search", search3)),
    menuSheet(active)
  ] } };
}

// src/screenView.js
var TAB_IDS = ["home", "movies", "series", "live"];
var TAB_KEYS2 = { home: "tabHome", movies: "tabMovies", series: "tabSeries", live: "tabLive" };
var POLL_MS = 1e3;
var GRID_CAP = 60;
var MAX_SLIDES = 6;
var MAX_SLIDE_TEXT = 160;
var HTTPS2 = /^https:\/\//;
var PRESS_MS = 3e4;
function cardOf(item) {
  const out = { id: item.id, ref: item.ref, title: item.title, kind: item.kind };
  const poster3 = item.poster || item.logo;
  if (poster3 && HTTPS2.test(poster3)) out.poster = poster3;
  if (item.backdrop && HTTPS2.test(item.backdrop)) out.backdrop = item.backdrop;
  if (item.adult === true) out.adult = true;
  if (typeof item.rating === "number") out.rating = item.rating;
  if (item.ids) out.ids = item.ids;
  if (item.overview) out.overview = item.overview;
  if (item.year) out.year = item.year;
  return out;
}
function slidesOf(rails) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const rail2 of rails) {
    for (const item of rail2.items) {
      if (out.length >= MAX_SLIDES) return out;
      const image3 = item.backdrop && HTTPS2.test(item.backdrop) ? item.backdrop : null;
      const text3 = typeof item.overview === "string" ? item.overview.trim() : "";
      if (item.adult === true || seen.has(item.id) || !image3 || !HTTPS2.test(image3) || text3 === "") continue;
      seen.add(item.id);
      out.push({
        id: item.id,
        ref: item.ref,
        kind: item.kind,
        title: item.title,
        image: image3,
        text: text3.length <= MAX_SLIDE_TEXT ? text3 : `${text3.slice(0, MAX_SLIDE_TEXT - 1).trimEnd()}\u2026`
      });
    }
  }
  return out;
}
var slim2 = (card5) => {
  const { overview, ...rest } = card5;
  return rest;
};
var railSkeleton = (n) => ({
  type: "Column",
  key: "skel" + n,
  gap: 8,
  children: [
    { type: "Skeleton", shape: "line", width: 120 },
    { type: "Row", gap: 12, sizes: ["compact"], children: [1, 2, 3].map((i) => ({ type: "Skeleton", shape: "card", key: `sk${n}c${i}`, flex: 1 })) },
    { type: "Row", gap: 12, sizes: ["medium", "expanded"], children: [1, 2, 3, 4, 5, 6].map((i) => ({ type: "Skeleton", shape: "card", key: `sk${n}w${i}`, flex: 1 })) }
  ]
});
var gridSkeleton = () => ({
  type: "Column",
  key: "gridSkeleton",
  gap: 12,
  children: [
    ...[1, 2].map((r) => ({ type: "Row", gap: 12, sizes: ["compact"], key: `gc${r}`, children: [1, 2, 3].map((i) => ({ type: "Skeleton", shape: "card", key: `gc${r}-${i}`, flex: 1 })) })),
    ...[1, 2].map((r) => ({ type: "Row", gap: 12, sizes: ["medium", "expanded"], key: `gw${r}`, children: [1, 2, 3, 4, 5, 6].map((i) => ({ type: "Skeleton", shape: "card", key: `gw${r}-${i}`, flex: 1 })) }))
  ]
});
var slideNode = (s) => ({
  type: "heroCard",
  key: "slide-" + s.id,
  h: { compact: 200, expanded: 240 },
  title: s.title,
  text: s.text,
  image: s.image,
  buttons: [
    {
      type: "ElevatedButton",
      key: "watch-" + s.id,
      ...twin("watch", "labelText"),
      icon: "play",
      onPressed: { go: { play: { ref: s.ref, kind: s.kind, id: s.id, title: s.title } } }
    },
    {
      type: "TextButton",
      key: "info-" + s.id,
      ...twin("info", "labelText"),
      onPressed: { go: { title: { ref: s.ref, kind: s.kind, id: s.id, title: s.title } } }
    }
  ]
});
var hero = (slides) => slides.length === 1 ? slideNode(slides[0]) : {
  type: "PageView",
  key: "hero" + slides.length,
  autoPlayMs: 6e3,
  children: slides.map(slideNode)
};
var brandText = () => ({ type: "Text", key: "brandText", text: "Vegeta TV", textEn: "Vegeta TV", style: "h4" });
var title = () => ({
  type: "Row",
  key: "brand",
  gap: 8,
  crossAxisAlignment: "center",
  children: [{ type: "Image", key: "logo", url: LOGO_DATA, aspect: "1:1", fit: "contain", h: 32, alt: "Vegeta TV", altEn: "Vegeta TV" }, brandText()]
});
var tabBar = (active) => ({
  type: "TabBar",
  key: "tabs",
  divider: false,
  value: active,
  onChanged: "tab",
  tabs: TAB_IDS.map((id) => ({ value: id, ...twin(TAB_KEYS2[id], "label") }))
});
var langChips = (langs, lang5) => ({
  type: "Chips",
  key: "langChips",
  value: lang5,
  onChanged: "lang",
  options: langs.map((l) => ({ value: l, label: langLabel(l)[0], labelEn: langLabel(l)[1] }))
});
var roundChannel = (c, n) => ({
  type: "Column",
  key: "ch-" + n,
  w: 120,
  gap: 8,
  crossAxisAlignment: "center",
  onTap: { go: { play: { ref: c.ref, kind: "live", id: c.id, title: c.title } } },
  children: [
    { type: "CircleAvatar", key: "chl-" + n, radius: 44, ...c.poster ? { image: c.poster } : { text: String(c.title).slice(0, 2).toUpperCase() }, labelText: c.title, labelTextEn: c.title },
    { type: "Text", text: c.title, textEn: c.title, style: "caption", maxLines: 1, textAlign: "center" }
  ]
});
var rail = (r, key, titleProps) => ({
  type: "titleRail",
  key,
  ...titleProps || { title: r.title, titleEn: r.title },
  ...r.ref ? { ref: r.ref } : {},
  items: r.items.map(slim2),
  size: "medium"
});
var barButton = (key, icon, labelKey, onPressed) => ({ type: "IconButton", key, icon, ...twin(labelKey, "labelText"), ...twin(labelKey, "tooltip"), onPressed });
var waitBox = (children, extra) => ({ type: "Column", key: "loadingFocus", autofocus: true, onTap: { event: "tick" }, ...extra, children });
var REFRESH_MS = 30 * 60 * 1e3;
function browseView({ tab, data, loading, failed, refresh = false, device = "phone", caps = [], insets, from = null }) {
  const tv = device === "tv";
  const pc = phoneCaps(caps, insets);
  const fullPhone = !tv && pc.immersive;
  const focusTv = tv && Array.isArray(caps) && caps.includes("focusDetails") && tab !== "live";
  const active = TAB_IDS.includes(tab) ? tab : TAB_IDS[0];
  const back = from && active !== "home" ? { onBack: "toHome" } : {};
  const body = [];
  const chips2 = data && data.langs && data.langs.length > 1 && active !== "live" ? langChips(data.langs, data.lang) : null;
  const hasCats = !!(data && data.cats && data.cats.length > 1 && active !== "live");
  const catSheet = hasCats ? {
    type: "BottomSheet",
    key: "catSheet",
    ...twin("category", "title"),
    children: [{ type: "ListView", key: "catList", items: [{ id: "all", title: null }, ...data.cats.slice(0, 200)].map((c) => {
      const val = c.id === "all" ? "all" : String(c.id);
      const sel = val === (data.catSel || "all");
      return {
        type: "ListTile",
        key: "cat-" + val,
        dense: true,
        ...c.id === "all" ? twin("allCats", "title") : { title: c.title, titleEn: c.title },
        ...sel ? { selected: true, trailing: { type: "Icon", name: "check" } } : {},
        onTap: { ui: [{ close: "catSheet" }], event: "vcat", arg: val }
      };
    }) }]
  } : null;
  const clip = (t) => String(t).length > 22 ? String(t).slice(0, 21) + "\u2026" : String(t);
  const curCat = hasCats && data.catSel ? data.cats.find((c) => String(c.id) === String(data.catSel)) : null;
  const catBtn = hasCats ? {
    type: curCat ? "ElevatedButton" : "TextButton",
    key: "catButton",
    radius: "full",
    icon: "filter_list",
    ...curCat ? { labelText: clip(curCat.title), labelTextEn: clip(curCat.title) } : twin("category", "labelText"),
    onPressed: { ui: [{ open: "catSheet" }] }
  } : null;
  if (catBtn) {
    body.push({
      type: "Row",
      key: "chipsCat",
      gap: 16,
      crossAxisAlignment: "center",
      stackOnNarrow: true,
      ...chips2 ? {} : { mainAxisAlignment: "end" },
      children: [chips2 ? { ...chips2, flex: 1 } : { type: "Spacer" }, catBtn]
    });
  } else if (chips2) body.push(chips2);
  if (catSheet) body.push(catSheet);
  if (data) {
    if (data.slides.length > 0 && !fullPhone) body.push(hero(data.slides));
    for (const r of data.rails) body.push(rail(r, "rail-" + r.id));
    if (data.hasMore && active !== "live") body.push({ type: "ElevatedButton", key: "moreCats", ...twin("more", "labelText"), icon: "expand_more", onPressed: "more" });
    if (active === "live") body.push({ type: "ElevatedButton", key: "seeLive", ...twin("seeLive", "labelText"), icon: "tv", onPressed: { event: "go", arg: "live" } });
    if (data.rails.length === 0) body.push({ type: "Text", ...twin("empty", "text"), color: "muted" });
    if (data.partial) body.push({ type: "MaterialBanner", key: "partialRows", role: "warning", ...twin("partial"), action: { ...twin("retry", "label"), onTap: "retry" } });
  } else if (failed) {
    body.push({ type: "MaterialBanner", key: "loadFailed", role: "error", ...twin("failed"), action: { ...twin("retry", "label"), onTap: "retry" } });
  } else {
    const heroSkeleton = { type: "Skeleton", key: "heroSkeleton", shape: "block", height: { compact: 200, expanded: 320 } };
    body.push(
      tv && active !== "live" ? waitBox([heroSkeleton]) : heroSkeleton,
      railSkeleton(1),
      railSkeleton(2),
      railSkeleton(3)
    );
  }
  let stack = null, top = [];
  if (focusTv && data) {
    const tail = [];
    if (data.hasMore) tail.push({ type: "ElevatedButton", key: "moreCats", ...twin("more", "labelText"), icon: "expand_more", onPressed: "more" });
    if (data.partial) tail.push({ type: "MaterialBanner", key: "partialRows", role: "warning", ...twin("partial"), action: { ...twin("retry", "label"), onTap: "retry" } });
    stack = tvBody({ data, tail });
    if (stack) top = body.filter((n) => n.key === "chipsCat" || n.key === "langChips" || n.key === "catSheet").map((n) => n.key === "catSheet" ? n : { ...n, padding: { x: 48, y: 4 } });
  }
  const timer = loading ? { every: { ms: POLL_MS, event: "tick" } } : refresh ? { every: { ms: REFRESH_MS, event: "hrefresh" } } : {};
  if (fullPhone) {
    const heroNode = data && data.slides.length > 0 ? phoneHero(data.slides, data.rails || [], pc.insets) : null;
    return phoneShell({ active, hero: heroNode, rows: [tabBar(active), ...body], insets: pc.insets, search: "openSearch", root: { ...timer, ...back } });
  }
  return {
    type: "Scaffold",
    ...back,
    appBar: {
      type: "AppBar",
      divider: false,
      mergeWithKinoBar: true,
      dense: true,
      leading: barButton("close", "close", "close", { go: { close: true } }),
      title: tv ? { type: "Row", key: "titleRow", gap: 24, crossAxisAlignment: "center", children: [title(), tabBar(active)] } : title(),
      actions: [
        ...tv ? [barButton("searchButton", "search", "search", "openSearch")] : [],
        barButton("liveButton", "tv", "live", { event: "go", arg: "live" }),
        barButton("serverBtn", "language", "setPick", "openServers"),
        barButton("settings", "settings", "settings", { event: "go", arg: "settings" })
      ]
    },
    ...tv ? {} : { floatingActionButton: { type: "FloatingActionButton", key: "searchFab", icon: "search", ...twin("search", "tooltip"), onPressed: "openSearch" } },
    body: { type: "Column", key: "page", children: [
      ...tv ? [] : [{ type: "Column", key: "tabsRow", padding: { compact: 0, expanded: 24 }, children: [tabBar(active)] }],
      ...stack ? [...top, { type: "Stack", key: "tvBrowse-" + active, flex: 1, children: stack }] : [{ type: "SingleChildScrollView", key: "browse-" + active, flex: 1, children: [{ type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: body }] }]
    ] },
    ...loading ? { every: { ms: POLL_MS, event: "tick" } } : refresh ? { every: { ms: REFRESH_MS, event: "hrefresh" } } : {}
  };
}
var searchForm = (tv, query, key, field, event3, hintKey, goKey) => ({
  type: "Form",
  key,
  onSubmitted: event3,
  gap: 8,
  children: tv ? [{ type: "Row", key: key + "Row", gap: 16, crossAxisAlignment: "center", children: [
    { type: "TextField", key: field, kind: "text", value: query, ...twin(hintKey, "labelText"), maxLength: 100, autofocus: field === "q", onSubmitted: event3, weight: 1 },
    { type: "ElevatedButton", key: goKey, ...twin("search", "labelText"), icon: "search", submit: true }
  ] }] : [
    { type: "TextField", key: field, kind: "text", value: query, ...twin(hintKey, "labelText"), maxLength: 100, autofocus: field === "q", onSubmitted: event3 },
    { type: "ElevatedButton", key: goKey, ...twin("search", "labelText"), icon: "search", submit: true }
  ]
});
var backBar = (tv, extra) => ({
  type: "AppBar",
  mergeWithKinoBar: true,
  dense: true,
  divider: false,
  leading: barButton("back", "arrow_back", "back", "back"),
  ...extra
});
function caminoWaitView({ failed = false, missing = false, device = "phone" } = {}) {
  const body = missing ? [{ type: "Text", key: "noPath", ...twin("noPath", "text"), color: "muted" }] : failed ? [{ type: "MaterialBanner", key: "pathFailed", role: "error", ...twin("failed"), action: { ...twin("retry", "label"), onTap: "tRetryCaminos" } }] : [{ type: "CircularProgressIndicator", key: "pathSpin" }];
  return {
    type: "Scaffold",
    appBar: backBar(device === "tv", {}),
    body: { type: "Column", key: "pathWait", flex: 1, mainAxisAlignment: "center", crossAxisAlignment: "center", gap: 16, padding: { compact: 24, expanded: 48 }, children: body },
    ...failed || missing ? {} : { every: { ms: POLL_MS, event: "tCaminos" } }
  };
}
function searchView({ query, status, items, enriching = false, partial = false, history = [], device = "phone" }) {
  const tv = device === "tv";
  const form = () => searchForm(tv, query, "searchForm", "q", "search", "searchHint", "searchGo");
  const body = tv ? [] : [form()];
  if (status === "fail") {
    body.push({ type: "MaterialBanner", key: "searchFailed", role: "error", ...twin("searchFailed"), action: { ...twin("retry", "label"), onTap: "sretry" } });
  } else if (status === "done" && items) {
    if (items.length === 0) body.push({ type: "Text", ...twin("noResults", "text"), color: "muted" });
    else body.push({ type: "titleGrid", key: "results", columns: { compact: 3, expanded: 6 }, items: items.slice(0, GRID_CAP).map(slim2) });
    if (partial) body.push({ type: "Text", ...twin("searchPartial", "text"), style: "caption", color: "muted" });
  } else if (status !== "idle") {
    body.push(gridSkeleton());
  } else if (history.length > 0) {
    body.push({ type: "Text", ...twin("searchedBefore", "text"), style: "h4" });
    body.push({ type: "titleGrid", key: "history", columns: { compact: 3, expanded: 6 }, items: history.slice(0, GRID_CAP) });
  }
  return {
    type: "Scaffold",
    appBar: backBar(tv, tv ? { title: form() } : twin("searchTitle", "title")),
    body: { type: "SingleChildScrollView", key: "search-page", children: [{ type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: body }] },
    ...status === "loading" ? { every: { ms: 1e3, event: "stick" } } : enriching ? { every: { ms: 1500, event: "senrich" } } : {}
  };
}
function liveView({ cats, cat, items, query = "", searching = false, partial = false, failed = false, device = "phone" }) {
  const tv = device === "tv";
  const form = () => searchForm(tv, query, "liveSearch", "lq", "lsearch", "liveSearchHint", "lsearchGo");
  const body = tv ? [] : [form()];
  if (cats && cats.length > 1 && query === "") {
    body.push({ type: "DropdownButton", key: "lcat", ...twin("liveCategory", "labelText"), value: cat, onChanged: "lcat", options: cats.slice(0, 500).map((c) => ({ value: c.id, label: c.title, labelEn: c.title })) });
  }
  if (failed) body.push({ type: "MaterialBanner", key: "liveFailed", role: "error", ...twin("failed"), action: { ...twin("retry", "label"), onTap: "lretry" } });
  else if (cats && cats.length === 0) body.push({ type: "Text", ...twin("liveEmpty", "text"), color: "muted" });
  else if (items && items.length === 0) body.push({ type: "Text", ...twin("liveEmpty", "text"), color: "muted" });
  else if (items && tv) body.push({ type: "Row", key: "channels", wrap: true, gap: 24, children: items.slice(0, 40).map(roundChannel) });
  else if (items) {
    body.push({ type: "titleGrid", key: "channels", columns: { compact: 3, expanded: 6 }, items: items.slice(0, GRID_CAP) });
    if (items.length >= GRID_CAP) body.push({ type: "Text", ...twin("liveMore", "text", { n: GRID_CAP }), style: "caption", color: "muted" });
    if (partial) body.push({ type: "Text", ...twin("searchPartial", "text"), style: "caption", color: "muted" });
  } else body.push(gridSkeleton());
  return {
    type: "Scaffold",
    appBar: backBar(tv, tv ? { title: form() } : twin("live", "title")),
    body: { type: "SingleChildScrollView", key: "live-" + String(cat).replace(/[^A-Za-z0-9_-]/g, "_"), children: [{ type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: body }] },
    ...!failed && (searching || query === "" && (!cats || !items)) ? { every: { ms: 1e3, event: "ltick" } } : {}
  };
}
function matchView({ match, found: found2, failed = false, device = "phone" }) {
  const tv = device === "tv";
  const form = () => searchForm(tv, "", "liveSearch", "lq", "lsearch", "liveSearchHint", "lsearchGo");
  const heading2 = (key) => ({ type: "Text", ...twin(key, "text"), style: "h4" });
  const channels2 = (key, list5) => list5.map((c, n) => ({
    type: "ListTile",
    key: `${key}-${n}`,
    dense: true,
    title: c.title,
    titleEn: c.title,
    leading: { type: "CircleAvatar", ...c.poster ? { image: c.poster } : {}, text: c.title.slice(0, 2).toUpperCase() },
    onTap: { go: { play: { ref: c.ref, kind: "live", id: c.id, title: c.title } } }
  }));
  const otherWays = { type: "Row", key: "matchElse", wrap: true, gap: 8, children: [
    { type: "ElevatedButton", key: "matchSports", ...twin("seeSports", "labelText"), icon: "sports", onPressed: "lsports" },
    { type: "Button", variant: "secondary", key: "matchServer", ...twin("changeServer", "labelText"), icon: "language", onPressed: "tServers" }
  ] };
  const { exact, maybe, done, partial } = found2 || { exact: [], maybe: [], done: false };
  const body = [
    ...tv ? [] : [form()],
    { type: "Column", key: "matchTitle", gap: 4, children: [
      { type: "Text", text: `${match.home} vs ${match.away}`, textEn: `${match.home} vs ${match.away}`, style: "h3" },
      ...match.league ? [{ type: "Text", text: match.league, textEn: match.league, style: "caption", color: "muted" }] : []
    ] }
  ];
  if (failed) body.push({ type: "MaterialBanner", key: "matchFailed", role: "error", ...twin("failed"), action: { ...twin("retry", "label"), onTap: "lretry" } });
  else if (exact.length) body.push(heading2("matchHere"), ...channels2("match", exact));
  else if (!done) body.push({ type: "CircularProgressIndicator", key: "matchSpin", ...twin("matchLooking", "text") });
  else body.push(heading2("matchNone"), ...partial ? [{ type: "Text", ...twin("searchPartial", "text"), style: "caption", color: "muted" }] : []);
  body.push(otherWays);
  if (maybe.length) body.push(heading2("matchMaybe"), ...channels2("maybe", maybe));
  return {
    type: "Scaffold",
    appBar: backBar(tv, tv ? { title: form() } : twin("live", "title")),
    body: { type: "SingleChildScrollView", key: "live-match", children: [{ type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: body }] },
    ...!failed && !done ? { every: { ms: 1e3, event: "ltick", steady: true } } : {}
    // steady: sin él, Kino espera el doble de lo que tardó la tanda
  };
}
var text = (key, extra = {}, vars) => ({ type: "Text", ...twin(key, "text", vars), ...extra });
var caption = (key, extra = {}, vars) => text(key, { style: "caption", color: "muted", ...extra }, vars);
var section = (key) => text(key, { style: "h4" });
var press = (event3, arg) => ({ event: event3, ...arg !== void 0 ? { arg } : {}, timeoutMs: PRESS_MS });
function settingsView({ srv, busy, pluginVersion, appVersion, device }) {
  const status = !srv ? { badge: "checking", sub: null } : !srv.host ? { badge: "setServerNone", sub: null } : { badge: srv.ok ? "setServerOk" : "setServerDown", sub: srv.total ? twin("setServerPos", "subtitle", { i: srv.index, n: srv.total }) : null };
  const deviceName = device === "tv" ? ["televisor", "TV"] : device === "desktop" ? ["computador", "desktop"] : ["tel\xE9fono", "phone"];
  const rows2 = [
    ["aboutPlugin", [pluginVersion, pluginVersion]],
    ["aboutKino", [appVersion || "?", appVersion || "?"]],
    ["aboutDevice", deviceName]
  ].map(([k, v], n) => ({ type: "TableRow", key: "diag" + n, children: [
    { type: "TableCell", ...twin(k) },
    { type: "TableCell", text: v[0], textEn: v[1] }
  ] }));
  return {
    type: "Scaffold",
    appBar: backBar(device === "tv", { ...twin("setTitle", "title") }),
    body: { type: "SingleChildScrollView", key: "settings-page", children: [{ type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: [
      { type: "Card", key: "connCard", children: [
        section("setConnection"),
        caption("setConnectionHint"),
        {
          type: "ListTile",
          key: "serverRow",
          ...twin("setServer", "title"),
          ...status.sub || {},
          leading: { type: "Icon", name: "language" },
          trailing: { type: "Badge", ...twin(status.badge) }
        },
        { type: "Row", wrap: true, gap: 8, children: [
          { type: "ElevatedButton", key: "switchServer", ...twin("setSwitch", "labelText"), icon: "refresh", ...twin("setSwitchHint", "tooltip"), enabled: !busy, onPressed: press("srv.switch") },
          { type: "Button", variant: "secondary", key: "refreshServers", ...twin("setRefresh", "labelText"), icon: "download", ...twin("setRefreshHint", "tooltip"), enabled: !busy, onPressed: press("srv.refresh") },
          { type: "TextButton", key: "checkServer", ...twin("setCheck", "labelText"), enabled: !busy, onPressed: press("srv.check") }
        ] }
      ] },
      { type: "Card", key: "adultCard", children: [
        section("setAdultTitle"),
        caption("setAdultHint"),
        { type: "settings", key: "adultForm", keys: ["showAdult"], autoSave: true, onSaved: "saved" }
      ] },
      { type: "Card", key: "liveCard", children: [
        section("setLiveTitle"),
        caption("setLiveHint"),
        { type: "settings", key: "liveForm", keys: ["liveFormat"], autoSave: true, onSaved: "saved" }
      ] },
      { type: "Card", key: "homeCard", children: [
        section("setHomeTitle"),
        caption("setHomeHint"),
        { type: "settings", key: "homeForm", keys: ["homeCountry"], autoSave: true, onSaved: "saved" }
      ] },
      { type: "Card", key: "aboutCard", children: [
        section("setAbout"),
        { type: "DataTable", key: "aboutTable", columns: [{ flex: 2 }, { flex: 3 }], wrap: true, zebra: true, children: rows2 }
      ] }
    ] }] },
    ...!srv ? { every: { ms: 1e3, event: "sstatus" } } : {}
  };
}
function verifyingView({ device } = {}) {
  const wait = [{ type: "CircularProgressIndicator", key: "verifySpin" }, { type: "Text", ...twin("verifying", "text"), textAlign: "center", color: "muted" }];
  return {
    type: "Scaffold",
    appBar: {
      type: "AppBar",
      divider: false,
      mergeWithKinoBar: true,
      dense: true,
      leading: barButton("close", "close", "close", { go: { close: true } }),
      title: title()
    },
    body: { type: "Column", key: "verifying", flex: 1, mainAxisAlignment: "center", crossAxisAlignment: "center", gap: 16, padding: { compact: 24, expanded: 48 }, children: device === "tv" ? [waitBox(wait, { crossAxisAlignment: "center", gap: 16, padding: 16 })] : wait },
    every: { ms: POLL_MS, event: "tick" }
  };
}
function firstPickView({ servers }) {
  const appBar = {
    type: "AppBar",
    divider: false,
    mergeWithKinoBar: true,
    dense: true,
    leading: barButton("close", "close", "close", { go: { close: true } }),
    title: title()
  };
  const items = (servers.items || []).slice(0, 60);
  const rows2 = items.map((s, idx) => {
    const hasCountry = s.label !== s.host;
    const ttl = hasCountry ? s.label : s.host;
    const sub = hasCountry ? s.https ? s.host : `${s.host} \xB7 http` : s.https ? "" : "http";
    const leading = s.flag ? { type: "Image", key: "fpflag-" + s.i, url: `https://flagcdn.com/w40/${s.flag}.png`, w: 32, h: 24 } : { type: "Icon", name: "language" };
    return {
      type: "ListTile",
      key: "fprow-" + s.i,
      title: ttl,
      titleEn: ttl,
      selected: idx === 0,
      leading,
      ...sub ? { subtitle: sub, subtitleEn: sub } : {},
      ...idx === 0 ? { trailing: { type: "Icon", name: "check" } } : {},
      onTap: { event: "srv.first", arg: String(s.i) }
    };
  });
  const list5 = items.length ? rows2 : [{ type: "Text", key: "fpEmpty", ...twin("setServerNone", "text"), color: "muted" }];
  return {
    type: "Scaffold",
    appBar,
    body: { type: "Column", key: "fpPage", flex: 1, children: [
      { type: "SingleChildScrollView", key: "fpScroll", flex: 1, children: [{ type: "Column", padding: { compact: 16, expanded: 24 }, gap: 12, children: [
        { type: "Text", ...twin("firstPickTitle", "text"), style: "h4" },
        { type: "Text", ...twin("firstPickHint", "text"), color: "muted" },
        ...list5
      ] }] }
    ] }
  };
}

// src/football.js
var URL_MATCHES = "http://vegetatvoficial.duckdns.org/football_api_proxy.php?mode=matches";
var KEY3 = "football:v1";
var TTL_MS = 10 * 60 * 1e3;
var LIVE2 = /* @__PURE__ */ new Set(["1H", "2H", "HT", "ET", "P", "LIVE", "INPLAY"]);
var DONE = /* @__PURE__ */ new Set(["FT", "AET", "PEN", "CANC", "PST", "ABD"]);
var num2 = (v) => typeof v === "number" ? v : null;
var str = (v) => typeof v === "string" ? v : "";
var team = (t) => ({ name: str(t && t.name), logo: str(t && t.logo) || null });
var isLive = (m) => m.elapsed !== null || LIVE2.has(m.short);
var LEAGUES2 = [
  /champions/,
  /libertadores/,
  /world cup|mundial|eliminator|qualif/,
  /la ?liga\b/,
  /premier/,
  /betplay|primera a\b/,
  /liga mx/,
  /^(?!.*bra[sz]il).*serie a\b/,
  /bundesliga/,
  /ligue 1/,
  /portugal|primeira liga/,
  /bra[sz]il/,
  /argentin|liga profesional/
];
var rank = (m) => {
  const i = LEAGUES2.findIndex((re) => re.test(m.league.toLowerCase()));
  return i < 0 ? LEAGUES2.length : i;
};
async function fetchMatches({ maxAge } = {}) {
  let cached = null;
  try {
    cached = JSON.parse(get(KEY3) || "null");
  } catch (_) {
    cached = null;
  }
  const old = cached && Array.isArray(cached.matches) ? cached.matches : null;
  if (old && Date.now() - cached.at < TTL_MS) return old;
  try {
    const r = await kino.fetch(URL_MATCHES, { timeoutMs: 4e3 });
    const data = r.ok ? r.json() : null;
    if (!data || !Array.isArray(data.response)) throw new Error("no matches in the answer");
    const today2 = (/* @__PURE__ */ new Date()).toDateString();
    const matches = [];
    for (const it of data.response) {
      const f = it && it.fixture || {};
      const t = it && it.teams || {};
      const g = it && it.goals || {};
      const m = {
        id: String(it && it.id || f.id || ""),
        date: str(f.date),
        short: str(f.status && f.status.short),
        elapsed: num2(f.status && f.status.elapsed),
        league: str(it && it.league && it.league.name),
        home: team(t.home),
        away: team(t.away),
        gh: num2(g.home),
        ga: num2(g.away)
      };
      if (!m.id || !m.home.name || !m.away.name || DONE.has(m.short)) continue;
      if (isLive(m) || m.short === "NS" && new Date(m.date).toDateString() === today2) matches.push(m);
    }
    matches.sort((a, b) => isLive(b) - isLive(a) || rank(a) - rank(b) || (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0));
    put(KEY3, JSON.stringify({ at: Date.now(), matches }));
    return matches;
  } catch (e) {
    if (maxAge && !(old && Date.now() - cached.at <= maxAge)) throw e;
    return old || [];
  }
}
var matchRef = (m) => ({ home: m.home.name, away: m.away.name, league: m.league, date: m.date });
var goMatch = (m) => ({ event: "go", arg: "match:" + JSON.stringify(matchRef(m)) });
function clock(m) {
  const d = new Date(m.date);
  if (Number.isNaN(d.getTime())) return null;
  const h = d.getHours(), t = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
  return h < 12 ? [t + " a. m.", t + " AM"] : [t + " p. m.", t + " PM"];
}

// src/torneo.js
var RAW = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-vegetatv/torneo/";
var KEY4 = "torneo:v1";
var keep = (key) => "torneo:v2:" + key;
var HOUR = 36e5;
var STALE_MS = 6 * HOUR;
var url = (path) => `${RAW}${path}?v=${Math.floor(Date.now() / HOUR)}`;
function imgUrl(name) {
  const s = String(name);
  if (s.startsWith("https://")) return s;
  if (s.startsWith("/")) return "https://image.tmdb.org/t/p/w780" + s;
  return RAW + "img/" + s.replace(/^img\//, "");
}
var str2 = (s) => typeof s === "string" && s !== "";
var obj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
var list = (a, ok) => Array.isArray(a) ? a.filter((x) => obj(x) && ok(x)) : [];
var isCard = (c) => str2(c.id) && str2(c.ref) && str2(c.title) && str2(c.poster) && c.poster.startsWith("https://");
var cards = (a) => list(a, isCard);
var idsOf = (a) => Array.isArray(a) ? a.filter((n) => Number.isInteger(n) && n > 0) : [];
var groups = (a, name) => list(a, (g) => (str2(g.id) || Number.isFinite(g.id)) && str2(g[name])).map((g) => ({ ...g, ids: idsOf(g.ids) })).filter((g) => g.ids.length);
var titled = (a) => groups(a, "title").map((g) => ({ ...g, titleEn: str2(g.titleEn) ? g.titleEn : g.title }));
var atMs = (t) => (typeof t.at === "number" ? t.at : Date.parse(t.at)) || 0;
function parseAnime(a) {
  if (!obj(a) || !obj(a.page) || !str2(a.page.es) || !str2(a.page.en)) return null;
  const items = cards(a.items);
  if (items.length < 4) return null;
  const tipos = list(a.tipos, (t) => str2(t.id) && str2(t.title)).map((t) => ({ ...t, items: cards(t.items) })).filter((t) => t.items.length);
  return { page: a.page, items, nuevos: cards(a.nuevos), tipos };
}
function parse(d, key) {
  if (!obj(d) || d.v !== 1 || d.serverKey !== key) return null;
  const p = d.ponte;
  const top10 = cards(d.top10);
  const t = {
    v: 1,
    at: d.at,
    serverKey: key,
    estrenos: cards(d.estrenos),
    duelo: cards(d.duelo),
    cartas: titled(d.cartas),
    estudios: Array.isArray(d.estudios) ? d.estudios.filter(str2) : [],
    peleadores: groups(d.peleadores, "name"),
    sagas: titled(d.sagas),
    ponte: obj(p) && obj(p.estreno) && isCard(p.estreno) && idsOf(p.ids).length ? { ...p, ids: idsOf(p.ids) } : null,
    top10: top10.length === 10 ? top10 : [],
    anime: parseAnime(d.anime),
    caps: cards(d.caps),
    canales: list(d.canales, (c) => str2(c.id) && str2(c.ref) && str2(c.title))
  };
  return t.estrenos.length || t.cartas.length ? t : null;
}
var mem2 = null;
var counts = null;
var routes = /* @__PURE__ */ new Map();
function current() {
  const key = serverKey();
  if (mem2 && mem2.t.serverKey === key) return mem2;
  for (const stored of [keep(key), KEY4]) {
    try {
      const s = JSON.parse(get(stored) || "null");
      const t = s && parse(s.box ? openBox(s.box) : s.t, key);
      if (t) return mem2 = { got: s.got, t };
    } catch (_) {
    }
  }
  return null;
}
function readTorneo() {
  return current()?.t || null;
}
function torneoStale(now = Date.now()) {
  const c = current();
  return !c || !(now - c.got < STALE_MS);
}
function resetTorneo() {
  mem2 = null;
  counts = null;
  routes.clear();
}
async function fetchText(path, timeoutMs) {
  try {
    const r = await kino.fetch(url(path), { headers: { Accept: "application/json" }, ...timeoutMs ? { timeoutMs } : {} });
    return r.ok ? r.text() : null;
  } catch (_) {
    return null;
  }
}
async function refreshHome({ force, timeoutMs }) {
  if (!force && !torneoStale()) return false;
  const key = serverKey();
  if (!key) return false;
  const before = current();
  const box2 = await fetchText(`torneo/${encodeURIComponent(key)}.v2.enc.json`, timeoutMs);
  const t = parse(openBox(box2), key);
  if (!t || serverKey() !== key) return false;
  if (before && atMs(t) < atMs(before.t)) {
    before.got = Date.now();
    return false;
  }
  mem2 = { got: Date.now(), t };
  put(keep(key), JSON.stringify({ got: mem2.got, box: box2 }));
  return !before || JSON.stringify(before.t) !== JSON.stringify(t);
}
async function refreshCounts({ timeoutMs }) {
  if (counts && Date.now() - counts.got < STALE_MS) return false;
  try {
    const d = JSON.parse(await fetchText("servidores.json", timeoutMs));
    if (d.v !== 1 || !obj(d.servers)) return false;
    const changed = !counts || JSON.stringify(counts.servers) !== JSON.stringify(d.servers);
    counts = { got: Date.now(), servers: d.servers };
    return changed;
  } catch (_) {
    return false;
  }
}
async function refreshTorneo(opts = {}) {
  try {
    const [home3, servers] = await Promise.all([refreshHome(opts), refreshCounts(opts)]);
    return home3 || servers;
  } catch (_) {
    return false;
  }
}
function countsOf(key) {
  const c = counts && counts.servers[key];
  if (!obj(c) || ![c.pelis, c.series, c.canales, c.sagas].every(Number.isFinite)) return null;
  return { pelis: c.pelis, series: c.series, canales: c.canales, sagas: c.sagas };
}
async function loadCaminos() {
  try {
    const key = serverKey();
    if (!key) return false;
    if (routes.has(key)) return true;
    const d = openBox(await fetchText(`caminos/${encodeURIComponent(key)}.v2.enc.json`));
    if (!d || d.v !== 1 || d.serverKey !== key || !obj(d.stops)) return false;
    routes.set(key, { stops: d.stops, sagas: titled(d.sagas) });
    return true;
  } catch (_) {
    return false;
  }
}
function stopOf(tmdb, s) {
  if (!Array.isArray(s)) return null;
  const [ref, title2, year, min, path] = s;
  if (!str2(ref) || !str2(title2) || !str2(path) || !path.startsWith("/")) return null;
  const vod = /^vod:(\d+)/.exec(ref);
  return { id: vod ? "vod-" + vod[1] : "m" + tmdb, kind: "movie", tmdb, ref, title: title2, year, min: Number(min) || 0, poster: "https://image.tmdb.org/t/p/w342" + path };
}
function allSagas() {
  const full = routes.get(serverKey())?.sagas;
  return full && full.length ? full : readTorneo()?.sagas || [];
}
function caminoOf(id) {
  const t = readTorneo();
  const stops = t && routes.get(t.serverKey)?.stops;
  if (!stops) return null;
  const same2 = (x) => String(x.id) === String(id);
  const fighter = !t.cartas.some(same2) && t.peleadores.find(same2);
  const g = fighter || [...t.cartas, ...allSagas(), ...t.sagas].find(same2);
  if (!g) return null;
  const src = (name) => str2(name) ? imgUrl(name) : null;
  return {
    id: g.id,
    title: g.title || g.name,
    titleEn: g.titleEn || g.name,
    img: src(fighter ? g.faceG : g.img),
    head: fighter ? null : src(g.head),
    stops: g.ids.map((n) => stopOf(n, stops[n])).filter(Boolean)
  };
}

// src/vistas.js
var KEY5 = "vistas:v1";
var PENDING = "vistas:p";
var MAX = 600;
var DAY2 = 864e5;
function read() {
  try {
    const o = JSON.parse(get(KEY5) || "null");
    return o && typeof o === "object" && !Array.isArray(o) ? o : {};
  } catch (_) {
    return {};
  }
}
var isSeen = (tmdb) => Object.hasOwn(read(), tmdb);
function markSeen(tmdb, stops) {
  const at3 = stops ? stops.findIndex((s) => s.tmdb === tmdb) : -1;
  const before = at3 > 0 ? stops.slice(0, at3).map((s) => String(s.tmdb)) : [];
  const seen = read();
  const day2 = Math.floor(Date.now() / DAY2);
  const fresh = /* @__PURE__ */ new Set([String(tmdb), ...before]);
  for (const k of before) seen[k] = seen[k] || day2;
  seen[tmdb] = day2;
  const extra = Object.keys(seen).length - MAX;
  if (extra > 0) {
    const old = Object.keys(seen).filter((k) => !fresh.has(k)).sort((a, b) => seen[a] - seen[b]);
    for (const k of old.slice(0, extra)) delete seen[k];
  }
  put(KEY5, JSON.stringify(seen));
}
function unmarkFrom(stops, tmdb) {
  const at3 = stops.findIndex((s) => s.tmdb === tmdb);
  if (at3 < 0) return;
  const seen = read();
  for (const s of stops.slice(at3)) delete seen[s.tmdb];
  put(KEY5, JSON.stringify(seen));
}
function progressOf(stops) {
  const all = read();
  const total = stops.length;
  const seen = stops.filter((s) => Object.hasOwn(all, s.tmdb)).length;
  const at3 = stops.findIndex((s) => !Object.hasOwn(all, s.tmdb));
  const left = stops.filter((s) => !Object.hasOwn(all, s.tmdb)).reduce((n, s) => n + (Number(s.min) || 0), 0);
  return { seen, total, now: at3 < 0 ? null : stops[at3], left, done: total > 0 && seen === total };
}
function pending() {
  try {
    const p = JSON.parse(get(PENDING) || "null");
    return p && Date.now() - p.at < DAY2 ? { id: p.id, tmdb: p.tmdb } : null;
  } catch (_) {
    return null;
  }
}
var setPending = (id, tmdb) => {
  put(PENDING, JSON.stringify({ id, tmdb, at: Date.now() }));
};
var clearPending = () => remove(PENDING);

// src/ui/scene.js
var CLEAR = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQMAAAAl21bKAAAAA1BMVEUAAACnej3aAAAAAXRSTlMAQObYZgAAAApJREFUeNpjYAAAAAIAAeUn3vwAAAAASUVORK5CYII=";
var FILL3 = { top: 0, left: 0, right: 0, bottom: 0 };
var pct = (v) => `${Math.min(100, Math.round(v * 1e6) / 1e4)}%`;
var place = (x, y, w, h, W3, H3) => ({ left: pct(x / W3), top: pct(y / H3), width: pct(w / W3), height: pct(h / H3) });
var side = (from, to, size) => size != null || from != null && to != null;
var boxed = (p) => !!p && side(p.left, p.right, p.width) && side(p.top, p.bottom, p.height);
var pic = (url2, aspect, extra) => {
  const node = { type: "Image", url: url2, fit: "cover", alt: "", altEn: "", aspect, ...extra };
  if (!boxed(node.positioned) || node.focusSlot) return node;
  const { aspect: _a, w: _w, ...rest } = node;
  return { ...rest, h: 16 };
};
var txt = (es, en, extra) => ({ type: "Text", text: es, textEn: en, ...extra });
var same = (s, extra) => txt(s, s, extra);
var PHONE = { alignSelf: "center", maxWidth: { medium: 480, expanded: 480 } };
var scene = (key, w, h, children, extra) => ({
  type: "Stack",
  key,
  fill: true,
  ...w === 412 ? PHONE : {},
  ...extra,
  children: [pic(CLEAR, `${w}:${h}`), ...children]
});
var BRANDS = [
  [/espn|sport|deport|dazn/i, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQ77IGAAGwAOXdc4oAAAAAAElFTkSuQmCC"],
  [/caracol/i, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPg9j8EAAGFAR1i8CX4AAAAAElFTkSuQmCC"],
  [/hbo/i, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPQks4GAAEjALGMLyRdAAAAAElFTkSuQmCC"],
  [/cartoon/i, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPYIN4FAALMAVLSfQMPAAAAAElFTkSuQmCC"],
  [/amc/i, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOoElEAAAG6AK9Te5ueAAAAAElFTkSuQmCC"]
];
function channelColor(title2) {
  const known = BRANDS.find(([re]) => re.test(title2));
  const hash = [...String(title2)].reduce((n, c) => n + c.charCodeAt(0), 0);
  return "data:image/png;base64," + (known || BRANDS[hash % BRANDS.length])[1];
}
var press2 = (key, box2, onTap, children, extra) => ({ type: "Stack", key, positioned: box2, onTap, ...extra, children });
var PLACES = { bottomNavigationBar: {
  type: "NavigationBar",
  key: "places",
  hidden: true,
  value: "a",
  items: ["a", "b"].map((key) => ({ key, icon: "home", label: "Vegeta TV" }))
} };
var space = (key, h) => {
  const children = [];
  for (let left = Math.ceil(h / 16) * 16; left > 0; left -= children.at(-1).h) {
    children.push({ type: "Spacer", key: `${key}-${children.length}`, h: [64, 48, 32, 16].find((v) => v <= left) });
  }
  return { type: "Column", key, children };
};
var lighter = (data) => ({ ...data, caps: (data.caps || []).slice(0, 4), sagas: (data.sagas || []).slice(0, 8) });
var NOT_NODES = ["onTap", "onLongPress", "focusData"];
var kids = (n) => Object.entries(n).filter(([k]) => !NOT_NODES.includes(k)).map(([, v]) => v);
var countNodes = (n) => !n || typeof n !== "object" ? 0 : (n.type ? 1 : 0) + kids(n).reduce((a, x) => a + countNodes(x), 0);

// src/ui/torneoArt.js
var ART2 = {
  L_BRAND: { "es": "data:image/png;base64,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", "w": 112, "h": 24 },
  L_PICK: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAApcAAABaBAMAAAAfq2DhAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAESg6Tl5vg5Whq7rO4fH/HQLoJAAACvNJREFUeNrtXE1sW8cR3kdRJPVz4KFpmjoGdDH6gwrQIUbQoASUS42ipUGkFdCkjSCnzSFNQzOte8jBoYKcAqShDbR1ntCEOrQHHgLJQNtbStcIkMCgTcRyGjhRzYuotq5t3ixK1OMr3s/uzuwOmVhaoQ2y38V8T+Rw3+zs7DffLM2YhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFxecHyUaE94KLk36EnvXLnpCO/bcdXFTii671yydiwlexy8biV3eDN9ThhcVQHNacucMm41fXGGOJFriwGI685swtlotfvR/kzw642CucRw2P2rhBMzipObPN5uNXqyB/hhd7w8irLbNhbdygKVQ0Z66xcvxqkTGRP8OLveDht33fv2BwxMYNmkNdc+YFthK96C8wJvJneHHPSPzsRvjpZVPDNW7QJMT+InGGNaMX3ixjIn+GF/cMHuMlU+M1btAoP+9oziwlW5wjMSbyp5fdi3ke4wVT4zVu8CD4uUR/NtXhHAmEwt4KIB7jM6bGa9ygSYxpzvSyGcGRGGNH5yJ8f09xD2PcyEIybdAoJjVn9kRR1N63dRTjJmDcoFHw/eWDuTkRgocFR9ovUIybgHGDRjFPUPLjgiMRuO+VJfeX+u2jrls7Nzuo8P/UMf6FF9za64+hW0decJfcc499gsEj7m/jRPCMW3N/QjH9x93auSlYRR1z3Zr7U4POLBOUvCw4EntQrP6I2I3+Nby4PhX/YSP6xBNxKvswS01UTBLG4xeb4E+YLn71SnT3P3JWuGW/f+mEapCv+Tb7ypXYv1+Mxuffeh5lsX4h+Ua0ITwvsu8b8ae9PxhzZkw1fEjJq5LLyeGHxC7NH+1fxejfq+EUvyne9e8sMSkxT4XyCUkXfyyFq5j5JN6ENGNBMcjXfPs0T0qPCKIXey3OYv0n+B9249j8GuDXH2YNObPJ+RB9TxSbIbFLNsUAWjI7OK+BR7xGTFT0FNk8yB4UXfweeHc3er7XsPcUgxNK4ca+DP88oy+OABdDw4+ge4YK/ZHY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", "en": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAApcAAABaBAMAAAAfq2DhAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAESg6Tl5xg5ahrLvN4fH/mDroegAADLdJREFUeNrtW11oW+cZPvqJZVu60CCwdU1AN90KS0A3ZYVVoFx0CWM2pm2gC0tIe1foYrVdL8Jo5DFyEdbUHhtLlLHZoYPii04K69a72m1p1nZqRCJ3DSVMN5G7Dse6i2Trb+jofO/P973nOI6Vi8nnvUl89J1zvu/9ed7fY1k++eSTTz755JNPPvnkk08++eSTTz755JNPPvnkk08+7S4K17p9ui79ut/5sTwsx510DtSOP4inR5yndwvSrxPOj8vDwsysc6Dmjp4S7VK683clmTF1aUa6a9r5cW5YmDnvHKixo6fs73L6b7J/Peb83Tkp3TXr/JoZFmaWnAOt7ugpExozu1/1r6cUiKSlu5YcTqeHhJehinPclR09ZlpnZveyff2E81dLuinovLudGBJm7qkNxAnMGszcYIi86eXqm8Ni5eBuF3b0mCWDmX0gzDt/1L3evTEszBzvDsIJKIOldGNLRB734vT/I3m7223H5oTqWyKyevftYWGmt7vdNlgQasW3QuQU1eFhIE93e880JjCzF/AEjzqU9Hp3YViY+Yhz2qcHAhamB7qX5GvGr2FIBstoSx4pV3/SZ6CLwYbe8Kxt7D2dW8xdOESTr/uA68APc7nF3M+3UZs5nBNku/fcpdzzXosfOZdbvHhIXLF4wYau4LO5xbOu+3jsXG7xgnS80Au5PvIFDucu5c4m3Ax2pAbMhOhTIfLj15wLay9bVriC9arjauWHeoDQImUUx+2HXnd+6/xNS8AWLCugnpoE8ClYxypEtqecq8Hz9r83EwypyOLHnUd9mWQ3NqxH7R9aaSvwor2TZpoXexx3e8y5/4s441I7HTpv78+ygs5JOu+4GGxAxZYFCIycBCjwGgGBj4DrTSKAZlyK6A8yt/8tEtTejOsVEyWiFoLPO+8x1HEWf6hE/Z84RSpc/DMMTNL0xsaPVbwX+gutRCDW2QlQ4E/w99dxyqX2kYqjJHtKhB16taRfsVCbLERYzEmfbrNwFOtVkI3+xggQ6qTmauvLQyym/ZxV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", "w": 221, "h": 30 },
  L_COLS: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAA3gAAACcBAMAAADffRR0AAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAEig4SFxsgJWgrLrN4fD/uRQJUgAAEaJJREFUeNrtXVtso8UVtmOzjjd5cFXoclmkqBKCXlbKS4t6WSmVWii0kVIg3KSN0lZ9gJaVofCAuksswUuhENOW3UpsFVdFiIdCHMqlSIWY3aXswmYtYm+5Rfgppt1mk0c78eWv/PsS+//POfON11T/unMek+P5Z+acOfc54/MZMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAED/68wYzmh4IFZDeQsT87LYzDr2qRVD8zqog3Lk/PyGKRdm5TxwKxCbtpZy4ZYDgi45VPKA9MKE8RL9sue+697+tS6LVqq66eeu6mn8inugfUNE8SL9Qfprn/dsa7Kq6O9k09RD6xwr+XNeZ33obuTsMSs6tuRrkbb6RqpMuaBRU5Z3pzXecLVaYuG8r29kU+ViAdWOUOs74In3cBBi4d/RHohn0peWOe8e3VbFzrtLkpbEvyzF/Kp6E0H5oL30S/NibTrxo11y6e8Nx2YC91Hv2xDpl037rVbPmU9GmDJ9DftunGv05700UO9WZx3IJRT0c5KaA8azPVgkN7Dzp4szjsQTCtp14Ub61Effbi/fHT/vJp21QntYQd7MUjvYdzy5ry6hH1q2lkV/RjZUC8G+Z/46J6YV3cwCNCumxjEHm8GMmb7KcAysIgQb7MXPvqmF9a7aHlzXr3SAVZPYhCmCOKz91lzEPG6cK/nTBHEZw37IdpZ7/XCR/dCsUE/FUHs2MCIp18nQMQQvVBs0E9FEODB66JOgJBPXig26KMiCPTgVaf7JcDSR0UQ4+DB66JOwKNFEP0DA2mQeOVeyCdPFEH0D1wB0q6bOoFxbxZB9A/MosTrwo3d780iiL6BizZQ4q32gjHyZsd7CF9FaUfUCVz84KlPmmXVhylLZBGM0lz16JJdn109d/InqgkH7/p786Mrr90fOU80yRi4/S+n1+1Jr6+89lOdX15/5LS9mo/v4zGW7KGrK6+KFtz3Hm3ssLW+8s6h76gDWGARROBXDg987RHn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", "en": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAA3gAAACcBAMAAADffRR0AAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAESg5S15vg5ahrLrN4fH/uVRrTwAAEqhJREFUeNrtXV9sW9UZv3acOP8eMqltqFakaBJ/pK1S9sDYOiIZaQymkSgMslbTiIJEpf3pWrONB9YipxPjgRaSSRM8wBbvYYwHIGFUlEljMYXRorax0pgNlQ6/NGGCNH6L3fjanux7nfje+/07N6ldq+d7jJ3rc8/3ne/P7/udcwxDixYtWrRo0aJFixYtWrRo0aJFixYtWrRo0aJFixYtWrRo0aJFixYtWrRo0aJFixYtWrRouVHlUMktWeuDUMbzyWQDx5n0jKaUu+GVN+GZk0Xrg7B3tqKNG2ZL2juc1RteeV6LXrA+6PR8UIw0bpitXj9QSt3ougMsOmF90u35oNDXuHECfqA036RzHvjui+dWKsZYXDn3yg+21KLtyDbg+SDfwBfuBJQ305Squ/cd95o42b91Fj1mfTJ6XSUI3YDyxptw0f0IiN2l4gc9W2TRBTuyxTyfLDXwrQeAVx5uOt3dBuTMFTEf2xqLLthWMH1dJQheP1Aq9DeZ6oJPlnDxs/jwyJbEMpmGSAyw1ibTXWuyRMm/t8Ki7cgW8jrneH0Du8Mrev1Aaa25dHdTmtRdtbzenEXbka0t08gaPXQ4XU2cUIAl21S625mhdVctr1UEjWztDUwQ7jtfkzhhfsCPqV7HuvMTlNDI1tWoBGH78bQjccL8gB9TbRzGkOZ05yMo4ZFtd0MShMC+ORASaN8aU22UhJKs7nwEpTb0IUMNSBC2v5RBIIEu4G0nm0Z3gSledz6CEh7ZYvVOEII/ncND2u7SddXjUJSHed35CUp4ZJuqb4Jw62sZKqQNla6rHsdmV0hpS6pWPLIl65sgMJAAUKM3sseh5lJmJcq7qv7gIewhQKvoWoL4HCQABI18syy8uyS689NZRiMb0Cq6liA+Bwk0MQmiNS1Sng/g2GvRl+3CBG0V1SksOLKvZiZBHBTpzk9n2WvRF6wP8FbRNREGEmhiEkRbRqY89aCERza8VXRN5GY6+2piEoRw4fkISnhkqzMJYpDOvpqXBCFdeEX1oIRHtoP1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", "w": 296, "h": 52 },
  L_KEEP: { "es": "data:image/png;base64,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", "en": "data:image/png;base64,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", "w": 172, "h": 30 },
  L_DUEL: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAzwAAABmBAMAAAD8JYnRAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAEC09TV5vg5ehrbvN4fH/kR7rNwAADo5JREFUeNrtXU1sXFcVfh7/jB17MUj9Tyx5QwOqRwobKkEtuSuqthMFCUTU0pHLqgiamLTdQJLnVA0L1DAJErAJTZBaKqQKpxTBCiZpm7QJTZ5iNy0NUWYTG6T8zK5je34emt93zrnnnBnHc58d+s4u8cyde++55+/7zn3PcSKJJJJIIokkkkgiiSSSSCKJJJJIIokkkjtTXL8u70ZbsQGlL1fXTmUq2osNKMMN41mOtiLybZGsTmKRb9vIMhT5to0s6ci3bWDp8Qzf1swVfN+fDjn++X7x/3GTv/XWhXx1cbf+eTCxum/GTd+WbO1VZTKk+c+2frJgYW+uVvfm5tlvr1Nw35sPzrtf/uuqFJQyfdv2YKxESEvwWj+50GXn8KNcsDUfJNZBO4+DCdSk9Owqpp8187bwPU1vsIT5rg78Fbw3/w1dPz37fEPKU2vxbc6x1kBLIS2iPzD/k90c98d0Zz4JWzuvmdpZTQkzweRtgadZDGkV8WDux7s47Ii5NUfC1c4vGe345c4j+qyp0FjgED4OaRmb7OSKE+bWFEN1b09y2vFLHX9/IG/6NluepqNj3tVcMc3szeEQtRPPs+pZ6XiAcca3WfI0naSPvl8es1JN+RYTd9m1zbLaWcUUGllAZYd9T6PJLju5Irc9XdW/Lpt57XReO/Qzvg16mh0hLSRjJ1f0uM2ZDs14soJ6Oq4dtnB4G/A020JaSbCQz7s4al+O25xT6208nUd0l7OSXbeRYqwR9rCTKw6wkflaWOo5Jqnn+CqP15LgaVZCWkhfsI8Xuzjs4BoDc9dqua661+x6rqSbueIwuzlhISFpSTtri+g9OVvwpChDdgL36HqqJ+ZJ6llb7ggC6lz4VWk3c8XUeqpnUPRta4voA37ooEHSTq642/f9G7951IntzIWvnpSong67BmJ7r/p+5fKkrPbVAyA9O8/fqhrBOcpp9DxWJ8UqN86+mJDddMlxel+tTuvKHjrbnR9VR/ZvnvtB59VUaY+ZYlsJqGkjeuKSuHpKnC8/9/fGBFycfQEYrZX2f6Mx5fL0BMJSQUCdktLfAj31jSMBqCdMfT2FSpDLz0rgy4rzdHOqZ/BRAkny9R28YilvlP1XgjnLVlB4l0bPfpTU/6X5uXv+UcvsCTnMpEYBmFrChU5SBL49qh4wqTmDegLUV++fdMYDzPZQ8KH3gg/ci+Ns+SecYimaG/tbgkvi5m2o5xiNnsMCi9Gzr7pVhBw2YbRvgm/n0RplKnuW+G9gTtVhKblxqTUlo0AjuHQw2wpUQstI7qP1ZXnaVKyaoW+yHFA9Gj1hWv0++ujzJwxy2EiNBKi7oFLZLnFlYDNKCcd5huqguYfPt8kte3N8DG0iCPGcSNu0PYZGbujP2IU9SgZkQCmmMYOymSDKldC6BcZGuPhXpKFnwXHuk1JYpnwussCskYHW1xXjJvsuWwSIGXrKbvNRf54gLfDEvd22DCcR1HlEwVJlKjtFRnFhjsdpfJqARILi4zr6waaopTGCqp1UeaNjdnHEOE0MwX8wtQJtJCQRtNeTsdReGZ4cxWsEFl0eaxF7UBalzV+UAgMDLvfzru8EVwRIaC5Qo5W8eoiSOSNqIj9KjJxE0HEFS1Wo7GF8NtGRYd1l7YinlKiCaQ0eXH5GoRzpMcwItd8uy3zCCF1aSv1BauQ4goo8UXWNCjw5iA02CacwJHqnbFvGQyywCyJp01jYKAkpApp73201Md0W7NFYmquiiLuxkZMIOqRhqQqVHcc26cJ/uuyAcwLpclyYLdMzsUULTOQYAjQXsjp93qoRlbWCBlkVACVGTiLoLg1LVeDJgJap/gmEnmUpN/5cQPWnhdkyCd4xjXPcjXNBAc2F9djbVtRDjQXtTVvKBkfQWE7DUhUqG3wRe8F5ySBX2F4zqvisoh4p6a47edKjMEAyh7o8ZCR8NkGDKZJoL6pV0jUzgg6pWKpGZXtwmCQcNLDu6y84dx0CQ4CD9cF3HKd353mqePm4FBXfVutKID0Kg1zxiTK/9+zA0x4BwgZ9jZQB5PCcY0TQCV8LxRqVPQtX78LysfWX5QRs8CpvA99pVJnOPV5Jmq2pHlec7JLZozDMZQD77RuPARoMs2bMVEknzEQOevMzYw/ncCKrUdku8JExSKoGTr8eVcYDL5Y1EdbYbzsk5Vdal8Nq338l8VgOOU7ao8ChuQ/41iOPytMeVqukGYdGUBjFL+F+n7k2VHYaaD0OZzBEAuFgSz1gPL/8Sruazi/tie2HBgLzviN4skXzGKZNx4wQobDaDGCpMK1WSVMOjaBx0iqP16hS2SmQNiGGM0nQ+kA9OKW78axe0xW3ofhegF5imcTconkMXdMxj7MQeHhtIBw7T40cRdAtBFvBa4xrXnMUqMeFTtAl39nUmhyN+8wFtSSOGL3Qfmn1DYyxiIqAKYe9AokaMv4clnbA5nCXRdKYssERNE0UgE1tSEPeg7M8B8Y8JafG5UmjkbY42Wa2yH5dGuw9qB56DM0rkLBT8z/21OERq3XV5glC2eAISok9vMYRicrG+eI8QhDE1Bhlbs2wMKnPFoF+Hs37POi/VCqb1oslex3JwYkq0EKbUw+hbJDDArlQiTm8Sc0sg4GuTcCYMJCX61wzM15KdDrbw2DDl2iFsaRT2ZR2qczYM55BiiVlVOfmKdGlj2Lr+PCmtVvZwXcXMvCgDimgGYOOv63OFoJ+QO8LlH8rdEBlD0qMsq1E7RRVDwPBUsoGRdA4xb7x4VVvZQdOrIDwnRGlzmUsq6jOFtbQRvWN9dWWyk6GcmkR0GeHDRTRNFrKISKHZTRFeB1S2eizRRQTRBxigb2ihk+Uxnga1TfSV9uOCuALbD6S5hnjdzMaqDOoUdkj5I9kjfqt7FleA2kNtmTM56Q2W1hDJ+kpHIaD9Lelsl27NE9d7jdvjWZEBuPxHTqVTQtavMZe/aaNy1M3rnrR6En9epjMeC5Bs5ymvNcMBi5YNDdL8T4bbSA5kwV2+SY3p/d35W06lZ0mPibeKZXtsGZSSxxd9aKRebl/QSPeYQ1tVN+IAtzUjsoOilh7N5V6MgyPlWZ7JmM/y1cPDqVsUHRxyYo3dUpl87RzQeXT6tPtOaTdgCIuCdXQhno8+GEKGoR/MYn4hpYjw8H48kvbWg3WKwaVjaNLhqx4pFMq22FvzJzS1NMCnL6vqIcS77CGTpPpxNFWpHAJPZhnqWy7gvo5f8/AiObJJDXrZhQLMmTF+PBuUbE8k5mufyrT9tTiJukFhXhHNbRLoksKjZFGpdRATuXALLk2CGctJ5h0x/TrWZTv3JtDDiuDOy37PIHKZtUzyDVrgDGNCBw/0FzH01IfFXFJm+Dk0/g7MAqfRCGv/MejeV9Bc2OW1PMI17SsUfDz6Do/mfY0Uk/5BWcraWLZjY7rgwrPB3Mwl01TnK85zkjlZSZuXVSIdxRQgHoqbyQe9sSlEJmhNGzRftYWtPxLT1RonCpPa5TKdEhl+5WPcitKLzEMUKCwCuqLrRfmaonwZ5OORvBS4h1dNpKvmFXtVF5KfRYD1ok42POEIFctl1UvncprumbUnQWFVIfODFQjlXMvjTnOXd87mqudlJri/v3z6tWw1/isQ2U8R8XJLmoJYwOHHMR9I90XVHEf6KjxdVpRT0nTa+3wZuX6hDPaBSFjaLlHV9k9nnhHNbTYfV1TZUZbJ56WnSefpQTXJgefqv/ytEap7eqKs3J1z6E6x9Vmjmn+oUM4EKiMp9glolfDK0Zr7UUraRvY6JWE1Plm+K+sFl22qPE0q7RCmz61yTXxd/irTVueBJRKxHsPqqGli1l1QDCtrRMf7hNWah6wExTT2yzb9TEtugyp8TSrtEKbO1JQI2F5TOhfP86PSNvB5xX/NUOsg9X/bg3W74JMKM5TeOrEstZSPqel5LXDm1FaoU1U55R6VooCjYr5XcJ4kqcqJGUvLYa8llPOaMR8F0TlRMdFu05q0cWZldSToN3xTGU6yv+dPStLQvW8KESzAkMvCDT5ETNxYpxyVqWU187C5TSMj7+lo/qvGUe5TVM0/AVz92GYicDSoML1BEK9EMZTpheYdkIpyB4meLWdx6XHGTcCEZa84L/EgDql9cwuGahNqQ2qM8/yudAfc3XLJ0KTS324JLFNzv5a7YQptSrty9kFDYbVTl3+MbwnHPkCT8PEXSUZQl5qWT0xODQ9ZA54kc3iST8TpbK3U9vdL7k2iqlcp9+0DRpM6Og+85Dzhv9CKPdlauLIZX+aw8lHSgMNcGKB8c99XILG9Bkc0Il3l9quaZfvsIjkp/dTW7ENGuxi1fMc+MQT1D4aACR40MOZuGHiwOo+TXg4nsLd+Fjr1aGYAn1ZQOV1x3G+St1sQB0KVPasYbv9HrtE/KPl10FBtxgOaJBhYk/sEDLU6iN0gpm/0TzPrUf3l18G/qj1zRY7dhqE1yYC0NpR9n0dnlwVPQEsq/Jh3YfF9iIFfTYpp4IV0odbCAh6MMKHZISnrlY7699EYOKckWVaAQ1AYtJs09rqUUO9+2jzQVzwQVq196JUrvxayFi2ns/7/q1z7AttYq9WxxP+qErsp7WXCFVunoMvEfr60Qu1J33duvLm7aa3dx+92hhBvj71QLtIYK+xuuqJD445d//wQojvNbgD5EugQSmv1QPW1WPZUO9MSZfPHXzUcXq/+4urekYTonqOR2rRSa+wniOeVZqTIpHwqdDeLLC+v34HiKewCetku6G912DjCw9ehXX7WniQWaQWDsII9ie0F8CMKERtJAK4++76no5CpJamcI0iKyG+G262HVH/xRbGu1TCzGvHBUInEik2vxNqauL5+s2yL7aYtNalcCcwLrUPR8IR3adDnoB5sex0pBUJVSn/KvzKC0+htCdSSnB2UVVa/mBsHeYQAxf/yn9IREoB6mm8Msb3b904++J6zeLBt2pvxLl59oVIIxtI/geasYwt5rXGDAAAAABJRU5ErkJggg==", "en": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAzwAAABmBAMAAAD8JYnRAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAECg8TV5vg5ehrbvN4fH/yCtc3wAAELxJREFUeNrtXV9sW2cVv46d2E78YCS6rayRKqRpQ+skPzGQZsmTeOChmToGaIPVCo9MIvXYE9DNQWy8sOJMgj0AUzoh4GVTXAGP4KSDrmxqrSaBTV01vyTZOrXzW5zG177oOrbvOec759ybOF1cuOeptX3v/e73O985v/Pn+2JZoYQSSiihhBJKKKGEEkoooYQSSiihhBJKKKGEEkoooYQSSiih7IfEnb60T4TT8ZnLpD794x48rYxym2L/Z807eDImvLctDMeIprzpP8p8nfIGbGu3Wej/rHEHw/OQp6u5gW/2+R9f+tS907UX6TcJovIlPMOexWpPn9LVPuvBc0sbS7X/s/U7GJ7HdF3djdx/2Zu5Gyd0eCoYHm9J2OlS/99b3FPyTqBlEa31f7ZyB8OzbyY6+poDpfWsBs9IDbuPPJjySv/fm/qAnTVlOKP1/s8W72B45nVdDSx31xwsrZwCT6yO4fFGsTzi3WhV9ynOcjCCd3YY5jny1MW9XFbVdTXw2qHoOM5HAjxpOHk75AxcPRvz1P6KPmCnrAxofKgoT+zl+p4YStRHV4MKsCXeTLPwdLxNEsMTB2vOR+1jNf4BMsHbB8ozoDz8Nz9TfLtNdNxEB6kLgcebvGn3v0eAA0zqaj8G9GB67/T8M7Rqz9T8TfHtNtHjDDwwqoxjeLIYghlAglN6VJpwgi2LmeGISqMv14OY4tttolMMPM6SCE8eP7UClnBWTwqAMFpdFqV9ojwDSiKYKZbkyD4lsLIcPBsiPEU0aOBPCgA520cP1GVR2R/Ks49JmenBMiiZQYaR5+BpivB4kzcHiYK7IDzktvUBq8tiZJ8oz/4lZVp7YSingiWwdhHdOmzKEsMDCEkZLb0t31yZ51PUZeFHzw8gKZPew+UlXVcDy4KjcwMMzziOXYow/1INlBT4rCjPASdlKvuU161y8AC2geEBFmrRsiJVYOqAH1oeYDzJIYlKB0vKABM9UF43VtsVPPMIHi+UaZ+AcU15gAGlhqRmV+V40l6i0oHyumN1H3i8B9kYzBXIbuyBmajJJAejPIOGPYMxlLizP0kDd1JbF79pWV9+MwA8wPK48ExBA4uYaOSZD93ixB/8p6FbaLr5znOUSdpubPihW4T6oXz9oV9cdgfYvvGnjJKaqTtO+ypZjF9/o/PgD57bZVLmvpd3nnjtj2b0dpd7z/a1n0EfPdfPQnzHrdvceHaX9P5Cl5mcZKkBggcGSWuQnizBUnYr90BP964fZVyctyxGToOPb3wPu+Rt67u9Z18QRn/X38GYL6RNy9TKWHdd5iolD3ir4/2jASx+b5Jhaaz9V+JwzvS++eQRU9Pv7g3qzwl0WxpglWDRctIbNLBzgOojeEpgwOvQ/xVQIHbcyH6jF+5HAndjXtL+PS5ln/G+eotF52k8hdfThmVqZcBv7Ax/ZTPja/HbO6Fp5DT++D3IuWMsy+olsO7x/PRPEHY0wEJh+fFpzhvaaRYeVHzYgOnqDAzE2nB4r5uJ114kcLjOuLwqe5sWQxMiz9PLP04bY0a/6XuRk+Q6OaGDFnzkl/Tz94CZrrBevBs1xcHUtRF2JMCSw/IqF0pBeBI4rZ1CvQMldnTdtoIUkxC/h9PRKM8kOf980vzVW3IWHmrdg/SLc2JCBy34581bele+wD9zJ2qK8vGLm3wkAZYYloOZ2eTheQhPch5NXkWYkwLJ6PQiAcbAt3Js+Yms597a4143J2bhgR8YNZ5sY/czySvZg9y4eld+QXjkTtT0Axk7EmDFpaLlGMvVITxF/Nx5eKMRQe2d80bqaEXSNltWfCNGHanKiywl3WRZevI5KT0IYh8+RDyvDacXNcUV7EiAlZTik3sZMgjXlI0R2PK+cR1nTFD7HVOGBr8oadu2ovhLQTLtXWXOOtpcJUQTbOYzoUadVIyXdUx65KolG37XStEAK0XpiJllgvE6gAfrQDOOLI+o9tuG4rngRyo8kkek26z5tkh4ipV3NEtT9ClAcrO5yJlEsKwjkmnv6GJcwY4GWFnflhyUZAXw4KlrHkELRFR71/3FjRdKcj9d5+wKn1k8pilrUbpJU8yTLPH5TID6lGYwRQA6ed0Z6csrZgpYqJpB/Fd5ePBb2zNohKK9d5VgwogE2Blc4ewKn5dfcBSiKH3ZeeOs41OAZNxoexqmfxm9Ederq4sxyS27PptWvYWq2UnBDYMQDw/QriIfJtp7125k6XLiVXhRttIkrR/X1qpV1eBZ8EXfZI+tDL/ce/cUseu8vWiw3YmjKWC+anZY8pOAAJAH15GRzGsDLNKJPiY5jkoweGRlmNa01RZzwLD9Ic5dl9esg2zb3Hi2qA2WpoDZDnMUNp0L4oPpzBU1eCrUP88LhkCk5wSeBU0hx+rKTTxVtl9MR09z3GCcMZny+nAzZSJv6+R1axqyxNfwHebQeTXTu4RnQ52w9glyj01Jv9s5mZ5jeEbFn7nmPOEoDqyvRnYOvXhBa17aUNaHqxBF7YlJDTvqa9hM+WElw1H1hWdR/Vk7R95tlein/WrOuu/7lzsGJu4EogaQalx/PPo8HgwiIh/8rg4XrrcKzuHi7KxmOVeQ/3j/0dgZxM3g0mq9GHmqjogDpHzXc4cq+J2Ir4kzwScKeW+ldwtPgUQ2rV+nn6bZxFGUSppisr7315pY0+znRl4Qunum8FqP4CIuyMm0f4o8c8MzfN1sTH9cAJ7PMaXsGTxBkOeW0WJ+BQf464jtbKeR6W2YvobbVPeImTrfBTwdrwqrEQVEZWzLTCWVOG2IXcTNcBnLGhPinhJZ61kEzxTOl4OhrXnrtkEag2b1UnZFjnzLUKluEV1cRu50znD+MeJrJo1KBPYE/7B2C88WCWqX8AQ2qbudNUfM2JWOmkT5jgpw/Q7jmkDwkB4zNFlZ4njHWHiMUjaYop3k7CSE5yE5SC3D/3QuxYCMEV/DdJhPKaaNgafC5KOMRUmtA0olgTFhHgKUsmW+Cpe8bVDwF0m9ES3BsuzEC2opO04D2BS86Qy5DdLFCZKqx4AkiKKaG0Ch52HKXhSeVpFLc9Fd2RXyOiiVlHTYRWF2lwkV/yTNfuPVQ3rMUI/KQiB4jGa7FE3/pOAv5omjTUHWnSUVggS6N1Vrs8N8XGZtHDyNPJdNJD3FRs0P0fuUVNMAs7cl8RjUX96dvQn4AXj2Gu2WFuMqnBM19hdkaZo/BT+oEpVHulgkbh0DQn2N2WEOpvs/AfoUzz/GFRKJvY9RtUf0fkos4xCXLGzDMK6fhJMVq2NPAIv5YsCEu7aMZrsZ+gEcAjDBDdNEL4hey70V8TVMKdsDzM6o7ajd0WS5VDKx94Z1QPS+KCTNDZfM8BiMdfd6hBetN8JifkKLEJVmuxL12BCvMVr2gCY6UiOhG7Yzp/xK2QD7Vyx/eOx0lkvFVzFchtpX+UjAFltkJB6DeYdN62ftnFFvhJM14WiZboah2HQSmpTatzIJWo6FJhpM+KZlOv+SXyk7LrEoHp4NmvMoELVf46wDpmAVIZNG3CbHYwjWTYpX6yh2zIREpoKVk2hWH9icLcPkQMzLhomO0zoNBoT4GrOUPc6WeUR4lsgrGkmBZc464GVRlao4/jyGvP4W02NE641wssRM97q6vyBakz9AmM8RXVyFE75sbi8b8S1lpyQWxcLTniYG4pbFLUpqHRICtSKnt8j0fJP3UA0apjSM2An5M7EYixrVIzQaBg9Yp++7btA6pIsTJDeJAYn5lrKnJBbFwtOk+fZ1MynAWAe0LMCENdUtf0JLngFPEhkQLXbKq2ldpol3hYcnBdcEJZJIF2kQgZ0/bZX32QDqC886zdeXLW5R0prfpFBfgHz2CY2eX+Fnb4uGBota7HRWhgfllsYobKM0TVGEV+YJPEgXaVSK7UwSPykqmv2A2+fOEni6JpIsygit+aFlEeVSbiNnVjR6XuZTLjZNexT02CkvLFuRoRg5nVtEQdoncHqU6mKWcFzs/CdQsmhkQeIqQXZJdl1CHPNsjoka1uGUVD7stZ9/pcakY8YNHkONW0c7jqPsudI4dsKLgdT9vBOUbY2S3QEnpTr3Bm6Fb2UgPA3cpu2OHdKsf/2mJnIVV476w7ONl34fZOJrDOuAl0UVFeMetQ65xThnzkjHCC15CN5vRE/j7LnSOAYnC+15+KK4x781bUWe/AtMNnzyOHoi4iJO+1fWw1WEHeSK/0wfeg2XskUm2eMqp3gNFeBZpZXkFctifA3Nw5JlURGSkjGZnud4YsW8lNo4lkKFut4uoTc3RHgc51PHuSI3l7gWS6SDri5m1VJ21vHhKiXHh7mVqAdF/QCzlmX51/zIsij5F73LGo+paIVbtXEMss6rL+UsK/rt39aMiI8Gr2VZIXCzDRPsZtXyvPztHH1V4aSbEo1BoW3pajX1NfQgTbIs8kLRNelDz+UmW1ChVhvHhF6GKzo8Sh2iqXVgurqY0rBT4ClQQ9Hy9z1btImyyefK6EGaY3hZHBFe1I+eqyeZ9JYuPS4FLWyh76iswtOelqt4K1r/squL8pfrGrJtQ++b/sxthZYYNgwmOsed2UB2bceFmrgfPWfqPabKzagkcl7qhVK2X2H+Zdg2pb2orH25wm70wmsF6P2W/6kuNPvc6xynvoZEhnR7K7sZZtOfnvu18HZyuuS4FLKws+Iky5sXbbl1bktvBZzVWlYXLaUlr2mMpOELTxfSisEmqK+hB2nS7a1cy/6qPz3vUzehPeUck84kC5tFlgZBpGi3LW8um9N7Vqc1HnNW66fcMvR+zReeBmXRPXdFfI3R6ELPD0ryyiTT87OWz/a1/uKh6Uy5R8UR81sE/oa4B6TbOCMxa735vKD1QW0a2yiXfeE5b1l8ml/OQl7hzw+aZ5UpQEte17qxSvc6ZxFpwfVegeIqx3Sti1ZoVtrJDXQxqXY3SOCtGnpY9oWnQD9Z5c8HMnJlRtPlYTYqlek5bSDitkF/xKYzacE1suBXizM89opE5v/N7I0yHIi063SHVyb1qHTGL2kAwOjtji4aNof4GiNXZp4f9AKjTAo9p00QzE7CbvbOt3EsUfepxRlTuigsWK8n8JjmQB7RuhuQttg1CoZv0gCAsUG3M/SU2m/7KnN+kHFIQytj+JqiUvwwNrHbuaAF1+N6Lc7sgp/jZxkcJoIm+eMKnjCEdbNIKpHgpZtfq9GZ9U0agElaolGhbTKdJWJQclI3ITnixH5Wo+fMn8Qgk/xJb64oiWQKruSsF+eC2WMxUjFpN7kMHcUz5ing9XSFwA7O17BzRWpR+y/ydjpu6GPVL2nggdGPDqboE+JiB4ctn3AIz6dpv32U8eJVlfM/AHNL3tFXhESyBVd4qXP1cfZEqv7Dd05icuWr4DKb/KmW/p86eDvtedqeLn6p7kGaN4hy5xSlmxdR/rphBUwa3EaJuceBOe2b7760l9M6rciT5KyxXVz61KX6zqN/Lp0zNnLaHdyn6N79y5gnds69bn/An202+ob75TWfcY7uz3mSoeyfRNLmAhyeP5j1fy8T7XdffcKyIt/60SWSeQ9lCGQyQFNkKAcmU0EKHKEclJxSqgmhHLiwhd+NcF6GRCoByk+hHJSwdaRw8QyLcKegtMK/WD0swhVv3wqnZViEKfe8F87K0EhKKSKFcuBiNA5dD0OeIRJ6RsSFcO0Mk+Cek6shZxsuefiND7vr5uY7L4V27X9G/gsAdr/z+brk8AAAAABJRU5ErkJggg==", "w": 276, "h": 34 },
  L_FIGHT: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAxsAAABsBAMAAADwP7IeAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAES0+TWBxgIudr7vN4fH/5sb73AAAD4tJREFUeNrtXU1sXFcVfjO2Z2yPF4NoUEtsaTYQRdSS2YUmltwNUmhsuVKRoLSWqcSCVk1SsUOgcZWygFayKRSJ0ualQkUgNbJBKoUFGidVaJw2HsWelIRWmY1tlCi2d/HfzBv03ozn3XPu/c6bJm9GcvLOKpmfN+eev3vOd869tqyIIooooogiiiiiiCKKKKKIIooooogiiiiiiCKKKKKIIooooogiiiiivUQ9lTqVImm0nHJ16W94/+/31bG9V9eU8tdwsqnCCp3ixfovLHkvjPlL2dyr6vBNyhlqqrDukvIVM81Y7ev1/1zxPpr1313eq+oYqS+hnA7zuYqwFu7hMW1FoI4pK6nqxiXbf2Fxr6rDN6mdUJ+rCevuqGMdqGPc6lJ1wxxpdq+qwzeprVCfqwnr7qgTaKM8pCRSzjgLj/f0kyY6eqlF6vBNaqVZWed4OFolVFJ3vfIQd6RQs5K2V4sh22ojO24h1AcPMmHdu1YJbauJVImHR2c0vIV8/az7xDutUYdiUuHG27FwSrJBoI5Nddfb5o5UzoS0itj355thq43suGdCffBkOCXZGFDHsrrrbTapKI+9tk5T6aaTYlIToT54OpySbBKoY1Hd9Za5I22FbqszrVFHT1PirWXF8uGUZNNAHbNWe5FVGYojbYRuq1OtUcewH28HQq0Ci+GUZHlYBSb4rhd+Uc5T6ebT8SaBoIlwSrJ2VJSf1E1XKcoXwllEfzjZ4f1TBSZAUe6MNg/7DD07/ALULNw1JGGhKrCcsfqatOsZAaQWAfaxYpNA0P5whJXCRflw+FUGDh0tAuyV2LzQJD+/J2H14eh9ovmRJN9qwD7RLBA0G46whjH839CuF/+pW1Wvvgt6B4feu+H67+enzFhVKNlh7Gn3N27/RmPtx5fXKpXK2tyTwTsu5jP+2o1KxfmvOdOIPT+/Xqmszg2YhdX+K48DZ/UiTlTiz88r29gJDP/7u94dnoLVP3tw99Wbad9A6njHw7713xoQwrhfCvaxXh3aefP+Vzp2/32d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", "en": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAxsAAABsBAMAAADwP7IeAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMADyc4SFxseYebrbrM4fH/k7hnWQAADzdJREFUeNrtXUtsW8cVfdTHFCUuuLCRurYB7QqjEaCuYqARoC68SGwCCpBF06SEkmVSG0SRbpqP1CZeFakYtEYQxAmVtglQoCkVoEARIC4VN21htzZhSVk4NsyV7Li2xaU+/LyCoqg39ztDVRJp+d2l3nvDO3Pv3N+5M/K8kEIKKaSQQgoppJBCCimkkEIKKaSQQgoppJBCCimkkEIKKaSQQgpp71PXz6+UfN+v3fh48MGcwGl/k5YfeGk8UdycTO0PD+QMsoE4FpXXIkWn19pLz/kmpd0+OhJIcKz9U8gH/M8pr/UE4pjvVGl8H0jDdXGTm19Ud8HAFXxM9z5O8M9nlGGiwWuzHSqNvhKYZnXY7bOJzS/KO89jd9GnVBnjtN7PKOPE3F5rI0XyaJItW+vVnWeyt8SIw69uymNfyc3YDrRsk3ebHkVzdF3c/G6GMn0+S2sJqvXVUWWcIbfXOmdzuC5uV2AeFrT3jn2+HfPu58XhX6BaX00o46TcXmsfxfAMF1s2H1dlmb1YdDZ+KsUFcVQGcZine7JddXhboSk8wzm374wYZVp45cC5usjWtoPLEUEc/qc4zNON7a46vC1QDwlZZlreVZN8anm58XRlO9hMSeJYxVqvG9sgHr7VkeKgRjnTqvlgE5WXitua/U5J4tjwyEZSvuAWLy90pDio2qVbNR9cotK9zdlvThLHhqU04pGrbg6vM7PAvKBuLcixsgvzLojiWEClKNXY9tkdXoe5DtcAMDAfazs/756iKI6VVpLyfpvD66Aw997ZUW//K9dbNh8rOz/vfSVRHC3F0fGOKntSOsxkuK2aj8Wdn3dMlIZziQ2XPYc7URyprZbUDPMwt/PzHpDF0ZK4T29tU7UhCawktmo+ZnZ+3kdkcbRkDLOqw2s/6R7AzXxkdj77TcJI40DeLU868F4Dcr732VM4jtyG5HRz9L9u1QA8dr4EN3fBWqp64nLJ92sXR2XzkfYiL96shwIfcfEzTJIjz1xe8n1/6dLz7jwypaZoyRRHP19y6/3E+PO1UQaanRI2GQ7TR5g04JG/GQbzn5umBf/EAPiFPtPG9p6HtlzOrTaj097mj1bTwchlYD6qo0ebLNwZxCkySoGfDJj9V4IGxQyPwmbLm+IYMn9qM+t8EkZjlTSBZs0A4bYWpjM5FsSz/TsJwadCCLvfWLUGfxWX3KqpK48Uje9T5pIY5uNk8Nk3wriNVDDyFjsDlUdhs02Y4jhNf4qs13rxF0KzEUNtauNamE5yrMhrePTmbKIoH4UQdhBwVn+CbXl30Rau9Jpv3M6ZSxKsR8388EN+3HX7HvkA/vErEhRTHgm2sshEhDmm5HaSS1CgwzvE8MKH6cTD/pgu2d95nwrNbJJ8tsxZSD6Yj2TlukRWLrDScRu6h+dQmyTFcaEoa4w4R8Qx2VWkJbeDLGvA4XUVxMoQDtOxhz0o1zIx+gvN7GlfRpf6fEuq+7jwdJardQU89PGsHpSK4xqPxALMYnHUxkHK3lDnbsYOLyNo9nGq2kKYjruBugpi8Yygv9DMUiWeswKezYUSC0XTwHwQtLSflW4kL3kojUcpqp4wZg1S9kaTEWNM6jI2oVlzdpVBNXLYhwKtpAJMIvQXQdh0DWasgGfTWiQVPy8aumVu3FWmQyKAgDQeCaeTeMGqCRBYlYnPM2Q8ZbyWpJCiFDkgbZDUNAO9fplC2JGigi4lZXEsiltywx6Ihm6NA1Jv8ZujoVAqjxhbaWYkBWPWKbKv2ZnNmC551ZTYKipIKLlDWlCsTWuVg5zAQIsRZJqxkKy1OKT5edHQVQcZRGtBKgJOehYesafYyEiMb1ahsVsWFSkDoNnXFenruYOYrq0y6C/cWFFfQZeysjhmNDy0ohm66ijz4SxIFJDYVR5JZY04k8VIAasoq0i1cTMCv4YREyFyYHKHPkUTCfobB9El1UkDXcrL4shoiM+a1tlRG2PGzUg5zrJn4RGXD9aInZ2DbuyqpEjVUdOQG9/U0rZ6nC13MBZcL68MsGtJLCRnLfpV/C0li4OOWxuXAIs1T+eRlA8ammw6okwM72tekSqSXn+llfOZ3CGnKbFeXhnisUwb4FmXZEr181OyOBi8d9QY7e7L3v73XXkk5YNGRnLIFPVhvCT9kuT7lVYUk+Tc4ZaaPM/YyispJcOKKghbQitozWsqUhuLcoqZA5hjJKfKfVFOyhfWWxuNFakkUthgAGty/cygd/xXxXUZx+XsTYocaO5gbuY7T/W8BV2kXl6BDrR66cwPnADPMlSCyptdr6KkvCCLI8aEHMGOaeQNjxo8azxayweNnQQttBmi/GVjiGdLi7zVrzBnUybE3GEWDFJOwELSrK28YtYsL75gUYOcUN5Z93W/Fv189WziOXPvdzHQbAzVRWKGOCw86uWDRiQKLLQZNQR+4eCXfGT/qR07g/4gi74dAeJA5RXUbmZkS2MqNFvGIfMIyp2hezPKBtW05xmxZoWFZkcQGmGKw8KjXj5gLHSf6BeYyJ7t10C5A/AHhuVq1GMGgDgQ+gs3lq0XEOyHHmAip1CwB41iDKlIFm7vrNhCOwP1vTbm0q+olA8aCD+w0HFf6sNlIvu3HTpHwdQNRVzBW3eWoL9wY9l6AYEawEJZHtkbmAoNIPVE60/Qorwcwjn0Kyrlg1sUYk5KtS8msl916RwF7a8xjDuC3YHLK/0CNMv2AkI1iJkvgyoEXJIyc2oWhIL0tLAIdFWHXfoVs2q+igvgE1LPDxPZz7t0jgLPdBizOyAs2zy1KZZeQKgGQOOjOOyE+o98NSojkx4ssYmw4tSvKCde5QQtgOeQJdMi+1WXzlHgmZKY3SOmbmBgBq6TpRcQqgHQ+BgGH6D9mYC+Gm1vXPORY+o1p35FOQW6gIefNt9es7Yysj15au4wgeOEpBnj4PIKjGn0pn+kBkCScbQnkf6roSBFi+JK1mDhUS0fUEB00nx7xR6gZRyOSgDPlMVBI7CNcbW8ojf9IzUAGj+C9iTS/wL01Wh7k9PCI0q9xcKj2i+9gHsU651BJSm7H3HLyTFH0B8UYAwJgLBBAsxAm6I3/SPLBiSZQuPCk4C4iIS2NzktnFLW08KjZuoqw8w8+sS1Tgk1TDkbY6DZAvY7wDamYFKCYhpLyye0bECSU2hFYxI0O8dsb3JaeMKXmyDsbaliv/TbpKgBy7YL9gNt3OEixBEwvcQU9oI8BEGzKKaxtHyCFBJKMovsZ1yCZmeY7T2FN7RY/512aUuV+qW/ZIsaMbEUmRM4sCTlwPQSccSA9F2h2Xn9INoKlmQOWfQRCZrNMF16Obyhs3KJo2fLSfk/+E6DGBvGdo8JAdqiFjmsO8YPTE0k+VjK500Z3VikIcXTEHooSZyUpwRottHQhrY3RotEccCig5SUs6au+huhR5G9DqO3IAGSZS0bq6c1pwD6ajys4JartPkT68I6BWIaS9M/VEz4ch658qwAza7POAINTndRFMdyqwcTeGHWbpxNSD2KTB905KWSnxZwI5rsmOX8r9+9AkVnrNl6ofukJKy6Fp/wJWiWO50MU0j4slFkqnfonZCgWa5Lz2BqDS0oPdPjcIWO7S4auK8BOHL3zLB3/L3i+nKYDy5KdS0VB4J1Vr/8Qver8KmZ99999zwC9Cz3sUHFhNFp3gQhwMCL1Feg0oDJ1O8877HPjPdBBfV7TnfGddnuy4Pz4DcBrMas7S9KVV9NHMtqg8G8hpOV7fexQcWE0WnWEZplPBZkaqnkr5i7KWjcP3Zl3unOONovLcMhaalcCaoxfsZMrhPO4lhQ228mNXGs2q+nGRKS8rJaRJ2lATQyOH0keDHy4dqlnw173v4fnis2hrJfoRNVDIvHnE3KC9UYcKAtJdvImDp1cWEqWgvW+h60HNCDKaSt852HZuepXAlT81Iil3E6RGh19ijrnBDiWQARGBx94YzMT2sFhkX10wW7D5yQoVkFgEvTABqVBqJEqaLiUA53xsVtzh5tsCHBxALBG1NQDpMwQPBh7aH86az9PjbAH0Ik43KnCNVXuWt74x2+abY+lMOdcSNqRUMtLwu46TJE9wdFUI6JiaMa8iLXnqft97GBsqwMWaD0a5AGpygLx/NJS5ncoNOdcdb78lBRg+2Vz2DBT8ioV16GLoEcmY6UgrJ3LD4Q7gcEWUi/uq7/yFfgcjuaT12nD0lDWf00UwGzdBqwhjaNBT/ki/HaaRm6FM14A5bUyg82Hwj5w4jkaSViQ76CrAdqZEsILf6rbkl5zuLsSe8DYzJqY1jwMV+sJA8oU4dH2gP6UO95QdDsuA7NzlBEsk+J2OQuvav43pnmO0k+q7Lx6Dncl0d7H5KcXUSC7y6KCY/kATZ8/uvMo9uWILli94GwLEsw0qycBcq+c4aJTcRzhgsuftp+Xx7tfaAHNctU8Fl5X5onC2t5XHFmTrqVm7ByJC/2BLQAzY4zL+/jdWRGhWYzDL7R0Onv0qGuei7QrLUPi+l9iBapncGCT8rtPT3BBKu/yBLnRqZSCTQJHFQ7D+yhxQdC/ihG+m0pV9BP+JA9u6HTr7FZlc1PO9wbx/U+fAvK47+jVPADSnvP5udfjwYxTWBNT/hkdI9uj9rv4wI0a0nKKzyOe7Spl3efBTM29PULBFU3GTuFSgvkBozm/wmx+WmHPix2g/UY18NUf8tdZGG2GRM72ftJyfeX/v1TU7MMF3PU7Bj/CH7ZFN/d5w09nbf7QMBfhMNIe87d9P3a9TeMGa8y+jpB1yPyPlyLhlKZJ8A2rgDauXttv/N5/Wqg2v1LL/8/o0R4KH/j4qHa/UtvEhSpfpfz0vU3du7Sq94t/EuYH9VxmyUAE3ndrzQugLp/6WxnXoC+sdYBcz1/9i3l5F2i7mBr9uTtudpeot7SjT8+nfC848+cL/k2U7lLNFC78c7THuapM+/X3GbiU65KWzf0kJKY7nHq991aTnaT+Lr+3MMgjrhYQG8fsTVYsZCxp2hEqRG2i7IPra3iDcOF9vKUl4v6e52mBCS8jcReH1ZOPBTiyMkF9PbF3p3H024Rg81802aWokpRf49Tj1JAbxfF5MMte53oYatq25NfGntXxx4OaVBNrLR/5iT2row/JNIgUPm1DrAKqQ7kaZcIHra68cvOi707g6ddogPnrjS8R23pP+90yD+mPfanmx3HU0ghhRRSSCE50f8AUDV4iag93gAAAAAASUVORK5CYII=", "w": 265, "h": 36 },
  L_TOP: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAkAAAABgBAMAAAAHh9AaAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAESg7Tl9xgIqbrLrM4fH/H3RCVwAACv9JREFUeNrtXE1sG9cRXlISKYo6bIGicBIb8CmFgRrQpUjQhgB7CAIDpaEA0cFBSwjwqTUgKzkGSWkjyKFFC9GNUKBo61XQOL20kIyiLXpIVnHbNGpqE/pJUDeGeQndpLbFmyWK3N2CFHffzNuZ3bf8ccNg5xQl+/e+N2/mm2+G0bTYYosttthiiy222GKLLbbYYosttthiiy222GKLLbYgG686XVsMvTbhXVsewZUmnpkVfzzx29uO49j33joedlvKXbM9O1Awe7FVh7SW3v+jv/zS9boz7/515Ib3cOunIXdmvCtnNHUw80MBqEIDdNC363TcxbHcr/4Oevzvg+/OevsU/iYB5vFh4DNWpQHa79t1ul+tU/g49qXAB5x0r2uEv8wDszkUB5qo0wDVevedX94Gz+l+9Td9Rzhwu4vuZQ/C3xcFzB5sksbH2R5ABhJfPeH302tBzyi5V+2Ev+90BDB7sCkGoPWen5giPNHwv6Cpq2SOzfD3RQGzB5tmAFrp+YkZvyc+Qr2hrJI51iKk4c2hAFRgAOqdU2T9nmhEjHJjUbhfFDB7sAUaHwWCFho0PU/M0ExLIXPY8xHS8HCItEEDpEDQQjOQ54lFeg/mFahNOPeLAmYvZtIA9cEpSrInclRrZSA8cXIAe6pU6WHrg1Osyp6YZcLcFvuIYxH4/FQEMPsmLcL64BQVOdAwYS4gShci8PnpQRVHjAc9PdcxD6c/HP79rQHVLg1NSzDVXsDqz0fg8x6Yew9ffxn7Uaek2v34dfKmUzccx/73szJPRLXLnqalgT+d1U5V+Xo48f0bdce5d0U3fHz+1PVdx3HuX9H5NFzTki/fdhz7JgrsiTOdO+1bP+tLnqD0l+SPxVLvui9NVt3rEr+iy06c0z/RtKMCn/ZTHmUTwREXu7sVic8f8f5Fa5ZNw9snuvdbIJ09L/bDuugLAivKYgChv0ygk+G+dNwF7YXLHqaLATxxC4agqx2IK0xUfaTOJbpvgP/SynNp+ANxjbsIdxO7H/pr+bhcgDGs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", "en": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAkAAAABgBAMAAAAHh9AaAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAECg7Tl9ygYybrbvN4fH/0iyiCAAAC99JREFUeNrtXE1sG9cR5p9F8efAgw3UcQzoFCCoBfBWpI4A5hCkRSFBBSI0BVpBCZBLk0pKgVySoHTQ5tZENPqDFnVKFWjaHOKILgL0VjFu4UCGlYUkuoAbw7yICVxH5k0yxZ8NyCX3zcyb2V2SIiIXOycz2t33dt68b7753mwCAd98880333zzzTfffPPNN998880333zzzTfffPPt/8QWza5VfF+wlu85aOchfYGTL6p/h1/brJqmuXf9BXjFmslaI+Xp+eu964uDzC5Ytm4uOVwT5+dnfjy8c4LPfHDH3Ld/vVG1H35rQl1l8OMf9vWGprk6yAwjZXfvJgUHrQ4bOla42ItzAjminrbDqsyP/6CvNzTN5UEmOda9OedwzZTgoAvDhk7Xtjj/mObd3g46UeXH9wa60d7lrcwgE411b15wuGaen19rdmD3nN6E71yw4mSdDvD37tXjwgLt9POGptmcGGSqie7NaYdrVvj5Od7jbNPoQVb0/lgH4QlnDPQGujZA1Aea6qQHvJOSyOAbbEmPxBgzwpWjwEAbIGoDTbW7fQ6crhkqiThTEzsSg3lmhBoXb8qW+3lDUyXLvizrnuUjQhI5GNxB61okxhxQbnEoDMz2ri8NNNU19+08NlQS4SxU1iIx74Ay+aEwcI0kyz7NcM/ysaGSCGc4bx/ImfxzPd4AUerrDXvJsk/rcjDHLJ8QHFQY2EFRLRKnHGAuKGxxb6CrACI3xFo6RutZwUG5gR0U1yJRSJQd6iJhoDfQtQHCMQhEG/cQrVISWRjYQUkKNBLMdXA4+PRcx2w/vWf9fqpPnpgZYi0dq5qT1nxsIndo/X42NbCDpmgkPmq6VzN8TdUt/+9/9gsyxmOXq6a5t5FJaLTtW+07Pvt+X2u529nr371xv71qe9d/mXIKJJTeH7t0p6NPbLADRi61Z/leSpKweu8LiOO1dORdlguOMek99CsVevdghIR6z2hdJrQt+HY3oBagDGJzgV20FBd6b90WLp4AW721kZHZL0jvp/4J3iyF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", "w": 192, "h": 32 },
  L_STORY: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAogAAABsBAMAAAAbLV40AAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAECg7TV5se4iXpLfO4vH/72WelwAADW1JREFUeNrtXE1sXFcVnt/4bxazCaXNLGZVgYil2RFhLM0KURpbDqxQqZXQFbRYjlgGGBfEqkF2UboLjNnApmBHKYFKScYTVJKSNiPZDimkymxsS1FIZumfmTcPvfl75/e+eeMk3dyzfDNz3z3nnu/83HPORCKWLFmyZMmSJUuWLFmyZMmSJUuWLFmyZMmSJUuWLFkKojm3R7vP+l2xqv+y1S+I32ilt4Xt/n9VMgup6PO19awZSNT8ly19QUJM+Ae5Mcjpb5pl7K4/awaG/Hc1T/f1i57aODn4eMqVn4fbw9ogp182bvM5IGzEf5eT7+cH8aoodADJxiH2sDyI5FfN2v3sETbmhmQ+WRM3N+yvc3CIPcz3/aNRs5CO1AZZdEAa999V7+sHwzL2Zv3He4PvoZnv+0cpsxkKi7DExUOAfjos80ADgEGPARO0HXYP/gE42b5/NGkWEkRYOnCxE9cOBfpCWOZTYvwFDj6Eh+3QYkgwEMmLZijTP8Jib1YPCfqVsMxPisYPhLYhPCzbw/4gkhdtsB8sBCx69P1aCLcaELD0y/yshBOI5hAelu1hZxDJ7wUgzJSwfPlOCNAHByz9hlOLruAGgKEMj4t4QNgcJPntgIRlsy9rVh9cEUHA4i6EzLbALyCam2FxAaKRtUEkvxGwzfLTtiSmhGUmLP57ugsT8DAeljml1acl+WifCctAlsQQsPSXrcFMoKcDYxDNoXExFhYMfWQ5fSYsg1kSQ8DSCKsB/ukVoBBD4yITFgwDZzkma7YWeX40IsgLeqcBbu8GurrIhEz5A9Ov53kPiJDbEJ6Fx0VhkKuLKfcpxCbQmi08RyFmoLw6SrCIhFgePNY+GETyh4hNYAI+8xyFOOWykBD5GoSL2I8+eeI9enz7hzzZOnen5rqPb+WAhwRhc+KdT72fNh9/LKO1CG3K0as1123ePxMQFf24taT75PMPv8cTcGJJvn31Qa313Qv6gi9ffaIb5Pj5B96e8gGZQFdgx9Aj3xnGzgMn9Iic9De6kncuVHnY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", "en": "data:image/png;base64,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", "w": 216, "h": 36 },
  L_CATCH: { "es": "data:image/png;base64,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", "en": "data:image/png;base64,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", "w": 175, "h": 34 },
  L_CATCH_W: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAg0AAABmBAMAAAC6mr8XAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAECY0SVxvg5eirbvN4fH/MzFCEQAACiRJREFUeNrtW0tsVGUUnum0M0OHxSQKSqgJC5c26UYxSpO6UAjYpNGVGhqMcaHGMiRsDOKtUVeixb2mNRpXYMeIEhPDDAGfESY8TH0QZzUYEZidfczjN3de9z+v//6XVkPgPyuYub333POfx3e+cyYWc+LEiRMnTpw4ceLEiRMnTpzcoCTKqiWLt7kdBttmUJ/d5naYbJuhMXZ7myFecmHhS8qFRUvGb6WwGFVdKZouW9e7rNL7rHArhcVk7wUPmy5b37vsQvSwSCskzd+evdns4PWUy0V0m1HrsMgoKt/cZHaY753RRES3mbUOi2HGDur0zWWHUlevxpZobjNQbf//ZJTY02Njem2K99OXtqwhNFaqFtFthuyrhcfZQS1nV69+/6FqiOKW0j1VpZZsIJPmNp59tZhl7WBOzDay/Uyo4lGxkFL/GO1O3Kb7yckosQdldQU3caBsoXjUVkmpi6bLkgq7zaB9WASxB2VVAGxd1UpxWwlwwTk7BNC1/pT9mQaxt4aBYal4RGyslMrbIYCO9RMl+7BICWZY1UlaKm4re3u3m7aDUeeAg5hBB4m9NUwQU3aK28pMrx7usUMAefDBUjQXRlL/7xW3lYJd0sIwKh4hLDRnWsNEWViTbNuVvrLd2Vii7whwcpVHGS+vhVMxqXzFEn2PrKaVw5K7cSBZtlM8MoxatHvqjVh/HrjwVg1N9FLchrfP+idy/dJbEtjecaaqVOO7LAE0QPHEC/5l6tpx+bieOqtU8/eJcHoFP/za92NJC7cZeN+/9ovwVm4zscPAUS137qMxm49tPNv555URFqB2brSz9yeNfYKWJzrf50DBYegV7W+6D29+Bayv44F694Ce6ZhqIYk7FtzKabCqrf5OgLOaH5GYPbwruOJn4J4ga8UP6h+9x+LiwLFBwTGxcndxcLiCaJWuf7zc++T73r8u861ckOLadtiFX+p1HLNHUG5NYoDazloH4WdMRu8vCVXLwMol2a7gAqqDneh83AAXSQ4qATtsorBiBMUskFMMz9dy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", "en": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAg0AAABmBAMAAAC6mr8XAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAECY2TF5sf5KfqbbJ4PH/ZKIDNwAACFpJREFUeNrtXM1vG1UQX8dOHcep5AOlLW2k/AGNZAkB6peUCiE44CgICYSgFgg4VKVRKrigVnWQ2lur5FQuRS4CThQSxPehjUEVqEiNaRtUIBBf2gRBYI9Jk6wf8kfWM+/NPG+SfW222bk19r7uzvvNzG9+b9aWFVpooYUWWmihhRZaaKGFFlpooYUWWmihhXZfW7Qk6rYUlFt+8sKULYQo/3vlGf8WbbWX/XAnEE6IHHM3Tggx+Ypf68bdNeeC4IbHoBcqoPjCp4Xb3SVvBcANTwvFvvdn5Q53weuBdIMoeLt0y7kJ7ef7V7rgPbS9hBvEsJcrn7oqxDXtN7LugoPr3Q2bSpQfBpqXxFpqHdV+aWgFC97jSpGn3FDuaXLZg5/YXvZ5bHlBp2ed+2EH5QbhdOmvOuE67GXt94oujUqtc8JXJP3QjP153OeYG3OLgYSDmG8STB7pctzrgvc8O4zRfmjC/rzuc5u74O317YcE7QYxYfmyzw0adWN9+6Gf8YOeFXje5+6A0KhoifHDqOXLPve63zsfyLBoxv687nMuIDQqy7jBZQXRY1NClH9Ne9zn2LHxqobxxze1cupytHKf1XrOFqJ8ZdV8Knp8ak3X66oFIg+zZw9Y1hNvjwNWsK0eN4tp95tOOil7bblmRM8AT/6YgjTKSb9U55/OUb1EkYGx6eahn62t9Vtx3jHQWtjgab4EYkSdFexxP58BhKGTKbJbcbL5Ow1VuYaLZObVjnNuDsam6/Ib291bcfwPsQ5w258DBH5a2+FtNhEyd8COIYllu6207q3UAmJam3OHQCg1PrsJfLzgO0XvZ24u+i5PuefAjsEiGy+puTZO9y49OokChJKlurxqn/nthzGhaxOOkDdxC/TSoMgSThsAkEf2HZOrK5pHC2LsNL3xW/JtsGMZq9UNJkEtrltFSqs4SG17B+2HaY1EEXP/1wX0GVnNfBeTKb6Qox+i0FIitIpNqtOcFIA8WV8kUFY1D1w9xrwAysc0udSlryUw6mO2+sAUgBdZeuKkSYmiqnmg6hEpeQHUmi2jay8zDMUaiBMPHCuRrfsQw9L6yOBcUqpHrOQFUGu2nEZUjxSZvexJEA+8j960Mc6XJO7mleoRZ65vppatulyc13SUchB0EPRhhGzdOVgjP7RhUKLqwd1E2Vdy3Uh4RALmwmJRTX7X6VxSYGGN/JDEmgeqHh3CwwJrL5s2nbgkrMhBkFXpw066dY97eYxOTMdQ9eheZTu82rKpioyQEf/w+GEY9Tn1puCfZk8deOD5C3blz23Nulmlr5KqR6OtFb+//kJphadMKxcfVIIGmOAviNdNEKoczKmX61h7r9wHYe2cjJyg6wXqq6Tq0fhsBkvKw2bog1o292PGjXUXWZUD6WHGXeFwGlzl9MFvoTDMI5Tg6pFHngMY9dUPmzUiYw5zll4EXlmVSzIJrBcRwBit9ReRw9vQ/4t6Llh+Bs3QqFv8OVQtajF4ZVWuAZ4FxpmDaDsXSIV0Sake8lBRyUy9yPAqfUwqqRigsirXzyyEr6JHYyTvdEIXy54rmWm0srwfQClJKaKAor7mGZkbX5Ugw1Cnykmfgc3pMeMHJT8kcUWQAJqXEn+RxmtU0zl4UuWkoaIGPPzl1Vn+UKob350EULzP4HmxmiNdRY/GeFLlav1P3PMp9Gr9oBzK9+K7wwCV0xfYp5RGiM6SVU+nykmftRs6NO5lyl3kNQDPggpeeSaS2ycW8gMeVTlpqGinoRlE0ErNQDiPT8iZD4NX6hDBvxd1QvQImeW8qXIDTfK6TzzKpcOVUyNbXANd1rAK3qTEOxIMHjIc5LtWqsrV8s6IoUNjdC41e+qAZT1y6GINAyXsBwxeOfEnKNU7CmnFsFc6iWsrHiqKGaKTbDsoBoEfRlXwZqTpgATR/+yelK+SdCeFsFX9cJBW5arxtkMYmjlrtdm2GAv6DQW/Cl6ZdySUo6bo8crDjjGdA00nKz7cg+ZYG55bSqMDEp9H93kJEvih/NXDoPGvhnYj8TtHrdjxQSi3LJ19Nvpc5WB7GrRF1XKaJLMcuNb59iKeYwV4/efVRy8JQ+WClZOdlMUJakvEwcYAiasJGdad5KyNTrJKcp/5ParNH7MUhWaMLi9ppuRQTUFWazJkE5LQKLGdd0WV4xPlPK9Ozql4cLpIr41KUoLUhDeVxbt4qZhQU40kiGk2YmqhnZNDJUfiugNflSeb5rgmAHNiVTONa2OU+GGzujG6rIyeXeSRVTdHo3o81Kx5Pn35f+zPHGkXLFqIXw7tbnl34iR2sVrDvLDGHXHMWWySMjGxnmMeNq7LUO1KqOQpXOO+qrHxi4wAKK/acncOeXlADLKZoxbaGMsFckj7Dq/KzXuZLrgGey58D0YmEA8yp9FZXaYeaT4MMyerNe2M+LWLDUAGkzNGBigjI/TD0pmjHtr7lFB5SMW1J1WOHbMY5KiF02dmkjRWpB/2BPjLbzYW3GFyq0uURxRcS2pNhmuaYWD8CQOQPuR93zJksUuSG47K/vlriy1V7n1KqETOyLOTUl/Vz80YgNfDbu6ENYFku5ctYxZ5A0DT+Sgl39/NlLv/t5VRull3OvbFxirOh6paw7+wtrdx1WZalft4eWnnA8ukRQ9drb3Z/dNb8K+nK/PQk2+Sl+yuTB//N3kSAuv0lLqIF9s6Xrns6zRb0wdqS6tf2RA2EphX/cxakT4N2GgWDcyrfmat1Q7Iq36Grc1oQxEcSxo6tQmadQbkVT/TlvH67uB9bkF51c+0DZFThhuZRqU3shtagvcDXGbkgID9AJcpC9gPcBmzhGbIdSNZoH6Ay6DtD+lk1QL0A1yh3Uf2P2TgPhB7t0OHAAAAAElFTkSuQmCC", "w": 175, "h": 34 },
  L_ANIME: { "es": "data:image/png;base64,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", "en": "data:image/png;base64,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", "w": 228, "h": 70 },
  L_LIVE: { "es": "data:image/png;base64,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", "en": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASwAAABgBAMAAABVvlLlAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMADSc5SVxsfZOgrcLX5vT/RPZFBwAAA+5JREFUeNrtWrFOG0EQPUzMYUhBi0hBmcIFHUWElIYqQXJDESkgvsCylFSJZPwH5g9wk3SRoYuioAP/gAubVJFcAQVRXHLB9m10Drv79nZMQeZyVrSv8/qkfbc78+bN2J7n4ODg4ODg4ODg4PD/YXNbYmmKWM20xR2Gq1NE61FP0hpkQ2BX7n+Bq35fLofZ0KrL/Tu4Oi9XxVU2tJpy/yNcXVS0utnQUrHdwNWionWWcWxXcHlLkIf4zzAnYzsq4XJV0aplQkvF9miNTIRoLxNai7Q+BYrt80xoPZH7/8LVnBb5bGqPiu0bXM1nLfIqts8NkRfTIvKtqTIwQbb6NAE6tmvTREvFdlR5oDF7dfJTiOj7B1ZaPqVP2tUIUfETwhoY/vCpOu1rToErUPq0oFmNSvm+UTRVsRo7nhf6STFYS1nkN/Rew1Vdy8fRt6K+Ova8ZwLxjY/WBqVPVTgCcD4H8XdlfY7eXM+gFfFljbLMl5QzHLMN0JDNBFCsDoUJPiO7T5hQLRrjneqobDobWt5yghWj21AHc0pYsD9sq/iICq2oYh0WY6UICMsMiRhT2UFaVR10KCPMBXS2R4h8ETZqwMcuhtY5+GrB3ermKctcho1qoCFdDK2aPmgIrgoPLdIyQyLGbAvQ367oc1EReP3GW29T3dPDsUCoKSZizNYHDanqDJUMh3HRWea1IY/lNrd0Ig7wom8gtI7UVbfwVZhSkbLMue3t18hWVZ8QCntJXvWdVjVZW/AyORdJsG0rXS9qJZBk727/kJUWPRfRIXSB2jbQNaGlkiU09K/LrKZH97CVnwYqGaI9mJ0gOswzv4N72MqzG/qQCVskrdM05yI5k61kMES93ydp8QiEEu1RiW5eK1iMRnXQ/iZJq8Yr8mYxQx0ABzvqwdNtihVT8ZkwFymYbAvJ3S+xxiOY5ihF2pEk2PrJ3Rt4zyk4iB3a7iYMfr5vn0m+T9FimqNU6bntrsk2eWGhN4lWyCzyZ/ca/LZtjWlaV8wij/GxpJP/zDJgsjhLWlzGj5ZNwK1dkurJB0CIU5g/kekU2ga/bDzQNd5oqJqw2fdM7atPxceFbfC3CCXXM9/P8U97m+9O+oLpQgsUra5t8IuENu2nJqa0OTm1Df5iQuIT4xPuofQGRathG/xCQuKNcsouplo2zdCxDL5P3BSRxVw9NeWZopJt8FE7Q/vHKrofYJiLCKMztAw+Vp/jyerS8dIT+QFl8ANqVvQyHWtKe6ZbyuA3BdHm5gLb77DORcy4JQx+nfyJOG/yumYa6c7TIk8Y/DJt1mc/QUx+nKK/cax/jd8h+vHlrefg4ODg4ODg4ODwF/gNvRH1PoQS7tUAAAAASUVORK5CYII=", "w": 100, "h": 32 },
  L_EP: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmoAAABgBAMAAABf+EMDAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMADyxAUWJyhJafrLrO4fH/rA/fNAAADApJREFUeNrtXE1sXFcVfmNPPOOfxSwalBJb8gLxI9WSd6EQS8MiEqqIZSINbUqxppW6AmKDxKqFsYCuiuqBBSxKNUaAWKCSCT8FpCI7lQqqRDKK7VJCQ7yxHVV1MruMPfPePPRm5r17vnvPeW88DqlHemcRxfa8e8899/x+57yxrJhiiimmmGKKKaaYYooppphiiimmmGKK6RhSsup61JyLRXEIGm8JzT2IJXEYKrSldjWWxGEMdKslNCcbi+IQdLqtarVYEj0Y6JVDPJJoq6frusX+OmviqTfvebHv3q2fTh5pocEeDDQZSG2xn2Q28GLVDaj598wRlhrtwUCHgq37yRl+ZssFsr/c+1oLhzdQK+1v7Ez2j9C+5Oq01rvWdgx0ugf9dN1GPwvNXel5sZH2AveJx3z69lLEQ1P+vvt9I7RTptCO4JTnNbE/8qOq6+YjHpr1973fL0IbrJhC672EHKiAfzpzrStzLfgbb/aL1L7GqNrhvBKl4fYCuy0Jfr0TZOyopy77G9/oE6ENVRmp2Uc10FayOuYvV496KlD3cp9I7XuM0HqHKxLt89stA53xl4vK3QaDxGepP4R2glO13mvITuK1Q/XO/7ELJpr5/pDaeU5o7vYRlyuij9+IeCp1dH/6cCupCiu19Qey+OVuc+aRo/vTh0rDrNAekFOudJszdx82jgfN81J7IE55sGsgY+bI/vThwkPUQN9/adIa+MrPPc/sO+XPXqu6zf+IOETS+/DdX2cicppIIOMSFza++OY979m9P0cU9B6P7t1fdemRXrhedd3mrW9393GehyFSDvzRV5HXfKc88FrHR89RW5sKTniqo0wfZADtaCtNwahsV6mbUwEga1nLZtj4tEJhnF8KCIG3zcnrnf++izCAzZYcXw0yhvcy8IFd9BRtxy7xMK5O9Qf122faTnkw8OYNamt+zVh7NGDhjub9vSB8Wa9sFV67QgOAk7FQni36Bjz7tq7j/s61z1XRq0yAh9RKjsR3yZr/AgdVQ51vGZvIg1KIO5Sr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", "en": "data:image/png;base64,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", "w": 206, "h": 32 },
  L_ALBUM: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAqMAAACKBAMAAABsjV6MAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMADyc7TV5xgYyesb7S4/H/LEcNjwAAC+BJREFUeNrtXM9vY1cZfbYzThxnYSE0ouossmLDRAorYJClsCuCRJk/gMjdFkjCP0CyYIMqmtApCyTAs2IFSkaqEEgFJ21ZgNqxlKSdaRmRTRypdDqzS+L4F3q2k9jvO9+75/1wJk7v2c2bl/f8vnfvd893znef41hYWFhYWFhYWFhYWFhYWFhYWFhY+GCtdYGqDUcMGNnvCem7Nh4xINsT0ea8jUcMWLHzPmakeuf9to1HDMjYeR83Fu28jxnJsp33dt5fdSz0hPTEhsODiVY/mMyYKPX8wYO+/yp7LrcOSJeL3Wsc0lnPsx4RfzPWc35jRi2qXBS6/1H0HN/6kqzdLvaIv8mr8z79vP9q5wEvKaP3OsI7fJj1W5/3Gc/V6jlQGrhYHs5ozbVMOJTDZ9N83bQ67/tKfxe17vEbntE7rDRhxRjSPSfhXU9Wzded0tf7W56rnf33qOd4Y/p6zGmJLWckxPApqvNeTIyKkhBqQ5omS8aQrocZPr1LkGfeq1wpDFW76moRxrJcT8zXve3D8zWulA9B1a4gvEuCRHNerCfVSPNe5UphqNoVxKhxkDamxfA5Nl62l817573KlcJQtSuubWDU+qv13vVEx8s+817lSiGo2jBU7xLVMLX3ms+81xa7RPl6FE95Y0iP5Yw0Dp+Uz7xXuZK39G8Whl+BwzjQlSMV4366nsaV0i2l9B8yrBlDuq0rR5TM8oCVtUJQtSuJDWNIN3XlSEOvRSLLAo0reana6ZCGtEwUT5pyRNGIY1rWmlJK/yHDiLF4ahZU5YhK0JvGEnjTUPoPGdJmpj8jlCNT8ZTwnfeJa26TmJl+Xa4nh7FOjOY1s0myxpCeOs5SrLW3ypWuCdOfMob0JO7ho3GlL49NUonbZdNkLVH6DynTN9sku3EPH03WGvMmhMnhDGmRYPoBXbav/+6/rVbr2b/ukiVwBRSxXar2rT+1L/XkN7n4njj52ofPW63mk7fOj7zSvkvzP6/GcwPvnH4mENAmufmP88i/LTyrmhPEJvnOw4tb3vPJHKeqFrMiCHDix+c/6XHnPX3/YlX8ZxwRTTHVexCX7U5vEN9Po7SpyVpeqtbo+9ejnLqknqhaTNF7p5u9rOIjNwC/7z3h/QHYJLB6D+Cy/bD/zF8iQlsmbRIPPlaX1Iqj+VaeW633vXCXEN8sxy4njjLiD2+TfNd3oHUILW2TePGe41dlLRC3esf7Ll56HtgBCswRT01KXVdAxRgzWYNboCGqqTVEAbHBp8paA1qMyapsPFfvEZ9NcsKwAs1lSxpbAu77NEQljQLOsRL7dSRSbgJaRiD65qw8I/6wLtus8Qev+jREjZjd74JeZUEtZjx4SKN3YywS4g/rst0w64TzoCGqqqR12JzlaAYr1GImgoe0Hrm+KBr9Zt5lW2Q6AnRZy6yJdQf0GLoq1GJmg4e0VYib6aMRRLps6efmIeCet0TaJOrMH0eBhlrMYoiQRpW/EmViQSBdtlkyUbENUbg41mgyrKiKIUIaVaQ12SQHvMuWNJtYnTdUAiyAc7+7I3oWXRVWVKUQIY1qJZhskh00fLDL9jLxcytovV6lNbHurSFNRhVVohwipJWYmT6caFxD1Bo5AlRZi5mlNXTijlZRma3KAYQ0y+RqymUz91R235AqazFDqi2hQpqMMnQ6REQj97SabJKCn3LUh1vsaqrJWilmSLlkA9PkEnErClGr/DnzE5AuGzPvWwW/hihmmLssSlRZBa2iyrZewMQ3LAnt8puySegxpspa3JBaBpljRsvQUy8ipEzxRLlsVEDab2hBkbW4IbWq0GSYoefChHTvEoonymWjSr8ayhA7QZKxm3QgTR4nbJJL4aWm6Xro+ChHAV3BszdUIm0SNaT5sDbJpVRPJuaz5/goR4YqrInfkCprLbEhhTR5lqnTKETcHzDGvDGmIUqm0ke51B/QG6Ibolqf3JVXcEMKaTKqqMQc/OSbP/cc+Wz6TsyyiUmive+nHPXitvcvT3OOkyoT9FvdN/4xHPzLiuyCKirvHDzNeR+4Pi1nTURxb8K8vnINUWLWPtAEEk3WSkL3ewOElGL6qE67L+5+LP8y6v6AWUKEV5WjXmwgVpDcJ2ySU8Um6TzaivxFvE2SkSeOyzRcxk5YXDYJIndJTTnyYw7HKEqQfmv7xjuPtiTTRJqxSVCd5p44IdKw9y9rg2X6dTUwhm6Ajs9I0e+Kr/u9JEd/JqxN4p44K9KD9w1VL4HpMw1R43DZhGmTbYg6gQVzXaHJ0MhelCcuip+ZIfjMi7BJ8nAZz0axSSpQjKkqNDlL6KpVeWhZ/mXEetQk0VbYhqhFGHYokGhMfwGO3qIcu5RNguo0uby7asWteIsnk0S7yzZEFWHYFxibZFkRB7egLF2R6RXaJKhOOxCHXF4yS/CZCDZJjWmwPSBy8pHaDabKWhto9IoXsEvaJKhO2xGHamABXI0WUupbEJpy5Meh9hzNDVBlrTIavWlQgIe2STbFIZBdo35GaYqxXTbMsoJQX7YdLW2OKxNDlP4zUDpYl69vHd0K1WlyeT8CxVPEzyjNEasd0xA1BtUcmDZvkTZJZ/ROyeLpBmWToDqtIA7tyUIm6ubqFTi4DKygQOhQm47WR8ruG6/BH9iYDG+TuCdOiecdiZnpM9Yn0xCVhSHNoLTJNkRVYQNL1cHF0xhRp7nsf078zNGY/VHG+mT2jU9AnZWh3+q+8UM4+o/kvdrR+xFRp9XkIVA8RTTzUkyTY5YIab7FCO3QJtlW0no15zgJIe3tgHutOs6dFlGnyeW9KbNrVOdJZHqx5emLGbRCOI4z6a8R1mfAcx4hWasd/CRw3h7lEr9ibJJW/bd/xpV0SY77kshh+cu1SdpDcg486yt/X/WtBlqtxgcfQiNLtDU0fuZ89fXHpPPmvk7K9UR12p44VAc/fcA2STv/rOjatE9IEbbV5vEK6bzVWNcT2SRb4tAp4BQRN1dTH90qqtp00JBuqh0Uu1yzCvI19FsBm2RU6odFpT4ejE2CP6+LCDEX0nW1pWSL6/trC9sl9lYZuYxljDZJ1M3V5k72PeURqiFC2uYTWSUCo9RLWSZbJnmbJHW5Nkkn/5RVbTpg9067RphQQsW3VJXZW+VlrsqbsuugbZJO/oGPcGDgpWqygCFtznAblA7Zxl7UzgaW93VJeiL26xKd7KvKI+wEXefO/Dl4ZmOSeymbbFMOamerykPShB60TdLJP2X14YKwMa0b7CwCzAalDs1gQloFouSxOASya9Rv0KaphyhrK6qf50wbWb5UDSbwYsgMIZd3YEJHLZ6oj27hUVEIOt7Pqme44h9xY2+dbvBDNskutEliLp6y1AQqaitqsIWuq05lcASYDUq1HL0Uol3/sgsCZNeou/Gpz+tCzinUqBV2kEFKv00N83f5/nPOJpHZNXKP2QKV/m5ri3fQHTrL6q7I+8wGpbOnZfI2sklkF8QB6DEb7G6SbvrLaIt3wE3OXaWlCCNAMP33+K2qaNc/6IKQJnTkb9AyH93Cn8eohLhWV2mZghEwz+bapEM3oKNd/6ALAvSYRf0GbZlLf4vK4h1wT25NHc+NaWKD0q8DkGC06x90QQzeJtHS35iyePdXYsYvSlfVXXx1YoPSR0E2qXM2SesSbBJUe+MgAPb2kjjp8T6snsdQBPrTeuMN7ymf9VKMb4jfuW+2SY6gTRJzj5nZJumKh+IrMA3E3rwm5aOv7OPq2Xuiu8+hf/wcpzzx+F+f4p3wjLbGmyU5fZPSJvEccpng7AuwSdr4Wv9v+Rx/QPGnfQPnbW+uPq+ePS5d8y85eepI34HHHhp8o+9/P5/3jshdYHLJLgjUYxbRJjFzyXPx8ObDnjHxR21/wA8ufvKn84JGX1TPiZ/0PNunr8q0XnCc5MXHBev3ZM66iOnTe3KSI5tEdkEMoMcsEL79zjP3ns8+8PuQaOr1h+6HQZ/+9XumlbF9Yqv5VP3EqXtH95Qv/v0LqEu+5r7k5pO/3XUsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCyuAf4PrLkbZ7VBXboAAAAASUVORK5CYII=", "en": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAqMAAACKBAMAAABsjV6MAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAECc7TV9xhpeksbzP4/H/bDPoFwAADI9JREFUeNrtXU1oZFkVruqk89OpRRZiz2gW2SloIOBiQCYQVyOj1UREGJAJmaUwdpfSLsbRSTX2PrUYV9okLkQGZJJG/FnYVqVH7FZnpiBVPSI2nU0qgkN3dqn/elKVv6p7vnPv96pC1wvcs2puv3rv3nPPPfc75zv3Jhbz4sWLFy9evHjx4sWLFy9evHjx4sWLFy9evHjx4sWLFy9evHjxciILQa+UI9SHCaO9MX0hVLpsdHsvQn2YMtprF8NKV41u70SoD3MRWEF9yKbR7a0I9eGa0V4arqryASGNafFcOgJ9TSvWWxiqRkd2GZXWY6PGc62V599XtQ/rRndzQ1Xp5QNGpZXYmPFcc/H593UsUPpgWm9mqCodZzQa7EucMoS+an0QKy01VJVOUiotRgKnaH0wV1prcagqTVAqzUUCp2h9MFdaczZSQRGWTCRwitaHK2IzHapcp1SaigRO0fqQEJvpUGWN0WhrKRI4RetD0mg/HK5Ks4xKm/ORwClaH66LzXSYEueCp0jgFLUP5krbHqpKR6ngqRoJnKL2IRuB9IMekGApRwKnaH2IRyH9oAckWPZERDAMnKJhpSikHywBCZbtSOAUrQ9q6B9lpL8lntsfQl81rBSF9EOXLFMqTUcCp2h9SESLJlmlkP6KwCnDQPoaVooC0WgJSDDSXxQ4ZSMCUcmGstIuBE0iccoQkP4lDelfRJqkJnHK0hCikgOlDxeRJilLnDIfi1363kcHQdB6+sd5bFSv/flJ++2tx7+Z56b3x533Pb7NIv15NfQ/ftXTP33tHHX10m+fBEHw9OHpaD7zdvsrwdNf9xRijD87FaHcs/96BHBK/LunP2j9HszVL7ve13rgrv6Iv3n6g//Nx26AeGiSpUlu3jn798NZS/C9ormTSQmAr358OpVHkcTls698usgh1LItIqh+tsc0PtH1czx8l6MY/Ut3WDS/BgafEIkHZaX1KKlxFkpBRhK6k4Sp0vhPul/ZttNvHPR0mEKoezaKom7M7Qe9S/h9CRrsQeJY7+Ld3wSDXyBpEvPLS1rw3amcgu7E+FS5Z8LbgDj+094nHlEIdcdGUej9bmsU5WAbtihx1HSHB2DwyyRNImoQZpWl1skRQHdifKpmGFDzK+8HzHZtLdBxRgRdWDCOsW5F96dxFzqu27DSjKtvj5QHKzHNnbiGuwsoZAKhpkNFBF3T9H3lkQ9Ulb7srsywzHmS7VsS5SmgO6ECoN5Jn3bnonszZO6I4P7Jo5+zxGAKknOC433bnN8gqhDgg0V1C8mHVmkA9gprgQ4REZxk2kbyrpEJeYfSCYRAHCHZmIUP5rQthAuAnEyCNUNGRAQnwPt158hcEB5WZljmnCAkM3CpbWjuhAuAnBXM1gIdpnAq5Vb+3X6TYRuW4vFLhEkVdTYQuZPx8BpF6a8Z2yNXAs6SHPnXcr8xcUqDQACrYzoSsYFLmju50odK6+6UeclGUSApuAlXuEEl3a/uDH5Ocd6MSXVcDgT10J0k+lApoBJu2DJkxLCPduUvuxewmV0hdtfO4K8pVA1TetiBLxDUQ3eS7EOlzXlnyjxnoyjUVb0e2odPshbAFkQpTI8C6qE7uX4+Ks3aCnSYwqkKWEaBkumwrA71Z1pWlCIkcxqohxHVWh8qlbUi9gIdpnCqBvxd4CyooCBg2VYQRRGSO1qOAEZU2X5UuuQsjlmyURTalrfG+LTQ677jL0ZYmkRFUWvIc6CIKp4/l4U/bnuCwSltlboLrNJ9kd47tjnfZN5QAraX07aQ0d1zUemkDRNQ0LcmX/JgMfZK3h62UWtsKwxNosERXDmFWNexoB+VzrqKY6qhV2dFOKa/tn/7opVpG6NCPxtNwplUWQH10J1M9KPSRjiaJEGqdB3ku3pxZ6GvkiwbTTJGEpK4cgq6k6l+VFoPR5MscL02prwAlnbRUZMjE/ong08qc86ZVDkMTTLXj0or4WiSZW4HGIdbUVYNc9He0vhW7NUADV4riBIm1bwt39BWKU+TmHFa84cviJbRrDN/EY4mab5r8llto5xBAX0vACu5arDTID9YtxVEmVi9w4JdBzv+XN80yS2xB96VK3dvMJqkTXcKH5ZjjHnPUTBcVSOaLEmT7EHnX1JyBAxNUhZfb3vchG1Zx2wpc6jvu2iv3GAYm4I9o3iUUUURTZylSXYgRClI2yuqFWp52ZYXHnfBldUPR5Ng+MHklHbsm+IRfr9B0CQtjSbZgta/o+QIUC7GHFlBNDVA19NOmmTapW9ZpcHkknP29FddTYrR58bTUKU5kibJAWCVE01VMBkroWgSEn4wcKY3YSpWc1mtI2ULoo6sd0J+l6NJMmBkGdFUlpMhs+tWmoSEH0xAkLaWNx75BVj4pRWPX4Yea1IyLRxNkgI0SUo0Se8KrlGy0iRklQYREBiZqHFoxLDwiy2IasBwr7XC0SQtQJOA7b0gJ6M+GE1SwvCDyIUby2MqQIsRDl4riJqE1rsgv3uFoUk6uY+k/HxSeFdzMirhaBKobxnBErlwI7cwBzPjk4PQJGWIJBoD0CQN2ZSRk7E/GE2iVGkQicuaHUMdOaTEIDRJCfa4quQI5giapCqbUnIyioPRJBkcwRKwtGxPLNT1pBhLkxQgsjqUS62EovlDMFwQPC3K/SU3GE2CqzQYNqVkPyFUVc/c0DRJDsaCBYUmWSVokj3R1Pa4SSs6DEuTKFUaDDFXsCcWKuqZmzHt3Pgmsl6E9CFNsg5yMebIdkRTHewvqYFoEqVKg1Fpzn6QqRLTIpoJjZbIoyBmQSIJ8a0t9OstEKdtiaaK9K6SHw1FkyhVGoxKM3YPXo9pblMtiNoFKC2elUhCRBVbyJrToDEtmg6lw5VkXiiapIojWEalKXuBGbT/zo9mFJWaJtVqP/wlgN1EVFEUZy6OI5EpafdT4qem0TcGo0nKOII1VHrffTZL0ka/i8VGswisJpHy49PSzhpvxL64C4CGCFFb7/3iAEYic7JtTnhc0+irg9EkeziiMhNg7ps6AJf9+EM5zllU5vPJdPy1j1YQ83YAd0WKokM0SRsrXxM+Y/x8aZIdJaIylpF5vGz0TiZ8+bNGk5wYEMe8ZUiSF9EkddmUlkZfCkeTQH2vuWHKv7rt9JV7EmhwKq2oFRQN93ms0+2YJHklsKqIprbHTdjRYViaJK1sy4L0a/39R99ub+zfeatzfFXUtnEqPVRLSmpkQVSdLRlFNMm+pEkW5QzlQtEkkKJA0YyLzRMlLpxK9cKvMnlAqcTy5ogmKVI0SWZwmgRFsDOMUwx/cn1bLZkskQVRG6xKOZqkBvaXlIsmqTtP76CIaoJxiuFVuqWqtMBVp3ZsgFIpokk2IE2yrsTH9rS9lZZCEZWr4Ouwvysr0uqTOW5SKuxpA3QUv9026aRJZNle0pZPhVfbUjlNV0qRWrbYdR8bFeWN77NlXTxNMjIYTXKNoUkOiW5v93X9T2fZYpWmqANKRxkNBpd2bG1BerQFl3cNS5OsMjRJkdjBN5x3aencSh4bFaOoMn0Yrg5GBrZ3SUKDO2itNAlVpdGxwHg2RM6EOCXVxa1sYqNKknsOB9gqYGSgCkJ617A0SZ6jSZwqAhcrTNBGtoqNijDz44PyTLH0IRiZrIJANWbboWgS/jCr46QdOGs1QnMrSWxUBCl7nz8lUTy/GjMrTUJVaZyUPLzsdIqhDzkXVFe4zxyeOL3YhACmiCaRVRBUjVkfNEmAI9hLWUeax5DPs9wKWrdF5oDSr0Ic1t4CsaKsggDeVR7nOgea5OTpF1xOMfSZ3IxqzznCQf43jJNBNImsgqBqzELRJBV7od831Q7DPwzn3vNT6jmhDfcBpe6blF6ngoop+fkpOY78udIkhzH7H1bT7t9p3oLXGcnzD+/A6Fk+GKRM+3kovvkD66U0z4CtzciAakZk4M3VUQtHk8CTHJY/WBLHOv1UuSFuzOTFVpI4ejYfbGsgYWycxhJp3bJenfS3JLC1pAyoksLjmg43JE0CT3JYbwx9FZxc+rlKQF3tUdW/541lcRY9v3gg5mjBtJU3e1T0hrEieg7BNH9mLsAaiM1BFYQkoSVNYr+WHp7ksN8YOnqn93//c9N63+fHZ8N8Vzjvruj5at6co2Xhr756dl3lA5Ed6tJp8w/T8mY9YEGgCkKS0M/lDtqj+0ODoPXsw/duOi/afOle5xrQf9x0Pfj1ex339+yft9V3jrz9xHJn6hfuda41dX/JixcvXrx48eLFixcvXrx48eLFixcvXrx48eLFixcvXrx4eb7yf3UO9cNBBuDpAAAAAElFTkSuQmCC", "w": 225, "h": 46 },
  L_ALBUM_BIG: { "es": "data:image/png;base64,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", "en": "data:image/png;base64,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", "w": 276, "h": 56 },
  L_SERVER: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAA70AAAByBAMAAABtpatjAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAESw+Tl9wg5WgrLrN4fH/evuc7gAAEw1JREFUeNrtXU1sXNUVfjN2PDO2F1OJEApYmk0JCyx50wUtlpwFIqXYsmjVohIsg9QFf87QH1UtoeNUYlNB7SLSVRJboihdQMeIUloJ8CTQ8icyij38NspsPOanwbPL2PP3qpmx591z7jnnPnuewZXuWSCc93zfvfece853fu6x41iyZMmSJUuWLFmyZMmSJUuWLFmyZMmSJUuWLFmyZMmSJUuWLFmyZMmSJUuWLFmyZKkTCufdNiWpF6a85+5CR5/q8waq7MGd6Cka5jfjPc/83/C321tVfdywKne6o08NeAOt78GdiLqG+S16z+eD+2zotpPn1xpjrl08MxT8qiLepGsJw6rcyY4+NeoNtLoH+auoF/fKTjTdTqjrCUVruO7HI0GvKuYNXiXFS1lVrbOvH/VGyu1B/irqhZyfUdPt4Ow+BLjbGPlvAa+q3xt7g9TfKn/jHX1qj9svRb24FwyaLhhF2v2aq9OHwa5q0Bu5RKIONzBUtDv2KzA6agCSJk23fUCXJdgb0NhtmvBGXtkR6ggOqX/NZAKSiqYrB/G9fSR7aS26c0p5Iy+ZUEdnqGgX7FegpKiX+uQONN12be8iyd5AxlYobfBuTahjZ0h9aO+x1wgkFU1XCOB7D9PspbXozilr8G5V1NEZKortmo0JBuzkDfMzabqde9uAlgJdVVdeVkoAdXSGioK2X0GHr1zD/NJBwn9OO3caI9SMfNHg3aqoozNUNLhrNibw8FXJoOlmO/7adRx7O4wRCkaxakQdnaGigO3XboavCrKm6xz+88e3wxghpl6DUgoHF75K7ZaNCTwQQAJJRdPVR3bv+NaCjVD2G5SS4tR0iorSezt8NWYAksZA/XZojudvPNBVjRqUZsQNDBUFar+Cp5QBSPYGmN2MsOwNOnOqZHeXd3f/uvZ4+Gobmm49wFOFKeDM6VcX8w/Ufn0NNCpnDwNCV0FnTr+6mH+g9utroKngspuCeg44cxr66pRm796uztmOprvQ4VDDAn89Lbr/5Jrr1j8xOaUHXy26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", "en": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAA70AAAByBAMAAABtpatjAAAAMFBMVEUAAAD///////////////////////////////////////////////////////////87TQQwAAAAEHRSTlMAESg5Sl5sgZehrLrN4fH/K5q0OwAADkBJREFUeNrtXU2MU9cVfv4Z7Bl74Q0/SorkHVmANKsuKJbMIiKKYjRRSWlLOiLqKk0zcqNWVRPIzCK0i6T10LTppmGQ2pINxBMRJagqHYPSkCgFC2aatAXhDTOpqglezoD93qv8PPY799xzrucxnsRPPd+KwX7+ed89f98599qyBAKBQCAQCAQCgUAgEAgEAoFAIBAIBAKBQCAQCAQCgUAgEAgEAgGNSdfH9Eauvi73chBRBvwWN3L1rNzLTUL8xat3W3f47q239ge+uOoz5OQ3cvWUELEp2HYRWKBrvx+MpHgNXJsNvLL8q52jQsUmIPJDF+NKEJq21P0LG4HfHVxt54WMTaD3lKtjIcALJMF1q4HfHlzdFDI2gd5fEfQGymRT4LoV9aED7wW5+r6w0X/so+gNlMmmGbuP/qDmLva8eie7OAR9wJYayW+QTLZA2v3W37cC63yQqxeFjr7jZZLeQJnsBGH3j11r/10JIm/MCx19N986yW+gTLaE7T72Um39cha4uiJ89BsFkt5gmewcsvtYLYicBa4+LXz0GdEqzW+QTDZSQ3Y/VA8gZ0VrG9E2BWYM0/QGymQV+SpjWVYC/W2+GiyGMSHky3HPgTJZQGdbvhoJImfBxTAqhPQZZYbfIJmsJl+lg8hZwyJfbR7iNYbfSp+cwlIQceSeENJnJBl6N5bJTgSRsXMiX20e9nD8biiTDVTRjvtPviOE9BkTStf3kGVtffbqxjPZQBUtkK9uCCF9xgygt0Pp1nMbzGQjhoo2+mx3TGRUy/BmLWvXxbrrOrde4F/8sbO3WxWV88UnP0e19YGzt1sPLJ8x1GTx126vs/W59TXvfb74yFDBR1+8Vh/onleVjJSP15vQrjzNYgIWThOgZJ1QZOt8vG7oRUWPgUedKxn0Eabi5zr//JBh9zklIVz+rU/lI/4L2T+ifImdt2K/pNPIhFb5D/kDLc67ZDCZsiLP1Qc8aYBCImwIbv8YfhXPWZcgv3OgvlUqLDubMPSitqNsvTmmfoSf1nokZvE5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", "w": 319, "h": 38 },
  L_PATHS: { "es": "data:image/png;base64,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", "en": "data:image/png;base64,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", "w": 179, "h": 30 },
  VS: { "es": "data:image/png;base64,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", "w": 137, "h": 100 },
  N_4: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIQAAACiCAMAAAC3b5W+AAAAYFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMCg0oIys6Mz9IP01ZTV9sXnSCcouXhaOrlre6o8jLstravunpzPoW6RB0AAAAIHRSTlMABhouQ1ZufomdrbzH0+Ds+f7//////////////////+VDPRkAAAOYSURBVHja7ZvZcusgEESDFitxZMvClhdt/P9fpuomdSuDlBEMA+iBfnZSJ3GL7gHx9paUlJSUlJSUlJSUhEuUF0nRHhjaHTDIZgcM8sTHcKAyyOMOGGS1A4a2jM8gm5yJoaUzyDqLzyA/RHwGeRDxGS6liM4gz+6+FNWC4T4pXPP998c/sxgMarqx+pLEoAZWX4p3SWBQL+DLIgqDejL6ksrA6Usqg5quv3/mXcRggL5sXXwpPqgM0JdNEYVhBr48ZTEY1NyBaidiMKhRsvgyWzI8jBlUD6udiMGg+TKPwjA/GHy5xjCbM6ipc49QVwbNlxUFIjs6MkBfkqqdOwP0JSVCGRigLwkRysDgXO2yT3cGzZfWEcrCoPmyEM4MT3sGt2rHxOBU7ZgYNF/aRSgXg0u1y2smBoeRg49BkasdIwP0pUW1Y2QgjxycDJovjSM0PzEyEKvdCsOLjEAcOXgZaCMHMwOp2nEzEKqdyM/MDPbVzgMDrHYGu8miYGewHjl8MGi+rKtv/WkNGsM8Wvhy80klMjxGC19uJQiNYbp3k4UvNxJEFA2BYbxtlW9Y7fAEWWPot/Pxtkk6mp/70Bj66/bHeuNzHxrDt+VGi2qHDWEkhp+E7maLaocMYaIkMEwPo7Kz7stlgtAYOrMnaFj9NhZDGIlh+P8HDhxL1dqxf2/0WPzTdSL4Uh/CVjx57S0awp3iS31/XVTWDKC4PjmGMHG0/j/wD2HZKQSDNoTpZVezhCcG+KTqZVeUbQgGfAiDZ1reGPCyCzdjHOZNl7ILG/7LE8PGPmYBlsvBF0SP7ReJA7DE5AsC3ceEZ2t3X5bA9zEzsCHz9PWPwPcx8yaIL9H9Ii3GRxVkqUIj9ObLl7NFhD68+RJdqmCExlqqGrtBw8d+kfbGVhhfntEI7bz5Ej0KDBWht71F6LLth4nQ1+4idLFUxYjQRdsPFKFo2w8UoT0eoRGWqkXbDxShaNsPFKGTRYRaaLR/MA3bvrnMMsZsw4z80rPZF2e2YbbyJp2ZXvaBYRihFurtV4e/2/45vC832n4YXzZohAbyJR6h7L4cjM6csjqCL/EIDePLjQ2zML7E234gX+pLlahqU52cfXn++U0Or63DoCP4kuHGl7agEHzJcOMLLigUXzLc+CIHndtrwUxBx3jjSxQXRwh+X8a5iUgOun358pB8mXzJ78s6+dJtMGC9IZtXjio5Lk0nJSUlJSXtSF+YPXI7uc0/lAAAAABJRU5ErkJggg==", "w": 44, "h": 54 },
  N_5: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAH4AAACiCAMAAACwAYnuAAAAYFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAXFBksJzA+NkNQRlZoWm94aYGId5KWhKKlkbGynL/BqM/Rt+DcwOzpzPqgpWj1AAAAIHRSTlMABx0yRFJleoabrLrH1OHw/P///////////////////xM6luIAAASgSURBVHja7VuLcqwgDBW1rus+6xMV2P//y86ddm4bLkJwk+3MHfIDB0lykpxIliVLlixZsmTJkiVL9nLLr+/c5kEXb/dfha/Z0W++uz+xw5898AW/62vP3Vfsrr+/eeCP7B9/yT2uP7PDH4XH9Td2+Ep4XM+Ofi08rm/Y4U+eu88v7PAH8ZuMeyuxjNuqB4WpFlCeJ+0EYNzBkMDP+LQDjCtJ0B8jpDyBZdyVBF336LQDjNtpEvgV3H0jsIxL5HqJpTyLcWlcbwaQdr67h4y7vjrtgOt7zZB2NZpxR5q7x6ddCdJupkm7DttpiAMD465oymNh3AmfdgyMq/FpB4vtQpN26E4Dph2R6yW202BhXJh2t/LFjAspz5t2HIy74NOOg3FB2t2rFzMuTDtfp5GVN3rGVehOg4Vx8WkHx5uBxPX4TsNi3OnVnQYH4y7oToNlvEF3GiyMCxt8H+WxMG5EpxHLuDCqntQ04hl3iZ6rfWkXzbhTtKaREzIuJHOUlIhm3HcVSeYoTYOScSWllGhJ+AjG1erblnkcgnngTbvnGdco2ftk3IqfcfXc75ESLQn/GcZVoxve12mQMq47JQ/iZT3u0kVJieSCkv7HA2dv2oFiOxrqHi/AuAzFdrbXJ2gZmabRmdCsA7OeaLyBs6Wv3ELCH2lEjYfqkJkHaz2RjGy7fzv2YeQtVPCw0dy8fUg6RC02XsuFkUczXTm60a3Yh3LaSIZuBf+W85kiz779rZILu8yVEH5FVB22yLPk3I1+B5Y7IiXVNd674WGnMz3Y4N28B2WFmRIe1h3nnGGVu5UP3pn4cL7pFhUwbWjho/+V6GZDB7/nXwl0SxCG3/WvxLgn8l3w+/b1yM+H8K7ItyZrWni4xHLRzr5fNZBVWQWHzH2/aiB9vwRLDoy8YcVpJgtRwbWmu+nx0FMXvntD1G5Y/+Z9Mr4KnKBDFmXYa7pGbNhofQ84ehk35ZJe7ek2nAUPRh7MJ7NKh2TT4ylXBqc82Gg5Bhyj1SyHz2P0g1z03mrvjDzIeZK02iJ2CUwDjmPKcFIuX5tp3b3T9VabqSnh17CwxthmWvqCU1hjbDOtdUMlXttmyvDdW20mpestbQPRZpIOOBNC2OKbbdcWoaywkY4la7nnK+vfQELSmTGbDBY9zxF3G1skS1UxPHS7qWvkV57Im3BaPpOqMuF2WEzlTiKXSDykI7HLUzjbTiwJ79leMpQ7NaB3SAxLhLnF763Jy51rg7a9PbS2xs9Gnp5a1wsY5BKhlU99vpZt5PKwtFWVcd17A3pjIjvGvUBpxyX+Dszm3rhB/yvyIwajjqC2d9bvTb733Vk3zip0CL16F/be/wVQ787aYZwXpYz5jgljjFbrPA1BDaL2ome8D2C8Pyv8sQMn+rUMoGcl4+ujYx5+bypKppdvt9DF/z0Ax6vLJs+wJgrqA1zeRBZhoqB8AHcqo8A/D1ATvT88FdHgX/xPEIVNuQ/86wqeen17qfLsORN51ew7wvWQi4zERFEdY85wPx1KKuwfZ6ibczAer01VECNDbxRlVdVHcJL79XI61lXJCZwsWbJkyf4r+wCNkKjfSkIBvQAAAABJRU5ErkJggg==", "w": 42, "h": 54 },
  N_6: { "es": "data:image/png;base64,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", "w": 42, "h": 54 },
  N_7: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIEAAACiCAMAAABRRl76AAAAYFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMCg0pJCw/N0RMQlFcUWNxY3mFdI6SgJ2eiqqtl7m9psvMs9zcwOzpzPq7UqLlAAAAIHRSTlMABhcqQVdwf42bq7vK2+z6/v///////////////////4fFq9YAAAMhSURBVHja7ZvNkoIwEIRBURFBBZRfxfd/y73sgWQ3cTJ0ErHSZ9fqMr3fdAaNoqCgoKCgoKCgoKAVaXMq3ei0UTjYFo4cHGOFg+TiyMFe4SDeOzJwSVQOjo4cFNvPDeLZkYNUdQg7R0G8eg/iOVEcQpx5D2LuO4iJqyAelEG8OgriTuXgMH/Z7fkCqiMFUeRRMwENTM38rXPaYOyQH8HzNn/rLCYFcUQ6eBAH4zyI1QPpYBAGozKI6fxld2QMXq0QRNpgbH0E8WwviDWlocViQ/MSxPmraiiPekZD8xJEYTC2SAPTndHQemgMKlIQxYYG5dFIa2gHe0HsGA3N4mAsPARRHIzEhjbY41FKa2j2BuOVNhhDQwMPxrHy3NBEJKuvCsJghDa0rqQ1NGuD8VGXfhuaGEMfDW0g7tCkwYgLolgQNUPBVkObWuLuxHh1QWXmKP1dtolAq4uBMxQ1RDbeoVH/VzriItV4dUHNiVgPNc1Abmhv1bNwXJ6TWO3AKIjUwdkTt5jGO33q0JBwXOZbzXMNox1ax0OBciT9XV28EXVqUXH8T0N7cwYjDwXFFvVwiYgCOo5Ng0hFwVhRcfzP6gKB478o0D7hi3enXKGCiQI6jt9IZmXNRMFpwzUgc6LnNTMdjs0ewN4t4Fj/EeyZKDDBsVbyGbQWcKw/gwzTzI7sM5BbixUcm4CS2szMcKz7CI4ucKw9gwuombG/i5FjmtkX4bhbC44HHI6vnnEs3+GYzcwDjitbOB7WguPOGo6pKPCO4+ZrcUy9KD+947i1hWMqCqzhmNvMnOP4BcOxvE6q3eP4Arko43DcOMdximlma8YxqJnhcDw6xjHqouwex2PAcQfDMfOi/LCG4945jjHNDIfjajUX5fZ7cMzdW96s4XjyjGNuM8PhmNnMct8XZSCOmShwj+MGhWP5onz3jmPXzezzcMxtZjAcl2vB8QuH48wzjqM95nc7fBxHmB9z8nEcRZZ/LOrKAR/HIAd8HKMc8FEAcsDHMcrBojNAOFh2BgAHfByjHKQLDUQecYxxsATHvzos03IDQUFBQUFBn6UfqJrmhRH6gwsAAAAASUVORK5CYII=", "w": 43, "h": 54 },
  N_8: { "es": "data:image/png;base64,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", "w": 45, "h": 54 },
  N_9: { "es": "data:image/png;base64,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", "w": 42, "h": 54 },
  N_10: { "es": "data:image/png;base64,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", "w": 67, "h": 54 },
  GOLD_0: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABmBAMAAACaZcoyAAAAMFBMVEUAAAD/wzD/xy//yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7+dk35AAAAEHRSTlMACB00R1Zlc4mbrbzM4/P/uZp4SAAAAg9JREFUeNrtlr8vQ1EUx09/+NFaOhgMBpPBj6SrQWI0iIhVJPwD0sSOvUPLLiUhFgn+AmwsOmATbyoDYVTad4+075Z7zrn3XbP0jC+fvn7P9/x4B6Ab3fg3kZg9fnxHxLeHo7wDSRZbgA51NWJjpgIk0VyRzBzykJRkEL/YP46hLe4I0xNYoXDBTL2C9rg3oHEHg+GvXcmqC8J9/4sQn38UnbihZk5D/W4GVcfQ5RgIT72yEfHW/2+IHxE0HQt9RdBJLBSllw5iocjzTCyDasYvCbHQgkrk0ctiYklCCeJSs6VgjUBbAND7LoqeEVCWvKjd1KmAQ5Pmg1rk3DnXRATsRVCFQ+YDpfu+xHolGVg6rMTM7DGTq4OEWmXpt/QOKXk4AjBgQpcaMv1tcgfKulVNnZ8AMC9qycysWzQCr1SN2RTqTZPhyZgaG1o3SebColG0YRkgbfNyjVWFGK5HjOrMA/RZ5pBIaPDp1ZD4oQ0a5g4QS3R2m3ypZOVE0w4vcChaWBNiyLNiF6WrYqfQEVMHuVG60Wr+BYZ4JjxxrVU65I4NlorfYE/Rnq/6JXkWZjhjqQGPOvxhP3fmMOtdvJ4F/fvZdCtXhR9o2v89jPFcmadDyQGRm8Dx2WjQ62LDmj67U9KW+qltfssMCe1qR15FQ8zR11XbfZXaNeUc5hyn2mDxpn3MvV6vd0/bbsj4Bk9B27WGB92zAAAAAElFTkSuQmCC", "w": 24, "h": 34 },
  GOLD_1: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAABmBAMAAAB/+w9eAAAAMFBMVEUAAAD/xyz/yS7/yi//yi7/yS//yS7/yS//yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS4chIABAAAAEHRSTlMADCc3RlxziJiuw9Db7ff/N56fxwAAAU5JREFUeNrtk61rglEUxtX5MU3C4gyGxYUVYUWQBZuwMDBNjEtiW3TZos0y0H9AxD9AhnYxqGngm7Zq1PmxO3bPGdx7H08YjIHoE88vnPc5v/f6fMccVC4e4zgM5J89tXKnqepQfWdpDs8e2p7ivP8M/dnqTBmZ0Pi6N1d2+gQqyk2dQBNAmRaM3PnnrQZBzwXbKw3C7mq1puKnsOKDdscALAhcApgSyAEYECgBaEn9uHgH+hXJDBTfZjQIQfFNUoMIrGCxUQAs9hwAi00DYLEF/SE7ilfUa+PGOj0Xv0u6py8bP1UMxeLpWSyefm3+0SUUS6mhWDz91HwUI+yH/1zLAFbxugGiKBaLs1gszmIp9ygW35T1YpsoFt/UROo3kPqZxS2xT5LYoiQ2I4jd/J3YN0nsWCre3V+xL4LYE0lsSBIbkcSKxRO/FnvMv+cLeECmeshwHXMAAAAASUVORK5CYII=", "w": 16, "h": 34 },
  GOLD_2: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAABmBAMAAACNR1r7AAAAMFBMVEUAAAD/wzD/xi//yi7/yS7/yS7/yS7/yS7/yS7/yC7/yS7/yS7/yS7/yS7/yS7/yS4+7uZ5AAAAEHRSTlMACB0xR1x1i6Cvv8/d6vP/4Ze5cwAAAbtJREFUeNrtlr9OAkEQxo8DDrGiNNpcZaI0PAAmJhbamPgCEv+UGvUNiI2NDfYmqImlUeysSLCXQimsqLAh5joFwRtzkd3b4WaYxMripoLsLzPLzHzfYllxxPHPwl49ffIA4P1hlzyfPw9OR/FaiJ7fAIrBxlj+PRiPLxcR6xCNFiIOCcLfMokqQcCbASTqFPG9HBLJNkXAZUikPZL4CIkMCcAgp4ksTfhh1+ZoAo4mNiyIC00cMERNE2WGeNTErUTYTYZ4UUSqLeVwGAAaipjiiDtFTAffuicrVmIN16soogjQ3fn9uIgIvUMl/zpHXdrXC7K/HY7Z3KWhS6nGJHqk7MzmdSgCbVuNImbp9TDCnPKwQACOWeSTSoFW6Z4AMpygtPSQOKkieTSUY6IXaLD9XLRGWUqBB9+Lpkg1eXuhVNWKAgtY9QWhBpz9ocaMVMOuSq3ISzXwNYka1iZKcSUsFgxc6ZcSbup4gr2wNteQUoRWyXmp1hPrYXpDilwKJQa7zhHqYUhz94S+ZJRaUFmW6AgvC8DziFhiCWVAJZaoTHissdtWOUC9ggm2YcrEkm22pZbU0l78py+OH/P5KmTutwxJAAAAAElFTkSuQmCC", "w": 22, "h": 34 },
  GOLD_3: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAABmBAMAAACNR1r7AAAAMFBMVEUAAAD/wy3/xy//yS7/yS7/yS//yS7/yS7/yS7/yS7/yC7/yS7/yS7/yS7/yS7/yS4ID4IQAAAAEHRSTlMACh0wRFdqdYWVq7vP5fP/kHUOOwAAAfJJREFUeNrtlj1Iw0AUx9O0Wr+GDHXrkEWcBFeHQgfBSajgJpTOLhXdVHBxcdH6BSJCXVxVREEHKX7gIJYOVUGQdhIXtVtta5KTau5yl7yXWwX735r7Jdd77//+iaK01NIfU992/oMQYr3fzkDL6mSZOHqbdq8HJvj1po5FoL9APLrigbayFyDWFEd0EEgNzSG6QIJkHCIKE58OEYMJM86IJEyQQ0asIMQLI3IIUWcFLSCEQc8bLCOEOUhLWkEIK+5b0qZSNtEtJaIYYCVsYhQjWFHTP7/OxjUlMicSuk1kCTE2oBYZTklPmBXaK0BN1fya0+YQT1QpMcbZLczvUoSGIgp3n1OWL0fKux6cB1vr3d9WTbgb6s2lQABmdv2NtP9EKYpy4CXEaqheq5oJgQCM+CoWotN/9EGbuTaBbPYgEsBcGrpAFPzjA5m6oqxvzGH4TNUlfSOkARisd19GiMEKEsKpKbGJnrpGrz3pSDhXWdvNPcoElnninrvLet4a1hR15Fw47YVvpDe1K8kfZvUYStB4SaJEXRLpTvNzKJFB58SV2CEs0tm4hGWbAJNk64uOdQ9GHNFmDmCP0CXvQGuVGWIBJq59g4UQ8silzxBUjxshnoI77mwx1z0pO1vi1091aAYiS3el3w+gRa31Ofhf9A2CJnoBR3YzqgAAAABJRU5ErkJggg==", "w": 22, "h": 34 },
  GOLD_4: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEUAAABmBAMAAABvm0GCAAAAMFBMVEUAAAD/wzT/yS7/yi7/yS//yS//yS7/yS7/yS7/yS3/yS7/yS7/yS7/yS7/yS7/yS5iTcgzAAAAEHRSTlMAByc9S1t0i52txdLg8Pj/3i2bBgAAAYhJREFUeNrtljFOAlEQhgeJC6Gi1NhwAIq9AAkXMDGxNvECGE8g3AA9gXoCYzyACbGnYLWlo6UUkGVMhOXt2/nfDLXZqSi+fOR9mby3ROWU89+n8sjZpBcB5nSP8DoOaIaO+Wli5sQhvLQ1/G1r+NPW8MjW8JOt4YGt2VwjxtfAzHUP4XXL1PDK1vACMHcFZiaR2rzAJLYGZBYakFloZGapkZmlJu2aGplZakRmoBGZgaaYGWl44jM3AClkjpxmMw1kzmm+xvuftwFNejnFmXOaD8enMdasuzWcOad5owbMnNOsWtSGF0LPaZ6JOihz5IIsm/k/nkDNAxH1wZLlNMEl64WR7PSaJjv9mYJkS9bRmJmyOIXT9zXmdcu8aMz9H3I01pjtklW1o++uw2iuJYzh7ebN7tVpHJCwfUDCc41JDsg8gpc2ug4r7xqzvQ6rWmb46nhBB/gprZtPlx9U3Kkkg8Kni4iujKeruJOLADPUny6xtwlGvL3FXwh0PLW+EIhqbGcupxw3v97fNGuL8QFHAAAAAElFTkSuQmCC", "w": 23, "h": 34 },
  GOLD_5: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAABmBAMAAACNR1r7AAAAMFBMVEUAAAD/xDP/xjD/yS7/yi7/yS//yS//yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS75pTX4AAAAEHRSTlMABx4sPlNofY2btcze7fX/vjbX5wAAAaZJREFUeNrtlr9Kw2AUxb/WP9W4dHLJ4iNkUhAHfYBAEAdBEPEBxCewfQOFDg4u1amgpYpjhi4uDtJFFCvipA5FMqpNm0+kmu8mnts7i7nzjyTnnnNPq1Q22fyhsTWcd0O4mLg2RAkTZ4ZoYGIvBvItCEQbMTEWQKLnxEQBv6RrPsPCxJshFkSxW6LYXUmsakpiRx+x2JmYGA8ksZOiWFsU64piGe/LkveRB72vwpDSdWxDgnjfX4SEBddIh3jf933f319KE+u/ZFw6SQJ4H3oJAnkfOoxYMzeEwN5HZdH7F0NMYYIsjzkFfThkHYN5ktJBYso0g/Eo12SIOEHMsZCDYo6F5HRCS4T1EE/qaSCzuTXuGgzSkIhE1ZBy4AgPESVk7oHHfEdY/Elpr2JuKwDOjbS0bm9+P2IHFcygsDu1laKarcOCKbBLPx2eY1IDtpYC5HLEh1DpWl8IlU5KnctxKOb4WUk5rgqlb17CLuxcOnxSQczhHynh8G+V8LPQpb07D7R0k9U9XU8Dd04633Mn9DmdCrqB/Orx1Rf1el9bzv7x/Zv5BGgGj/kqxeZfAAAAAElFTkSuQmCC", "w": 22, "h": 34 },
  GOLD_6: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAABmBAMAAACNR1r7AAAAMFBMVEUAAAD/xC7/yS//yS7/yS7/yC7/yS7/yS7/yS3/yS7/yC7/yS7/yS7/yS7/yS7/yS7hPIUBAAAAEHRSTlMACyMwRVxrfY2dsMDQ5fL/syXGNgAAAgxJREFUeNrtljtLA0EQx/MiUbFIoSBikVLQwg+goI02CmrrA63FV6ko5huojYUYFazViI2CEOMbJAhRC0FIYxQfJJ0YY24kuWxudnb3thXMVGH3l5u92f/8bxyOcpTj70XNTCwFAJB6POyX7dduA4r3PrrvnAM+jH0ecO0ADWOEA3YFAHLtOMW6CMCPHxHdEgC+EVCXlhFfKMeuDICkRTRIAbi1HnEjJ6K6R8CS5hQAU4zwKQCjVLAeBZELsCQRBZHVJYEMI5pp+lSxwJ+MWOS2rzryiTvX0gB3RcCdwIcbZf/zhCBe/FmBgWl0V4NhSUFPOdUxdUwgxQScXUcpMD4OOjCJSp5sLF3hpSUvfNBHlPC1hHhV9bpnRKWKgKBGG5ZKe5QE66dJJQEnJrEBujQRNWG2nCuhJozewhWm1YT5vj4bAML2BWMdVW1HFLqyTUsMa4kFbul6NSYQuGXf8l04jhbixBcyfvr6x0RhT4LmNklJ4wIRJBoMC8QIIUzH8SR4w/UJuvSS268QiCriDiIxZC08026JUuOMU+Ilv9AKfDl4iV0E3GOCCN02Ms367fy6dFDbdtkzCbWCcr26xs5IfE7+6XCpjmp9Jxd0FuSotzcPdUXukVtKe+qnBRHSwi9z5twkAmdkqpinwLkweIT419gSZxfnAJLJQ7t0/nHPxtKF8WelpTwM/pP4BcRzIJICssNbAAAAAElFTkSuQmCC", "w": 22, "h": 34 },
  GOLD_7: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAABmBAMAAACNR1r7AAAAMFBMVEUAAAD/xTH/xS//yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS7/yS5Oyw1NAAAAEHRSTlMACBgsPVJneYuhtcTY7ff/5drdeQAAAUNJREFUeNrtkzFOAmEUhBdBUWy2VgsOQOEBKLgAiRcw4QKYPQFyg+UG6gnQExjhADRAa6elpYos2rzfvD+ZyTSGaNypv/Czb75JkjJl/k6uPkkWgbhnxMSA6iMjbo3YpcTQiDoDNj0jDhhRdIw4YcQ6NaLLiFX42AtGvAUiZ8RTIMaMmBtQmTHiwYgaPdjIiL0XRmRG7NNznBpxyIjn8CktRtwE4ly1kgzURX0GSDCfqr9dcQaISJR39Ej0n6cAqHjnNxkgouOuUkB0UfPRI2M0BJ+o43UTEG24WLrvEQCibX6r4XMM1fDJoRq0tQ4gGlKNvlJj53eoUZdqtJUacWtD2RpSoyXVyJUaNanGkf+JVznou20MeqJaK3py0Ika9FQOOlOD/ki3MeimGvQSPXLpiWvVGlSjIdXoKzV+YtBl/m++AOpHUDMCl57XAAAAAElFTkSuQmCC", "w": 22, "h": 34 },
  GOLD_8: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABmBAMAAACaZcoyAAAAMFBMVEUAAAD/wzL/xy//yC7/yS7/yS7/yS7/yS7/yS7/yS7/yC7/yS7/yS7/yS7/yS7/yS56f5auAAAAEHRSTlMABxsyRlVrfY6dsL/O5/P/XYTZEAAAAgtJREFUeNrtljtLA0EQxzePi4pNClFRi3yAFFpYCAbSS8DSRvATmICdIlpYBlTsTbBWIoKKIESDWNik0KCgeJ9Ar4t5XUYu95rL7O5drZly+d3czsx/ZoexgQ3sz1h45fRTA4Du19NGnI9E8gZgm37EYxZU8NordbYExAi1CBy78DITGg/qzHrCKgHXnn1/ZrhKIEdVAQQHLjQlYuDFhfaFUNNhoqoQci81LWSgu2xDWTEEOYsJVSXQrgXFNAlUtKBRCACl8OFlYuyYB+2gsxpjTFE5d0LF7faCKVMIF64T7ytAd43mu9E7KSClp60MIOf1/rx14gJI0WiBhxHUMg6SHKkM4bQcMhbGwZ0z+juA971tngiiktK1HIGLJYfUW/IXCmPr4r+5fS5Wb8XtFUUN0JqRqr8jtir6W8NlYsIU6Mv+jgDunRtJclm3oaSkVdo2VJBAujXpFFln2gqfwYdXeY07CbLemoc3VVpgLHozLZMUwldqUOWY0Aidx1kC4XvfUciMLkMHCG7yNPmsSEaDniDDuUJ6tU1DaRqKDuEy/ZgQ7lZ4m2PzZ5yOkg1eR09yKOfbmG63yNTkNILsxXDezUyAK0lfA2cSyN4V55UOlSFAa6aEUC3ISMGLgyi+E89CxK/Mg3dN4U6Vx/6laJz44i1Y4S2PM/06IVjmbnvLHHx/3Ii2uYH9Z/sFLdaxi+FzEVgAAAAASUVORK5CYII=", "w": 24, "h": 34 },
  GOLD_9: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAABmBAMAAACNR1r7AAAAMFBMVEUAAAD/xDD/xy7/yS7/yS7/yS7/yS//yS7/yS7/yS7/yC7/yS7/yS7/yS7/yS7/yS4B+UDOAAAAEHRSTlMACyM0RFluf5Cesr7N4/L/KjOdfQAAAhVJREFUeNrtlq9Pw0AUx29swAZmAoJgAkEQBJIpEggkzOBGZjELBIUaS/BgMBPAH8BvgwEmCAkOCGoClgCCBEIN4LY62I+2j7TXtdfXu54lYc/t9unr+/G990pI29r2x2xi910FAOPtJMX7O7SggGsvQz4gfA4e05cQ0FkGZNqs14MPAKjH2Rj2gWNHDDHNA6DhOulUuARsOESWD8CzzAU0W6+ZEQBgZOxEyiICDikRFQLwSIm0mPikRFFM/NBMVDFRt4geMQANXxjaMulnVaBZxAFzkCSEdKmIYKtxiyPXUKA61cw6ImI4LpJDJwn39zfBPhqobR+U2HZPasin3YVrVFPmiRsL6FBQX5jcniwioqIT7JMMACoQUzBjkRAyqWIFsQLTS4UHv9jLAa2lOg0i9KSM0OISDdqN2gaZTLMgk/p4AEGLHAsgqOYiCsguZUCoq5RIiEtqz7oOYc301kwdCy6YeWO2AgtmDVNGRbqCy0FD2XPG+bDiS5bayGkVjMpVigz6k0ULoshJZYXdE2nfeDEFouUdYMrfNzodXjfNnRSaO/Mku2MTrc5Vq1yRmiMHZPWKBouDENIrapuzxEQq/HISnAfZ9smBbIMdSOIU3cqm6yLMlzqzSPmbocYs425uLTJMu7m745iVDO+23HlExdmkF17ZjeJI9TxWZr9HNvplnKPevsK9pR6jUlqLtz8G/4/9Ai+UJXy1KtuvAAAAAElFTkSuQmCC", "w": 22, "h": 34 },
  VIO_T: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEUAAAByBAMAAAD33AEPAAAAMFBMVEUAAABWANRcANJgANJgAM5eANBfANBeANBgAM9eANBfANBfANBfANBfANBfANBfANDAkoXEAAAAEHRSTlMABxAdL0JedYSctcbg5/f/Nr8J8AAAAUxJREFUeNrtlE9OwkAUxkEr4I4tXbGHhQewSS+g6QmoN5ADkOAR4AQNJyB6ARLdmrjQJQkbuu5K/IOAybwupn4zL89YQ4zzLZtfmpnfe/NVKi4uLn8hBw87e7ahYryMYT5OFFNjkN17UzENjnml8/gcsyIm4JglMT2OuSXmkmMmxCQc0yeFM46JFHO4YJANKTzifrNuK6bOMW905JZAYYdjUmLOOOaRmFigcHBPKSiY5x+viusY4HUg+mhfLIw+2mcLk+B14HXoo70xM4XRjsxMYbQXZkYf7TYyM8e4NZAOPjyIRHOMWwMZ4sP7mqqu+U6geWJmvN/QHJoZH/sN0hVoPsd+Yzf1J5qn2G9s19s0Z9BvkBr2G0Tv+o1Ac95vkFN9UwWayyqEJ4FmSSGMLZtakmZJIUg0f7d3VwLNaUm9e73/3m2V1LsuLv8nn1NvYOR8y3jkAAAAAElFTkSuQmCC", "w": 23, "h": 38 },
  VIO_S: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEUAAAByBAMAAAD33AEPAAAAMFBMVEUAAABVANJeAM1fANBfANBfANBfANBfANBfAM9fANBfANBfANBfANBfANBfANBfANCOws+3AAAAEHRSTlMABRIfMUVWZXqRoLfN4O3/l6tGMQAAAgBJREFUeNrtlrtLA0EQxi+JibE7DEbRRgU7i0slKEqwEhGNlRZCFCy00SjWPkhvFMVGJLHQSpBgIVYB/4EUFooQUqigiNgoPpLLSBJzu3s3k00pcl91Bz/2ZufxzSmKLVu2/pQaJ/YzAACZi9kOnGg6AE7PK6qFcEyBSYUjE+WMg1Vf4ikxBIEPgRnBEHjjkWYUgSvplwCSHNOCI7DOMYsEM82QulccKQQZ00Yck29nzBrB5FienWmC+WTH1BMIvDOmm2LuGBOmmEvGmJOcqaQiQYR8HlAUxTeZKj5HWAZ55KFSwZ4sQMhgPHgVXXFdM14aiDAd8ypeCX0ZHYd+8VbXGsIMmK6uR63MmCV3N5qcgfy4nAF9RmRG0fbSqt2rMn7CHBOdus0zXqIJ+YOoqQjxQ3oq7TAqaNE0PNLJoUc5yDNuPOqIkMY+lNkSnW4BYxI1OGbSVHxXXM4ojlULc2j18GFJPGVzTRNu2MlHvom7YXiHjzyLFj4GZypuIcYoFxvjUUPbxKhpyVj03d9XP+qGrnI59eOi7XSlUDd0I/Zl7kMvkDLS00oibBGQvgvfKmUsTPdyb4YN0puRneNIyT9FrhxuBVKzzjuChzpmSeorxkqo4k853unwUphstRdqcF6/JUNPAetcDQlUPqqiW8U3d1L6DXu53Ru0f0pt/Wf9AJkpmf+XbG6yAAAAAElFTkSuQmCC", "w": 23, "h": 38 },
  VIO_E: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEUAAAByBAMAAAD33AEPAAAAMFBMVEUAAABaANZeANBeANBgAM9eANBfANBeAM9fANBeANBfANBfANBfANBfANBfANBfANDPv8+FAAAAEHRSTlMABxQiM0Nbdo+uv9Xj7vb/+BD19AAAAUFJREFUeNrtljsOAVEYhcdrKLVUeo0FkFiB2MHMDtgBO5hYgbCBSWxAodBIFPQavcp4P6p//Df5j3slJMQ99ZdJ5rsn517HsbGx+ZW0bijrmAkgMyIk0YdMj5jkGDJtYtIbyDSJcSFyqRCTg8ypREwRMoc8MVXI7GI9HmS2BponBpoHseYQMl1iUnPI+MRkIHKtE5M1UFgwUFjmX5/xTONfr4li1XiiWDUdxixkRGnqSGaUpvZkJr2S+qvG1XYZN/XRZaz5cRCqZvkgHKeh7TJuKlceaLuMB2EANItdfjII/ns0n5lmNAhHphANwh40lSf6gOZQrxkOAtOcAWp5skAtTwGo5SmDdvLUgFo0CJHBIFyU8Rm+6erqioMAuuoa7G7uA7uLutqATGRwdS1feiGEes1Prq62/ur63heCjc2f5Q5XzQWP98sIRQAAAABJRU5ErkJggg==", "w": 23, "h": 38 },
  VIO_0: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAAByBAMAAAACIoq/AAAAMFBMVEUAAABVANFfAM5fAM9fANFfANBgANBfANBfANBfANBfANBfANBeANBfANBfANBfANCQ8cSnAAAAEHRSTlMABRIhMkNTa36ToLbI3O3/7+51bgAAAg1JREFUeNrtlj0vQ1EYx88tpeNNvL8M/QAGBgkS0vgAGFnQTyDSWERy+QRYrI3B3IRZGqulCaOhAwNTF6XV3j5y3UPP83LutYr7H29+7Xle/s85j1KJEiX6E3Jm96+rAODf7mVtyEYAfOvClZjhCiB9THNmHqhajFoArgY5cQQkXSGmpyJCvnmg44GsewMatTDQ6pbLKdog2P2BxqwMPMVGFFT0uwp9dgY6OQ0tRkBwqE8rRUF38acB1ENoKhJqhJAXCYXppaqRUDsbH5LucXRIAF+F2kKfnmecOQ7hKjVdVty1wG411nQc5bZSql/It0KhCfPDY1i5Y3rcitDNHRq4J/h+h3jFKdPcCBT8ECWnO46goC1pwTso8JarVMaEzjVkDk+TVmBbW9WM8522QJsemadO2uvrce2tkfp6JEbWuxulVInbGSdzQmJ809AkSYbFGGjJ7Aot+Kvi49N2leoFDqEQGjQRDaXpAEvQGG0nMq/ObpXaMMNGRaXK1LwI6nwZc5wNOYLgMhgx9EfvfMQ6BXewyO/xmNsCTllNbNcqsg5X8zc32CPvE9eRMPbslssKPaASXSgWgHbY9thFpdd9Nr34B4rMufwe0ovVzD9nPNJbFgjtBBYjkO1iU3x3yJ7SI/Svk6e7zBCrlZ/nW9EQ2VReZqT9KnVghlNwLavawHq4zD2cLSerbaL/pk+ZO8k/P9PBzgAAAABJRU5ErkJggg==", "w": 24, "h": 38 },
  VIO_1: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAByBAMAAADnvE/TAAAAMFBMVEUAAABZANRfANBgAM5eAM9fANFfANBfAM9eANBfANBeANFfANBfANBfANBfANBfANCs+4rQAAAAEHRSTlMACBksPE1hfZaotMDU5fD/yfINrQAAATxJREFUeNpjYBgFo2DAgVCoAKYgo2nV/f/f0UWFM/b+B4GvKPrduu//h4LHcP0qGfv+I4FDEGG1nvf/UcFEiET8f3RQAJGox5AIgFgwH138nwFYguk8usQfBbAEM7rV/39CPM6KYQXU4+wYEl8gEtIYEpcgEroYEhshEv4YEg0QiXwMiQSIRD+GhAPE4/vRxf9C/Md0H13iN8R/LBgm/cDlv28QCUlcHtfBkIBGrB3YIcgSC2ERe7NUESXooRGrJIAe9AFIiYodM2IhQAozYjGd9hM5RftjRixm0H9BlujHjFjMoN+IJIES9A1IEixYIhYM2DAjFgI4MCMWM839RvafLmbEYuapb8gS9Tg8jpKnDiH77zxmxGLmqQIkiUETsV9xRexjXBF7CFfEThwsEes/pCJWkuSIHQWjAAwAlhGaXefFxk8AAAAASUVORK5CYII=", "w": 16, "h": 38 },
  VIO_2: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAAByBAMAAAAVABp2AAAAMFBMVEUAAABZANFfANBfAM9fAM9fANBfANBeANBfANBfANBfANBfANBfANBfANBfANBfANBcoAkVAAAAEHRSTlMACBwsOEZYcIGWpLfQ4Oz/oQdBxgAAAatJREFUeNrtlr9Kw3AQx/NLrH+2DCJaO+igW8EHUMFVELsLVsFdHcXBPy9QfQCRTo7iA4iID1BwEVwy1MVButTG1poToUnukruci4vku5V8uP93v1pWrly5/kxm7uDWA4C3qxX2+/hhCyI9uenvF0DUm0nYX4WkutRKGdJ6IMQ6QwQLmDhiCHjBYVxzRB8FaxocAecx4bRYoh0TBRbACY/yxFccyDRPwFZElATiOCKWBeImInZVoqYR5k4g7kPC9jQbQ6ARwxJxFhJjP7+ed2YtM09buIcK9jqY7klCVKKCBacuNwdxXzbQeuBZ+nS5rcGEz64dLl6TI8i01Tliik0Fq6oF6uAOdTgTS6CEURDmOE6VLOc7Y6JImrKdBmzSWD+diaHzvJ82QRvfSZuwyTgHTD03M04U46On+eDCXNN8TGg+TE2rZlHzQcPkBmeRmDhRBit58bNuVFs7t/D4+zPneNqpLINybu2GAEQPkHSwoT/I2lxKRFhaKVWAj+yXBS3UiEg02b5zF7skEnWl5PG1rYpEJeuxxiXlH2tSUqkr0LW0kvr5n75c/0nf8R8eSnZPR2sAAAAASUVORK5CYII=", "w": 22, "h": 38 },
  VIO_3: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAAByBAMAAAAVABp2AAAAMFBMVEUAAABaANBfAM9eAM9fANBfANBeANBfAM9fANBfANBfANBfANBfANBfANBfANBfANDTompsAAAAEHRSTlMACRwqPFRrgZSmuMvg7PX/+fMQigAAAeNJREFUeNrtljtLA0EUhWc1PsqNiKhpDFhaWGkViYKiIGpEBKso1uID7IQgiiAW4i8I0UYQDSLWAUtRbCzsbFLZpEmiySa5ksSdnXHunakshD1dyLeZmXvmnCxjvnz5+jN1LZ88A0Dl8Wgc+9oauQFPbwpjjWZAUm1HBrqToGhfBFpeVAAqUYEIAKai7RHtKAELHtGHE1mPCOGE4y0TwQnY4sQ8QTxwIkEQBT7QNEGU3I1YGTBstfWdICoD2pHW7XMH32Ek+imiOqwfqbCPsfqnj92wzYLTOZEou2eJA5Ri2IpffKS1A+6RdHJ3ptZVjLhurv1WmLput1goenH3BcWxcYixmUGtJb3JS09j3pxJREjjSlNz+kQxxjZVIiUfIk0bS17EV3kQbeo+ozKhJteRF2FDusBRuSzLhz3V1weRupTJN7FgiEwVRALNVBGr7Q0TId90lGBJhFgkLc67k7i3iVNnue3OOq+rWcSYxlPVy6WwzazBPWym7UBqVVvpwlUn+4e7HyGJgqHSvWpImDZKVjrfBvofKMUlkDMsgiTpR5+uE50Usc0Mlc5/AstaY+Ix03/gubZYAOBOuFQ9WNgupMRaK7+7xVlTWnbqWuymQxvLQHDy+Kn5AjRh+6+Dvv6fvgHSUmGny54XiwAAAABJRU5ErkJggg==", "w": 22, "h": 38 },
  VIO_4: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEUAAAByBAMAAAD33AEPAAAAMFBMVEUAAABXANdfANFeANBfAM9fAM9fANBeANBfANBfANBfANBfANBfANBfANBfANBfANCsWsWeAAAAEHRSTlMABhQgN0xecZKmucbb6PL/Qzf/SQAAAZBJREFUeNrtlj1Ow0AQRtdhHbl0BSI0OUCKKD2SD8DfCXBuAJwAOEFELoBygghxgEi5QAro06RPE8Dg4EGK1157d3aGFuGpXDw9az+NZkaIpppq6m+WdwtFffcdzEGJQNp1aK408xnizL5G4IPXwBuvgRdeA0+8Bu54DQx5DUQYU9egMbfrmjRkNZDwGnhHmNhgNjbiGwgWs6mBCa9BYr60GCtmf20xEa+xYkY0XyGrsWJGNFbMiAZWvAbmdeYMQYyYpdZkC0fMFc3rtPy8cGi2g9KTRQ7Ns+a3XVyT9n085opmLAI05oomCUUHHQinWnMvRA+LWS71uAmrP56jmhuzqSNL42yyEzdSvF4uCEa9/pBAiibrUcyKaBzj9THFPOTMiGKu8xk5pZi8yVrU01WEck0wauu0qV+prRP8IsIOxahxeEwxahyeU8wEHdrYOPQeKSYfh60ZgWTY1pHs6jICjXAm4FaXEOKIW11GoInj0IiZ1WUGunEwI/ZCEN6MXF272ltyF4Kx44bNPdnUf60fkagqOb/Gkt4AAAAASUVORK5CYII=", "w": 23, "h": 38 },
  VIO_5: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAAByBAMAAAAVABp2AAAAMFBMVEUAAABZANFdAM9fAM9eANBfANBfAM9fANBfANBfANBeANBfANBfANBfANBfANBfANCSBuVQAAAAEHRSTlMACRknOUhXbn2QnrbO4e7/9+v/ugAAAbNJREFUeNrtljFLQmEUhr+bmtZkSATWEEFbwXVsKPwH9Qsqx6ZaXFrKvbCpLaQxl2hpC6k/EJRQBOHSJuFSWXbtCzO/83l9zz1jBPdMDg/nes573vdepcIKK6w/qUkN65WIeUzcELGMiTMiiphYN4BTgcCXa4hIDRKfSUPE8EPe6W8kxGGZdVwRsYSJYyI2pWFVSRrWuZaGjYrDxjHxQkRaHHZOHJbRfkXSvu1C7XfhkQ7VYGerLO3b05BIwDUyVvDK5fJJfsxPLA6Mce5rtTY4acvtI5D2H3YXrH3VIiINaefDWJUnIkYx4dHypjChCwHr6NZt0Dp+qmmIHYYwGjmnDGF0Zsyitc4GL8zaWYwDjG3jj6Z83cDNOgucMoQUJaI/arIS0XYRYfvT6+10w7KIYx9kq0eUvBxFTQMo1zHtfeb39yoKmK5p6/mZpErtw4CJsks/CM4wax1pLR0Qd8f6TYh0rS+lO6ZQL4p3XNGCKYe4O94SjE+ycca3EntEasG9AwvSJ0FVCa+Fph1zEw0hB5VKHfmBu4HkHt+z+9RzyAPO7PZF5xifHw4z4RdfWP+wvgES7oBpled2rgAAAABJRU5ErkJggg==", "w": 22, "h": 38 },
  VIO_6: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAAByBAMAAAAVABp2AAAAMFBMVEUAAABZAM9fANFeANBfANBfANBfANBeANBfANBeANBfANBfANBfANBfANBfANBfANA7SV3fAAAAEHRSTlMACBwtOkpZcYiYpbnN4Oz/+2ZplgAAAgRJREFUeNrtlj1LA0EQhrOJQexOQvAjFrEWJXaCKLFREET/gREEQdDE3s9CGwsNYiUSFVsJaUQrUX+AoKCiREFtJY3fmoxcks3Nzu7eVRbCvdVy+3C7M/vO7Ho8rly5+kvV9m5kAQCeb5aaVfOBaUC6bqfzrB9EFRYIMAtUhYgAzEkA/BgYmJQB+MJEiwKAdwQEcyriFa2xogLg0SIalAAcW79IqYltp19Awi4VRUU5UaUB8mFONGmIb8M+VIBPp0XgjRMheqLZ+9LghRNxYXrd9BYLjOcAzvk2jvDmKr7yzkCmPPTj+HrQWXXOl0eNyjSb4sF2Y8ew4PId5G8XBaOjlD8E03y4a9mLnVnEDVrwsoL4dPk64US1joAhRSjqpLdqCV5Pg1qC5zSuJ8rFkNITpZITzk25Ee+9noCYrcFMzdsnjB91jR2RsasEi2hzJIaFTwdjmxKBS/bKrMIuQrA0OkuDhr9FHHYueS5BUpqRyidGPLgqEVFCxOgqxYbrl3zpI6cvE9Wk4cpEK2mnOPokbZwZWk9PtDgSksXWDNYhtUKcQaqPkpHTeuLRsVwWpP6i6cjOhe3XEklVrxTuyUrb19X+RaWP1Wn2GXG6wU5RtwyB012s3OuI0JzrZWCHPBoGHACPh02IYUzJbxfWgWyyH1a+f1jfnvk2yB6OGu5j0NW/0y+V3ArF+uVw6QAAAABJRU5ErkJggg==", "w": 22, "h": 38 },
  VIO_7: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAAByBAMAAAAVABp2AAAAMFBMVEUAAABXANJdAM9fAM9fANBfANFfANBfANBfANBeANBfANBfANBfANBfANBfANBfANDBpJGAAAAAEHRSTlMABhstPVFqgJirvdHi8vn/+2+DPQAAAURJREFUeNrtlj1OAlEUhUcRbOkUKvqhYAGSzAZEdgA7UFdAXIFhBcQVmLgBEliAhfY29lYj/2rzbvJuck5OY8bEvFN/4Wbe+U5ClqWkpPxFrr9JFkbcM+IhAEePjLgJxPEzI4aBOGHAoReIBiN2nUC0GLFpBiJnxMo+ts+I0ogRI16MmDDiyR5sxoipPdicEeNA1N4YUQSizoCtPccpI17tU9qMuDWiq1rJBupF41zGxB0AnGz7DiCcKJ/oSBdZ7I7Ezh8KQDhfV01A5Kh5d2SChhDHdbxGR1pwsXTfYwC4bW7RkXOoRpwrqAZrbSdbg2pcSDVmSo16JWp8KDXaSg3f2lC1tpatQTVGUo25UuMs/on3KgZdytamqrV9Tw0aqpFLNeJBfxVVDFqqsZFqLNGRgVLDtQbVaEg1fnvQZfo3l/Jf8wP0KD+swt4t5AAAAABJRU5ErkJggg==", "w": 22, "h": 38 },
  VIO_8: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAAByBAMAAAACIoq/AAAAMFBMVEUAAABcAM9fAM9fANBfANBfANBeANBfAM9fANBfANBfANBfANBfANBfANBfANBfANCZCgV+AAAAEHRSTlMACSI2SVdyg5WiuM3d6vX/1iyBPQAAAgJJREFUeNrtljlLA1EQgN8mBttNiBI1hYWFoIJWCkIMdunML1jtLJRoYWEVDWIr+AdCgn1QLBQCQbFT2J+QIvZpXI9cI0n2mHfutspOOXzvmHsICSWUUP6EaAv7dRMA+q+Xa7oEyTXBk86eiJlqAC33/GWLwMkLS6VAIMc0kzRFUIe6SiuCUCoYmhEz8I2u0q4kEOx40LSMgVsPMqSQ5TIRUwp59qWkDPTnHSgjhyDraxsyL9JUQLs2NAkBoDmsLOnxQxG0hXTPrEecPxWQxatDRZG3TquxAUUBGNh+0tDtH+zVPdvj0bana41OlT3FjwzCfnMCPIG++cmG8smGokg3yDNROiL8cwAP25uiJFBk0/h51k/y7C34ZxMhK/LXdOKfvefEvw6o0qz5X0SWZK+9B3gNem49kWXw/7jKl60A5QtfAfwNXT1AZTpJQL1WyjWFscPNokqItm7yEE7DsVuSbQ7CnrR4S8ZQjM+wDAfh3nzGQYNR1ZM030AMLngZDsL1a7dVg5sRMT4s2BRreE7Dx8b9g2pFcBMniQNgWhohpKzql04+XSmhrH+iuDPDUEFWgInhzs20grGDop4GbidQZW/Fb4zTpTkrhe4CFDm1OMjaBbX0SOZmlV5TIg0Bc80uRQkuFbp5wQq2Qf2+d6FLlrnT+sitb48nsm0ulFD+q/wC3Q+STgPiOlkAAAAASUVORK5CYII=", "w": 24, "h": 38 },
  VIO_9: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEIAAAByBAMAAAAVABp2AAAAMFBMVEUAAABbANBgANFfAM9eAM9fANFfANBeANBfANBfANBfANBfANBfANBfANBfANBfANBesho5AAAAEHRSTlMACR0tPU1bdIqgssje7Pb/NADWrAAAAg1JREFUeNrtljtIA0EQhveiRstLjKixSSdIiqTXkDS2PhrttBREoqWIaJDYRisLkWBjJUg6u4CdGDlQ+xRGsLOJ5nXJyL335nZvKwvhpsvlu915/DNzhAQWWGB/ZrGtWwUA1MdihPW3NFsFx25kL3AILuumERAqA7Juwn1CCTz2Q18k7QDD9igizgKg5RwSqjIJWLaJeTYAD/YRCodoW9fMcABQE/xITds1iBEuANeCSwBeDOKITzT9I9ESrxNjfABaOpGknnymyTitgo5O5KmCaxkaqiNCunMenOuvlBBBvWKmcAkRYaoMRvQZ5Om08/ud4DNaKKNmsTecJ9/ozArBnjbRG2cEB/eKqlLxVKGCzmzoxASuPtVJaooQMqlgBdG9pl6sXXnFXvYpbT8lInqyiOjIAg2aAtoAkUwXQCT1uA9hJDnsQxiak6ogakofV7MGMQ3C1ufmrGuNjyn/hHEHoZ0wPGJ6ike3OrJtj/MoRRy7tsJ+DfpPxQjt1CDLXBAlRiiL9Pie84wXTSCdnA1MeetmNND9qraTpNiBK9hNizCdrz0zRarNjy9OvhrW1dx5W7CIMd9O8FPhmx1gEkTbJwOiDZYX+MnryrZzBEfq1CIN1VnAB1XNYWYuUlS5R0XLmtktBZeovEtu4AbIJPa0u4KVGXXJpnciM9QbXb+s6W36dJqTg4/BwP6j/QKQ5gvsglU9+wAAAABJRU5ErkJggg==", "w": 22, "h": 38 },
  BAND_COLS: { "es": "data:image/png;base64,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", "w": 412, "h": 650 },
  BAND_COLS_TV: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAB4AAAAMoCAMAAAAZfA1kAAAAYFBMVEUAAAAIO70IYOcKL68JMbEKNbUIS84GYucJMbEJMbMJN7kITNEIUNYJUNYIUdcHYegJL7AITtIIUNMIUtYIV9wHXOEHYugKMrMKNbcJObsJPb8JQ8YIScwITdAIU9gIV9xt4OlrAAAAIHRSTlMAQECAgICAgL+/v7+/v7+/v////////////////////wVEYL0AABUtSURBVHja7d19V9tGwsZhQZM0IXQpSHYaLNnf/1vugehtxnKakhkNoOs6p//8bD27Txp8r7EsVXsAYHWVPwIAMMAAYIABAAMMAAYYADDAAGCAAQADDAAGGAAwwABggAHAAAMABhgADDAAYIABwAADAAYYAAwwAGCAAcAAA4ABBgAMMAAYYADAAAOAAQYADDAAGGAAwAADgAEGAAMMABhgADDAAIABBgADDAAYYAAwwACAAQYAAwwABhgAMMAAYIABAAMMAAYYADDAAGCAAQADDAAGGAAMMABggAHAAAMABhgADDAAYIABwAADAAYYAAwwABhgAMAAA4ABBgAMMAAYYADAAAOAAQYADDAAGGAAMMAAgAEGAAMMABhgADDAAIABBgADDAAYYAAwwABggAEAAwwABhgAMMAAYIABAAMMAAYYADDAAGCAAcAAAwAGGAAMMABggAHAAAMABhgADDAAYIABwAADAAYYAAwwABhgAMAAA4ABBgAMMAAYYADAAAOAAQYADDAAGGAAMMAAgAEGAAMMABhgADDAAIABBgADDAAYYAAwwABggAEAAwwABhgAMMAAYIABAAMMAAYYADDAAGCAAcAAAwAGGAAMMABggAHAAAMABhgADDAAYIABwAADgAEGAAwwABhgAMAAA4ABBgAMMAAYYADAAAOAAQYAAwwAGGAAMMAAgAEGAAMMABhgADDAAIABBgADDAAGGAAwwABggAEAAwwABhgAMMAAYIABAAMMAAYYAAwwAGCAAcAAAwAGGAAMMABggAHAAAMABhgADDAAGGAAwAADgAEGAAwwABhgAMAAA4ABBgAMMAAYYADAAAOAAQYAAwwAGGAAMMAAgAEGAAMMABhgADDAAIABBgADDAAGGAAwwABggAEAAwwABhgAMMAAYIABAAMMAAYYAAwwAGCAAcAAAwAGGAAMMABggAHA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", "w": 960, "h": 404 },
  BAND_DUEL: { "es": "data:image/png;base64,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", "w": 412, "h": 520 },
  BAND_ALBUM: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAzgAAAV4BAMAAACeKmXnAAAAD1BMVEUAAABgAM9eAM9fANBfANBUkhPNAAAABXRSTlMAQIC///YVGPYAAAkFSURBVHja7diBaVsxAEVRj2CPEI/gP4K1/0ylkBSnNBDStL6Szh1BBz2QTuO4Xa+X80nBxmv3g1EW55fR7fpycSxJnLeMXRjncexcpCbOw0UydlUcY9fHeRg7FymKY+wmwHkz8kTq4hi7Ps67sXORmjj+g/o4xq6P44k0AY6x6+P4/O7jGLsJcHx+93H8B02AY+z6OJ5IfRxjN6Zpw8/vMVs7jd2YtR0+v8fkLf0fNNZozbEba7XWE2ks2SJjN1Zu9s/vsUOzjt3YqOk+v8eGTTN2Y9/6Yze2L/xEghMeOyjhz28a4bHDEP78dvzh/yDnHh47Bx5+Ijno8Ng54fDnt6MNj50jDX9+O8vwf5AzDI+dwws/kZxaeOyc1pOMPvNEckzhsXM+nbE7w5noP8iBhMfOSXSDA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeOI4AjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwHEEcAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4jgCO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA8cRwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgOAI4grNI9+N2vVxOcFIdx/Xlp8prDqSjcj79lnNJDNifcz6lqwLnyVflMypwSgMGJzxgcJ5xVb6mAqc0YHDCAwanf1XgfOdV+UcqcEoDBic8YHD+9qr8PxU4pQGDEx4wOP2rAuejqxJSgVMaMDjhAYPzfd/FcHYasI1x+gO2Ic50V2ULnGNylTVxZh2wpXHua1yVxXCe810MZ6cBWwRnzQGbHWeHqzIdzn1DlT7OTgM2D86+VyWMM8938U44BqyIY8CCOK5KEeegEsQxYEEcA1bEWfq7eFocAxbEMWBFHFcliHOnEsQxYEUcVyWI47u4iGPAijgGLIjjqhRxfBcXcQxYth/UZLQzEm/pBAAAAABJRU5ErkJggg==", "w": 412, "h": 700 },
  BAND_ANIME_TOP: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAzgAAAF8CAMAAAA0BO7jAAABgFBMVEUAAABuGNO3hujJoO/dv/Tr0/dmCtFwGtR0INR4Jtd4JtWncuW4huq5iem5i+tlC9LCmOzNqfDVtPPdwfXp0/lnDdNsFNNnDNNoDdNqEdRrE9NuF9R2JddwGtV7LNmTT9+9kO1xHNVyHdVzH9Z1IdZ3JNd4Jtd5KNh7K9h9Ldl/MNmAMtqBNNqDN9uFOtuGO9yHPdyIP92KQd2MRd2NRt2PSd6RTN+TT9+UUeCWVOGZWOGaWeKbW+KcXeOdX+OfYuOhY+SiZuSjaOWkaeWla+WnbeXBle7Emu7Gm+7SsPPVtPPYuPbewvaob+WpcOaqcuasdeeveeiwfOiyfum0gem2hOq3h+u5iuu7jOy9juy+kO3AlO7Clu7DmO7Eme7Fm+7r1vrGne/Hnu/IoO/KovDLpPDMpvHOqfHPqvLRrfLSr/PTsPPUs/PWtPTXt/TZufXavPXcvvbewfbfw/bhxPbhxvfiyPfjyffkyvjlzPjmzfjnzvnn0Pno0vnq0/rr1fowk3LzAAAAgHRSTlMAQEBAQECAgICAgICAgIC/gICAgIC/v///////v/+/v7//////////////////////////////////////////////////v7+/v7+/v/////////////////////////+//////////////////////////////////////////zXhhcgAAE29SURBVHja7Z3pe1tZbubTSfdkmUwm3dOZdFfFmXiTZO0WtS/URmWyjMVFXCRSFCNKFKmFm7iJlGT/6/Pg4J57gHNvlVm22xZp4Fvj8aeu8xNwX7wA/+zDh//6r//6r9///ve//81vfvObP5OQkOgnPnjC4UhAkpD4JeD8DEjyf5eERL/gCEgSEl8AHC9HApKEgCMgSUh8A3B+CiTRGiQEnM8DSUQ7CQFHQJIQcJ5AyCeShIAjIEkIOE+FIwFJQsAR0U5CwBGQJAScoQFJRDsJAUe0BgkBR0CSEHCG6hNJQJIQcAQkCQFHRDsJAUdEOwkBR0JAEnAkRLSTEHAEJAkBR0Q7CQHnO4v3798/vueph7u7u849F+1+/etfy9sUcCQoOBY5ve4dkNOluVaj0bi9vW2K+i3gSBhwKDkPDjhOzVFx10BwbtuEpWq1Wv3P//yP3/1OQBJwvtNe7fGRFJxet6vAIZA0NDh1kwNuqhUIk7v+j3//99/+9re/+92vhSMB5/sC570Dzh0B531Dk1N3/+Fj1SXH5K6vr6+vrq6uLi8fXbHhtxB/8Rd/IU9bwBnCXs0HnI7JNd2SYyCp+YBzY4Pz4cNjsXhxcXFRKBQKD67W8PcCkoAzZOB86PV6NjgfDDgmZ8AxOQOOyRUVOQCOyZ3l8/n8aS73b/8m6reAMySC9KP+yCHiQFf3ah1LHAB0miZ36/Rql+RbqKZLTtXkKgqc01yuTKA7Ps7867/+67/8/W9FaxBwBqXk0P99j+B45OhG47ZJc3Xkpk5zVQSnQnPXCM4VzRURnCLNnR1nIM7oPPb//svf/d3f/u3/+HMBScB5iuBYA1AA557nlCDd4TlVc5o8dwvg1HmuBuBUea4C4JR57hq4ueK5y8PDVKpIjA2///3vf/u3f/7nfy7fSALOU2Spvxz9NvqluYcHb+7+3pvr9X46JwYhAUfiC8T3DJL815f4ghx9PyDJf26JPzVIQynayX9eCQFJwJEYzE+k3wg4EhLfg9Yg/7kkBCQBR0JEOwHnu4lBGYDS6Hb7y93deXOdjjfXbveXa7W8IH2LPXN5td88HsEgbT3rbrPZaFjPsFWreSw3jZub6+tbnquBQbrGc5Wzs3y+wnM3x8fHmWueuzw6Ojws8VwxkUgkLnjuPBaLRs957jQc3t8/5bnszs7OzjHPZYLBjY00zx2trKysHPJcanFxcTHJc4lAYG4uznMHMzPT07GvLdrJu/0WFYaVgvsekMP+qHeaAE6DUXJbA3Cq3OR5A+BcMyJuihAXzIRWOgNw8szkWcgeAzns9eeOAJzDE/bOgZtEnL30wxiAE02xNx0GcPYT7E3vAjjbMZqLBAGcYITm9lYBnJU9mttZAnAWt2kuGABw5oI0tzYD4Eyv0NzyxPj4+D//8//5E4p28oq/db25R3C6pG3qNRGcBmlz2jUEh9acRhnBoTWnVkRwqM2zcobg5OlaQRbBoTXn6gjBoTWnmERw4qTmFGIITpRYq/NhBGc/Z3InoV0gZ3ub1JzMJoITJCQerSI4tOaklpaQnCSrNwocWnMOZhCcaUJndGICyBkfJ3RGxv75n//pr//6b/7mv38ZkOTlfuOSc3+vyOl272gf74DTIEBocAgQZQ0OKS+lkgMOeejn5w44pJHKZhU5mUyGPGANDiklSQQnESePNabBiZpcOOyQ887kQhocUjY2AZzgRjC4YXKrq5ock1vS4CyYXCAQmEdyTG5mxiFnyuQmNDjjJjc2Njo6OjoyMjJivpH+6a/+6q/+8i9/9atfCTiDDI6bfK/AUeS4uceaS45Zk1bgqDVQkzPguLkHBQ6Qc+qWtXsHnONMxuSONDkpt3HsGXBMLuaS436GdQ04bu7OAWdne9v9q9BxwNkIBt1c24DjqgFtF5xFN9cKBHTJMTkDjqsaNCddcNzy3DTguH+NGq9evXz58uWLFy9eNLT6/b/6BUke8dMAp/dZ4Fx7wCn6gpN3NYj7Ex9w0m7J+XlwDnzAiWhw9u8IOCEfcHSv1vnF4My74LiQtGY1ONMfA2fMB5xXBBzM/ejED//7/7mi3a8EnKcXDxqcLm3VdK9mcnUXHNqq6V6Ntmq65NBWTfdq5PvDBcfkDDi0VUt6WjUDDvmGcMGhrZru1WirpsHhrdqqT6uG5JicAcfkDDgmN+n2arRVG7NatQ8fDDgm54Lzg8n98Q9/+MMf/uEf/uF//jejNcjL/fbiAPZqRJDuaXC6ljhQs8UBBxwiDtQ1OESQruqSU2HiAH7kXDMxGslh4oADji0OADq2OGAJ0ie6V2PigOrVmDiQ1uBY4sCSVxyYD1iC9IHu1Yg4ENPgMHFA9WqjI2GT28de7eULIueFNDk7Jrf9BxX/+I+bbkrAeTIlh+ba2Ku1bDm6VuNydA17NbYnfYPgsAFNCcGx5GgFDr058OEUweFyNIKTYWMX5IYNXpIIDpejERwmR0fxI4fJ0e8QHEuOVuAwOXoTS45Hjp6ZmV7lcrQCZ4nmFvAjZ4HmAviR85bmZpGbaZqbRHAmPgg4T02QtgagSpC2Zu6q5rR4rgHg+AxAi94B6NmZPQAFcKwBqBKkL3nObwCqas4Zz6mak+O5E/jIyfKcEqQzPKcE6SOeU4K0dwAaCCR4TtWcA55TgnSU5yJATpjn9oGcPZ4LWfXGrTlbHwScJ6YVPCHLzZe24Xxpy0275c21fHLNZp+5Rn+5Bs8JOBISnxACjoSEgCMhIeBISAg4EhICjoSEgCMhISHgSEgION9JyAD0U24O/Hyu3wFoo/FJOQHn28cjuNWsp94Dg7T1DNt1r+WmCQZp6z9zHQzSluWmCgZpy3JTPjnJZm947iqd9lhuSmCQLvJc4eAgFrNuDuQjkXDYujlwEgqFQh7LzebmpmW5UTZPH8vNUornkvPzHstNfHbWY7mJTU5OTHgsN2NjYxGe23/16tWrfZ5Tlptdntv+4x/FcvPUuHl8AHLYH/q7dgvIYX9wG/U6kMOMabUyxA0zeZYvS0AOM6FdFs6BHG7yzAE4Wfb682kA54gZzo6TEJbJ8wDAiXGTZwTACbNXHQduQrvsVUe3ABx+c2B/TW0WMNPY7rLaLGCmsc15ACfATZ6zAM7MGs2tTAI4E8s0twjcjI1aJk+Il3M0N/tMmTxnaG7yjwDOH8Tk+ZTaNA0OqTn3bQSH1px2HcGp0Z91LyM41OZZv0RwaM2pFhAcWnPKOQSH1pyrNIJDa04pieDQmnNxgODQmnMWQXBozcmFEJxdUnMyWwgOtXmm1xAcWnNSy8tIDrF5JhcQHFpz4m8RHFpzYlMIDq05qt7AagFdK3iN4FCbZ+jZMyRnl9UbBQ6pOQLOty84Djg92ts74JCevK7BIUBUKg445PFfanDIQy9ocIifOZfL5RQ4ZFcmrcGhDzjlgEMe64EGh+wLRDQ45GHu7YX2cJnN5La2FDlBusi2tuaQQxbZljU4ZJFtYWF+YX4ednJM7i2Ao8gxuampySlFDl9kQ3BGTe61BuelyT3T4Pxocn/8oyZHwHlK4DwiOGZ1uo3kNJtNk6u75Jg1aQOOyV0iOcVi0axOF5Ccs7MzVyF4UOCoNVCyOu2S4+Z6BhyyOu2SQ1anXXLMzYG9Pafk7Jh1agecTXJzoGPAMavTLjhLJrcAFUeVHLNObcAxq9NTUHFUyXH/XXPMJcf9a9RwwHn18qXJPXfBMevUBpxbAedJgfPgC06rT3DKPuCUfMA59wUna8DJ/DQ4yc8CZ9cPHFda66xrcFb7BcfcHJjzBUf3aubmwJufBafRJzgNAefJgUPUgY4LjsnduuB4WrWy1ao54LBWzQHHatUUOOT7wwWHtmq65JDvChccq1WL2K3angMOb9WwVzM5Aw5v1ZAc2qrpjxyTm3v71qdV0+CYnAGHtmq6VzO5526vJq3aUxcHEBwuDmCvRsSBjgaHCNJN3as1mDgA5NjiAJBjiwPwkXPiEQfSR2kmDmhwikyMRnAKljgA5JCDIDmHnF2yi32sweHiAJJjiQPLliCd1OQwcUCVnFkuDjjNmlccGBslcl5Yg7PPxYFn9s0BTY6IA0+v5LD5ZBfB6dhydL1uydEIjiVHq5Jzw+VoVXJKXI5WJadgy9Hp9BEbxhwjOEyOTiM5R7YcHYmE2a5zHCuOJUcrcNiQJYzgsIFKCMFhcvQW9mpMjl7HXo3L0ciNjxw9tsjkaATHkqMVOEyOnkJwJkWOfnKCtDUAVYK0NZtXgrQ1S1eCtD0ABXDqPKcE6SrPKUHaOwBNp30GoElrAKoE6QLPqZqT5zklSJ/wnBKk7QEogGMPQAEcewAK5HgHoLOz9gAUyOlnAArkvOM5JUiHeE7VHHo3RMB5sjgNoOWm5/fTHz6WGz8bjq/lxs+aIzcHJCQGNgQcCQkBR0JCwJGQEHAkJAQcCQkBR0JCQsCRkBBwJFh86QFov0PRL31z4HPuEMjNAQknwOZpP/V7MEhbT7Nz67XcNCuVStl6Dsrm6bXcFApey00uV+a5q0wmnb7iuRIYpEs8dxGP92e5AZunZblRNk/bcrO+vraW5rlDsHl6LDcLCwvWT3/E5+bezsZ5DmyeUzGei75547HchMEgbd0c2Hv+/Nkzsdw8fW4QHEZO964D5LA/ws3bWyCH/eGrVwAcbvKsXAE4l8yEdlVQwV5/MaeC/fDNWQbASTOTZzYFkTxm7zwO4Bwwc1kqqlyelskTgps8Y9tqs4CbPNcBnDVu8lxRmwXsasbWIoAzv0lzG3NzsFpgmTwhJldobukNgMNNnvOvIV4FaO7tcwDnGTd5/qBcnmLyfILgUJvn/R2CQ2vO3S2CQ2sO1BtFDqHp9grBoTWnWnCiatUbCELYdQbBoTWnlEJwqM3zIo7g0JpzFkVwItZagdosoGsF2wgOrTnpDQSH1pzDFQRnma0VIDjU5hmfQ3BozVH1BjYL6FrBOIJDa054BMGhNWfvOYJDa87ODwgOqTkCzrfnxqk4D/QbwAGnRXtsBxwKRNUBhzRcVxocUl4uLhxwyHGN01MHHPKoMxoc8oBTGhxSSuIaHFJK4Kd0kRyTe/dOk0Oanm2HHFI2NjQ4ZJENfhIUl9lMbmFh0SHH5OY0OLOkQExpckxuHMBR5JjcyMjrEVxmM7nnz5+/UOSQRbYfftDkCDhPCZz3Fjjv74AcBY5ZnTbgmDVpA47JXWlySiZnwDGr0wYcsjrtkkNXpzU4Jhd3yXFLYteAY3IOOKFQyKxTG3DM6rQCR62BmjVpAw5dndbgmJsDcy45Zp3agGNuDhhwzDr1CFac169ekdXp57rkmJwBR1annz44HR9wbn3BqXwFcFLJZK9PcLo2OHuh0J0XnC0fcNZ8wFk2uUUXnFaf4DR/MTgvBJwBA+eRtWpOr2a1are+rVqFtmrXbq/m06qRb5K8BidntWoZ3qoduuBYrVr8463a/s+1auQuZtDt1XxaNbLGubiw4N+qKXBMbtq3VRv3adX0R47JGXB4q/aDtGpP9SPHpB40OEQc6OpejYoDVUTHEgeubHGgpskh4kBFl5yyJQ5kfMUBJkhfaHC4OIDkEHHgVPdqOSYOIDlMHFDgrFviAJLDbw6okjOftMQBS5COaXDoMREsOW+4OIDkWOKAYscSBxAcEQeeYMmhuR5+5LA5YRNLDpejseTUuBytyGEDmisEh+1EFxGcgi1HZzJpNow5QXA8cnQ8fpDmcrQCh8vRCE6cy9EKHC5HY68W5nK0AofL0QjOli1Hz829XffK0VNcjsZejcvRWHGYHD2HJectl6MVOFMiRz85QdpalFaCtDXDV4K0zwC0Ys25lSD9iQNQVXN8BqAp++YAgGMPQAGcM55TgnSO55QgfcxzaQDHHoACOPYAFMDxDkDn5voYgCpB2mcA+jrMc0qQtgagSpCWAehg4ORHmDf3WTcH+r1D8BmWm35vDtz5WG467f5ybbHcSEgMRAg4EhICjoSEgCMhIeBISAg4EhICjoSEhIAjISHgfMfx/gsPQD/nEPtTujnwpe8QyAB0oCGxkXjo3t3dWU+422g0bq3npWye1nO4BYO0ZbmpXVxc2JabSv70tB/LzSUYpK2bA0Ww3FzwnLJ5Wpab0/1372zLTRZsnrblJhjcsC03R2DzPOQ5sNws9mG5OZj2uTkABmnrpz+UzdO23Lx48fz5Hs/tgs1TLDdPERxGzn0PwLljf8BbDQDnllFSryp/NDN5Vq+vgRxGxHURwCkwIor5PKwW8JsDx8rlyUyeucNDICdLc5mEcnmyl34YVcHMZYn9fVgt4CbPHQBnm73gyEYQVgvYC95bUcFMY9uL4FVb9DF5zjGT5+r09LTX5AnxZonmFkYgLJPnCwDn+SzNTf+oNgvE5PkEyaE2z8derwvkUJsn1BtFDqk57WoVyaG/FXqN4LC1giKAc8HXCvIAzimzed4cIzi05lweIji05hQTCA61eZ5HnTij9QbAecdsntkdBIfWnMwGgkNrztGKEylWbxQ4tOYk5pyI03qD4NCaEx1HcN5YawVqs2Cf1RsFDrV57v6I4PwgawVPsOQ80u8HBIcaH5saHPJbhrWqJoc8fgecK7JDUNTg0P2ZMwccuiujwSG7MkdHDjjkAScSmhxSSGIOOPRhhh1wSOOzs+OQQxfZgg44pGxoblboIpsGZ8HkAgFNjsnNzDjgkBIxrsF5Y3KjoyOjSI7JvXz54uULtZNjcvCToLjMJuA8ZXDe+4DzvtnU4Lil6bFWc7ipmDXpmxsNjskVkZxCoWBWpw04ZnX62CXH5Aw4Zp3agGPWqQ04ZnXagGNuDhhwXIWgA9TAR876uptrG3DI6jSSs7i4YG4OGHDM6rQCR5FDV6c1OSY3OupUnNdmTfrlS11yTM6AI6vTT7BXY+A4vdr7TwPnuk9wFDkPHwdHkdP7NHAUOXdecLY94Gysr3d+Fpwlt+T8cnAmfhqckb7B+UHAecrgfDDgUClV92qkVav5tGpur8ZaNadXs1o1BQ5r1Y59W7XDX9CqRa1WTYFDvhdccFir5oBDvu9dcsj3vQsObdUC/q3aNG/VDDi0VdMlh7ZqLx1wfFq1H6RVe9KC9KMGh4oDuuQQmFoaHCIONHSvxsUBBIeKA9ir5S1x4NgjDuhercjEgYQtDhRiDjpEHMjrXo3AeaJLDhUHgvCVs7HhKw4QQTqlwaHigAaHigP6I8crDoxTcSDikEMF6X1FzvMXVJDe0eTsCDhPDxwuR/dAkGZydBvBYXL0LZLDhjZVBKfC5WhFDpejseSwnehzJIcNY3JYciw5WpHD5eiYjxyNJceSoxU4bMgSwZLTlxy9uLhAByofggjOBpOjseQwOXoZweFyNFacBSZHY6/2lsvRChyRo598KEHamusrQdqauStB2jMAvb6+vuU5JUh7BqD5fN4agCpB+prnlCBtD0ABHGsAeu47AN3f37cHoACONQBVgnR/A9BFewCa8B2ATk9P+wxAx+2bA8CNdwD64oU9AAVwdj4IOINQg/rLPXXLTd82nC98c+BzfvqjKZYbCYk/SQg4EhICjoSEgCMhIeBISAg4EhICjoSEhIAjISHgfMfxlAag/Q5FP2cA+q1uDnziHQIB52nGI7jVbMtNs9m0LTetWq1WtZ5I4+bmxsdyUyzWeK5ydnaWr/DcTfb4+Ni23BwdHR1e8hzYPBPWT3+cg83Tstzkw+Hw/inPnYBBOstzyuZpW27AIH3Ec6mlJa/lBgzStuVmZmZm+oDnohMT4+PWzQFl87QsN8rmaVluQmDz3BVwnno83AM4/I96uwXgNBgltzUAh5s8a2UA55oRcVMCcIqMiNI5gJNnr7+QzQI55zR3egTgHJ6wd54EcBLspR/FlD+amTyTYQBnP8HedGgXyOEmz80gkMOMZO9WV4Ec9oJ3lgCcRcvkCTEXpLm1GQBnmps8JwAcbvJcHBsFcrjJ89VLIGeO5mZ+VDEt4Dz1enOvyKE2z14LwGk2GqT1addqSA5dKygDODfM5lkvITgXpOZUzwGcszytOTdZBIfaPK+OjpAcenMgieAkiM0T1goUOee83ihySM05CSE4O3StYBPBoTUnvYrgsLWCJQTHWitQ4NCaE5+ZQXJirN4ocKjNMzKG4NCas/8KwaE1J/SjE7sCzlMvOFhyurRnd8AhvXZdg0N8z2UNDnn8JQecInno5xocctLmxAHnmP4+pwaHPOCkBofuwMQ0OeRhRhxwyDGMkAaHlI1NBCe4QcrGqgaHLrJpcMgi2/x8YB6X2UxudtYBh5SIycmJSVxmM7kxBGd0ZMTkXiE4L1+8MDnNzY+yyPbEwXnQ4JjVaQOOWZ2u1zU4Zk3agGNyBhw392DAMavTJycaHLM6nU5rcMyatAHH5A4OHG6iZnXagGNuDoQ0OWZ1+m4TydnYCJqbAwYcVw3oLLnkmNXp+Xmn4syZnAHHbWybk5O65JjV6TEkZ2RkxM01XiE5L1684KvTCI6sTg8iOK0+wSn7gFPyAefcF5xsX+Ak/wTgBDeCHQ7Oat/gBOjNAQecmT7BGfUB5yUF55lLjoDz9MG597RqTskhrZrbq7FWzSk5rFUr+bRqTskhrZoLDmnV3F6NtWpOySGt2sFPtmphq1VzejWT29LgkDXONRcc8n3vgsNaNQccT6s2w1u1SQcc1qqN+bRqr+xWzYAjrdrTFgc0OFwcQHCIIN3W4LSYOIDg+IgDRa84wATp8gmgwwXpqzSiQwXpkgaHigO65NCbA7rkkB3QnCKHC9IZDU7GEgcsQTqF4CxRcSCpezUCcXwW0aGCdEyRMz5BBemI7tW4OIC9mp84IDcHBoGcXo/NHTsIDpOjG0gOvzmA5FS5HK3QseRohQ6Toy/wI4cNY06x5DA5+hjJyTA5GsFhu85JBMeSo1XJYXJ0FMlhcvQ+kuORo5eWuBy9ieBwORpLziqTo7FXW6a5BQSHydEBBIfdHJhFbmZEjh4IQdqa9StB2prDK0HaHoACONYAVNUcawCqao5nAJrNZm94TgnS9gAUwLFuDihB+pznlCBtD0ABHHsACuBkeE7VHO8AdGkpxXNKkE7wnBKkvQPQiQl7AArg2ANQAEcGoIMag2i58c19BcvN17g50BTLjYTEZ4eAIyEh4EhICDgSEgKOhISAIyEh4EhISAg4EhICjgSLQRyAys0Bia8Yj48PDx7LTbvVallPs12v12vWU2qCQdr6T1+/LJVKtuWmcH5+blluyrmTE4/lBmyeVzwHNs+kdXOgcHBwECvwXD4SiYTzPHcCNs8TnsuAQdq23Kz5WG6WvZab5Pz8vMdyAzZPy3KjbJ5ey83YmPXTH8rmuc9zoWfPfvwxJOA8fW4AnHtWELptAKfF/jA36gBOjRnTahUAp8xMnuVLAKfEiLgsADjn7IdvCjkAJ8tefz6t/NHsR26OUwBOkr309AGAY5s8ARxu8ozvATgh9qqjW1tADnvB4bU1IIeZxkLLy0AO/aGaD1sLAA43ea6/Vf7oNZpbmZoEcpjJc3FMBTd5vgZwXrGbA7PPABwxeT75luwRyOE2z/t2W5FDbZ6dOoJDbZ7NCoJzQ/d2Li8VOWytoFBQ5FCbZzmXQ3JueL1R5NC1ghSCQ+/cQL1R5BCb51kkguQQm2duD8EJEZvn8RaCQ2tOeg3BoTUntYzg0JqTXABw5pnNM/4WwJllNs/YFIIzYa8VWDVn/zWCQ2tO6BmCIzcHnn7BwZJDvi06GhzSk9/WNTkmV3HAKZPHf4ngFEv0oSM4Z+dkhyCH4Jxk6a5MWpNDHrADTpI+Vg0O2ReIaHCI/3hvzyGHeI23NDikbKxrcMhuwLIGh5yqWVhYwJITMLm5OQXO7AwpEfBTukiOyb1544AzanKvNTgvTe7582fPn8ki2yCBY1anNTitpsnd3mpwzJq0AcfkHHBKpaJZnXbAOT8/Mz/hntMVJ2tWpzMZh5sjN9cz4JjV6Xhcg+PmugYcszqtuQntmtVpA47biHbW1zU45ufal11yTM6AY9ap5+beYq82Y1anHXAmJibcf9c04JjV6deanJcm9/y5LjmyOj144HT6BqfyWeDk+gIn9Rng7PmCs+UDzlrf4MwHAq1+wJmcmGj2CU5DwBlIcB6tVs3t1Uir5vZqrFWr+LZq6iPHatXUR47VquWsVi3j26qlPK2a26t5WrWIb6tGNKptt+SQVs0Fx2rVlnmrtuiCw1q1t7+oVRtjrZrTq9FW7bkDjrRqT18csATpew0OEaQ7Gpw2EwcQHFscAHDqljgA4FQtccASpK80OEQcKGpwKIganIJHHGCCdE6Dc2KJA5YgnV4HdLg4cKjB4eIAgkMhdj5yLHEAezUqDrxx0CHiQFiD847Arsj5kQrSAs4TltX4fLKLvRob2jSRHEuOVuDULDkawGG/zX6F4DA5+gLB4XI0ksP2n7MIDpejkRw2eEkhOEkuRytyPHL01uYmG7KE8SNn35ajl5dtOVqRw+VoLDmWHK3A4XI0crPI5WhFDpejsVcTOXogyHmwBqAgSNsDUCVI2wNQIMczAL28vKzznKo5VZ5TNcdnAJq2bg4oQdpnAHpgDUBVzbEGoEqQtgagquZ4BqBra2vWIXYlSNsDUADHHoACOPYAFMCJ8ZzvABTA8Q5Anz2TAejg8uT3PfTpuW9luen6WG78bDh3PvYaX2vOV7g5IJYbCYnPDwFHQkLAkZAQcCQkBBwJCQFHQkLAkZCQEHAkJAQcCRZf+hC73wC036Hol7458DXuEMjNge8AkcfHRwuJ+7tOp2094c7t7a2P5aZSsS03V7/AclPmuatMJpO2bw6AQbrEcxfxePzA+umPs2gkEjnjObB57uV47njbx3IDNk/LcnO44mO5AYN0kufic3Nzb+M8p2yetuUGbJ6W5QZsnq8ty42yeYrlZgC4QYM0+3N+B+C02R/m5i2AU2eU1CsqmMmzcgXgXHpNnoUCM6EVT5U/mhnOzjIATpoZzk5SKo7ZO48DOJbJMxr1mjzfATh77FXHtreBHG7y3FD+aG7yXAFwlukP1XzYWlgEcjZpbmMOwHnrMXlOTU2t0NzSuPJHM5Pn/AiA8zpAc3PPIZ6JyXNQwCHkPNwhOG3SDnUbDQUOrTnNalWBU6Z7O1dXSA6pObWLCySH1JzKKYJDa851BsGhNaeE3KSSJV5v1E4Ooe48GkVyCHWn7xActlawjeDQmpPeAHDWmc3zEH4S1LJ5JhcQnPkkrzdAzmzcqjdWzYmMAzhv+FrBCIJDbZ57zxGcZ7JW8PTBsUtO906TQ/vuBpYcumdTRXLK9PFrcEh5udDgkIee1+CQRiqT0eSQB5zS5JDHGtfkmFxUg0OPYTjg7NFFNg3OlskFEZz1NVI2VjQ4ZDdg0QFnYZ4UCAect7MmN63BmTS5cQTnDV1kGxnR5Jjci+fPXyA5As6ggfPegGNWpw04Zk3a4aZSKZucAcfkDDhmdTqf1+DQ1WkNjlmdPtTkJE3OgGNWpw04Jre/r8Ex69QGHLcR7QSDTsVZM2vSBhzzs+5ADYJDbw5ocMw69bQmZ9LcHBhHcsbGxsw6tQHHrE6/eOFUnGeyOj1oHznvu92+wal6wLn2BefCB5zTXwZO7+PgKHK6FBynV7vj4Gx7wNnoGxzVq7X6BKdpg/OmT3CeCzgDU3KorKtKjt2qNX6qVavQVs0tOaxVu/C0ai44nlYtw1q1w59s1eKeVi1qtWouOFartm21akH9kWO1aitWq+b2ap5WbY61am6vxlq18Z9s1V6TVs0FR1q1gQPnQfdqXBzAksPFAQSHSG23GhwuDlx4xIH8ad5fHOCC9KUGp2iLA/E4FQfONDj0IIgGh8CZ1eAQmS6jwSHAHmlwqDiwuIjgEIgTGhwiDhxMe8WBqAaHiwMIDj0w8sL5xhFxYEDAseRoAIfNE1sIDpejERwuR2OvxuToawSHy9H4kcPk6HMEh8vRhz8hR8fjaUuOBnCYHJ3AjxyPHL1tydERJIf9lvoegkMHKh+28SNni+aCCM46k6On/eRoRQ6ToxeQHC5HY8l5K3L0QHzkWANQJUhbA1AlSFvzdSVIW/NwEKTtAagSpK0BqBKkrQGoqjl9DkDj1s0BJUhbA1AlSHsGoNvb28c8pwRpzwB0ZWXFe3NgcdFnADrXzwAUwLEHoABOmOeUIC0D0MGlqb9c33cI/Ow1X8Fy0/fNAR/LTafdX873DoFYbiQkvmkIOBISAo6EhIAjISHgSEgIOBISAo6EhISAIyEh4Eiw+OID0M84xP5ZA9A+7xB86ZsDX/AOgYAzOJg89LrdO+sJ34FB2npeLTBI25ab6+vrq1ueqxUvLi5sy00+nz+1LTfHmUzmmucuDw8PbctNMRGPxz03B3wsN/v7++8sy012x89yEwxuWJYbZfM85Lnk4uLiQh+Wm4Pp6WnbcgM2z3Gv5WZkxLbcvHjx4vmegDMg4DBy7nsAzh37Y91uqGCU3FZVMGNa9RrAuaowHooAzgUzoRXzAM4p++Gb82MAJ8Nef+4QwEllaS6TSHhMnoe4WMDMZYl9AOcdN3nuADjb7FVHggDOhtfkubJimTwBHMvkGVAmzw2aW50BcLjJc3lcxRLNLYwCOCPzNDf3EsARk+fAgEPIeewhOLTmdJtNBQ61ebZqNQUOtXk2bm4UOFd0raCI4LC1grMzBQ61ed4cIzjU5nl5dKTAoTWnmEggOaTmnMdiSA6h7jQcVuCwtYKdHSSHrRUENzbAIO1ZK+A1J7WoYoHaPBMBBIfWnIMZBMdeK1A7OfTnDUcRHGrz3H+J4JCaI+AMCjj3PSAHVgtoL+6AQ5qwmgaHlJcbBQ6QQx56Ecmhi2xnCpx8ni6yZY81OeQBK3CAHPJYNTj0QEZMk0MaIQUOrBaY3K4GZ5sUjWAQSw7ZDVjV4JCyseSAs0B2AwIaHPJ7hDMKnGm2yDYxrskxudFRTY7JvXypyHnx/LmAM2i92nsEp0vBea/Bady6//BRg1OtmDVpA47JaXAuyOq0A87pKVmdNuCYnAHHrFMbcMw6tctN1KxOa3De7ZmbA7u7Ghy6Og0VB8Bxc+1VlxyzTr20pMExNwcMOCZnwDFr0hOanDcmp7kZeW1Wp11unsvq9OCBc6/Bef+nBMfp1R4MOFlfcJxerfcxcGI+4Di92h0HZ8cDjlNxOp8CjkNOi4Iz0yc4oz7gvBRwBlQdMOCwVs3p1Vir5vRqrFW78W3VVK/GWjUHHNKquSWHtWpHvq1aoq9WzQGHtGouOFarBuTQVm3Vp1XTvRpv1QI+rZpTckir5vZq0qoNrSD9qHs1Lg4gOFwcQHC4OIAlxxIHipYgXdG9GhUHNDhcHMBezRYHEvEEFQcKGhwiDuR1r0bgPNHgcHEAwaHiwKqPOLC0qNBZ4OJAwEccQHCoODDhoBNh4gCCQ8SBdxocEQcGBBz6Px4QHDZj7CA4XI5GcLgcjeAwOfoGwWFydAnBYXJ0AcHhcjSCc2LJ0VBxuByN4HA5GsFhcvQBfuRYcrQCh8vRq145egdLzjaXoxU5TI5eQ3C4HD3hJ0crcha4HK3AmRM5ehBDCdLWXL8L4Fhz+FbNOwBVgrRnAFosXtR4TgnSFZ5TgrQ9AAVyPAPQRMIegCpB2h6AAjmnPKcEaWsAqgTpPgagSpC2BqBKkLYHoEBOHwNQJUhbA1AlSMsAdBhat5/LfQ3Lzf1XsNz0e3Og3e/Ngc+w3DTFciMh8dkh4EhICDgSEgKOhISAIyEh4EhICDgSEhICjoSEgCPB4kkNQPu9QyA3ByS+bTze39/3rGfdazWbTevJtWu1Ws16Io3yzc2NbbkpFYtF23JzfnZ2ZltustnssWW5uQKD9CXPFZOJRKLIc2DzjJ3zHNg8w5bl5iS0u7uT5bnMZjAYzPDc0erq6soRz6WWlpZ8LDeBQILnwOY5c8BzyuYZ5bnI2OjoqG25efXy5Uux3AwsN/e9HvtD32kBOE1GSaOmgps8ywDODbvMcVMCcIqMiNI5gHPGXv9FFsA5Zoaz0yMV7OLGcRLASbCXfhRTwcxlybAK9qoPQgDODjOSRTcBnCAzku2vAjgr9AV/2FkCcLjJc3MewAnYJk+IVZpbnlT+aG7yHANwRpnJM/AKwHkpJs9B5OYBwaE1p9dCcBqk5rTrdQVOldDULCM41OZZLyE4tOZUzxEcavMsn5wocGjNuUqnFTiHpOaUkggOrTmFgwMFDlsriEQUONTmeRIKhUJgkM7SerOpyKE2z/QqgkNrDtQbRQ6pOcl5BIfaPOOzswqcaVJzYpMAzsQ4rTmRsTFFDrV57r96pch5IWsFgwjOA4JDviPaLSSH9t91DQ4pL+UyknNNHv9lqVREcshDPz8/O1c7OSaXOwFyYLWAPOA0knNISkkyqckhhUSDQx+mBmff5EIKHCDH5LY0OKRsrK1qckjRWNLkmNy8A06AlIjZWSRnetrkJic1OSY35oAzOmJyrzQ4LwScAQUHyDGr0wYcszptwDFr0hqcm2uTuyzpkuPmHgrnuuSYdeqcqjhAjlmddrg5Ojo0a9IGHJPT4MTI6rQGJ7xvbg4YcMw69dYWghPcMOvUBhyzOr287HBDVqcNOCbncDMzM+2W4qbLzbj775oGHFchaGhwXr5oCjhDAI5bcZo+4NQ+Bs6lDzgFH3By3xqcjgFnrW9wnF6tRcGZ9QEHP3LGm32CIzcHBg8ct1ejMqwGh7VqTsnxtmo3tFVzwSGtmgsOadVy+iPH26odfbxVc3o11qo5vZrVqilySKvm9mqkVVvzadWWfVu1+Z9q1Wb6adXGfFo11atJqza44FBxQJccLg4gOC0qRjvkUHFA92pUHNC9GhUHdK/GxQEExxIHFDkXTBxAcLg4gOAQSS6nwaHigAaHyHRp3atRcUCDk2LiAIAzTwXpuAaHiwMIji0OWIJ0WIMj4sDg9mpMjr5DcNj8r4HgsKFNDcFhcnQZwWFy9CWCw28OIDhsGJNHcGw5GsDhcjSCw+VoBIfJ0XEEh8vR2KtxORrJYXL0LpJjydGq4gSZHI3grNHcCpKzTHOLCI4tRwM4IkcPriBtzfqVIG3N4dt17wBUCdLWj5ArQdoagCpB2hqAlgGcG55TgrQ1AFWCtD0ABXIKPKcE6TzPKUH6hOdAkLYHoEqQ9hmALqV4TgnS1gBUCdLWAFQJ0p4B6NjYmHWHAATpl6S5FHAGKwbRctOvDecLW27k5oCExNMLAUdCQsCRkBBwJCQEHAkJAUdCQsCRkJAQcCQkBByJj8YgDkD7Prruk/MbdvoNSuXmgIRGBHye1lO/b7fbLetpgs2zbj2vRqVcLtuWm8vLy5JtuSkUCue25SaXy514LTfp9BXPlVLJZNKy3FyAQdqy3JyBQdqy3OT2fCw3W1tbm7blZm1tbdX66Y/U8vKyx3KzMD8/b1tu3s7Ozlo//RGbmpyc7Mdy8/rVq1diuRlUboAcVhC6bQCnxShp1lVwk2cFwCkzSsqXAE6JEXFVAHDO2Q/fXOQAnBP2+vNpFeziRjYF4CTZS08fqGDmslREBbuuEd8DcELMSBbdAnA22QsOrwE4q+9oLrQM4Czt0NzWAoAzz0ye628BnFlu8pwCcCa5yfON8kcv0lzgNYDzSkyeg8oNOKRJzbnvIDi05nRuEZwaoalZQXBozYF6o3ZyarzeqJ2cCq83aieHEHaVyShwjq5ovUFwaM25iMcVONTmeYbcRKjNM7eH4NCac7yF4NCak15fV+BQm+fhMoJDa05yYUGRw9YK5uYUOGytYGpKkUNtntE3CA6tOeHXr5GcfQFncMEh3xZ3nQ6CQ3r321skp0aAqFQ0OeTxa3BIeSlocMgOQU6DQ3dlNDh0LyalySGPVYNDf3dTg0P2Xfb2NDkmt72lySFFY12TQ4rGsiaHFA0NTsDk5ubmVMmZmTG5KQecyQmTe/NGk2NyrzU4rwScAQUHVgvMzQEEB8gxOQOOWZM24JgcggPk0NVpTQ5dnUZyslmzOq3BSR+5uZ4Bx6xOa3AOYm6uq8GJhM3qtAHHrE4bcMzqNHID4JjVaQOOyWlw5gNmnVqDMztj1qkNOObmgMvNmFmdNuDIzYGBBeehT3Dqvxycx58D5+RLgRPtE5ztPsFZ8QFnUYPT6hOcJgXnzU+DIzcHBg8ct1ejcq0Gx9uq1T/Wqrm9mt2qFXxaNQCHtWpOr/bRVs3p1Uir5oLzkVZtu89WbcWnVXN7NdaqOb2a1apN9dmqvZZWbbDBoeKA/shh4oBDjiUOVCxBuq7BqdviQOH8vGqLA7mTEy4OIDhkB7SoyaHHPzQ4VBzQ4FjiwN5eaI+JA7pX4+IAlhwqDuhejYoDCM7CPBcHEBxbHJianJokYEc0OLY4AOC8E3AGtldjg5wu9mps/tdEcNjQpo7gsJsDFezVvHJ0ocDk6CKSw36H/QzBseVoAIf95noawelHjoaSw4YsMQSHDVnCCM6+R45eXt5lcjT2aps0t4Hg2HI0VBwmRy8hOOzmwDyCExA5enDJ4TklSFsDUCVIWwNQJUj7DEAv6zynak6V51TNKfPcVcZvAJpKJUs8dxHvdwC6txfK8ZwSpO0BKJBjDUCVIO0ZgC4szFuH2JUg7RmATk1NxXhOCdLWABRqjgxAvwPEvLnPstz0a8P5DMtNt0/LzZ2PvabjZ8MRy42ExJMLAUdCQsCRkBBwJCQEHAkJAUdCQsCRkJAQcCQkBByJj8b7L3yI3W8A2u8dgq9xc+BzDrHLAPR7ZeTx0ULi/u6u07Ge8F3j9vbWttxUK5WKZbm5BYO0bbm58LHcnHotN9dgkPax3KQ8lpt4PH7Bc2fRaDRyxnO5d3t7e7blZnt7e+uY59Ib6+vrtuVmZWXFa7lZXFzwWm7m5vqw3ETG37x5Y1tuRl6/fi2Wm0HlRjmk2Z/zuztYLWB/wFsNAMcyeVYBnAq7OVC5ugJyGBHXFwBOgf3wTfEUwMkxw9l5RgUznJ0oe3TKNnlCsJeeigI43OSZeAfg7HGT5zaAw02ekQ0AZz1Mc3srAM5yiOa2FwCchS2aC86pWKe5FVwsWKG5pXEA5w27ObAwAuC8FpPnIINDas5DV4HTaZOa020ocG6pzbNVRXBozbm9RnBozaldIDi05lTyCA6tOdfITYbaPC8PERxac4rITfzggtcbtZNDas7pPoJDa052G8GhNs90MKjAoTbPoxUEZ5mtFSwqcGjNiSM3c28JnQfT00gO3RcaH1fksLWCEQTntdwcGFRyuD+61+0iOG3aizvg0D0bDQ45wnF9fY3g0J0aDQ4pL/l8Po/kkCZKg0Me8OGhJocUEg0O2YGJanDIw9zf1+SY3M62JsfkNoJBVXLWyG7AigaH7AYsAjWKHJOb0+C8NblpDc6UyY1rcMgi28iIJkfAGQZw3htwzOp0wyGnXjcr0VWXHJNDcIAckwNwkByzOg3cIDhmddqAY1anDTgmZ8Chq9OaHJMz4Jh1agOOqxB0NDjra3R1WpPjqgZtAw67OeCQY1anDThmdVqD88asTjcNOLI6PQwfOQ44QI4XnNuvAE7GgHNvwOl5wIn7gtP1AcfcHNjZ8QFnQ4PT8QGn7QNOS8CR8KoDvZ4Gh7dqCA5v1aq+rdoVb9XcXu0jrZpbcj7Sqrklx27Vonartu9p1XZ8WrUN/ZFjt2ordqsG5Pi2anO8VZv2bdVUr2a1aiPSqg12r0bFAd2r0QMeGhxLHKhWbXHA+cih4oAuOUwccEoOFQc0OEwccMihBwkTcUSnYIsDUSYO5HTJoeKA7tWITJfRvZpHHFixxQEsOUQcSGhwuDgw7SsOWIJ0GMEZeR0WcAa25LBBzj32arYcDeQ0LTkawGFydBVLji1HAzhsQFNEcOybAx45OofgZGku4yNHHyI5XI5GcLxy9PY2l6MRHK8cvbLC5WgEh8nRG8jNBs2tIji2HA3g2HI0VJx5kaMHFxyeUYK0NQBVgrQ1X28CONY8XAnS1gBUCdLWAFQJ0v0MQA95vXEFaevmwDlwYw1AlSBtDUCVIG0PQAEcawCqas4hzylBuo8B6MG0z80BAMczAB2h9UbAGQaY+st9jZ/+6D2lmwN+NpzPuUMglhsJic8OAUdCQsCRkBBwJCQEHAkJAUdCQsCRkJAQcCQkBByJj8bQDED7vEPwpW8OfOIdAgFnsOOx1+t2fSw3DevJtcGsZltubq6vr295rgYGadtyc5bP5y3LzQ0YpK957vLo8PDQujlQBIO0dXPgPOZjuQnv7+/blpudnR3bcpMJbmwE+7PcLNqWm0TAx3IzMz097WO5GbctN6MjIyNiuRmaAvPQ68FqAfuj3mk2gRxGyW2tBuQwY1r1BsC5qjAeikUgh5nQSmcATp6Z0ArHx0AOe/25IwDn8IS980QCyOEmzxiAE2XXNRJhAGefveqDHQBnm71qZfIMBj9q8txZVMFvDgQCHpPn2gyAM81Mnsu4WLBEcwujAM6ImDyHhJzHewVOl9o8u00Ep0FamlYNwaE1p3GjwLm+umX1RoFDa07lDME5JTXnJovg0JpzdYTgsJsDCQSH1pxCDMGhNScfRnDekZpzsrurwKE1JxNEcDboWsGqs5FDak5qaUmBw9YKAggOWyuYQXDYWsHEBJJDak5kFMEZkbWC4QDnXoNDGrOWBoeYEmsaHPrbnhocUl5KGhzy0M81OOR3C7PZLIJDDmkcaXDoXgyCk4iTxxrT4JB9gbAGx/zG5oeQBmfb5DaDQA7AY3Krq5ock1taQnLoIlsgoMkxuZkZJIcusk1MaHJMbmxUkyPgDAM47+8VOQyc9wAOkuP+w8eaS45ZkwZwVK92ZXIGHLM6DeCcKXDMmrQBx+SOHHLozQEEB0qOWaeOueSY1emwQ867d+bmAIID5JjVaQQH9qfdXNuAY1anHW4WF8nNAQOOyRlwzJq0y824yRlwZHV6iMCB/en3nwzOtQecoi84+dMHC5xjX3AOyc2BXwrO/jtzcyAU+mlwghudzwCn5QFneqr18+CMCThDQA5t1XSvxlu1pk+rVrNbNbdXI62aW3JIq+b2anarduxp1RAc0qolNTi8VYv5tGoIDmnV3F6NtGqbGpz+WrXFPlu16Y+1amPSqg2XGK17NTJn6emPHAJTW4NDxQENDhEH6hocAlhVlxwmDji92jUVox1yqDigS44lDsR8xIGwJUif6F6NigP6I4eJAw45XBxAcLg4MB8IeMWBGUuQjmpwqDiAvdqoiAPDEg8IDpOj21hyWpYcDeQwObqGvZpXji5eXFtyNIDD5WgsOec0d4rgeOXoRILJ0UdIDpOjkwhOgsnRCI4tR0PJYUOWdwjOHpOjEZxtS44GcGw5GsDhcjSCw+ToRfzIWRA5enhqTq/Xs+b6SpC2BqBKkLZm5EqQ9g5Ai8UazylBusJzSpD2DECPjg4veU4J0p4BaCzmHYCGw/YA9ATAyfKcEqQzPKcE6SOeSy35DUADgbkEzylB+oDnogBOlOeUIC0D0GGVp38u9zUsN/3acL6V5aYtlhsJiW8aAo6EhIAjISHgSEgIOBISAo6EhIAjISEh4EhICDgSH41BHID2OxSVmwMSf6IAm+e99dR7rVazaT1DZfO0nlIDDNKW5aYOBmnLclMFg7THcpPNZm947ip9dHRkW27AIG399EfhIBaLnfNcPhIOh0957iQUCu3alhswSFuWm/Tq6uqqx3KztLRkW27mA4GAZbmJz87MzNiWm8mJiQnbcjM2NjYqlpvh4ebhAQzS7A/9XQvAaTJKGvU6kMMoqZXLQA67zFEulYAcZkK7PD8HcrjJ8+QEDNLs9efTAM4RM5wdJ5NADnvpRwcAToxd10hGAJwwe9XxEICzy0ye0c1NIIeZPPdXVTCT5+6SCmby3JwHcAJBmlubBXBmVmluZRLAmVimucUxAGdUTJ7Dwg2Cc09tnr12C8mhawV1BKdG2pJmGcGhNad+ieDQmlMtIDi05pRzCpwstXlepREcWnNKSQSH1pzCAYJDa04+guDQmgP1Ru3kkJqT2UJwaM1JryE41OaZWl5W4FCbZ3IewaE1Jz6L4NCaE5tEcKjNE+qN2smRtYIhA6dHe3sHHNKT1zU4BIiKBoc0XJcaHPrQNTj0Nzs1OGRXJq3BoQ9Yg0Me64EGh5SSiAaHNEN7Gpwdk9va2kJwSNlYW0Ny6CLbsgaH/B7hwrwiZz4QMLm3GpwZk5uaRHL4IpsDzqiAMyTgPDrgvCfgtB1wzOq0AcesSRtwTO5SkQPguLmHgiIHwDHr1DmHnONjszqddskxa9IGHJM7cMkxq9MRlxxzcwDBgf1ps06N4AA5Zp3agGNWpw04ZnXaAScQCJgcgIPkmNVpDc7EuPvvmmMuOU0BZ1jAefAFp+UBp+4LTtkHnJIPOOefAU7ys8DZ9QWn4wFn1QecJQNO24DT+nlwpjQ4TQFn2MG5Z62aBoe3anXfVq1stWoaHNqqaXBoq6Z7Nd6qpX1btaSnVTvwadUidqvm9mp2q7bp26qt8lbNKTmkVVvQ4JBWze3VSKvmgmO3amPSqg1LvNfgEEH6XoPT5eJA3RIHGrpXY+KA06sxccDp1Zg4kMudWIL0lQaHiANF3atdcHHgwBIHzjQ4RBzI7YX2FDhEHDjWHzlMHHDI4eIAgkMPhyzML8zPB+aZOKBLDhUHpianJicnJic84sCYiAPDVnLYfLKLHzkdS44GcrxydNmSoxEcNqC5RHDYUegClhxbjgZyvHJ0ksvRaSTHlqOBHK8cHQqxIUsUSw6To8MIDpOjQwjOLs1tYa/G5Oh1BGfNkqOh5Hjl6LGxRZGjh0pXswegAI41m1eCtDUAVYI0/xFyFKTrPKcEaesQuxKkPQPQdNoegCpB2jMAPTiIFXhOCdJ5nlOC9AnPKUHaHoCu+QxAl3m9cQVpzwB0dtYegCpB2mcAOkZ5FXCGsoUbQMtNz+8OgY/l5k5uDkhIDGwIOBISAo6EhIAjISHgSEgIOBISAo6EhISAIyEh4Eh8WnyFAejDN7o54HuHwG/Y6TMolZsDEpqQRwjr+bbb7bb1NDtgVrMtN5WKj+Xm8vLSY7kpFAoey00ul/Ox3KSveK6USvlabg4sy42yeVqWmxwYpC3LDdg8t2zLzfra2lqa58DmuWxbbsAgbVtu5t7OzsZ5LjY1NTVpW27eiOVm+Lh5YOR0Ox1YLWB/cJu3t0AOo6ReAXDKjIgKcHNZYkRcATeFc2byLAI3uRP2wzdnmQyQwy5uZFMATvKYvfN4HMhh5rKUWiyIsOsa8b09IIcZyWLAzdYme9XhdQBndZ/mQssqdmhua2EByNmkuY25OVgt4CbPKQBnkpk8l94AOGNyc2BYuHHAoeTc3yE41ObZuUVwaM1pVipIDqGpfnWJ5FhrBYoca61AkUPXCjIIDq05pVQKySE15yKO4NCacxZFcGjNye0hOLTmHG9vITl0rWBdgbO2SmrO4QqCw9YKFhEcWnPicwgOrTlQb9RODl0reIPgkJoj4AwBOI/0G+QOwWnT3v1Wg0OasKoGh/y255UGh5SXCw0O2SE41eCQR53R4JAHnNLgkFIS1+CQUhLV4JBm6B2CsxcKmdz2NpKzScrGhgaHnKpZ0eCQ3yNcWARyYCfH5OY0OLMmN4XgTE1Omty4BmdMwBkScHTJMT/Xfnd354Bjcg0XHLMmbcAxuSuHnFLJ5Aw4ZnXagGNWpzMuOW6uZ8AxubhLjlsSu1GXHDd3905XnJBZnTbgmNVpAEf1aqtmTXrFIWdpiaxOL+qSY24OqB+hVuCYdeqpKV1yzM0BAAfJkdXpoQan4wPO7TcDB8jp9QlO1wJnzxecLR9w1nzAWfYFp2WB8/YnwGkKOMMOziNr1XSvZnIGHLtVq1itmu7VvK1awadVy1mtWsa3VUt5WrW4p1WL/kSrBuB4W7Ut2qq5vRpt1TQ4pFVb0ODwVg3BsVs1AIe0am6vJq3acH3kEHHgQYNDxIE73atRcUCXHCIO3GpwKGCaHCK/lTU5RBy41uBc2uJAyiMOxD3igEMOFQc0OUwccMih4oAGh4kDDjns5oBTcixxQIFzYIsDU1OT9JiILjkiDgxZyaG5Hn7k3Fly9K2fHF2plNmh6AqSU/bK0YVLrxydK1hyNJDDhjEnCI4tRwM5bPCSQnC8cvReiA1ZYgiOLUcDOVyORnD4zQEEx5ajgRyvHD01tWLJ0QCO3BwYspLDc0qQtmb4SpD2DkArFXsAevULBqBlnlOCtHcAmkpZA1AlSNsDUADnjOeUIJ3jOSVIH/OcEqStAagSpO0BKIBjHWJXgrTPAHQqxnNRAEcGoMPPkx9i3txn3Rzo9w7BZ1huun1abvzuEPjZcDp9/vSHWG4kJP40IeBISAg4EhICjoSEgCMhIeBISAg4EhISAo6EhIAj8Unx/gsPQB/9bg70OQD9KjcHPuMQu+8dAhmAfgeMvLeReLi7u7uznnC30bi9tZ5Xs1qtVKwncnt1dXVlWW5qFxcey03l9NRjuVE2Tz/LTYnnlM3TstycR6PRqGW5OX33zsdys729bVtuwCDtsdysrKx4LTeLiz6Wm7k+LDcRMEiL5WbIwHlk5Nx3AZwO+wPeagA4t4ySehXAqTCTZ/X6GlYLGBHXFwBOgRFRzOfBIG3fHIBgJs/c4SGQk6W5jFosiLOXfgjcRCPspSf298EgbZs8wSDNTJ6RYBDICdPcHnCzshyiuW0weS4ubNGcMnnOza3T3Or0tNfkOT4O5IjJc7jIeaTkPPS6XbWTQ2rOXaOB5JBWpVWtIjl0reAawaE2z1rxAskhNaeSz+eh5NCac32M4NCac3mI4NCaU0wgOHFC3VkUg9o8T/f396Hk0JqT3dlGcthaAYJDa87RCgZbK1hU4CxSm2d8zglC58E0gkNrTnQcwXkjawVDVnIe6fdDF0sOgaShwaF7NghOtUKOcFwjOFeX9Hc8NTh0f0aDQx71sQaHPOojDQ55wIlE3EGHPEwNDmmGwhoc8huFOztIzhYpG0ENDikbKxoccqpmUYNDTtUENDhzJjejwZkyuXENzhsBZ1jBee+CY75o3jc1OLdmJbqmK07F5G5ccEzOgGNWpw04ZnX62CXH5Aw4Zp06kdAlx6xOx1xwzE+4G3DMOrUBx1UIOsENIAfAcXNtA45ZnV5U5AA45uaAAcesTgM4SA5ZnXbBkdXpIevVKDi6V/s0cK494BR9wVEfObmHj4KD5PQ+CRwk564PcICcTh/gADmtTwRnXMAZYnA++IDzoen2auTbparJMTkDDm3VdMnhrRqWHNqqHfu2aoeeVk2DQ7753V6Nt2oIjrdV22atmgbH26qtWK0agvPxVm3at1Ubl1ZtmAXpR92r3TMxGsHp2OJAtUoF6Vv9kcPEAQccKg7oXo2IAzcaHCoO6F6NHv/Q5BAQzzU5VBzQvRoTBxxyiCCd0R85PuIAFaRTGhwiDiQCPuKA/sjxiAPjIg4MHThMju71ABwmR7cRHCZH3yI3dUuOBnAqTI7GXs2WowEcthN9juScWXL0oUeORnB85OioLUeDIM3laASHy9H4keMjR6/YcjSQw+ToIHKzYcnRQA6To5eRnCWRo4eLHP6/lSBtDUCVIG0NQFXNsQegQI49AAVw7AEokGMPQAGca55TgrQ1AFWC9AXPnfkNQAEcawCqBGnPADQY3LAGoKrmHPKcEqT7GIAqQdq+OQDcyAD0e0Ppw+dabvq9Q/CFLTd923A+4+ZA+9N++kPAkZD4hBBwJCQEHAkJAUdCQsCRkBBwJCQEHAkJCQFHQkLAkfikeEoD0PuvMAD94jcHZAD6PcZjr9frWc+622w2GtYzbNVqHstN4+bm+vqW52rFYrFY47nK2Vk+X+G5m+Pj42PbcnN0dHjosdwkEgnLcnMei0Wj5zx3Gg7v75/yHNg8dyzLTQZMnn1YbpTN07LcJAIBr+VmZmZ62rbcTIjlZtjj4R7A6bI/6u0mgNNgf0hvawBOlRnTajcAzjUj4ga4KV4wIkpnAE6emTwLWQAnw17/6RGAc3jC3jlwk+Amz6MYgMNNnskwgLOfYG96dxcM0uxVR4IATpC+6g/vVleBnD2a21laAnK2aS4YAHDmgjS3NgPgTHOT58SEmDyHvd7c39+rnRzSNvVaCE6DtDntGoJDa06jfIPk0L2dEoJDbZ6V8zMkh64VZLNZtZNDCLs6OkJy6M2BJIJDbZ6FWAzJITbPfDiM5BCb50lIgbPD1go2g0gOXStYRXBozUktITh8rSCA5LC1ghkkh64VTCA447JWMGwfNfQ74x5Lzh3t2ZsOOQSImibH5MoaHLJDUEJwihfkoZ9rcMhJmyyCc8wW2TQ49GgGgpNgi2wITixK9gXCGhzyG4UhDQ4pG5sITjBIysaqBoeUjSUNDjlVMx8IzCtwyCLbrAZn2uQmNTjjAs4Qd2oOOF3zc+0GHDf3WHfBMWvSLjjXJmfAcXMPBhyzJn3igmNyaQ3OoVmdNuCY3IGuOFGzOh1xwTE3B0IOOdvbZnV6U5EDOznm5oABx6xOL7nkmJsD87rizJmcAcdtbJsADpIjq9PfGTitPsEp+4BT8gHn3AHngYGT7Quc5C8E564PcKDkdBg4q32DE2A3BxCcGQHnewQHP3Joq6ZLjsnV3V6Ntmq65NBWreTTqumSQ74/XHBMLu32arRV0yWHfFfENDnkm9/t1Wirpns12qrpjxzeqq36tGpL3lbNAcdu1WZ4q+b2atKqDbU4cG8J0j0NTtcSByxBuqHBIeJAXfdqRJCuanAqXBzIWoL0pQaHiQMOOB5xIBZj4oAuOadUHAiFdi1BOoPgsB3QtAbHEgeWbHFgHr5xuCB9oHs1Ig7EJicmJ0Qc+D5kNTaL7CA4TI5uIDj85gCCw/akbxAcLkcjOEyOvkBw2P7zKYLD5OhjJCdDc0fIDRu8JBEcLkdjyWFydBQ/cpgcvY/g2HI0kMPk6E2sOB45emZmepXmlrFXEzl62MnxDECVIG3N3FXNsWbkSpC2B6AlnwEokGMPQIEcawCqBOlLnlOCtDUAVTXHujmgBGlrAKoE6SzPKUE6w3NKkD7iOSVIW4fYlSCd4DklSB/wnBKk6Y0QAWcY40lZbr7CT398juVGbg5ISHy9EHAkJAQcCQkBR0JCwJGQEHAkJAQcCQkJAUdCQsCR+LSQAajcHJD4pfH48HB/bz31XqvValnPsF2veyw3zXK5XG7wXL1UKpUsy031/Pz83LLclE9OstkbnrtKpz2Wm1IymUwWea5wcBCLWTcH8pGIj+UmFAp5LDebm5uW5UbZPH0sN0uW5SY5P++x3MRnZz2WmxgYpMVyM9zcKHDuWUG4awM4TfaHuVEHcGrMmFYDbso3zORZvgRwioyIywKAc8aucBRyAE62wN5+GsA5Yj9ycwzcJLnJM30A4MS4yTMC4ITZq44DN6Fd9qqjW1uwWsBMnuG1NSCHmTxDy8tAzg7Nbc0DOAFm8lyfBXBm1mhuZXISyFkWcIa4S3t8fFQ7OaTm3LfbbbWT02X1RoFToz/rXkFwqM2zfnl5qXZy6FpBoVBQOzmk5pRzuZzayblh9QbJITWnlEJwEqTmXBwcIDmk5pxFIkgOqTm5vRCSQ2pOZgvBoTbP9BqCQ2tOahnBWSJrBcmFeSSH0Bl/O4vkEDpjUwgOqTkCzvAVHKfk9Ghv74BD+vR6XZNjchUEp3xDHv+lBoc89IIGh/iZ4TeoT06yJ1myK5NGcNJH9AEjOMkEeawHGhyyLxDR4JDfKNzbCyl0dndJ0UBwNunNgTUNDllkW9bgkN2AhYX5BQVOwOTeIjizMzMmNzU1OTUJOzkTAs7wg3NvVqcdcFrNpskZcMyatAHH5BxwSsWiWZ12wDk/OzM/4e6Ak81mzep0RlecIzfXM+CY1em4Cw5ZnXbBMTcH9nTF2TXr1AYcs069rsFZNavTBhyTW1hYwIoTMOvUc4oc2Cwwq9NTU1NYcSbaAs73BE7HB5xbX3AqXwGc1GeAs+cLDvZqHQbOmg84yz8JTqsPcIAcuTkw1ODgR47JddxezeRufVu1im+rhr0ab9WwV+OtGpJDvj/SmhzaqqU8rVrc7dXsVi1itWq65PBWDUsO+b53weGt2rKnVdMfOSY391Z/5NBWTYMjrdpQiwO2IH2vezUiDnR0r0YE6abu1RpcHLgslYolSxwonJ+fnVviQO7k5MQrDqTTXBxwejUKoganYIsDkXA4T8UBhxyyi32swbHEgTUfcWDZEqSTuuRQiOcUOLNcHHDIEXFg+Hs1Jkd3ERw2/2siOFyORnBqXI5WFYf9NvsVVhwmR19gxfHI0en0ERvGZBEcjxx9cBBjg5cUgsOOPceRG1uOBnCilhwN4OxbcjSQw+VoBIfL0dircTkaP3JEjh72mvPwYA1A7wEcazavBGlrlq4EaXsACuDUea4K4FR5TgnS3gFoOm0PQFPeAagSpAs8p2pOnueUIH3Cc0qQtgegQI49AAVw7AEogGMPQAEcewAK4NAbIQLOd4PTAFpuen4//eFjufGz4fhabvysOWK5kZD4aiHgSEgIOBISAo6ExJON/w8JgGg8iNWFfgAAAABJRU5ErkJggg==", "w": 412, "h": 190 },
  EDGE_ANIME_END: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAzgAAAA0BAMAAAC0iIBXAAAAD1BMVEUAAADr0/fp0/nr1vrr1fpquOIWAAAABXRSTlMAQIC///YVGPYAAAEDSURBVHja7dhBFcJQEATBQUKQECQECfGviQsvBAc9+3slTJ22k23b9+M4Pd7luu0pEhbnD+ntMkgckQpwvvcQiYsjUgHOHeklEhPnh7SLRMURqQDnH8lBkTgiFeBcb5JIXJw7klUIiiNSAY59tQDHdFeAI1IBjumOjyNSAY59tQDHdFeAszRSym6pdJfSWwIp5Te6r2bIjUx3GXajkDL0RvTVDL/q4JBFrhIpa11Xusua14GUtY/dV+Nx050uYCQ9wOlOBzCS+4P7qruD0517g5HcGdxX3Rec7twVjOSe4HTnkGAkBwT3VYcDpzsHAyM5FDjdORAYyWFoVeiG5CBUpOM4P1iQGvpE6aMeAAAAAElFTkSuQmCC", "w": 412, "h": 26 },
  EDGE_CATCH_TOP: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAzgAAAA0BAMAAAC0iIBXAAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAAEDSURBVHja7dhBFcJQEATBQUKQECQECfGviQsvBAc9+3slTJ22k23b9+M4Pd7luu0pEhbnD+ntMkgckQpwvvcQiYsjUgHOHeklEhPnh7SLRMURqQDnH8lBkTgiFeBcb5JIXJw7klUIiiNSAY59tQDHdFeAI1IBjumOjyNSAY59tQDHdFeAszRSym6pdJfSWwIp5Te6r2bIjUx3GXajkDL0RvTVDL/q4JBFrhIpa11Xusua14GUtY/dV+Nx050uYCQ9wOlOBzCS+4P7qruD0517g5HcGdxX3Rec7twVjOSe4HTnkGAkBwT3VYcDpzsHAyM5FDjdORAYyWFoVeiG5CBUpOM4P1iQGvpE6aMeAAAAAElFTkSuQmCC", "w": 412, "h": 26 },
  EDGE_CATCH_END: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAzgAAAA0BAMAAAC0iIBXAAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAAEDSURBVHja7dhJAcNQDMTQQOiH0EBoIMT8MfXSJWGgsWUI807WVsex72ttHvDqe8dLJCzODenhMEgckQJwPneKxMURKQDnivQUiYnzR9pFouKIFIBzR3JPJI5IATi/N0kkLs4VySoExREpAMe+GoBjugvAESkAx3THxxEpAMe+GoBjugvAmY1UWTcr3VXmzUCq7OvdV6vH9Ux31et6IVXP69FXq/dlB4eacZlINerC0l2NvBCkGn3wvloeN90JA0YSBJzuhAAjCQDuqw4PTncODkZyaHBfdWBwunNYMJKDgtOdS4KRXBDcV10OnO5cDIzkUuB050JgJJeBVaErkotAkdba3j5FIRItTN4PAAAAAElFTkSuQmCC", "w": 412, "h": 26 },
  SHEET_SERVER: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAzgAAAaWBAMAAACDjAWIAAAAG1BMVEUAAAD/xyz/xy4SDCRNOyb/yi2IainEmiv/yS54jcaMAAAACXRSTlMAQID//7////+54KcgAAAKNklEQVR42u3YwVECQRRFUQkBQ6DKCAjBSWGqDMAiBAkBwnbBEhEQ7Hm/+9wQ+izmzX95UWDr9Waej94hTuVt/jie8hyJKnBCWq1fz1TgBKhsLqjAWVZlPl7PUyWqwGk/je/Nu7UfYXBKq8D5tw/L4ypwGv6wwCkzwuCUVoHTfhrD6UEFTvtpfHv7/W6atl49TuVzet+e8vgNp/HNKnB+H2HNVA77rzMVOO2n8ZnK7oIKnGVVpu31fO4TVUbHWWIa3xuV9iMMzk8fljIqA+G0/WE5PEFlBJzmI+xZKl3jhE7j0XGip/GwOE1V/jiNx8Op8MMyHs663DQeAWf5Wz6c4Fs+nOBbPpyOflh6w+nqh6UbnI6ncWGc/qdxRZwVlUCcsrf8rnGq3/L7xBl7GsfimMaJOD3e8uvj+GFJxPHDkogzzC2/FM5ot/waOIPe8sNx/LBE4vhhScQxjRNxTONEHLf8RBy3/EQct/xEHNM4Esc0zsUxjUfGoZKIYxon4lBJxDGNE3FGu+XXwDGNE3GoROKYxok4RlgiDpVEHLf8RBw/LIk4RlgiDpVIHNM4F8cTwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgeAI4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhzBERw4ggNHcAQHjuDAERzBgSM4cARHcOAIDhxPAEdw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGBIziCA0dw4AiO4MARHDiCIzhwBAeO4AgOHMGB4wngCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHAER3DgCA4cwREcOIIDR3AEB47gwBEcwYEjOHA8ARzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjuAIDhzBgSM4ggNHcOAIjuDAERw4giM4cAQHjieAIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MARHMGBIzhwBEdw4AgOHMERHDiCA0dwBAeO4MDxBHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHAEB47gCA4cwYEjOIIDR3DgCI7gwBEcOIIjOHD0YN9sjoNg5O/qOAAAAABJRU5ErkJggg==", "w": 412, "h": 843 },
  SHADE_HERO: { "es": "data:image/png;base64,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", "w": 412, "h": 601 },
  SHADE_STORY: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAZwAAAEjCAMAAAAxA0erAAACYVBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABztTDHAAAAy3RSTlMAAQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyAiJCUnKCkqKywtLi8wMjM1Nzg5Ojs8PT4/QEFCQ0VGR0hKS0xNTlBRUlNVVldYWVpbXF1eX2BhY2VmaGlqa2xtbm9wcXN0dnh5ent8fX5/gIGCg4SGh4iJi4yNjo+QkZKUlpeZmpucnZ6foKGipKWnqaqrrK2ur7CxsrS1t7i6vL2/wMLExcfIysvNz9DS09XX2Nrb3d/g4uPl5ujq6+3u8PHz9fb4+fv9/krKGRYAAAIgSURBVHja7drBjUUhDANAoP8WaBXoIcrBSDMteG3yvnZtYq1LLOEIh1I4h1jCSQ7HeJg1zJpZwymNcISDa81BgObgO0c4eHOc0ggH4TilcRBoDr5zMGuuNbw5Zg3NQXM0B985wsGbgzdHc/DzjXAQDg4C3zm41swaZg2z5pRGOMLBtYaDQHPwnSMcvDl4czQHzdEc/HyDWfOdgzfHm4M3B7OmOWiO5uA7B+F4c/DmaA5+vkE4wsFB4DsH1xpmzaxh1pzSCAfhuNZwEGgOmoODQDi0hDOIpTlmDbNm1jBrmDWzhuZoDg4CzJpZw6yZNcwaZs2sYdbMGmYNs2bWMGtmDbOGWTNraI7m4CDArJk1zJpZw6xh1j4IZxJLOMnhABXGw6yhOZqD5uCvE8yaWUNz0Bwwa2YNzUFzNAf/QyAchINwhINTGnznYNY0B9eacBAOwhEOTmmnNJoDZg2zpjn4zkE43hy8OWYNs4ZZM2uYNbOGWUM43hy8OZoDmDWzhub4zkE4CEc4CMcpjVMazQGz5lpDOAhHOAjHdw5OaTQHzJpZQ3PwnSMcvDneHMwaZs2soTmag4MA4QgH4QgHpzT4zsGsaQ6uNYQjHIQjHJzSOKU1B8warjWEIxyEIxyEg3CEg3CEg3AQjnAQjnAQDsIRDsIRDsJBOMJBOMJBOAhHOAhHOAgH4QgH4QgH4SAc4SAc4SAchCMchCMchINwhEO/B6ekAmPcZ79nAAAAAElFTkSuQmCC", "w": 412, "h": 291 },
  SHADE_PATH: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAZwAAAE4CAMAAABYErXzAAACZ1BMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgFV+IAAAAzXRSTlMAAQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB4fICEiIyUmKCkqKywtLzAyMzQ2Nzk6Ozw9PkBBQ0RFRkdISktMTU5PUFFSVFVWV1hZWltdXl9gYWJjZGVnaGlqa2xub3Fyc3R1dnh5ent8fX+AgoOEhYaHiYqMjY6PkJGTlJWWl5iZmpydnqCho6Slp6iqq62usLGytLW3uLq7vL6/wcLDxcbIycvMzs/Q0tPV1tjZ2tzd3+Di4+Tm5+nq7O3u8PHz9Pb3+fr7/f7/IuETKAAAAkVJREFUeNrt2tGNxCAMRVHi1uk7ICpAcn5epHNKmLs2ntHWJFa9xKpFLJNjcmhNjo/AWqOz1nwE3hy8OeLgIMDkmBxMjoMAcfDmeHMwOSYHk4PJMTmYHF9CEQdvjjcHk2NyMDmYHJNDe3J8BNYafiHw5mCtYXJca1hrrjW8OXhzvDlYayYH1xrWmmsNb443B3FwEHhzMDkmBwcB4nhz8OZYa4iDN8ebg8kxOTgIEMebg3/wcBDgzcGbY61hclxrWGtYa9Ya4nhz8OZgrVlrWGvWGtYa1prJ4ePkPMQSJznOIJbJsdaw1qw1rDWsNWsNk2NycBBgrVlrWGvWGtYa1pq1hrVmrWGtYa1Za1hr1hrWGtaatYbJMTk4CLDWrDWsNWsNaw1rTRzEEQdxEOcPcQjm79NaQxxxEAdxnNI4pa01xEEccRBHHMRBHHHw842fb7DWEEccxBEHpzROaWsNccTBQYCDwORgchwEiIM4DgIcBCYHk4ODQBzEcRDgIMDkmBwcBOIgDg4CBwHWmjiIgzji4JR2SmOtIY43B2+OtYY4iCMO4jilcUpjrYmDOOIgDk5ppzTWmjiIg4PAQYDJMTk4CBBHHMQRB3EQRxzEEQdxEEccxBEHcRBHHMQRB3EQRxzEEQdxEEccxBEHcRBHHMQRB3EQRxzEEQdxEEccxBEHcRBHHMQRB3EQRxzEEQdxEEccxBEHcRBHHMQRB3EQRxzEEQdxuMQZxBJHHMQRB3EQRxzEEQdxEEccxBEHcRBHHMQRB3E4Nk5XK0+D4WdIAAAAAElFTkSuQmCC", "w": 412, "h": 312 },
  SHADE_TV: { "es": "data:image/png;base64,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", "w": 960, "h": 424 },
  SHADE_PATH_TV: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAA8AAAAFkCAMAAADYGqJ4AAADAFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACzMPSIAAABAHRSTlMAAQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyAhIiMkJSYnKCkqKywtLi8wMTIzNDU2Nzg5Ojs8PT4/QEFCQ0RFRkdISUpLTE1OT1BRUlNUVVZXWFlaW1xdXl9gYWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXp7fH1+f4CBgoOEhYaHiImKi4yNjo+QkZKTlJWWl5iZmpucnZ6foKGio6SlpqeoqaqrrK2ur7CxsrO0tba3uLm6u7y9vr/AwcLDxMXGx8jJysvMzc7P0NHS09TV1tfY2drb3N3e3+Dh4uPk5ebn6Onq6+zt7u/w8fLz9PX29/j5+vv8/f7/qVjM+gAAHq9JREFUeNrtnQncdV05h/e9vkiTZpXmpHlQiVQ0j5LmOQ2aR5XmUkQkIiKZMkREIiIyRCIiIkNEIjJkisjsJ1/fc/Za//te99pnn/O+ffv6v8979lr33s/b8DvXue49nL3L/5A18t//9V//+R///u//9qEP/eu/fPCD//xPH/jAP/7D3//93/3t+9//N3/913/1l+9731/8+Xvf+2d/+p73/Mm73/3Hf/Sud/3hH7zznb//e7/7u7/zjnf89m+9/e2/+Rtve9uv/9pb3/qrv/KWt/zyL735zb/4pjf9ws+/8Y0/97M/+zM//YY3/NRPvv71P/Hjr3vdj/3oa1/7Iz/8mtf80Ktf/YM/8KpXff/3vfKV3/s9r3jFd3/Xd37nd7z85d/+bd/6rd/yzS972Te99KXf+A0vecnXf92LX/y1X/OiF331V73whV/5ghd8xZc///lf9qXPe96XfPFzn/uc53zRFz372c961jOf+YxnPP3pT3vaU5/6lKc8+clf+KQnPfGJT3jCF3zB4x//uMc99rGPecyjH/2oRz3ykY94xMMf/rCHPfShD3nI53/+gx/8oAc98IEPeMDn3f/+97vffe97n/vc+973utc973mPe9z97ne7213vepe73PnOd7rT537uHe/4OZ9zhzt89u1vf7vb3fa2t7nNrW99q1vd8pa3uMXNb36zm930pje5yWd91md+5o1vfKMb3fCGn/EZN7jBp3/6p13/+p/6qde73nWve53rfMqnXPva17rWNa95jWtc/epXu9pVr3qVq1z5yle60id/8hWv+ElXuMLlL3+5y132spe5zKUvfalLXfKSn/iJl7jExS9+sYt9widc9KIXuciFL3yhC13wghe4wPnP//HnO995z3ue85z73Oc618d93DnP+bEf+zEfc45znHFGKWbT2TBlIoQAMCEEgAkhAEwIABNCAJgQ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", "w": 960, "h": 356 },
  BTN_GOLD_232: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAdAAAABkBAMAAADEX3zkAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAADtSURBVHja7di7EcIAEENBgymAgAIIXAABBfBx/zWRX0wiea8DJTs3b1nG7aU3d55Ld37m0LV06HsOvZQOfc2hW+nQ+xz6LB16hW45uocZCt02dA8zFLrQhS50oQvdv6N7Kt35hW47urfSoQ/olqPrpW9DV7z20oeiK15DV0fx0kNXR/HSQxe60IUudAPQFa+hG4queA3dTHS99G3oitde+lB0xWvo6iheeujqKF566EIXutCFbgC64jV0Q9EVr6Gbia6Xvg1d8dpLH4queA1dHcVLD10dxUsPXehCF7rQDUBXvIZuKLriNXQz0f0BdSBqy+37O68AAAAASUVORK5CYII=", "w": 232, "h": 50 },
  BTN_GOLD_380: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAvgAAABkBAMAAAABN1nBAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAAFSSURBVHja7dq5EcJAAENRcxRAQAEEFEBAAVz918Q43Xwlz/iphB+9QMsy7Gexje2PksT2GeOfNIntPcY/axLba4x/1yS22xj/qUlsF9iBHdgRvxsfdmBnn9gRvxhfEtiBHYMd2DHYgR2bgp2DJLF9YQd2YGfdVZPYHrADO7Ajfjc+7BSx4zCVm8PUlqQJO0XsOEzl5jAFO7Ajfjk+7MDOPrEjfjG+JLADOwY7sGOwAzs2BTsOU7k5TMEO7DhMhecwBTuwI345PuwUseMwlZvD1JakCTtF7DhM5eYwBTuwI345PuzAzj6xI34xviSwAzsGO7BjsAM7NgU7DlO5OUzBDuw4TIXnMAU7sCN+OT7sFLHjMJWbw9SWpAk7Rew4TOXmMAU7sCN+OT7swM4+sSN+Mb4ksAM7BjuwY7ADOzYFOw5TuTlMwQ7sOEyF5zAFO7Cz7g9DtMbsn7Fh2wAAAABJRU5ErkJggg==", "w": 380, "h": 50 },
  BTN_GOLD_160: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAUAAAABgBAMAAACeZbYbAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAAC7SURBVHja7dmxDYNAEARAMC7AgQtw4AIIXAAG+q+J+GN00j7MVbDJjrS6YWhuj7s23yMu39pZwGdcwKUN+I0L+OksYHqJx7h8W2clnuIC/ilDGcpQhjKUuZEyBsnlBwllKEMZytSW+B0XcO6sxL+4gC/KUIYylKEMZW6kjEFy9UFCGcpQhjK1JfbCOVtiLxzKUIYylKEMZQwSg6SwxJShDGUoU1tiL5yzJfbCoQxlKEMZylDGIDFI6kp8ANGmi9PmpqXIAAAAAElFTkSuQmCC", "w": 160, "h": 48 },
  BTN_GOLD_176: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAWAAAABcBAMAAACigHIdAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAADHSURBVHja7dmxEYMwEEVBYSiAwAUQUAABBQB2/zU5vpQBdPKsKvjRm51TKeF907+495V+7xEH9+kH73HwkH7wFgfP6QdPjQ8WiZsj0dzg5iLxTj94aTwSa/rBo6qp2l9VDX3QJ+7t0u/9iMSzkVA19EEf9EEf9EEf9DkfCbdsVVM19EGfqpFwyxaJomrogz7ogz7ogz7oc1Uk3LJVTdXQB31qRsItWyR846MP+qAP+qAP+qDPZZFwy1Y1VUMf9KkaCbdskYh7f3Gkd8LelSoBAAAAAElFTkSuQmCC", "w": 176, "h": 46 },
  BTN_BLACK_246: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAewAAABoBAMAAADBUt4pAAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAADXSURBVHja7ddBEYBAEAPBK0ACAngg4CQAhX9N/IOE9DrYz6R6jLi34vLrpeLrJ99eK96+8+2t4u0r3z4r3j68LeRtIS99uzTke8XbU8iLQ26/QAREQARE7JeQgwiIgAiICDmI2C8QAREQARH7JeQgIuQgIuQgYr9ABERABETsl5CDCIiACIgIOYjYLxABERABESEHERABERARchCxXyACIiACIvZLyEEEREAERIQcROwXiNgvELFfQg4iIAIiICLkIGK/QAREQARE7JeQgwiIgAiICPkv5B9yOdMpKYoOrgAAAABJRU5ErkJggg==", "w": 246, "h": 52 },
  BTN_WHITE_124: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPgAAABoBAMAAAAumSB7AAAAD1BMVEUAAAD///////////////+PQt5oAAAABXRSTlMAQIC///YVGPYAAACJSURBVHja7dVBDYAwFETBBpBQARwQgARo8K+J+wr4JWHWwLtsMq3FnsJleylsj4yvhfE741th/Mr4URjfPxX/7dmnxqeevRfGT2fHClawghWsYAUrWMEKVrCCFaxgBStYwQpWsIIVrGAFK1jBClawghWsYAUrWMEKVrCCFaxgBStYwQpWsIKVbL/mIagmb8LN7wAAAABJRU5ErkJggg==", "w": 124, "h": 52 },
  BTN_BLACK_166: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAUwAAABgBAMAAACEWVaVAAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAAC9SURBVHja7dmxEYNAEANAjCmAgAIcuAAHFGBs+q+J+JOPCHSwV4ES7YzmhqG5PfTalGNoyl/JmFNozG8b8x0a81UyZo2iP0JT/ksW/Rkac+MRj3jEIx7xiEeGkCHUKzqPeMQjHqUUfQmN+SlZ9DU05swjHvGIRzziEY8MIUOoU3Qe8YhHPEopusfVmUX3uOIRj3jEIx7x6AoeGUI3HEI84hGPeJRSdI+rM4vuccUjHvGIRzzi0RU8MoTuN4QO8GEk4l/psAkAAAAASUVORK5CYII=", "w": 166, "h": 48 },
  BTN_DARK_176: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAWAAAABYBAMAAAA5ETALAAAAD1BMVEUAAAAoIEgqIEYpIUcqIUcYjJgIAAAABXRSTlMAQIC///YVGPYAAAC9SURBVHja7di5DYBADAVRrgIIKICAAggogKv/mogtbcrKKz1XMNHI87su3Jv+Iu+QnveOwGN64CsCT+mBzwi8pQdeI/CRHngmiaqSaA6YJP6WRHPAJEESjUtiSQ+8k0RVSfTpeR+SqCsJr48+0kdGFCOKPtJH+siIQhL6SB+RhBGFJEqS8ProI31kRDGi6CN9pI+MKCShj/QRSRhRSKIoCa+PPtJHRhQjij7SR/rIiEIS+kgfkYQRhSRKkvgAYeHLk5bj7OMAAAAASUVORK5CYII=", "w": 176, "h": 44 },
  BTN_DARK_122: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPQAAABcBAMAAACrToVOAAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAACjSURBVHja7di7EYNAEARR9AlAhgLAUAAYBIAk8o8JexOYg7u3CbQzU12z01RuD14l34PkX0U/guhvRT+D6K2iP0H0fBr0kAFviG4Y8HcQvZwm4GsQ/dKtQbtFHtmA34Lkv4CP2i3yIA/yII8e5GHV6xZ5WPVdrPp2AfcSJg/yIA/yuKw8rHrdIg+rvodV7yVMHuRBHuRBHla9bln15OElnA34Acz+T9fgongEAAAAAElFTkSuQmCC", "w": 122, "h": 46 },
  BTN_GOLD_TV: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAARwAAABcBAMAAABO9RcLAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAACpSURBVHja7di7DcJQEERRYyjAgQsgoAACCsCf/msiZgOLAGn87LMV3ORIq+m671uzV2r6bM1ccq7ZnKnk3LI575LzyObcS84rmzOABRZYYEVh7SwHrC1YO8sBCyywwAILLLDAOjSsMZvzBOt3WJdszQIWWGCBlYXlM92CZaRs5zO1/oMFFli2FJ+pLaX9zxQssMACCyywwALrv7CMlA3Bsv6DBRZYp4b1Acp2IEVroa72AAAAAElFTkSuQmCC", "w": 142, "h": 46 },
  BTN_DARK_TV: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAWQAAABcBAMAAACra9JnAAAAD1BMVEUAAAAoIEgqIEYpIUcqIUcYjJgIAAAABXRSTlMAQIC///YVGPYAAAC/SURBVHja7dm7DcJAFERRG7sAAgogcAEOKIDP9l+TY54gMlqN0dkKbnSktzMM76/lv1J8yi9+luQpP/lRkuf85HtJXvKTryX5lp98BgYwgAEMYASDccBkYPQA44DJwAAGMIABDGAAAxjAAAYwvoBxyU9egdEfjDG/+AUMYAADGMBIBsMV1QMMw44rqlmCgQEMYAADGD8HwxUFjOafFhjAAAYwgAEMYAADGMD4azAMO8D4CIYlGBjAAAYwgLELjA2pR5AyUCTv9AAAAABJRU5ErkJggg==", "w": 178, "h": 46 },
  CHIP_SERVER_TV: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAaQAAABQBAMAAACkFhy9AAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAAC5SURBVHja7dg5EYBQEERBLgEECCBAAAECuPxrIqPWwp/qdTDJq63uunJvxNVFQ8Siu04aIyZdddIUMemsk7aISWv4pLzg9RGLnvCGBwZPw1sI3hExafa0NhY8DW8heEvEpN3T2ljwNBw8gAdPK3gAD+DB0woewAN48LSCB/AAHjyt4AE8gAdPK3jQcPDgaQUPGg4ePK3gQcPBA3gADxoOHsADeNBw8AAewIOGgwfwAB40HDyAB0/rfx9nWHBxVtXcBQAAAABJRU5ErkJggg==", "w": 210, "h": 40 },
  CHIP_SERVER: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAZgAAABYBAMAAAA6ivxmAAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAAC/SURBVHja7deBCcRQCARRSW3pv4Yr4VeQpAYPFJFnB8M6i173orlizzybYF4wQ+e3CSYkM1SZAAMGTMr/UM2SKT8zw5pJpnwOGDBgkv6rZsk0KAMGDJic/6pZMuVvpjWTTPW8AQYMmLT/qlkyDcqAGXpmKoCx/i+BOWBG+68AJNOgDBgwYHL+q2bJ1J+Z1kwy9T8zGDBgsv6rZsk0KAMGDJic/6pZMuVvpjWTTN0cMGDA/Ou/apZMgzJghp6ZER9Wq3tt+bjb7AAAAABJRU5ErkJggg==", "w": 204, "h": 44 },
  BACK: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHwAAABYBAMAAADFDY6tAAAAG1BMVEUAAAAAAAAAAAAAAAAAAABAQECAgIC/v7////9tHGJDAAAACXRSTlMAQIC///////8trPVxAAABMUlEQVR42uWX223DMAxFLzRBHgs47gRBV+j6TTYItIBTTiAXdD6SICapiAUIVPzQl4+PpAtRdvpyVYKnig+fQ/HswxFpn9EvnhEZnM9eEDl5p536xQsig3Pa6f/i+4O9czKejh8bR3AjMLTb03BbnNZqFHyEhWuTZ3lpt7P8YvR4GV/kuRm35RpeIdfwCvlt51bxGrkSXI1ctrMc+897HcSlr+E7HrYPtXZ2ZPz14UE4MJU4vbN1uQbPIn7l4eehJoL0xhV8iXz6vtcZ7+BL5mNFoxNw1qeh/ZKy9Zq9Qk9qszL1Om7qddzUG/ii35g7J/b5C6xbRsVZT+121pPRajS8nKb2S4oP3hkOu93j+8TzH/3DRthn9ItnRAbnsxdETt5pp37xgsjgnHYKxZ8+On8BDAWcteeb0FEAAAAASUVORK5CYII=", "w": 62, "h": 44 },
  TAG_GOLD: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIwAAAA0BAMAAACqd80VAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAAB8SURBVHjazdAxAYBADATBk4CESEBCyONfEx0KpsgKmGLzik4IM4Zpw9QqJjGHYw7HrNnEhDBjmMcwt2HKMCHMrGLaMGWYEGZWMW2YMsxFmBPCjGHaMLWKCWHGMG2YWsWEMGOYxzC3YcowIcysYtowZZgQZlYxbZgyzPUrH77fhQqudGNfAAAAAElFTkSuQmCC", "w": 70, "h": 26 },
  TAG_BLACK: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAKgAAAA0BAMAAADswW6/AAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAAB6SURBVHja1dExAcAwEMNAQwgEQwgE51P+mDqVQTVYAG6Rnv+7AtAh0BDoJlATqER8akFDoK5BBaBTg4ZAXYMKQKcGDYGaQBeBCkCHQA+BbgI1gQpAL4EOgYZAXYMKQKcGDYG6BhWATg0aAnUNKgAdAj0EGgI1ga7PfAE54E1hMhc/yAAAAABJRU5ErkJggg==", "w": 84, "h": 26 },
  CAP_L_GOLD: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYBAMAAAAHPcopAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAABxSURBVHjahdGxDURBDEJBoAJKcP9VXrbrr3vSOhohiBydy1UoNbLINZtDiyg9CoPdEi3imgXTwbREi7hmuSxSj0JEXSOLXLOhNKLUyCLXbA4tovQoDHZLtIj6/+03HUxLtIhrlssi9ShE1DWyyDWbwx8S9gNZZGiKNwAAAABJRU5ErkJggg==", "w": 10, "h": 44 },
  CAP_R_GOLD: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYBAMAAAAHPcopAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAAB0SURBVHjahcuxDcBADEJRlNmy/wwegQlMqvhcfOmonhA87+TRnz7UYZBGrlsNI6J0GRRuTYyI69bYFrYmRsR160MjdRm0aBukketW1LaoDdLIdathRJQug8KtiRFx3RrbwtbEiLhufWikLoMWbYM0ct1q+AE6CkCx80mWUAAAAABJRU5ErkJggg==", "w": 10, "h": 44 },
  CAP_L_DARK: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYBAMAAAAHPcopAAAAD1BMVEUAAAAcFDAaFDAbFTAbFTBpmajPAAAABXRSTlMAQIC///YVGPYAAABxSURBVHjahdGxDURBDEJBoAJKcP9VXrbrr3vSOhohiBydy1UoNbLINZtDiyg9CoPdEi3imgXTwbREi7hmuSxSj0JEXSOLXLOhNKLUyCLXbA4tovQoDHZLtIj6/+03HUxLtIhrlssi9ShE1DWyyDWbwx8S9gNZZGiKNwAAAABJRU5ErkJggg==", "w": 10, "h": 44 },
  CAP_R_DARK: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYBAMAAAAHPcopAAAAD1BMVEUAAAAcFDAaFDAbFTAbFTBpmajPAAAABXRSTlMAQIC///YVGPYAAAB0SURBVHjahcuxDcBADEJRlNmy/wwegQlMqvhcfOmonhA87+TRnz7UYZBGrlsNI6J0GRRuTYyI69bYFrYmRsR160MjdRm0aBukketW1LaoDdLIdathRJQug8KtiRFx3RrbwtbEiLhufWikLoMWbYM0ct1q+AE6CkCx80mWUAAAAABJRU5ErkJggg==", "w": 10, "h": 44 },
  CAP_L_BLACK: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYBAMAAAAHPcopAAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAABxSURBVHjahdGxDURBDEJBoAJKcP9VXrbrr3vSOhohiBydy1UoNbLINZtDiyg9CoPdEi3imgXTwbREi7hmuSxSj0JEXSOLXLOhNKLUyCLXbA4tovQoDHZLtIj6/+03HUxLtIhrlssi9ShE1DWyyDWbwx8S9gNZZGiKNwAAAABJRU5ErkJggg==", "w": 10, "h": 44 },
  CAP_R_BLACK: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYBAMAAAAHPcopAAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAAB0SURBVHjahcuxDcBADEJRlNmy/wwegQlMqvhcfOmonhA87+TRnz7UYZBGrlsNI6J0GRRuTYyI69bYFrYmRsR160MjdRm0aBukketW1LaoDdLIdathRJQug8KtiRFx3RrbwtbEiLhufWikLoMWbYM0ct1q+AE6CkCx80mWUAAAAABJRU5ErkJggg==", "w": 10, "h": 44 },
  CAP_L_WHITE: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYBAMAAAAHPcopAAAAD1BMVEUAAAD///////////////+PQt5oAAAABXRSTlMAQIC///YVGPYAAABxSURBVHjahdGxDURBDEJBoAJKcP9VXrbrr3vSOhohiBydy1UoNbLINZtDiyg9CoPdEi3imgXTwbREi7hmuSxSj0JEXSOLXLOhNKLUyCLXbA4tovQoDHZLtIj6/+03HUxLtIhrlssi9ShE1DWyyDWbwx8S9gNZZGiKNwAAAABJRU5ErkJggg==", "w": 10, "h": 44 },
  CAP_R_WHITE: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYBAMAAAAHPcopAAAAD1BMVEUAAAD///////////////+PQt5oAAAABXRSTlMAQIC///YVGPYAAAB0SURBVHjahcuxDcBADEJRlNmy/wwegQlMqvhcfOmonhA87+TRnz7UYZBGrlsNI6J0GRRuTYyI69bYFrYmRsR160MjdRm0aBukketW1LaoDdLIdathRJQug8KtiRFx3RrbwtbEiLhufWikLoMWbYM0ct1q+AE6CkCx80mWUAAAAABJRU5ErkJggg==", "w": 10, "h": 44 },
  BAR_0: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGI5LWU7LWQ5LWM6LWI6LWI6LWE6L2Q6L2Q6L2M6L2M6L2M6LmM6L2M6LmOSTguYAAAAEHRSTlMANT9IUFhgYZ6krLfCy9D/N29EbgAAAJBJREFUeNrl0+ENQ2AYReFX8Kcq6QZGYANGsEFHsIJN2KA2YIN2E0FEtFLy3TXO3eDJyTUzs+oErnZyG4n0h5OHRPmu6DGRPon+JNJb0d/YqwdE+VfR70T6LHpOpHei90R65uQ+Uf5T9IhIX0RPifRB9BeRXji5R5Qfin4j0lfREyL9I3pDpJeiE+V/w9I3yS/ffBFZrn80UwAAAABJRU5ErkJggg==", "w": 250, "h": 10 },
  BAR_1: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKRJREFUeNpjYGBgYOj/jwDL0kYIMAD5nOE+ktfLRorXBUA+50Dy+a+R4vNkcKTzIHn9+0jxeiLY6/ZIXt82srL6eSSvTxtRWZ0Zyee/R1ZW50by+s+RldX1R25W3z8SGzTgrM40ErN6CkZW/zVys/qxkeJ1B7DX549m9f////8ZWVmdcyRm9SSMrH5tZGX1ETlMoQD2OpLP/40Un6cyoHt9hGV1ADCSL0s6fwpWAAAAAElFTkSuQmCC", "w": 250, "h": 10 },
  BAR_2: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKRJREFUeNpjYGBgYOj/jwMsSxu+wADkc4b7uLxeNoy9LgDyOQcun/8axj5PBkc6Dy6vfx/GXk8Ee90el9e3Dfusfh6X16cN96zOjMvnv4d9VufG5fWfwz6r64/crL5/JDZowFmdaSRm9RT8Wf3XyM3qx4ax1x3AXp8/mtXRwZ9hn9U5R2JWT8Kf1a8N+6w+IocpFMBex+Xzf8PY56kMeL0+/LM6AGm/yq/pL8bnAAAAAElFTkSuQmCC", "w": 250, "h": 10 },
  BAR_3: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKZJREFUeNpjYGBgYOj/TwRYlja8gAHI5wz3ifF62TDzugDI5xzE+PzXMPN5MjjSeYjx+vdh5vVEsNftifH6tmGZ1c8T4/VpwzGrMxPj89/DMqtzE+P1n8Myq+uP3Ky+fyQ2aMBZnWkkZvUU4rP6r5Gb1Y8NM687gL0+fzSr4wN/hmVW5xyJWT2J+Kx+bVhm9RE5TKEA9joxPv83zHyeykC014dnVgcAiXVaLqH/kOcAAAAASUVORK5CYII=", "w": 250, "h": 10 },
  BAR_4: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKZJREFUeNpjYGBgYOj/TyJYljb0gQHI5wz3SfV62TDwugDI5xyk+vzXMPB5MjjSeUj1+vdh4PVEsNftSfX6tmGT1c+T6vVpwyWrM5Pq89/DJqtzk+r1n8Mmq+uP3Ky+fyQ2aMBZnWkkZvUU8rL6r5Gb1Y8NA687gL0+fzSrEwv+DJuszjkSs3oSeVn92rDJ6iNymEIB7HVSff5vGPg8lYEsrw+frA4A74Lpnrq4ZuwAAAAASUVORK5CYII=", "w": 250, "h": 10 },
  BAR_5: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKZJREFUeNpjYGBgYOj/TwFYljY0gQHI5wz3KfF62RD1ugDI5xyU+PzXEPV5MjjSeSjx+vch6vVEsNftKfH6tiGd1c9T4vVpQzmrM1Pi899DOqtzU+L1n0M6q+uP3Ky+fyQ2aMBZnWkkZvUUyrP6r5Gb1Y8NUa87gL0+fzSrkwP+DOmszjkSs3oS5Vn92pDO6iNymEIB7HVKfP5viPo8lYFirw/trA4Am/V5Hc+Y+bIAAAAASUVORK5CYII=", "w": 250, "h": 10 },
  BAR_6: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKdJREFUeNpjYGBgYOj/Ty2wLG3IAAOQzxnuU83rZUPH6wIgn3NQzee/ho7Pk8GRzkM1r38fOl5PBHvdnmpe3zbUsvp5qnl92hDL6sxU8/nvoZbVuanm9Z9DLavrj9ysvn8kNmjAWZ1pJGb1FCpn9V8jN6sfGzpedwB7ff5oVqcY/BlqWZ1zJGb1JCpn9WtDLauPyGEKBbDXqebzf0PH56kM1PX6kMvqABVLFJBgTHhMAAAAAElFTkSuQmCC", "w": 250, "h": 10 },
  BAR_7: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKdJREFUeNpjYGBgYOj/TwuwLG1QAwOQzxnu08TrZYPb6wIgn3PQxOe/BrfPk8GRzkMTr38f3F5PBHvdniZe3zYUsvp5mnh92hDI6sw08fnvoZDVuWni9Z9DIavrj9ysvn8kNmjAWZ1pJGb1FBpm9V8jN6sfG9xedwB7ff5oVqcq+DMUsjrnSMzqSTTM6teGQlYfkcMUCmCv08Tn/wa3z1MZaOf1IZHVAb7tpADjKqXKAAAAAElFTkSuQmCC", "w": 250, "h": 10 },
  BAR_8: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKdJREFUeNpjYGBgYOj/T2uwLG3QAQOQzxnu09zrZYPP6wIgn3PQ3Oe/Bp/Pk8GRzkNzr38ffF5PBHvdnuZe3zZYs/p5mnt92iDN6sw09/nvwZrVuWnu9Z+DNavrj9ysvn8kNmjAWZ1pJGb1FDpl9V8jN6sfG3xedwB7ff5oVqcZ+DNYszrnSMzqSXTK6tcGa1YfkcMUCmCv09zn/wafz1MZ6OP1QZvVAa71M39wLrb7AAAAAElFTkSuQmCC", "w": 250, "h": 10 },
  BAR_9: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKhJREFUeNpjYGBgYOj/T0+wLG1QAAOQzxnu09XrZYPD6wIgn3PQ1ee/BofPk8GRzkNXr38fHF5PBHvdnq5e3zaYsvp5unp92iDK6sx09fnvwZTVuenq9Z+DKavrj9ysvn8kNmjAWZ1pJGb1lAHI6r9GblY/Nji87gD2+vzRrE4X8GcwZXXOkZjVkwYgq18bTFl9RA5TKIC9Tlef/xscPk9loL/XB1VWBwDlVMLv7CGUbAAAAABJRU5ErkJggg==", "w": 250, "h": 10 },
  BAR_10: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKNJREFUeNrt2LkNg1AQRdGRnWBBQAl0AB1AK2YrgTbISMkogZSMlIzUZVgsAsQU4RuMXwdHX1cafRERqU9sXUktuuXy4egVRvdvucPJV0ye6aN7HP2L0d9Kjzl6D6c+cfSGTf3JyTc4dZejL3Dqod3UB4sHjab+sJh6Tqe+2k19xOiJ0tt/6r/fDqf+sph6Sqc+w6mb/KYIlM7JD0xeCEynU78AnsReYisvIEwAAAAASUVORK5CYII=", "w": 250, "h": 10 },
  BAR_11: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKhJREFUeNpjYGBgYOj/PyjAsjR6AgOQzxnuDw6vl9HV6wIgn3MMDp//oqvPk8GRzjM4vP6drl5PBHvdfnB4fdsAZPXzg8Pr0+if1ZkHh89/D0BW5x4cXv85AFldf+Rm9f0jsUEDzupMIzGrpwymrP5r5Gb1Y3T1ugPY6/NHs/rAgj8DkNU5R2JWTxpMWf3aAGT1ETlMoQD2+uDw+T+6+jyVYRB5fSCyOgDSYe3SoDAePgAAAABJRU5ErkJggg==", "w": 250, "h": 10 },
  BAR_12: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKdJREFUeNpjYGBgYOj/P+jAsjRaAwOQzxnuDz6vl9Hc6wIgn3MMPp//ornPk8GRzjP4vP6d5l5PBHvdfvB5fRudsvr5wef1afTJ6syDz+e/6ZTVuQef13/SKavrj9ysvn8kNmjAWZ1pJGb1lMGa1X+N3Kx+jOZedwB7ff5oVh884A+dsjrnSMzqSYM1q1+jU1YfkcMUCmCvDz6f/6O5z1MZBqnX6ZXVAUxkfVEi7FscAAAAAElFTkSuQmCC", "w": 250, "h": 10 },
  BAR_13: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKdJREFUeNpjYGBgYOj/P6jBsjRaAAOQzxnuD26vl9HE6wIgn3MMbp//oonPk8GRzjO4vf6dJl5PBHvdfnB7fRsNs/r5we31abTL6syD2+e/aZjVuQe313/SMKvrj9ysvn8kNmjAWZ1pJGb1lKGQ1X+N3Kx+jCZedwB7ff5oVh+c4A8NszrnSMzqSUMhq1+jYVYfkcMUCmCvD26f/6OJz1MZhoDXaZnVAQy+DNDgjFqYAAAAAElFTkSuQmCC", "w": 250, "h": 10 },
  BAR_14: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKdJREFUeNpjYGBgYOj/P3TAsjQqAQOQzxnuDyGvl1HL6wIgn3MMIZ//opbPk8GRzjOEvP6dWl5PBHvdfgh5fRt1s/r5IeT1aVTN6sxDyOe/qZvVuYeQ139SN6vrj9ysvn8kNmjAWZ1pJGb1lCGX1X+N3Kx+jFpedwB7ff5oVh8C4A91szrnSMzqSUMuq1+jblYfkcMUCmCvDyGf/6OWz1MZhprXqZzVAQZIqDRAQfUZAAAAAElFTkSuQmCC", "w": 250, "h": 10 },
  BAR_15: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKZJREFUeNpjYGBgYOj/PzTBsjQKgAHI5wz3h6jXyyjxugDI5xxD1Oe/KPF5MjjSeYao179T4vVEsNfth6jXt1Ge1c8PUa9PozirMw9Rn/+mPKtzD1Gv/6Q8q+uP3Ky+fyQ2aMBZnWkkZvWUIZ3Vf43crH6MEq87gL0+fzSrDzHwh/KszjkSs3rSkM7q1yjP6iNymEIB7PUh6vN/lPg8lWEoe50KWR0Aw9E3syu8wGEAAAAASUVORK5CYII=", "w": 250, "h": 10 },
  BAR_16: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKZJREFUeNpjYGBgYOj/P/TBsjQSgQHI5wz3h4HXy0j1ugDI5xzDwOe/SPV5MjjSeYaB17+T6vVEsNfth4HXt5GX1c8PA69PIyurMw8Dn/8mL6tzDwOv/yQvq+uP3Ky+fyQ2aMBZnWkkZvWUYZPVf43crH6MVK87gL0+fzSrD2Hwh7yszjkSs3rSsMnq18jL6iNymEIB7PVh4PN/pPo8lWG4eJ3MrA4Ax8DHI/UVmLsAAAAASUVORK5CYII=", "w": 250, "h": 10 },
  BAR_17: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKZJREFUeNpjYGBgYOj/P7zAsjQigAHI5wz3h5nXy4jxugDI5xzDzOe/iPF5MjjSeYaZ178T4/VEsNfth5nXtxGf1c8PM69PIzqrMw8zn/8mPqtzDzOv/yQ+q+uP3Ky+fyQ2aMBZnWkkZvWUYZnVf43crH6MGK87gL0+fzSrDxPwh/iszjkSs3rSsMzq14jP6iNymEIB7PVh5vN/xPg8lWE4ep2ErA4AEhVWom93phoAAAAASUVORK5CYII=", "w": 250, "h": 10 },
  BAR_18: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKRJREFUeNpjYGBgYOj/P4zBsjTswADkc4b7w9nrZTi8LgDyOcdw9vkvHD5PBkc6z3D2+nccXk8Ee91+OHt9G96sfn44e30avqzOPJx9/htvVucezl7/iTer64/crL5/JDZowFmdaSRm9ZThn9V/jdysfgyH1x3AXp8/mtWHI/iDN6tzjsSsnjT8s/o1vFl9RA5TKIC9Ppx9/g+Hz1MZhr3X8Wd1AEu58gbqRspfAAAAAElFTkSuQmCC", "w": 250, "h": 10 },
  BAR_19: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAA6LGOFaE5XRVw6L2M6L2M6LmNgTFm9lT+ZeUqJbE7LoDzWqTncrTjbrTj/yS48PPG8AAAAEHRSTlMAP2egwtD//7Dy//f5+///oNRuwgAAAKJJREFUeNpjYGBgYOj/P0LAsjQEMAD5nOH+SPF6GZLXBUA+5xgpPv+F5PNkcKTzjBSvf0fyeiLY6/YjxevbMLL6+ZHi9WnoWZ15pPj8N0ZW5x4pXv+JkdX1R25W3z8SGzTgrM40ErN6ysjK6r9GblY/huR1B7DX549m9eEO/mBkdc6RmNWTRlZWv4aR1UfkMIUC2Osjxef/kHyeyjCivI6Z1QGTPYGF3B4lyAAAAABJRU5ErkJggg==", "w": 250, "h": 10 },
  BAR_20: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAAUBAMAAACJy9KPAAAAMFBMVEUAAAD/ySv/xyz/yi3/yi3/yS3/yi3/yi3/yC3/yi//yS//yS//yi//yS7/yS//yS7ZMcBbAAAAEHRSTlMALzc/SFBYYGGep7K9yND/hTHjzwAAAJRJREFUeNrl0W0NggAURuE7B/wA3IhAAyJgA4hAAyJYgQg00AbaABoYwU2cc3zp7lvjnAbPjpmZnX/AOpfbk0jPXB4R5bOmH4n0l+gtkd6L/iDSc5eHRPmi6SmRPoleEelX0Qci/eTygChfNT0h0t+il0T6XfQbkV67/ECUb5oeE+kf0QsifRT9QqQ3ohPlu2HpX8n/YwYSRrj41N0AAAAASUVORK5CYII=", "w": 250, "h": 10 },
  TICK_ON_3: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPIAAAAUAgMAAADKG4ioAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAAUklEQVR42mNgYJBaRS6YwMDAoEWR7iyydTsA7V5FiW5GsjWvZGBgYKJINxvZulcwMDBwka17CQMl0b1gAKO7YeCie9UARzfbAEa31ABGN0VlAwDcVgPNQW7JDQAAAABJRU5ErkJggg==", "w": 121, "h": 10 },
  TICK_OFF_3: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPIAAAAUAgMAAADKG4ioAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAAUklEQVR42mNgYJBaRS6YwMDAoEWR7iyydTsA7V5FiW5GsjWvZGBgYKJINxvZulcwMDBwka17CQMl0b1gAKO7YeCie9UARzfbAEa31ABGN0VlAwDcVgPNQW7JDQAAAABJRU5ErkJggg==", "w": 121, "h": 10 },
  TICK_ON_4: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAAAUAgMAAABZv/9PAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAATklEQVR42mNgYJBaRSxYycDAoEWS6iyiVS8Bmr2KFNWMxKuewMDARJJqNuJVNzAwcBGv2oGU4F5Fw+BeQcPgXkDb4GajYXBL0TC4ScoLAJcfNXl7Te8KAAAAAElFTkSuQmCC", "w": 90, "h": 10 },
  TICK_OFF_4: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAAAUAgMAAABZv/9PAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAATklEQVR42mNgYJBaRSxYycDAoEWS6iyiVS8Bmr2KFNWMxKuewMDARJJqNuJVNzAwcBGv2oGU4F5Fw+BeQcPgXkDb4GajYXBL0TC4ScoLAJcfNXl7Te8KAAAAAElFTkSuQmCC", "w": 90, "h": 10 },
  TICK_ON_5: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAI4AAAAUAgMAAAAmbu2+AAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAAUUlEQVR42mNgYJBaRQBMYGBg0CJGURYhRQ5Ak1YRoYiRkJqVDAwMTMQoYiOkaAUDAwMXIUVLGIgIpgVUC6YGagXTKqoGExvVgkmKasFETJIDAEtKt6fNHVaoAAAAAElFTkSuQmCC", "w": 71, "h": 10 },
  TICK_OFF_5: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAI4AAAAUAgMAAAAmbu2+AAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAAUUlEQVR42mNgYJBaRQBMYGBg0CJGURYhRQ5Ak1YRoYiRkJqVDAwMTMQoYiOkaAUDAwMXIUVLGIgIpgVUC6YGagXTKqoGExvVgkmKasFETJIDAEtKt6fNHVaoAAAAAElFTkSuQmCC", "w": 71, "h": 10 },
  TICK_ON_6: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHYAAAAUAgMAAAAl9SHTAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAATklEQVR42mNgYJBahRNMYGBg0MIvnYVb2gGoexVeaUbcsisZGBiY8Euz4ZZewcDAwIVbegkDXm8voMjbDZR4exXF3majyNtSFHkbf2IAAMG0Z/dRP1CDAAAAAElFTkSuQmCC", "w": 59, "h": 10 },
  TICK_OFF_6: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHYAAAAUAgMAAAAl9SHTAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAATklEQVR42mNgYJBahRNMYGBg0MIvnYVb2gGoexVeaUbcsisZGBiY8Euz4ZZewcDAwIVbegkDXm8voMjbDZR4exXF3majyNtSFHkbf2IAAMG0Z/dRP1CDAAAAAElFTkSuQmCC", "w": 59, "h": 10 },
  TICK_ON_7: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAAAUAgMAAAAGrnAGAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAAS0lEQVR42mNgYJBahQ2sZGBg0MIpk4VVZglQzypcMozYZSYwMDDhlGHDLtPAwMCFXcYBl3dWkeGdFWR4ZwF53mEjwztSZHgHZ7wBADcSK8orCmoBAAAAAElFTkSuQmCC", "w": 50, "h": 10 },
  TICK_OFF_7: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAAAUAgMAAAAGrnAGAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAAS0lEQVR42mNgYJBahQ2sZGBg0MIpk4VVZglQzypcMozYZSYwMDDhlGHDLtPAwMCFXcYBl3dWkeGdFWR4ZwF53mEjwztSZHgHZ7wBADcSK8orCmoBAAAAAElFTkSuQmCC", "w": 50, "h": 10 },
  TICK_ON_8: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFYAAAAUAgMAAABqqCIDAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAATUlEQVR42mNgYJBahQEmMDAwaGEXzsIUdgCqXoVVmBFTdCUDAwMTdmE2TOEVDAwMXJjCSxiwOnsBSc5uIMXZq0h2NhtJzpYiydnYIwEA01z9qPpvJNAAAAAASUVORK5CYII=", "w": 43, "h": 10 },
  TICK_OFF_8: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFYAAAAUAgMAAABqqCIDAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAATUlEQVR42mNgYJBahQEmMDAwaGEXzsIUdgCqXoVVmBFTdCUDAwMTdmE2TOEVDAwMXJjCSxiwOnsBSc5uIMXZq0h2NhtJzpYiydnYIwEA01z9qPpvJNAAAAAASUVORK5CYII=", "w": 43, "h": 10 },
  TICK_ON_9: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEwAAAAUAgMAAABaJDMiAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAASklEQVR42mNgYJBahQpWMjAwaGERy0ITWwJUtwpTjBFdbAIDAxMWMTZ0sQYGBi50MQdM560i0nkriHTeAuKdx0ak86SIdB6WEAUAwOncC6ZDVY8AAAAASUVORK5CYII=", "w": 38, "h": 10 },
  TICK_OFF_9: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEwAAAAUAgMAAABaJDMiAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAASklEQVR42mNgYJBahQpWMjAwaGERy0ITWwJUtwpTjBFdbAIDAxMWMTZ0sQYGBi50MQdM560i0nkriHTeAuKdx0ak86SIdB6WEAUAwOncC6ZDVY8AAAAASUVORK5CYII=", "w": 38, "h": 10 },
  TICK_ON_10: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEQAAAAUAgMAAABJ83PWAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAASUlEQVR42mNgYJBahQxWMjAwaGGIZKGILAGqWYUuwogqMoGBgQlDhA1VpIGBgQtVxAHdOauIcM4KIpyzgDjnsBHhHCkinIMRXgDnA8F7gklmPgAAAABJRU5ErkJggg==", "w": 34, "h": 10 },
  TICK_OFF_10: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEQAAAAUAgMAAABJ83PWAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAASUlEQVR42mNgYJBahQxWMjAwaGGIZKGILAGqWYUuwogqMoGBgQlDhA1VpIGBgQtVxAHdOauIcM4KIpyzgDjnsBHhHCkinIMRXgDnA8F7gklmPgAAAABJRU5ErkJggg==", "w": 34, "h": 10 },
  TICK_ON_11: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADwAAAAUAgMAAACsbba6AAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAAR0lEQVR42mNgYJBahQArGRgYtND4WUj8JUD5Vah8RmT+BAYGJjQ+GzK/gYGBC5nvgGr9KgLWryBg/QLC1rMRsF6KgPVooQEAM+im650Nw6YAAAAASUVORK5CYII=", "w": 30, "h": 10 },
  TICK_OFF_11: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADwAAAAUAgMAAACsbba6AAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAAR0lEQVR42mNgYJBahQArGRgYtND4WUj8JUD5Vah8RmT+BAYGJjQ+GzK/gYGBC5nvgGr9KgLWryBg/QLC1rMRsF6KgPVooQEAM+im650Nw6YAAAAASUVORK5CYII=", "w": 30, "h": 10 },
  TICK_ON_12: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADYAAAAUAgMAAAC7TyZzAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAASUlEQVR42mNgYJBaBQcTGBgYtFC5WQiuA1B2FQqXEcFbycDAwITKZUNwVzAwMHAhuEsYUKxdgNfaBnzWriJoLRtea6XwWovqeQBQ8ZNoJ8fCRgAAAABJRU5ErkJggg==", "w": 27, "h": 10 },
  TICK_OFF_12: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADYAAAAUAgMAAAC7TyZzAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAASUlEQVR42mNgYJBaBQcTGBgYtFC5WQiuA1B2FQqXEcFbycDAwITKZUNwVzAwMHAhuEsYUKxdgNfaBnzWriJoLRtea6XwWovqeQBQ8ZNoJ8fCRgAAAABJRU5ErkJggg==", "w": 27, "h": 10 },
  TICK_ON_13: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADIAAAAUAgMAAACypIYJAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAASUlEQVR42mNgYJBaBQMTGBgYtFB4WXCeA1BuFTKPEc5ZycDAwITCY4PzVjAwMHDBeUsYkK1bgMe6BtzWrSJgHRse66TwWIfiVwBMOYYglM9mYQAAAABJRU5ErkJggg==", "w": 25, "h": 10 },
  TICK_OFF_13: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADIAAAAUAgMAAACypIYJAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAASUlEQVR42mNgYJBaBQMTGBgYtFB4WXCeA1BuFTKPEc5ZycDAwITCY4PzVjAwMHDBeUsYkK1bgMe6BtzWrSJgHRse66TwWIfiVwBMOYYglM9mYQAAAABJRU5ErkJggg==", "w": 25, "h": 10 },
  TICK_ON_14: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAC4AAAAUAgMAAACPNudvAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAASUlEQVR42mNgYJBaBQUTGBgYtJA5WTCOA1BmFRKHEcZeycDAwITMYYNxVjAwMHDBOEsYkKxZgNOaBlzWrMJrDRtOa6RwWoPsNQBRMHjY1hrzjQAAAABJRU5ErkJggg==", "w": 23, "h": 10 },
  TICK_OFF_14: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAC4AAAAUAgMAAACPNudvAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAASUlEQVR42mNgYJBaBQUTGBgYtJA5WTCOA1BmFRKHEcZeycDAwITMYYNxVjAwMHDBOEsYkKxZgNOaBlzWrMJrDRtOa6RwWoPsNQBRMHjY1hrzjQAAAABJRU5ErkJggg==", "w": 23, "h": 10 },
  TICK_ON_15: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACoAAAAUAgMAAACG3UcVAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAASUlEQVR42mNgYJBaBQETGBgYtJDYWVC2A1B8FYLNCGWuZGBgYEJis0HZKxgYGLig7CUMCOMX4DC+Abvxq/AYz4bDeCkcxiP5BABf1muQbtsTcAAAAABJRU5ErkJggg==", "w": 21, "h": 10 },
  TICK_OFF_15: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACoAAAAUAgMAAACG3UcVAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAASUlEQVR42mNgYJBaBQETGBgYtJDYWVC2A1B8FYLNCGWuZGBgYEJis0HZKxgYGLig7CUMCOMX4DC+Abvxq/AYz4bDeCkcxiP5BABf1muQbtsTcAAAAABJRU5ErkJggg==", "w": 21, "h": 10 },
  TICK_ON_16: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAUAgMAAACCKJcoAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAARklEQVR42mNgYJBaBQYrGRgYtBDMLAhzCVB0FZzJCGVOYGBgQjDZoMwGBgYuKNMBbuwqrMauwGrsAlzGsmE1VgqrsQiHAwAdjGSDswU46AAAAABJRU5ErkJggg==", "w": 20, "h": 10 },
  TICK_OFF_16: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAUAgMAAACCKJcoAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAARklEQVR42mNgYJBaBQYrGRgYtBDMLAhzCVB0FZzJCGVOYGBgQjDZoMwGBgYuKNMBbuwqrMauwGrsAlzGsmE1VgqrsQiHAwAdjGSDswU46AAAAABJRU5ErkJggg==", "w": 20, "h": 10 },
  TICK_ON_17: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACQAAAAUAgMAAACYFHemAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAARklEQVR42mNgYJBaBQIrGRgYtOCsLDBrCVBsFYzFCGFNYGBggrPYIKwGBgYuCMsBZtwqLMatwGLcAuzGsWExTgqLcXB3AgAC8Fc7rmKEZAAAAABJRU5ErkJggg==", "w": 18, "h": 10 },
  TICK_OFF_17: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACQAAAAUAgMAAACYFHemAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAARklEQVR42mNgYJBaBQIrGRgYtOCsLDBrCVBsFYzFCGFNYGBggrPYIKwGBgYuCMsBZtwqLMatwGLcAuzGsWExTgqLcXB3AgAC8Fc7rmKEZAAAAABJRU5ErkJggg==", "w": 18, "h": 10 },
  TICK_ON_18: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACIAAAAUAgMAAACVCgfhAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAASElEQVR42mNgYJBaBQITGBgYtOCsLDDLASi2CsZiBDNWMjAwMMFZbGDWCgYGBi4wawkDzLgFWIxrwDRuFQ7j2LAYJ4XFOLg7AZovUQA/TBLaAAAAAElFTkSuQmCC", "w": 17, "h": 10 },
  TICK_OFF_18: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACIAAAAUAgMAAACVCgfhAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAASElEQVR42mNgYJBaBQITGBgYtOCsLDDLASi2CsZiBDNWMjAwMMFZbGDWCgYGBi4wawkDzLgFWIxrwDRuFQ7j2LAYJ4XFOLg7AZovUQA/TBLaAAAAAElFTkSuQmCC", "w": 17, "h": 10 },
  TICK_ON_19: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAUAgMAAACR/9fcAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAAR0lEQVR42mNgYJBatWrVqpUMDAxaMEYWiLEEKLIKymAEMyYwMDDBGGxgRgMDAxeY4QA1ZhWGMSswjFmAzRg2DGOkMIyBOQsA8fRJ89gQlf4AAAAASUVORK5CYII=", "w": 16, "h": 10 },
  TICK_OFF_19: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAUAgMAAACR/9fcAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAAR0lEQVR42mNgYJBatWrVqpUMDAxaMEYWiLEEKLIKymAEMyYwMDDBGGxgRgMDAxeY4QA1ZhWGMSswjFmAzRg2DGOkMIyBOQsA8fRJ89gQlf4AAAAASUVORK5CYII=", "w": 16, "h": 10 },
  TICK_ON_20: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAB4AAAAUAgMAAADnxWVXAAAACVBMVEUAAAD/xy7/yS4ECfvvAAAAA3RSTlMAgP/s97MYAAAASklEQVR42mNgYJBatWrVqgkMDAxaMEYWiOEAFFkFZTCC6JUMDAxMMAYbiLGCgYGBC8RYwgA1ZgGGMQ3oxqzCagwbhjFSGMbAnAUAxeJDuOdp1isAAAAASUVORK5CYII=", "w": 15, "h": 10 },
  TICK_OFF_20: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAB4AAAAUAgMAAADnxWVXAAAACVBMVEUAAAA6LmI6LmM/HDpuAAAAA3RSTlMAgP/s97MYAAAASklEQVR42mNgYJBatWrVqgkMDAxaMEYWiOEAFFkFZTCC6JUMDAxMMAYbiLGCgYGBC8RYwgA1ZgGGMQ3oxqzCagwbhjFSGMbAnAUAxeJDuOdp1isAAAAASUVORK5CYII=", "w": 15, "h": 10 },
  POD_1: { "es": "data:image/png;base64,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", "w": 136, "h": 92 },
  POD_2: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAVwAAAC6CAMAAADVogU1AAAAYFBMVEUAAAAFBAYIBgkOCw8TDxUbFR4mHiosIjEzJzg6LUA+MUVIOFBVQl5bR2VgS2tqUnVwV315XoeAZI+Ja5mTcqObeaygfbKngrmwicS2jsu+k9PFmdvKneDQoufUpevYqPBzRpTTAAAAIHRSTlP//////////////////////////////////////////3Fe9GAAAARdSURBVHja7d3tjqIwGEDh8qWIIqLyoUi5/7vcOKO76uhuqy+xdc9J5sck8+sJobTQjhpotBQE4IJL4IILLoELLrgELrjgErjggkvgggsugQsugQsuuAQuuOASuOCCS+CCCy6BCy64BC64BC644BK44IL75rTWuj/+fHf8VYMrwNrv6k2xzNJ0EgXhd9EknRfr9gDu866Her2YxkEQqPsFyWLbgWtdXxdZrAwKpmUHrgVstUiUReF8B67RrWBXpqGyLch24P6r3SpRzxUsO3D/dtFun7hm/xS34D5un6iXCitwH1arVys0uA9aqw/RdRC3X76OG2zAvVuXvo6rwhrce7VKomQP7p0qEVyVa3B/VsrgRg24P8ezhQyummtwf0whUvUpl657uK2SqgD3tq0Y7vQA7k2FGG5cg3vdYS6Gq0pwb8azqRzuHNzrGjlbNQN3rPFMqRTc65bgjrcklgniTlpwL9tNJHErcC+rFVfuaK0V99zRlsSW4I43ns0kcTNwr8azQBKXGdpVlaTt29ccHcO994onOHb80tn6ql6Dezme3b7iidL5atO03ddn+odmk0U2L4BZcrxaErt4xRPOiqr7seOhX5l/ozfpwL2o/f2VeNH2j27LsS/jmWO4X0tiYfbX/Q3a9O1wuAH3ekksyLb9P/7IdMU32YF7Nfk12TPSeDI/83IHpeHaTrAC177Gl7uCj7grT54VfMQ9mK3thFtwn3gWNpukTXpw7S/c1JsL178jAXLlzYXrHW5ltrQQubAlwjfcynBVLGer1Gi2Luw28QxXl4bLjW7cFLzCNR3L3v/pqH+4B+O9EksNruVyjfFW9syZ44Q8wTW+3bpk6wlub/6tiEO2fuA2iZe2PuDq0vx9et4P4I5zS3DlhBBvcC1uCc6cbeMJrs0tIWoHcEeZOCg1c+8wR6dxzScOKigcPOnVYVxdmH/W6MpSjS+4ncU+1dl+ANci8+/tVFg6evizcvWW4OPZjX7gWjwlBHk3gDvOxCHauHsevIu4em0+cUj3wwCuhW1ucUvoB3DHWacJ62EA1+bp1nzXerwbwLWa8MZ+Lov7gFtFn2TrFK5emc8csm44/3+e2zS4r9keHxXCB6m4B/eFGa/r23hcw+3lTg6agzuarTOfirmCK2kb1+COZasme3DHsnVnPHMCVy8kbVUO7tPPt84fvuISrrRtUoP7u1LW1qHx7P24VSSMOxvAPbWXtlVLcM/l0rbRBtxTomcRf49nDbinRM8i/v7PGwO4pxppW3eWxN6PuxXHLcA9TyCW0rZxBe55PJtJ405acE+1gTRuOoB7qv7o8ezNuGtx3BLcU738eFaDex7PUvHxbA/ueTxTHz2evRe3EsfNwT1XiuOuwT2PZwtp26QG99R+qkLRXDlPzJG1hV401zb2eHg4sT+BCy64BC644BK44IJL4IILLoELLrgELrjgQgAuuAQuuOASuOCCS+CCCy6BCy64BC64/3u/AMeUinBeKMmOAAAAAElFTkSuQmCC", "w": 116, "h": 62 },
  POD_3: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAVwAAAB4CAMAAACJgrqKAAAAYFBMVEUAAAADBQgGCQ4JDhUMEhsPFiIRGigWITIZJTkdLEIiNVApPl0sQmQvR2wzTnY4VYE8W4lAYZNEZ5xIbaZNdLFQerlVgMJXhMhaidBdjtdhkt5kl+Vone9rovVtpfpvqP9xAcLvAAAAIHRSTlP//////////////////////////////////////////3Fe9GAAAAMPSURBVHja7d1rj6IwFMbxykUdkIuKAhbo9/+WEzMzm93sDL24JKeb//PWd7/gaXtaijJksygIwAWXgAsuuARccMEl4IILLgEXXHAJuOCCS8AFl4ALLrgEXHDXM+vufCqybKc+kmaHU9PpBdzXMt2bY6J+SF73C7hh0dfiR9ev7MoRXO8Mp1S55TiC61Vk653ySDWD657ey1ap/Qiuc67KM+kArmsqX1yV9OA6ltw3b1y11+A65ZH646pqAdcltwBbtevBdUkbgqvKBVyHlEG42QNch37CIQhXdeDaM6ZhuDW4G41nz6ILrj1NIO7bDK51CVGAu1l0Dq6Ylhg1d8uW2FdacH1aYmnRdqP++LfrobHUixu4ri2xQzv+tZ7t1ipGOoJrHc8ypZJ6/L5RUK/gHiZwbbkn5RBUjyu6YvYndw5s6dzAfSmPLJaqEB/utLb90xhww2cRY5NE082NALf2WEEIe3DF405Hd9tcg7tZk+FqwPVKG+vmZAS4HkdDpJ0IkY87OFcFcWeZ5OOe4y244nHdq4JEW+G4zhvsFwOuby7OZ3N7cH2rgvsesMTxTDauz7Gb4wSuV7y2Kc/g+mTxOhki8NGVjOt5uPwO7lZVQeJ0TDDu4nn+uQL3hYnZ+jaErJNMseE+52Y5uNtlbdPnBK7tvx+O24K7nulYjKs/x/KuiUTc54I3b3XI5GzXg7uez/dM0rL7Bng5R7X3Kw739/dMsqK+9vpjUbvo4VKsb/kUM7j/sJtA48ZvPNsH2+4GcNczJMG4b9xxY0kXXhXY/X1lARbdkRBhuCFXr8gdzoTh6izU9qDBteQe/OB2BlxLLqG21QKuLafQadhkwLW2xP6jmYI03EfY1Su50AteZeGGXb1yeBhw7Qm6SqycDLjbtMSSqzHgbtMSqyYDrtt45ntPW6WNAdeZt3Ff/+bn2Rhw/WpDVzoAZ83DRBCJh0KW8XL6+WhNXt9mE0cE37b/+UmTX1802ZfVtZ9MROHbPOCCS8AFF1wCLrjgEnDBBZeACy64BFxwwYUAXHDJn3kHOmgpDK320mUAAAAASUVORK5CYII=", "w": 116, "h": 40 },
  STEP_OK: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4CAgAJBwIbFQUzKQlbRxB+Yxecexy0jiDJnyTltCn0wCz/yS54Rd+TAAAAEHRSTlMAQP+A////////////////i3ywBQAAAYhJREFUeNrtli1Pw1AUhkv4AfAPSN50gzn+AUndkBUI5CxT1ahqimhQiE1NV4FBzE2CYwVTSxOSsaDWtd3SZhf6ce/tuYQsIeHqJzftc95z7tG0zTlZEQ6DNQr8yeAdJXqXQn/8jN6j0MeMPlCi1QT+61bTnTwEdN0vJq7JumMLukfWfQ90ZiWBEjoy0PKoulMXuCDr9oHDgKo7sQCnqltIT9gvUnQve8weRfcIOCenOzLQHtfyKqDTG+CSnO7Q+LLXrDsrjENOtw8cBZx0c+nEBgbkYeID3Rl1mCR2oTCNuv1iYZp0JzaLtVT3623uIaxczdcdGnnLpm7lar5uF+jzrubqTm2gk19dFiLQ7eYFjAycUmb3FGg/rUbQB5TZvQB0b2l+95dUd2wCwwk2s6xJd5alK6sUPlm6XeCslGtpuu8AFFtGnu7njO5Tn8opgNaY+lS+AbXKiNO9QLnB5OmOUNcnHiZxT3fqHzIXDZP3x997KtVo0q6xv4XNRI0m7RrzbWwmf1T3GmB252fR2bVaAAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  STEP_1: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4FBAESDgMoHwdMPA5kTxJ3XhWIaxmphR7JniTksyn0wCz/yS4pMcszAAAAEHRSTlMAQP+A////////////////i3ywBQAAAStJREFUeNpjYIAC+/9EAJhiBmIUf4YpZiRJNTMxqj+Qp5qfGNUGMNXyJKkmLQBHg3u4BDcDvYP77s4yH+KC++/ptiAlJaU6rAGIrvqoEhio7CcquJsgqtXeExPcf4IgqrWJCu6fEMVKuUQF9zWo6vVEBfciqLPvExPcf5MgqrWISt2/oA6J/U9McL/acw8chP1Epu4/TqC4OU9k6v4BMlqD2NQNjnkfYlP3JCX0JIUndYODEDVJ4UndvzCTFJ7UfQ0zSeFO3f83YSQpPMH9LwkjSeEJ7t+YSQpPcD/HTFJ4gnsLFmfjDu4ikOr5RBYm4CSlep7IshtbkiJQmPgQW3aDk1Q9kWU3tiSFO7jBSUr9PZHBjS1JkVh2f6RHVclP/apSYGhWlaPBjTsAAQkyz8HLR0r/AAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  STEP_N_1: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAAEAwUPDBEiGiVAMkhVQl5lT3FzWoCPb5+qhL3BltbPoebYqPDS217aAAAAEHRSTlMAQID/////////////////qgMeBwAAAStJREFUeNpjYIAC/f9EAJhiBmIUf4IpZiRJNRMxqj+Qp5qfGNUKMNXyJKkmLQBHg3u4BDcDvYP77s4yH+KC++/ptmBjY+M6rAGIrvqoMRiY7CcquJshqs3eExPcf4Ihqq2JCu6fEMXGuUQF9zWo6vVEBfdiqLPvExPcf5Mhqq2ISt2/oA6J/U9McL/acw8chP1Epu4/zqC4OU9k6v4BMtqC2NQNjnkfYlP3ZGP0JIUndYODEDVJ4UndvzCTFJ7UfQ0zSeFO3f83YyQpPMH9LxkjSeEJ7t+YSQpPcD/HTFJ4gnsLFmfjDu5ikOr5RBYm4CRlep7IshtbkiJQmPgQW3aDk1Q9kWU3tiSFO7jBScr8PZHBjS1JkVh2f6RHVclP/apSYGhWlaPBjTsAAYPJ15Um3pCgAAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  STEP_2: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xyz/xy4AAAAKCAIoHwdDNQxbSBBtVhN+YxeWdxutiR/GnCTjsynzwCz/yS7gxswKAAAAEHRSTlMAQID/////////////////qgMeBwAAAUJJREFUeNpjYIAC/f9EAJhiBmIUf4IpZiRJNRMxqj+Qp5qfGNUKMNXyJKkmLQBHg3u4BDcDPYP79rQQY+OI+0QF961gYzAwu481ANFUFxtDQSwRwf3HGabakojg/gFTbGx6n3BwH8GqGldwT8avGjUA/wZjVY0juH/BFRtbEA7uq6az7/9/CVZtQzi4T7+HOyePyNQNCfPzRKbu7yDF5sSm7snoEY8vdT8HKTY5T1zq/gP2ow9xqftfM0YiwVOYLAEHdt1/YlL3/2tgxd7EFSavwEFt8Z6owgQSi6bniSpM/oFD2mQdcYUJxNExxBUmv8GONl29e/fu/YSDG5FvjPsJBvdzhGKUeMca3P+Ksecb7MH9B6EYNZVgDe7vSKrrCQb3EVzOxhrcSM42e09+2f2RHlUlP/WrSoGhWVWOBjfuAAQAL32YcWIyq34AAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_N_2: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAAIBgkbFR4mHSo2KjxLOlRiTG17YImScqKmgbjAldXOoOXYqPDMoOCPAAAAEHRSTlMAQID/////////////////qgMeBwAAAUdJREFUeNpjYIAC/f9EAJhiBmIUf4IpZiRJNRMxqj+Qp5qfGNUKMNXyJKkmLQBHg3u4BDcDPYP79vQQY+PI+0QF961iYzAwv481ANFUNxtDQS4Rwf3HGabakojg/glTbGx2n3BwX4WrNr1POLgn41eNGoB/g7G6BEdw/4IrRvEljuC+Zjb7/v+XYNU2hIP79Hu4c+qITN2QMD9PZOr+AVJsQWzqnowe8fhS9wuQYpPzxKXuP2A/+hCXuv9NxkgkeAqTLeDA7vtPTOr+fwOs2Ju4wuQVOKgt3xNVmPxNBqe+80QVJv8WgwNvHXGFyXWwo3OIK0x+gx1tunr37t3nCQc3It8YzycY3C8QilHiHWtw/2vGnm+wB/cfhGLUVII1uH8gqe4nGNxHcDkba3AjhYj5e/LL7o/0qCr5qV9VCgzNqnI0uHEHIADwqpm354QhFQAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_3: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAADAgAMCgIjGwZNPQ5xWRT/xy6MbhmYeBumgx6/lyPhsSjzwCz/yS4sL/wJAAAAEHRSTlMAQP///////4D/////////Y4iaiAAAAUJJREFUeNpjYICC/v9EAJhiBmIU/4ApZiRJNQcxqj+Qp5qfGNUNMNXyJKkmLQBHg3u4BDcDHYP77/ZQIyXV7PfEBPffqUoQYPkeawCiqv6uBAN5RAT3EbhqdSKCuwiuWvU+weD+GwRXrXKeYHAjnI1dNWoAXlVyqz6zzQjdJTiCe9leEHkYpFqN2NS9CaTah3BwI3m1nrjU/e8o7gBEUw0PFB9iUvcVLOGHO3UnQVXHEJO6/zhBFKu9JyZ1f4M5ez0xhclh/OkVVfU/mLOVYoksTF4ZYZiNpzDBjEl8hclvI6KC+0/0e3heUyMY3M+UVNL3nC4Fe9KXYHAjMjAxwZ2khD2/Yw1uWKRjhAjW4P6GUGxJuOxGOFvtPuGy+xhMcfh9Ysruv8tDlZRMw/dSVnZ/pEdVyU/9qlJgaFaVo8GNOwABkbyRSYliwM0AAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_N_3: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAAIBwkaFR4yJzdIOFBeSWh7YImNbZyaeKushb+/lNTOoOXYqPBDaixYAAAAEHRSTlMAQID/////////////////qgMeBwAAAURJREFUeNpjYIAC/f9EAJhiBmIUf4IpZiRJNRMxqj+Qp5qfGNUKMNXyJKkmLQBHg3u4BDcDHYP774pUY2PTqvfEBPffqcYQ4PkeawCiqv5hDAN5RAT3EbhqCyKCuxmu2vQ+weD+GwxXbXKeYHD/NMavGjUArxq7de1e7ozuEhzBPW0tiNwMUm1ObOpeDFLtTTi4kbzaT1zq/rcVdwCiqYbHpQ8xqfsqLPz2E5O6YXEZQ0zq/uMMUWz2npjU/R3m7PnEFCab8adXVNX/kmGqY4ksTF5imo2nMMGMSXyFyS/05Io9uH9HgYNtC0Y2wxrcz41NKlbvasX0JNbg3oLIN0QEd7Ex9vyONbhhkY4RIliD+ztCsSfhshtR7pjfJ1x2H4MpjrhPTNn9dwaocM1YS1nZ/ZEeVSU/9atKgaFZVY4GN+4ABABPN5L7YzxczAAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_4: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xyz/xy4AAAAGBQEZFAVAMwxVQxBhTRFzWhSXdxu1jyHSpSbksynzvyz/yS45MV3FAAAAEHRSTlMAQID/////////////////qgMeBwAAAVZJREFUeNrtlb1OAkEUhVdfAN9A34DigICtJaUxMWap6G3o9QEsfQALrKXRioJqayttKdXKn8YIwph7d9fMboads2pINNz6y/x898ydIEiqaohK4YCBX1N4rRS9ztDP36MrDL2V0pul6HICV7r/i+5g2bofAOCc1D3rAqjfOAS66GtZuknqnuwK3eZ0z3sC45jTHSmMEaV7qufA9hOlux8vvUPpvo9hdJh0f+wl9MAQuq8SuD4mdD8KuQ+gRaRbW96Ue4ZEukV17bKbjdQi3dryUITXRt50z8+kK+M3AA1/uu9ic1EuUm7dqrptjOxwcOrTfQGrOh7dX11E7pk5db/bsP3MnLpvbbrl09236dCje5Y59olH98SGM6106Z4OtUQ2DofGUMOkl9dXNEz0CWf0FQ0Tld5gZ3eUn1KFw0QvefSD2f2yjK+y8vtf5cbf/CpXuhcL/ASbkpPG1j6ebwAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_N_4: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAAFBAUWERg3Kj1JOFFSQFthTGyAY46Zd6qyisbBltbOoOXYqPBmzEGQAAAAEHRSTlMAQID/////////////////qgMeBwAAAVZJREFUeNrtlb1OAkEUhVdfAN9A34DigICtJaUxMWap6G3o9QEsfQALrKXRioJqayttKdXKn8YIwph7d9fMboads2pINNz6y/x898ydIEiqaohK4YCBX1N4rRS9ztDP36MrDL2V0pul6HICV7r/i+5g2bofAOCc1D3rAqjfOAS66GtZuknqnuwK3eZ0z3sC45jTHSmMEaV7qufA9hOlux8vvUPpvo9hdJh0f+wl9MAQuq8SuD4mdD8KuQ+gRaRbW96Ue4ZEukV17bKbjdQi3dryUITXRt50z8+kK+M3AA1/uu9ic1EuUm7dqrptjOxwcOrTfQGrOh7dX11E7pk5db/bsP3MnLpvbbrl09236dCje5Y59olH98SGM6106Z4OtUQ2DofGUMOkl9dXNEz0CWf0FQ0Tld5gZ3eUn1KFw0QvefSD2f2yjK+y8vtf5cbf/CpXuhcL/ASbkpPG1j6ebwAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_5: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAACAgAKCAIhGgZJOQ1lUBL/xy6IaxmOcBqshx+/liLcrijzwCz/yS6XtbLIAAAAEHRSTlMAQP///////4D/////////Y4iaiAAAAUBJREFUeNpjYICC/v9EAJhiBmIU/4ApZiRJNQcxqj+Qp5qfGNUNMNXyJKkmLQBHg3u4BDcD/YL7qhIMqBER3EVw1b7YAhBV9V8nuOp6wsH9Ha5Y9T7h4L4CV61JRHAjnB1LOLj/wJ2tvJ9wcH8DKazevXv37j1EBPcRdO/hC+5/SUpKSlp40iuK6j9GIO/dvUdc6n4G9aLZeWJS92ZYiKgTkbrBzoaA9YRTN9jZmHGDI7ifwRUr2RAO7iMI1dqEgxuRSFASN67UjUgqsUQWJpCAqSeyMAHnHuXzRBYm4Nyj9p5QcP9LAxu4CCMAsQb3HyOl8NW7SzFyMPbgRoobFIdgD26kuIklnLqLsBcO2IMbkYGV8ginbkS5E01E2X0Nl2IcqXt5qJKSafo5ysruj/SoKvmpX1UKDM2qcjS4cQcgANQ2ilwtzuq0AAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  STEP_N_5: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+8AAAACAQIJBwocFR89MERWQ1/Xp+9zWoB4XoaScaKifrO7kc/OoOXYqPCx2XE5AAAAEHRSTlMAQP///////4D/////////Y4iaiAAAAUBJREFUeNpjYICC/v9EAJhiBmIU/4ApZiRJNQcxqj+Qp5qfGNUNMNXyJKkmLQBHg3u4BDcD/YL7qhIMqBER3EVw1b7YAhBV9V8nuOp6wsH9Ha5Y9T7h4L4CV61JRHAjnB1LOLj/wJ2tvJ9wcH8DKazevXv37j1EBPcRdO/hC+5/SUpKSlp40iuK6j9GIO/dvUdc6n4G9aLZeWJS92ZYiKgTkbrBzoaA9YRTN9jZmHGDI7ifwRUr2RAO7iMI1dqEgxuRSFASN67UjUgqsUQWJpCAqSeyMAHnHuXzRBYm4Nyj9p5QcP9LAxu4CCMAsQb3HyOl8NW7SzFyMPbgRoobFIdgD26kuIklnLqLsBcO2IMbkYGV8ginbkS5E01E2X0Nl2IcqXt5qJKSafo5ysruj/SoKvmpX1UKDM2qcjS4cQcgANQ2ilwtzuq0AAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  STEP_6: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4DAgALCQIcFgUyKAlQPw5lTxKFaRiaehy5kiHZqyfwvSv/yS7Foe6OAAAAEHRSTlMAQP+A////////////////i3ywBQAAAXFJREFUeNpjYIAC+/9EAJhiBmIUf4YpZiRJNTMxqj+Qp5qfGNUGMNXyJKkmLQBHg3u4BDcDXYP774pUJaWw7vtEBfcJJyUw0HiPJQDRVW9TggJtIoL7OkyxUh3h4P7tBFe9n3BwT4IrVrtPMLh/whUraREO7kUgdapdZ06vCMolGNx/QK7WADvh736CwX0NZPR6POkVRXWTkpKS5pvlKW7d7wmnbrBD1MFh6E04dT9HhAhKaGMP7iNIqnMJpu4mJNU6hIL7jxMO1ViD+wdYmUoKbtXIAXgUpKrmPSTUYwkFNyhFqb////8XenrFFtx/g6BZ4Ad6jGILbrCRtVAXIadXrMENNrL///9/TbjSKwN6kpr///8LdGdjDW5wkGjs2Qlyvsp5QsF9VAl7xsEe3FeRVM8nmLqRUqDGe4Kp+zdcscp6IspueOlQS0zZDS15VHqJK7vftCkphXWdp6js/kiPqpKf+lWlwNCsKkeDG3cAAgD5LmoBzJA17wAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_N_6: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAACAQMJBwoYEhorITBENUxVQ19wV32BZI+Zd6m2jsrLnuLYqPCgsXjyAAAAEHRSTlMAQID/////////////////qgMeBwAAAXJJREFUeNpjYIAC/f9EAJhiBmIUf4IpZiRJNRMxqj+Qp5qfGNUKMNXyJKkmLQBHg3u4BDcDXYP774pUY+Ow7vtEBfcJZ2MwsHiPJQDRVW8zhgJrIoL7OkyxcR3h4P7tDFe9n3BwT4YrNrtPMLh/whUbWxEO7sUgdaZdZ86sCM4lGNx/QK62ADvh736CwX0NZPR6POkVRXWzsbGx5ZvlKW7d7wmnbrBDzMFh6E04dT9HhAhKaGMP7iNIqnMJpu5mJNU2hIL7jzMO1ViD+wdYmUkKbtXIAXgUpKrmPSTUYwkFNyhFmb////8XenrFFtx/g6FZ4Ad6jGILbrCRtf///7+Kll6xBjfYyP7///8140qvDOhJav7//y/QnY01uK+CM/qZnSDnm5wnFNxXjbFnHOzBjax6PsHUjZQCLd4TTN2/4YpN1hNRdsNLh1piym5oyWPSS1zZ/abN2Dis6zxFZfdHelSV/NSvKgWGZlU5Gty4AxAAeZd5Hfa0ISkAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_7: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4KCAIhGgYzKAlJOg1mURJ8YheNbxmrhx/HnSTgsSjyviv/yS7LkwEKAAAAEHRSTlMAQP+A////////////////i3ywBQAAASRJREFUeNpjYIAC+/9EAJhiBmIUf4YpZiRJNTMxqj+Qp5qfGNUGMNXyJKkmLQBHg3u4BDcD/YK7SAkOtAgG9x8nhOpYLAGIqvoHQrHSfILBfRWhWPU+weCehFCtSTC4/wYhVPsQDO6fCMUq+wkG95vdIJCEFn54U/cvsNn9RKbuLSDF6u//EwxuRATVEZm6j6IHNr7UDQnEWCJT93Nw8J0nMnU3gVR7E5m6IcG3nsjCZBF6zOAL7t9O6DGDL7iPYMQMnuCGBF8dkYXJNcyYwR3c/4rQEjbe4P6BGTN4gnsRZszgDm5I8K0nsuw+gp558QX3H2wxgzO4r2KLGVzBDQm+XCLL7h9YYwZXcDdhixmSy+6P9Kgq+alfVQoMzapyNLhxByAASX6xC8MDM5cAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_N_7: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAAJBwkcFh8rIjA+MEVXRGBpUnV3XISRcaGpg7u+lNPMn+PYqPBU7wdLAAAAEHRSTlMAQID/////////////////qgMeBwAAASRJREFUeNpjYIAC/f9EAJhiBmIUf4IpZiRJNRMxqj+Qp5qfGNUKMNXyJKkmLQBHg3u4BDcD/YK72BgOrAgG9x9nhOpYLAGIqvoHQrHxfILBfRWh2PQ+weCejFBtSTC4/wYjVPsQDO6fCMUm+wkG95vdIJCMFn54U/cvsNn9RKbuLSDF5u//EwxuRATVEZm6j6IHNr7UDQnEWCJT93Nw8J0nMnU3g1R7E5m6IcG3nsjCZDF6zOAL7t/O6DGDL7iPYMQMnuCGBF8dkYXJNcyYwR3c/4rREjbe4P6BGTN4gnsxZszgDm5I8K0nsuw+gp558QX3H2wxgzO4r2KLGVzBDQm+XCLL7h9YYwZXcDdjixmSy+6P9Kgq+alfVQoMzapyNLhxByAAAwK7FDVKA20AAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_8: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4DAgAJBwIiGwZBMwxSQQ9tVhSQchqshx/GnCTcrSjwviv/yS4ib+m7AAAAEHRSTlMAQP+A////////////////i3ywBQAAAWlJREFUeNpjYIAC+/9EAJhiBmIUf4YpZiRJNTMxqj+Qp5qfGNUGMNXyJKkmLQBHg3u4BDcDPYP774pUJaWw2cQF980gJTCIwhqAaKqvK8FAH+Hg/hUEV61FOLgnwRUrqb0nFNw/lZBU3ycU3IsIqEYJwD9gV2ftngqi1N8TCO4fUN/9AtGahIL7KEjVfKjzcwkFNyhEVM7//38NpHo9oeAuUlJSUr3//18RqrOxBzdYlVLWvaVoDsER3JOwhh+u4N6CUD2PYOr+2wRXjOxqHMG9FCkm5xNK3ciJRKmeUOoGJ5KeN9PAqusIpO7fTkpKSl4wXfUEUvc1mHOPoLsbWwDCoh3MUD2PP7j/JkEVgT2rQSC4fytB0vZOkC6lGALB/Qs5/JATINbgRlGtSagw+Y2sup9Q2Q32JTajsafuo4gkdZ9w2f23CKo48j4xZTe4cHXLXEtR2f2RHlUlP/WrSoGhWVWOBjfuAAQA7+ZRFyz1oBAAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_N_8: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAACAgMHBggbFR47LkFTQVxlTnB5XoaQcKCmgbm6kM7MnuLYqPB2GRYQAAAAEHRSTlMAQID/////////////////qgMeBwAAAWFJREFUeNpjYIAC/f9EAJhiBmIUf4IpZiRJNRMxqj+Qp5qfGNUKMNXyJKkmLQBHg3u4BDcDPYP77/JUY+OwHuKC+0awMRhEYQ1ANNXXjWGgjnBw/wqGq7YiHNzNcMXG5u8JBfcPhGJjs/uEgnsxAdUoAfgH7Oqs3VPRXII9uL9DffcLRFsSCu6jIFX9UOfnEgruycbGxibn//+/BlK9nlBwF0M8968YVwAiqwarMs66txXNITiCuxlr+OEK7i0I1fMIpu6/xVijHUdwL0WKyfmEUvdPJMXG9YRSNziR1L6ZRlTq/u1sbGzsBdNVTyB1X4M59wi6u7EFICzawaFueh5/cP9NhioCe9acQHD/Noak7R0gXcYxBIL7F3L4ISdArMGNotqCUGHyG1l1P6GyG+xLLEUJjtR9FJGk7hMuu+EpMOI+MWU3uHB1y1hLUdn9kR5VJT/1q0qBoVlVjgY37gAEAFkGYV5slLGeAAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  STEP_9: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4CAgALCQIiGwZFNgxcSRFxWRSPcRqkgR64kSHbrSjvvCv/yS6xqbeoAAAAEHRSTlMAQP+A////////////////i3ywBQAAAWxJREFUeNpjYIAC+/9EAJhiBmIUf4YpZiRJNTMxqj+Qp5qfGNUGMNXyJKkmLQBHg3u4BDcDPYP77840JaWwucQF968kJTCoxRqAaKp/OUEUK6ndJxzcf6AmKykp1RMO7i1wxUqxBIP7F0Kxkg7B4D6CpFqLUHD/DVJSUlKpOl2EZjb24H4ODbqfINqHUHBvgoYc2Pl5BIL7bxLUyO8g1fMJBPdvkKI6qGdVzhMIbrCR/f///29SUlJSJxTc10Cqc///XYbmSezBfRUptMEuwhvcKKr3Ewrua0iKkZMg9uD+jj3ecaTuP0EI1bmEU/cxsMIUELGeiMLkRIpa5rlFoNB+T2RhAnZPDMHC5A84GP5OQncI9uB+rlq558wOcMZUJ1yYHMEakbiCuwiuGMWP2IP7jxNcdT/hshsRk9FElN1HYYoj3xNRdjdBFWcTVXb/XZGqpORWeZ6ysvsjPapKfupXlQJDs6ocDW7cAQgAx1NpipUZ7fUAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_N_9: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAACAgIKCAodFiA6LUFOPVdgS2t6X4eLbJqcea26kM7KnuHYqPAiYryoAAAAEHRSTlMAQID/////////////////qgMeBwAAAWxJREFUeNpjYIAC/f9EAJhiBmIUf4IpZiRJNRMxqj+Qp5qfGNUKMNXyJKkmLQBHg3u4BDcDPYP77840Y+OwucQF969kYzCoxRqAaKp/OUMUG5vdJxzcf6AmGxsb1xMO7i1wxcaxBIP7F0KxsQ3B4D6CpNqKUHD/DTY2NjapOl2MZjb24H4ODbqfINqHUHBvhoYc2Pl5BIL7bzLUyO8g1fMJBPdvkKI6qGdNzhMIbrCR/f///282NjY2JxTc10Cqc///XYbmSezBfRUptMEuwhvcKKr3Ewrua0iKkZMg9uD+jj3ecaTuP8EI1bmEU/cxsMIUELGeiMLkRIpZ5rnFoNB+T2RhAnZPDMHC5A84GP5ORncI9uB+blq558wOcMY0J1yYHMEakbiCuxiuGMWP2IP7jzNcdT/hshsRk9FElN1HYYoj3xNRdjdDFWcTVXb/XZFqbOxWeZ6ysvsjPapKfupXlQJDs6ocDW7cAQgAM4B4SVDmqqcAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_10: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4CAgAMCgIYEwUsIwhNPQ5qVBOCZhejgB3FmyTgsCjvvSv/yS5xssaoAAAAEHRSTlMAQP+A////////////////i3ywBQAAAeNJREFUeNrtlTFLw0AUxyN+gPoNhCOx1S5+A6GToFPnTpkc7OLmoEMH3Sx0cRKhIE5FECcRsrQuDtla0KGjRZAqLmna9Eneu8u1zZ2kRQpK3xR4/7y7+73/vTMMHluQIITYSCL+EuKlqdTLSdQfs6lTSdSbQr06lXo6gAvc/wW3MS/c7/cnBfx4ObWZdejqcQdP5zZjrBx+XjEMy5kEKNSPJDAdgKDEeKzrcFcon+7CsMKiuFHjHuQpnQVoSTE7UuP2o/TAHlHvqnE3edqBxog4XEqFu0rZtbbYEsWGEndwILIdFq89ibvPs0ViY9bgLSfVk7j9hy5CvuznOIphif5Wuxv3a7mIL90W6jONu3thMkOnDb0S2LI7cb8iuILU4EksV+NuLFru8e4DeLSW2t1Y1HQbEYi6bGXc3T4VrUbmwEOWNe5GFllqEm47h2up3Q23oexYHq0ltx3HPcSijkdeEbQLmmHSp6a8CnVHeRfERjyyFLn1Ap7RiJmuZpjUyRT1MQMWdcOELEVnFWE6mmHCLTVee0c3THp8HDQVpeO4G5yXN6Lehx+HSVnOiRBIWze7uaUA4E6I0652dvtRm8Vt3nb1s7slL2xwnWfWXm3m2f05j6cy9ftP5crffCoXuPUAvwFJ2LMF49dhAgAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_N_10: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAACAQILCAwVEBcmHSpCM0laRmRuVXqKa5mngrq+k9LLnuHYqPBhseb7AAAAEHRSTlMAQID/////////////////qgMeBwAAAeFJREFUeNrtlTFPwkAUx9EvgN9Av4HDtYIyspjoxsrWxUEmJwddSHSzA4OTcSDGiTjoZEy6gItDN0h0YJSYGNSpFMozfe+uB/TOFGJINLypyfv33d3v/e9dKsVjHRKEEKeSiL+EeGkq9XIS9cds6nQS9ZpQr06lng7gAvd/wZ2aF+73+5MifrycWsw8dPW4g6dzizFmh59XDMN0JgEK9SMJDAcgKDMemzrcFcpnujCssChu1LgHBUrnAFpSzI7UuP0oPbBG1Ltq3E2edqAxIg6XUuGuUnajLbZEsaXEHRyIbIfFa0/i7vNsidgYNXjLS/Ukbv+hi5Av+3mOYlimv9Xuxv2aLuLLtIX6TOPuXpjM0mlDrwSW7E7crwiuKDV4EtPVuBuL2j3efQCP1lK7G4sabiMCUZetjLvbp6LVyBx4SFvjbmSRoybhtvO4ltrdcBvKjuXRWnLbcdxDLOp45BVBu6gZJn1qyqtQd5R3QWzEI0uRWy/gGY2Y7WqGSZ1MUR8zYEk3TMhSdFYRhqMZJtxS47V3dMOkx8dBU1E6jrvBeXkj6n34cZjYck6EQNq62c0tBQB3QpxxtbPbj9osbvO2q5/dLXlhg+sCM/dqM8/uz3k8lenffypX/uZTucCtB/gNjfzOgDX8maMAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_11: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xyz/xy4AAAAJCAIiGwY5LQpPPg9vVxSDZxiefR23kCHPoybltSnzwCz/yS4qVuGkAAAAEHRSTlMAQID/////////////////qgMeBwAAAYZJREFUeNrtlS1Pw1AUhgt/YPwD+AeIy/jo5CQ4hkQR7Mw8CBIsYgKCqZghmAo0wQyDYArMSOo2WcDAPtpLek/f0stuDy0hSyC7quJ9c5rnPjnXsuKzLHMchK084VeE5wql5/Okn3+WLuVJLyG9WChdDOAM93/BbU0Rd3B3vONFH2H3tOZyuMPuWU0IYUv5dLEvhCh7XwGm0gNBZzfYpo8NDvdDnHaGqHG4W5Qpd1A7YXAHe5RZR22lw+DG/K0wqTG4e3H6MKlxuK8wv48aY3fYoMyaj9qNzMY9Pr9XLCry8npANd7uZhSqg7zN201X6IJ8nbdbsVj10jXG7kfMV7VEqQy7W3Cjp/+20W66QiddY+weYT6RdySDW8o+3BhVlYn8MmnDjTdNqQzcDSjd1pQy4x5XofSRppQZ97tyQ6sxuG+j9GZS83ncSqkDKFXhd/enG01dKSNuUsqfUIpZJnbaxG+XiUEpI25Syp1Uyog7U6mCu/tlGk9l6fefyoW/+VTOcGcD/ABt30fKHsAgWwAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_N_11: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAAIBgkdFiAwJTZDNEteSWhvVnyGaJWbeaywiMPCl9jOoOXYqPCdbkf+AAAAEHRSTlMAQID/////////////////qgMeBwAAAYZJREFUeNrtlS1Pw1AUhgt/YPwD+AeIy/jo5CQ4hkQR7Mw8CBIsYgKCqZghmAo0wQyDYArMSOo2WcDAPtpLek/f0stuDy0hSyC7quJ9c5rnPjnXsuKzLHMchK084VeE5wql5/Okn3+WLuVJLyG9WChdDOAM93/BbU0Rd3B3vONFH2H3tOZyuMPuWU0IYUv5dLEvhCh7XwGm0gNBZzfYpo8NDvdDnHaGqHG4W5Qpd1A7YXAHe5RZR22lw+DG/K0wqTG4e3H6MKlxuK8wv48aY3fYoMyaj9qNzMY9Pr9XLCry8npANd7uZhSqg7zN201X6IJ8nbdbsVj10jXG7kfMV7VEqQy7W3Cjp/+20W66QiddY+weYT6RdySDW8o+3BhVlYn8MmnDjTdNqQzcDSjd1pQy4x5XofSRppQZ97tyQ6sxuG+j9GZS83ncSqkDKFXhd/enG01dKSNuUsqfUIpZJnbaxG+XiUEpI25Syp1Uyog7U6mCu/tlGk9l6fefyoW/+VTOcGcD/ABt30fKHsAgWwAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_12: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4CAgANCgIlHQdFNgxWQw9zWhWJbBmhfx24kSHfsCjvvSv/yS56H3btAAAAEHRSTlMAQP+A////////////////i3ywBQAAAcBJREFUeNrtlb1Kw1AUxyM+QH0D4dKmqItvIGR26ujHUnBwiIODo0IHJ0XoCwid3AqCg4hkqYqQ0smPQchmFyGKg7ZpciT3KxeTc0lECkrvlAs/uCe/87/nGgZfS5BjCdjIA78LeKoQPZ2Hfv0ZXcpDLwp6thBdTOBE93/RbYxNd/R0suEARLf7NWIeaHW/nO8QQkwvurEIXXZKoKTDOkPmYUj4qniobsHYcC9ocoTqFswxtCRto7pPxelRXdJrmG7BzEFAUFoKDCTQJ98rSev+kD/WSeg9TDdnyj1obHYBzujOwXRfdKnCKoSX8ZaWY3p4uqnCZXWzoEk31bzFN011k5FX1nleaRAnpdLD0x2olbbUqrLS/cwiRdcD1eNo0t1J2jG0lEZmp3s7Jtrx14j+QdXD0w0jS5QdUR/ltm6YfLJIgWjjoXaYXMXIOgA8UnhVP0ya/K4ENXqIrx0mYY21I2oQpS+Y7gGLFFzTOlZc13V9XDePVGDJbFc1ummrd5ULLPuODhNnQFL3Jks3i5R/p9AOrptHqpnApg/6YWKHySSR9yZLN4vUkKSGQ9HZ/TaOp7L0+0/lzN98Kie6cYFfwEz5JNQE2ZQAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_N_12: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAACAgILCQwfGCM6LkFJOFBhTGx0W4GIapecea29k9LLnuHYqPCZStzzAAAAEHRSTlMAQID/////////////////qgMeBwAAAb9JREFUeNrtlb1Kw1AUx6MvUN9A38DhtinqmNWtmx9TcXCIi+CoQ8FJcegDOHRx6yAOIpKlKkJKJz8GIZtdhKiLtmlyJPcrF5NzSUQKSu+UCz+4J7/zv+caBl/zkGMJ2MgDvwt4qhA9nYd+/RldykPPCXq2EF1M4ET3f9FtjE139HSy4QBEt/s1Yh5odb+c7xBCTC+6sQhddkqgpMM6QxZhSPiqeKhuwdhwL2hyhOoWzDG0JG2juk/F6VFd0muYbsEsQEBQWgoMJNAn3ytJ6/6QP9ZJ6D1MN2fKPWhsdgHO6M7BdF90qcIqhJfxlpZjeni6qcJldbOkSTfVvMU3TXWTkVfWeV5pECel0sPTHaiVttSqstL9zCJF1wPV42jS3UnaMbSURmanezsm2vHXiP5B1cPTDSNLlB1RH+W2bph8skiBaOOhdphcxcg6ADxSeFU/TJr8rgQ1eoivHSZhjbUjahClL5juAYsUXNM6VlzXdX1cN49UYMlsVzW6aat3lQss+44OE2dAUvcmSzeLlH+n0A6um0eqmcCmD/phYofJJJH3Jks3i9SQpIZD0dn9No6nsvT7T+XM33wqJ7pxgV8n0g+oSLJ/cQAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_13: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4EAwEPDAMcFgUvJQlOPQ50WxWQcRqnhB7DmiPisinvvSv/yS6/o/HqAAAAEHRSTlMAQP+A////////////////i3ywBQAAAcZJREFUeNrtlb9LQlEUx1/4B9h/EBxe+YyG/oOgpaGmlhanyDYXhygoB3GKfoBECBGCq4TQVg4u1hZuOiS80baKFkt9J9798e4zPZenhFB4J4XPu+/cz/m+cw1DrBUMsCRsBIE/JDwzEh0KQr+NR4eD0MuSnhuJHk3gVPd/0W1MTLfTzMVriM1cHGDrRqu7ebcHABZ2MsDX6YBAj+5ucmQdqwKG+Rqp+1MgKUxLGlKk7gdBVLqrHr1E6s5yIGK3PRgWKd29bQlUaTr0s+wEZs39YvnSX8mg7oag890D231Vkj9K6C4Iaba/sDyh2yk+sdNF/YVFbDrd7HQxsXWaN4pON1N4Lh9zV4lON+u86fZa9jKqSTer1ELEjuilWdKku+4SG4j4IraO6dJdkDG6FbSlSTdvR0X+GJpXRX8xwa8qAgB0urHlSxE+9u09RDer9kj8acsXUbrTvlxwPxrd7INZsBvXqu8JWreIVAHWrsr3mb6+D9HNI+Uk1Xej080ile8o2DsxNUzMWkvBMtvkMLG8pgPAmWZ280g5au4c6mY3/xJ6F4I1T3Sz24vUc24HYPfYHnt2v0/iqgz//lU5+zevyqluWuA3XQL0n4NcKAgAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_N_13: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAADAgQNCg4YExooHy1CM0liTG16X4eObp6lgLe/ldXLnuHYqPADY1qwAAAAEHRSTlMAQID/////////////////qgMeBwAAAcRJREFUeNrtlbtOAkEUhldeAN9A38DirLIYOwsL7Sxs6BQ7KhKjidJAZbwUGENiDAUlMRRWSkGDdoYOCkm2xM5LhQJ7zM5lZxHOZCGGRMNUkHw7e+Y7/54xDLEWMMCSsBEE/pDwzEh0KAj9Nh4dDkLPS3puJHo0gVPd/0W3MTHdTjMXryE2c3GArRut7ubdHgBY2MkAX6cDAj26u8mRdawKGBZrpO5PgaQwLWlIkbofBFHprnr0Cqk7y4GI3fZgWKZ097YlUKXp0M+yE5g194vlS38lg7obgs53D2z3VUn+KKG7IKTZ/sLyhG6n+MROF/UXFrHpdLPTxcTWad4oOt1M4bl8zF0lOt2s86bba9nLqCbdrFILETuil2ZJk+66S2wg4ovYOqZLd0HG6FbQlibdvB0V+WNoXhX9xQS/qggA0OnGli9F+Ni39xDdrNoj8actX0TpTvtywf1odLMPZsluXKu+J2jdIlIFWLsq32f6+j5EN4+Uk1TfjU43i1S+o2DvxNQwMWstBctsk8PE8poOAGea2c0j5ai5c6ib3fxL6F0I1jzRzW4vUs+5HYDdY3vs2f0+iasy/PtX5ezfvCqnummB38rGC1MQGI0kAAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  STEP_14: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xyz/xy4AAAAHBQEfGQY8MAtWRBB4XxaTdBuphR62jyHKnyTisynyviz/yS4ewS2qAAAAEHRSTlMAQID/////////////////qgMeBwAAAcNJREFUeNrtlS1PA0EQhg/+QPkH8A8Qe/2WWFzBgapDtKIGh7gEEkwFDnOihmAqQFNTTEVRV4OoA1wB04+jV7IzuzDt7VzuCGkC6Zp2cm+yM8/77q5lqbU9i7G02IojftfitUTq9Tjq15+pU3HUW1q9mUidDOAK93/BbS0N97Rzut9X/x0hRJbFHTye7Qkh8qp8FkKI4gLAL/VY4DpUu5RkUeFwe0pdx/IWiiaH+wLFaWx7RIsw7mkZ1Tla5TncE9XIAVT3czOEcT8p9QlMvDM3Qxj3DX63HzRq0nYYt2ob7OgJOoMB9/S862k7PkpKvRuRbkfbIVmmS3oGc7rRvKay/EjO2eLTDc5n+og69yKLiHT3lB0Std2SQxQi0t1AO8b443xHypTuABDWg5rEOIAhXP4y8dEO6MeFHezjJpfu2RDs8JXlxFcj7jZEyiNifcxMuGvQdoOqiyxucNvulqm6yuKGs5L1qVhbacCNkRpScWbA4oZIVdtUXWBxY6RanWu5riRG+/JuFnmZ6K1hhkzE3e3RrT2Kz4S7QU443iwV/u7GSLkLx4LD7dMTPqFF0rv7bRlPZer3n8qNv/lUrnDzAD8BU14DofUG2eoAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_N_14: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAAGBQYbFR4zKDlJOVFmT3F9YYqPb5+aeKurhb7AldXNn+TYqPB+hIAsAAAAEHRSTlMAQID/////////////////qgMeBwAAAcNJREFUeNrtlS1PA0EQhg/+QPkH8A8Qe/2WWFzBgapDtKIGh7gEEkwFDnOihmAqQFNTTEVRV4OoA1wB04+jV7IzuzDt7VzuCGkC6Zp2cm+yM8/77q5lqbU9i7G02IojftfitUTq9Tjq15+pU3HUW1q9mUidDOAK93/BbS0N97Rzut9X/x0hRJbFHTye7Qkh8qp8FkKI4gLAL/VY4DpUu5RkUeFwe0pdx/IWiiaH+wLFaWx7RIsw7mkZ1Tla5TncE9XIAVT3czOEcT8p9QlMvDM3Qxj3DX63HzRq0nYYt2ob7OgJOoMB9/S862k7PkpKvRuRbkfbIVmmS3oGc7rRvKay/EjO2eLTDc5n+og69yKLiHT3lB0Std2SQxQi0t1AO8b443xHypTuABDWg5rEOIAhXP4y8dEO6MeFHezjJpfu2RDs8JXlxFcj7jZEyiNifcxMuGvQdoOqiyxucNvulqm6yuKGs5L1qVhbacCNkRpScWbA4oZIVdtUXWBxY6RanWu5riRG+/JuFnmZ6K1hhkzE3e3RrT2Kz4S7QU443iwV/u7GSLkLx4LD7dMTPqFF0rv7bRlPZer3n8qNv/lUrnDzAD8BU14DofUG2eoAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_15: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4CAgANCgIhGgZBMwxjThJ7YRaScxukgR6zjSDYqifsuiv/yS7ryS+pAAAAEHRSTlMAQP+A////////////////i3ywBQAAAbVJREFUeNrtlb9KA0EQh098gPgGwuBdEivfQLC2so7NgXaxSGEhIUUKK0EI9oE0lgE7bdJoIUSvioUI18VKT7Ewl5is7N+syc7mEiSgZLqDH3ez33w36ziiNkmCkmEnSfhDhpemSi8nSb/Nlk4lSW/I9OpU6ekALnD/F9zO3HAPns736oMCyCrhuF8uDwHAi7oqvBaMAFTpvs8TWdJW6TSKW74xT2oqnUNxyzdW5UcA4BTFfcEDbhirsBtiuCWIDHlQ6SyKu6dardDjNWkFKO5P2Spre3eC3deSMGu7avZVpa/uYk64RY93/xpNsJudbpuURUtFu91sKKX+zogjZrsHbCiNjuKXsdnNEHpRa2w2RrufaWKd0RbVsNjNEOY1SRRGk91s8tWhJAABipt8bdG2Qw2m6tuAu6NjYA/pCMd9A5oebX5iHHdZt7/GfyIUNxuhG8RF+vkePQPUcdxKKe+oeev/aNuAWyilzSZv2d0VrpQ/PncDbqGUNpucxe4u73T4A6dDi92jSrl12+5my+SAnImw17Du7oJw7vHYB9g/iWbe3e/zuCpTv39VrvzNq3KBGwf4Dd6+7ZZtgvE3AAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  STEP_N_15: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAACAQILCQwcFiA3Kz1UQV1oUXR8YImLbJqYdqi3jsvInN7YqPDXz08+AAAAEHRSTlMAQID/////////////////qgMeBwAAAbNJREFUeNrtlb9OAkEQh09fAN9A38BivANsbe1ssbpohw2JhSE0JFYmFthTUFhSWGlDo4UJehUWxuQ6rPTURg6ENfuXFXaWgxgSDdNd8svd7DffzTqOqHWSoGTYSRL+kOGlqdLLSdJvs6VTSdJrMr06VXo6gAvc/wW3Mzfcg6fzvfqgALJKOO6Xy0MA8KKuCm8EIwBVuu/zRJa0VTqN4pZvzJOaSudQ3PKNVfkRADhFcV/wgBvGKuyGGG4JIkMeVDqL4u6pViv0eE1aAYr7U7bK2t6dYPe1JMzarpp9Vemru5gTbtHj3b9GE+xmp9smZdFS0W43G0qpvzPiiNnuARtKo6P4ZWx2M4Re1BqbjdHuZ5rYZLRFNSx2M4R5TRKF0WQ3m3x1KAlAgOImX1u07VCDqfo24O7oGNhDOsJx34CmR5ufGMdd1u2v8Z8Ixc1G6AZxkX6+R88AdRy3Uso7at76P9o24BZKabPJW3Z3hSvlj8/dgFsopc0mZ7G7yzsd/sDp0GL3qFJu3ba72TI5IGci7DWsu7sgnHs89gH2T6KZd/f7PK7K1O9flSt/86pc4MYBfgMoggU2dbVQNgAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_16: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4DAgAPDAMhGgY1KgpRPw9nURKDZxibehy6kiLZqyfuuyv/yS6qAvRJAAAAEHRSTlMAQP+A////////////////i3ywBQAAAe5JREFUeNrtlb9Lw0AUxyv+AfU/EI7+sLr4HwhFRMQpk4tLcejSpaBjh6JdRAsFVwXnQkFcFGqXDlLFTnWoQzbrYKniUtukT/LeXRKau5IWKSi9oQnNN5eXTz73LhDgYw18DBEO+Al/ifDcWOl5P+mPydJBP+lVkV4cKz0ewBnu/4I7MDXc7zf7GTxp5jQWTpbVuNu1nMYYqwCAcchonA4BtNNXdD2iA/Q1HsZbZbgHCbq+DGCmRTjaUeDu88AuwLUIsxUV7hYPXMC3HWYpFW5edliHgpMuKXAPeK1L0MPjTvHx9sh6YyluI07pbahahxP880WFu8ufnTc1AiP1VaSb5baFMFTH285rB+vJu1F29wgwFrJn/YQqI+x+RcCDNPPQltmNCDPibYUECrtp0kqXuUZdaTd++QiVPZSW2N0ipbIY24hL047dOGkKy44+gZkgCxR206QlNMpaPZcuX724cdKw3hBLIOv6ol7cyCKGU0Y6AIbm+CrB3SClsqghwJvMVyddIKUS+AQYZF1le3GjeaE6FsCOH87oSSrcPVoJhsY8C0eC+5kmM13pmNJurhS4Dcwr7eZK2WuZMbal7t1cKXC6Q1RX9+6WLT/vPJv6iN5ddVrNvdVbixP37s9pbJXB398qF/7mVjnDrQb4AxBs1j4cdfOEAAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  STEP_N_16: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAACAgMNCg4cFh8tIzJENUxXRGFsVHh9YYuZd6q3jsvJneDYqPA8RTWQAAAAEHRSTlMAQID/////////////////qgMeBwAAAedJREFUeNrtlb9OAkEQh09fAN9A38Bi+SNqhzEm2l1jY4UFDRXRkgalUimIrRY+AIU2JiiFFAZUKiy0uE4sJKgVAseYm9m9u8ANAWJMNGzBkezvZve+/W5O0+SYhyGGCmvDhD9VeGqk9PQw6ffx0r5h0nMqPTtSejSAE9z/Bbf2a7jfLneS+Oc5rYtA7IrHXS+ndSFEAQA6e4LGUQ9AO31O80EDoK3LMN7qhbsbpflFADOhwqEGg7stA1sAFyosljjcNRk4hS87LOIc7huaDxiQddI5BndX7nVBbmkzf1fat57YE3cnQukNKFqXQ4LO4W7KtTOm7no6YHA/3dcthP4K3nZS2l2JXQ+yu0WAcSPb1o+/MMDuFyux3E2IPtpeduPJJ9XTKgkYu6looSlco8La3cFqtO2etIfdNVIqhbHViGfasRuLxnHboQcwo2QBYzcVzaFR1ttz5vK1HzcWDRhV9QqkSHUGN7IIY8lgAwDPP87irpJSKdQQ4NXLVyedJaWiuAJ0U65t9+PGlf0VvIiD8jGtxOFu0Ztg6q6zKbDN5JGKudNh1m6pFLgNzLB2S6XsFiSEWOd7t1QKnO4QMvjeXbPll51nzRjQu4tOq7m1emt+7N798RufSt/Pfypn/uancoKbB/gNiTHvMJ+0RhoAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_17: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xyz/xy4AAAAMCQIgGQY3KwpGNw1aRxBrVROFaRimgx7EmiPgsSjyvyv/yS7i79iBAAAAEHRSTlMAQID/////////////////qgMeBwAAAZtJREFUeNrtlT9Pg0AYh9EvUL+BfgMH6r92ZGVjZurs1Lh26Qfo0MSVoR/AgcWICUPr1IFFZjZJTLTq1JYCBu7eu4PwXsGYJpre0l7ykPae34/3FIWu07TGAlipA38BfNCIPqxDf/yMbtWhT4A+bkQ3E7jX/V90K7vT/fZwo0cqXyNUdzy/NVRVHbwItFcUyOknCrhTDp8vMN1jCrz3Od3FdMcaBTYap68x3SsKmEvhb7uYbh+AGYevUN0TApwFc8dxnPt8M8B0xwahO2Q7I09i7YZITOFZs9xXRr8+BsOMsPJdmH1te5J25+YIkQwF2dXtzhVeCjZdWbufM0LnfjrSdo+ZM3JiS9ZuosFj+i4WsnavWec2hpAM0m6fafDFZKrbndrQuaTPj4vpTnogbVVIplp3xH5+UkimWncIivPTqnfyYTKFGtmFZBDdUCnynlnyYUIqFVB9PJlq3UtaqbgnvLyobqhUWEpGMkxG9FPfMruhUrm+trtldq/p2exyMvgw6aaRVkqm8ez+3MVV2fr9q/Lob16Ve924wG+pji8VC0svegAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_N_17: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAAKCAsbFR4uJDRDNEpbR2VxWH2BZY+RcaGmgbi+lNPNn+TYqPCiqDSJAAAAEHRSTlMAQID/////////////////qgMeBwAAAZxJREFUeNrtlTFPwkAYhqt/AP+B/gOHooiMXbt1ZmJ2Iq4wkLh24AcwuJowMBjSgQFcdOhi5242Doq6AJZSw919d9em39ESQ6LhlnLJ09A+79vvNI2t0zjHAljLA38BfFCIPsxDf2xHl/LQJ0AfF6KLCdzr/i+6td3pfhtem6EuVhvVHT3eWLqut14k2k0KFPQDA0ZjAZ9PMd0dBrw3BV3DdEcGBS6XhqCvMN1zBtRn0mP3Md0eABMBX6C6uxQ4858cx3HuyaaF6Y4sSlfpdkLvxNr9DY8t3VtP95XTr3c+MWeTXbD+WXYV7SbmKLFqSrKz200UViSbfVW7n9eEKfxUle3ucGe0hLaq3VSDy/VVpqp2L3jnlpaUDNJuj2vw5GSy2x3fQueoPlM5TFYNkDZPJJOtO+R/300kk607AMXkbfWeepiMoUaDRDKIbqgU/c5s9TChlfKZPpFMtu4Zq1TUkD5eVDdUKkgloxgmbXY1N8xuqBTRVx5tmN0L9m6DdDL4MKnFoZFKpvDs/tzFUVn6/aPy6G8elXvduMAfkKMtbp25eIQAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_18: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4DAwENCwIeGAUvJQhLOw5nURKCZheaeRy8lCLeryjwvSv/yS75gFCZAAAAEHRSTlMAQP+A////////////////i3ywBQAAAd1JREFUeNrtlT1Lw1AUhiP9AfUfCJe0aeviPxA6O3Vul4Lo0sVdhw4dLYhOIkJmQSgOikhA6qCi2apQIaOCQhUXbZseuV/5aO8JaZGC0rMkcF9u3jznvedqmqhliFFSrMURf0rx3FjqRBz1+2TqZBz1klQvjKUeD+AM93/BrU0L9+DpdNWiL+1agejrdgTut7MaIcRwANxdwkq3hgFKtbvBFTkAt0pEZToI7p4QVABOiFfHCO4Hb/3bF5MtBHeDL6cc2AmoK2rcA2E761lSqRNDtotwRR/po+s8fW6rcX8JdR2q4u9M/y9HcDcFYbtfYH6A2U85atznd10GmBNZAXALHD6S7haXMUslgBfftirdDc6XqYyLV7p12sHSzTtvhXqziaabITQc6Oc9cbaDpvuZri8CPI60XZXuJm9dz99aElGlWzTFDNjOYOnmdtMOc5+5vylHpptjzjI/9MT0gnuP4mZZKrll0Xb2qRw6TFio613Rdk69iOFmqUjZLSkyeR4R3CJSlzzbt3vsGNkYbhGpID/aKgS3yRMXUh9GDxNLHuVQb5BhYnS8MREYJQrcMlLsmIXSig4Tui4TqB9EzO6q9+l2LU/0tX1n0tn9MY2rMvn7V+X837wqZ7hxgD91gryARdOydQAAAABJRU5ErkJggg==", "w": 30, "h": 22 },
  STEP_N_18: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAADAgMLCQ0gGSQ/MUZWQ2BsVHh/Y42Uc6Sngbm8ktDLnuLYqPCJN8ZQAAAAEHRSTlMAQID/////////////////qgMeBwAAAd5JREFUeNrtlT1Lw0AYx6NfoH4D/QYOlyZt14y6dW2norjUpdCxHdRFEIeODg4RFEEytIMI0snBqVuFCmZTECHqon1JH8lzd3nRu5AWKSi95Qr3793D7373RFHYWIUEg4eVJOF3Hl6YKL2YJP06XTqVJL3C08sTpScDOMf9X3Ars8I9vj/dsLwfvWqeqFvtGNwvZ1VCiGYDuLsEh2p9B8jTbokmcgBuhbChOxLcAxYoA5wQf1gS3F22fgyfQZhsS3CbdDltw04oXRbjHrOyM35JojQHOGTLBbjxJu3o0vDmmhj3B0vXoUKrhwabRbhbjHBnlMd6AMtP22Lc59d9BEyJrAO43r+yUrsR4RotqQjwFJQtstukfDGlXTznmQViu+nNW5G7KUvtRsyaDUPDD2ccqd2PTKm7YOua3O4WPXoQbM2JiOxml9IIla3L7IaRgWVj9frDbSnWboo5g/V4L2YQ3vsnbnSpiBiz/KistJmg1PU+u3ZKvSDDjVakO10ealAfJbiZUk3q9tUePqOODDdTygy/m5wUt0nvLpI+jG8m7Uhal/ZuqpTjt4ngkYlwc6XwmUVsFeFu8nVuoHoQ07sr/tG9qkHUzX172t79NotPZer3P5VLf/NTOcctB/gFo9fTUoCuB14AAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_19: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xyz/xy4AAAAEAwEODAMjHAZCNAxdSRF1XBWPcBqjgR27kyLeryjtuyv/yS6FI/zoAAAAEHRSTlMAQID/////////////////qgMeBwAAAeFJREFUeNrtlb9Kw1AUxqMvUN9A38DhNkm1bh1cuhX0ATqIQ12Ca90yCQ6OCh0UJ7GDgzhIB9HBP2RSkA7ZLIhSdWm1aY/cf8nV3hPSIgWlZ0iGfBzO/X1fzjUMUbOQoKTYSCJ+l+KJgdSTSdSvw6lTSdQzUj09kHowgGPc/wW3MTLcz6fra/RddwvEXPVjcHev3AIhpAoAB4SV7f8EGKr3uMLyAfaJqBKGu1vkgjmASykmNob7M2zXyYVq00NwN4SgIkdi5SG4j0U3P8gp6qoed8/hnzNwQV+LhydK7z7cgWiWB0eg2yaEpD097pZQb3QkOTq+1dTjfjh7YQi9RzmAw3Ei6f7ggOlp7SYAO2weTfc9VWdZywwAtNlcaLoZ5jKz1PKhXozDLRBWg4JC225i6e7wSH1TZ9F0t3ikuqq6hKb7XHx2+nzXpJurKsCNj6Kux83wmj5AwGBY9DGPLpM2kdYFbm5p84nhRJfJHYmsAz6PiJQON00c2QK45alRB+nHzSxMe9Bzlndurl2i2K7BLSIVxjwyUoebRWohirlyRmyZlIVH4pdDd3ePQa4pTpo1fHeLSEH4v5tHMbu7IYi1pee1uN0tI8V2a3pld/jd/TaKqzL1+1fl1N+8Kse4cYBfhYDrnAPNgMcAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_N_19: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAADAwQMCg0eFyE4Kz5PPVdjTW95XoaLbJqee7C8ktHJnd/YqPAzENN2AAAAEHRSTlMAQID/////////////////qgMeBwAAAeFJREFUeNrtlb9Kw1AUxqMvUN9A38DhNkm1bh1cuhX0ATqIQ12Ca90yCQ6OCh0UJ7GDgzhIB9HBP2RSkA7ZLIhSdWm1aY/cf8nV3hPSIgWlZ0iGfBzO/X1fzjUMUbOQoKTYSCJ+l+KJgdSTSdSvw6lTSdQzUj09kHowgGPc/wW3MTLcz6fra/RddwvEXPVjcHev3AIhpAoAB4SV7f8EGKr3uMLyAfaJqBKGu1vkgjmASykmNob7M2zXyYVq00NwN4SgIkdi5SG4j0U3P8gp6qoed8/hnzNwQV+LhydK7z7cgWiWB0eg2yaEpD097pZQb3QkOTq+1dTjfjh7YQi9RzmAw3Ei6f7ggOlp7SYAO2weTfc9VWdZywwAtNlcaLoZ5jKz1PKhXozDLRBWg4JC225i6e7wSH1TZ9F0t3ikuqq6hKb7XHx2+nzXpJurKsCNj6Kux83wmj5AwGBY9DGPLpM2kdYFbm5p84nhRJfJHYmsAz6PiJQON00c2QK45alRB+nHzSxMe9Bzlndurl2i2K7BLSIVxjwyUoebRWohirlyRmyZlIVH4pdDd3ePQa4pTpo1fHeLSEH4v5tHMbu7IYi1pee1uN0tI8V2a3pld/jd/TaKqzL1+1fl1N+8Kse4cYBfhYDrnAPNgMcAAAAASUVORK5CYII=", "w": 30, "h": 22 },
  STEP_20: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAAD/xywAAAD/xy4DAwAUEAQsIwhGNw1cSBByWhWMbxqmgx68lCLdryjvvSv/yS6ujqc+AAAAEHRSTlMAQP+A////////////////i3ywBQAAAfpJREFUeNrtlTFLw0AUxyN+gPoNhKNJ2rr0GwjdBKfiZDsVlw7tIDgJFTo4VsjiIhSKe0F0yqqICM1kXYRsWnE4xaUNaU/u3V1yTa6QFikofUPgcn9e3v3e/140jcc2SRBCrCURfwvx2lzq9STqz8XUqSTqvFBvzqWeD+AK93/BrS0D98v5HkpXXbF8OCog/RircX8cIAiTyf3K1DIfUTcRjxpdeUWxLKtw+wWxnZUyI4QMV4F7FG5jQiwURleB+0lONpLE6ESB25LVcmpUj+MeS4XiqdRw6ghuL9zNkmsUzR3B/WpcuOQduOz6QM/okT6oG3Hcjzgop/5Gn+kuIT6o2zPcDczTTodqckSonRnuHtLNzLgoMsJhdHeGuwFcbRR08FW0VuXuAaRyoE9b9MUtHFrtbuaNMvsCxUYORSvj7p5YrAJWdjc8tHKY3ACAlnQ0KNtUuZs8g7jENRn6qiPKjuH2oI1ZzM2YCxzfVribddGgNV4JbHeKu8BSX4pm8xunO+QeBYVEcPfDC8mwBdGODxNuOtu2bWdSkcUmjg8TS87VlNWN+DAZhLv69C0zFMOkKd8bZg4erfjsDicJIBiGq5Jidkvb6IyQSQBlBytmt/RpsJDHv7WPVbNbKttk8/O0gPRqb8HZ/bWMX2Xq93+VG3/zV7nCPRvgDwPobb5/FqVwAAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  STEP_N_20: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFoAAABCBAMAAAAlA9zHAAAAMFBMVEUAAADXp+/Xp+8AAAADAgMRDRMeFyEvJDRDNEtfSmp1W4KFaJSceq67kc/LnuHYqPBYlgmJAAAAEHRSTlMAQID/////////////////qgMeBwAAAfdJREFUeNrtlb9PwkAUx6v/AP4H8h84HIWCI5OJG06iE5MDLri4sBBdTGDo4mDCgLuDupmwaKIJoZPBgaQjGIeqE5TCmb7r/Wh7TQoxJBpuILzeN+/efe577xTFG1s4xqBiJY74m4rX5lKvx1F/LqZOxFEnqXpzLvV8AFe4/wtuZRm4+5d7KHVk0vDlLI/UC0uO++MEwdCI3Kn4wmRAXUPeKLuRXaDhoQy3k6fTWTcq0QilTQnuMZvOWBjriI+2BPermGwsiFFDglsX1WJqdBzGPS0JlfhSw64DuCd8NovvUDB3APcgfWXid+Cy6wC9TBf3QF0P4+5brJzq0P1N3WDsgLoZ4W5gnjJariaHqdqIcPcIjnpaoBlt949qRrgbwJXH7AQH9Ghl7oZ6VQPOadv98AiblrubeOOArFBlRmtI3T3TSQWk7DbftLSZ3HtwJ2xrULYmczd+A3FR1LRo2SHcNhxj1vLMmGOOb0rcPYV7lXZrvKXqJ8ldIKmv6WF70FUDPyNWSAB3j19Ifj+ZSQK4ienSD51Ox5hVRLFmhZuJLuby5a6Hm8mQz6r+W5aRNJOaeG+IOXypfbh5JwEEIx4VJb175O8GM7bUjiXp3cLSYCHbW2vfkvVuYVsa6Z/neaSedhfs3V/LeCoTv/9UbvzNp3KFOxrgDzGij7AiYc2EAAAAAElFTkSuQmCC", "w": 30, "h": 22 },
  ROAD_UP_0: { "es": "data:image/png;base64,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", "w": 412, "h": 148, "x0": 288, "x1": 112 },
  ROAD_UP_1: { "es": "data:image/png;base64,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", "w": 412, "h": 122, "x0": 172, "x1": 288 },
  ROAD_UP_2: { "es": "data:image/png;base64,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", "w": 412, "h": 122, "x0": 92, "x1": 172 },
  ROAD_UP_3: { "es": "data:image/png;base64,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", "w": 412, "h": 122, "x0": 210, "x1": 92 },
  ROAD_UP_4: { "es": "data:image/png;base64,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", "w": 412, "h": 122, "x0": 318, "x1": 210 },
  ROAD_UP_5: { "es": "data:image/png;base64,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", "w": 412, "h": 122, "x0": 288, "x1": 318 },
  ROAD_DN_0: { "es": "data:image/png;base64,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", "w": 412, "h": 164, "x0": 112, "x1": 288 },
  ROAD_DN_1: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAzgAAAD0BAMAAAClYJ7jAAAAG1BMVEUAAAAoIEgqIEYpIUcqIUc+MmZSQ4VmVaV6ZsQncMH4AAAACXRSTlMAQIC///////8trPVxAAAFJ0lEQVR42u3dzW0jRxRF4RHFALxQAF4oAC8UgD1u/gRAwR2AgGEA8oABjMgO2+AAYy9cRZCLqbpNfDeEOkDXea+qXn/6JD8yXB1rBY6AA46AAw447fNyNZxfLBY4Ag44Ag444ETA+eu4AycUzmaaTuCEwtlP0/QGTiSc1TRN0wc4s4Lzq8XqD2d9hnMEJyDP4NwDnN8sVn843/ecEzgBeQIHHPmpcH63WP3hDGc4EzgBWYJzD3D+sFgBcA5nODtwwJELebwazmeLBY5cgnM+bCuctv1pscCRf7P4P5zxDOfdZWlw5EIeKnC+uUQQCWcLTjgc128SUrxU6PrN3OA4bWueFzc85gTHUWhMrr9+oy2dAsdpW0Kuv0SgLR0DZ6fz2T+1o9ABnDnB0flsnsdy5/Po4WEmnHX5yACcBDjDfjqV3lNrEbTOQ2nmwGtxEgE4EXDK0b9pnuvhaBEEw1HoNM8LOPcARxXaPE/Xw1HoBMPh0q2zBOcu4Ch0Evo3Cp35weHSwf0bcILhcOng/g04yS0CLh0Mh64FtwjACYZD14JbBIwguAoFp3UWA127iyqUEURUoa9fd+CEFjrr8q9A6FoCnNGV3NxCp/KimhEkFDqVd6EOQxMKncrrNkaQUOjU4DCCgELnMDGC2EJnrBmBCTj9XXrLCHJdelODwwj6w1kxgnSXZgSZcKq6pkfQ36WrusYI+rv0lhHkuvSmMjuKESTrGiNonOUtusYIQnTtw6aTq2tHm06krlUbODad/rq2rhqBxnR3XasbgTK0PxxGEKxrY23TYQT9da3aI2AE/eHUewTK0O66VjcCm06wEdh02mZ5ixHYdPrrWt0IbDohRuANVbAReFXdP89D+S/VR9M+M3VtU/6bq95nghEMxd+7M4IIIxhWX3ZeVSdkuCWMoL+uGeURbARGeSQbgVEewUZg05nlpmO9uvcI6lGGMgJhBIxAlKE2HZuOTUd+ZHETnM8WrGkYASMQRsAIRBkqGtNz3HRWxensjCBh01m7MZ1bhm4908ktQ2u3cvUIAozA/KhgIzA/KtgIzI8KLkMPJkrmbjqjiZK5m46JksGbjomSyZuOAeDBm87BT8JyNx1GEJLlLUYATtssqkbwRtdyy9B3522RRrCvGQFdCzYCuta/DK0age5a/01n5Z+uwZtOrUdA1wI2ne+69o2uRZahI10LNwK6lmkEVV0Dp78R0LV4I3gHJ9IIarrGpRtncYuuWa4QIzhx6WAjMKAo0ghWXDrdCPSlM3sEo2sE2Ubgl66hRnD+rr2BE9ojWH959aY6FY4pK8FGYBJrsBEYgTNDOAqdBF0zn2h+RgBOMByFTrCugZNsBFYrGI4qNFjXwAmGowoN1jVwWmepRXAXLg1OMBwtgmCXBqd5tAjuwqXBSS50LFZwoWOxggsd/ZsMl/ZPg1g4q8P0Vf8mtNDZlAd7gZMAZ19+3QZOQhU6lS+za64lFDqVp4fgpMCZNNcC8gzOrFoElTEefnKUAOcATm7/pgJHWzqhRbAvj5cGJwHOWJlOZLFaZwHOrPo3Y2V0lLZ0AJwtOOFwPsAJSGWu14cH1eDIpbwUf+9eOjNwoAOO/Jfn8kS8EzjgyKU8XQ3HUSg4cglO7SgUnOZZgnMPcFwiSIBTOQoFp3kewQFHfioc128S4FRueIDTPAtw7gGOu1EJcEa3CkPyAM6s4KzLh23gJMA5u7RfHqbCWe//NmAlFY7pN+AIOOAIOOCAExMT18ARcMARcKQPnH8AKcnIKPP6V/4AAAAASUVORK5CYII=", "w": 412, "h": 122, "x0": 288, "x1": 316 },
  ROAD_DN_2: { "es": "data:image/png;base64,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", "w": 412, "h": 122, "x0": 316, "x1": 196 },
  ROAD_DN_3: { "es": "data:image/png;base64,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", "w": 412, "h": 122, "x0": 196, "x1": 92 },
  ROAD_DN_4: { "es": "data:image/png;base64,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", "w": 412, "h": 122, "x0": 92, "x1": 152 },
  ROAD_DN_5: { "es": "data:image/png;base64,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", "w": 412, "h": 122, "x0": 152, "x1": 288 },
  ROAD_TV_UP_A: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAOAAAACABAMAAADg93iIAAAAG1BMVEUAAAD/xyz/xy4AAABAMgv/yi2AZBe/lyL/yS4RlRBnAAAACXRSTlMAQID//7////+54KcgAAADKElEQVR42u3ZTW/aQBAG4KG/gEXKvSAh9W4r6R2L5IqllXwHObkHxT63NczProAgbIzJvPsxvXRuOURPdm3PvjshUqiRmc3m1lpbMMenrOV2xdTMvOBeRVvaxPLNiqQVPFQxuPkwFwEc2spI4KRgVgTNl1xQcGSZFUEZFw58KFgTlC4vFCheXhhwNGfWBEcFq4IPzKog6rHqdnqDDh5re6z5+DxBN4+1Pdb2WNtjbc8N/MG6oI/H2h5re6zjVVX56gii3v5jky2SQz05gZhXbU7WqWoHEPH2WdKtFxyE1re48pKfKDiCvF3iC4LH7doXRI/3PvgGgXCc6IEp9Fng8aUHPiPgNzwuvbexLCtrpNOIjr/9IinbP56tsqrRXir1zu/FqcokyZaVQ/OWPb5tu19+/gm102kh8s5tLPU/nuTbGQREtjMEKAtnFy959AInBep9tks30Ai/9U2/XbqAwtVdXhepx/j8cfCUTWun1Gbm1q1DL0VeFzQTi3Xo/mEgAUfGGDOZW/xE2IHbeQR9UvQf3AsDLpGoHwB8Zi1wj3t+4PGzwDxPcLdO31gTdLkf/gf/NbhbwK+JF7iV5Yhg4LZ1d9YAt+LkEgbcJKrgJb7ogK249AIrjc2nh2N+TETY4zsWhtmp6eQY2fLa6RP4LGxueikNTp+peB/z8a0Qio5cpPGlmQ5kbNATxpfGDN4hvv7l33D6HFydDFyj3uruHRC5P4i8ZkyBQNnrsvrqEi8GszrA8gbA7sDjPdx23gSrTZZ0Zkq7cNt5De6rMrtxmS1DemdwX2adGfUTfiJ8JwDcXg8b4eAieXwtcOELij0amIg/xvKo1y5dQMAbAqG0+wvwBsAU8qD/tnSnAwnQxtw86g1c0htz44Aetftlmi1f0RyPeudO81FWFTsU7HneD3GPtD3S9kjb8wBXpAs6eqTtkbZH2h5pey4gctyGAP080vZI8/G5gN4eqW4nCuYBPABsVkSaoB2TJhhoeWIw1PKEYEBOAt6ZKsUA706VwoM2NHcXbPIxkR7YTGNwQ6CNpN0Em9xQxOouzM7MmOLWYcZvrc1n8alj/QWGMX+8TkaffAAAAABJRU5ErkJggg==", "w": 112, "h": 64, "y0": 46, "y1": 18 },
  ROAD_TV_UP_B: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAOAAAACABAMAAADg93iIAAAAG1BMVEUAAAD/xyz/xy4AAABAMgv/yi2AZBe/lyL/yS4RlRBnAAAACXRSTlMAQID//7////+54KcgAAADMElEQVR42u3bzY6iQBAA4IInEJ5AOzHhDnG9Y9w9m5B4x7TcZ6Oe3RHrsTcgcXAUqeqfyh62jmbKL03/WCl6APFSFEWhlIomIBHYj2KjZhNJsI2LmsmCTWzURBZsByoMIqKXYeLbOM+EQcTLTBh0PkokxHkqDCJuJsIg4kwaxPNEGHQ1SAaIZ2nQyXJFXkylQdxIg9arFfniVBi0nEiUFo1AVNKghWgImm8PU9D4nENpEaVFlBZRWkRpscs86P1RRrzl7dImspXen3yLt7T0KzK99yq2SXX6GOuTP7HN+ZN+D39jHAB/eRMHwB/e5vHlHKbpwttavSXkliCj0On2vS1IF7u/r/VuZT6HnEKnn3I96l0HVr2PfxP35dTs8D7qPE1/9j5oVlRWOSt0xr+mbIesXVXl49+SM5bRZeoOdPVY6eDjSjLeHxyQNpEjgxzP7x+0a5L4tns1nn41OIHedK8I2bXJmTfY/aQk12VfJFcDr7uftNzS7Jh91c0mpuqeyCvsNioyKoTr3Kz86F4XKBVFUfuigp50f6xLm1qdU+qX0mBXnwuC3dKp5MD2DFigIIh1mZ1EQev4D/5j4DVfVKJgyd+VVmDNKHScgJ+cQschyDp7nIAcEQCC5qdRqcICJFblHfgVkZrzdkXKrZG/gU3EaksXP/j146tCLlDkIT7Uj5UpCADkYfZF0hkwWJHHiYF4sgABYtoodz1waQUC0OayVyNnliCECf1IdQISB3mvyh2AEG4ZS8cFCEFCn8iHzX81BDmP9bF/lWb6aARCSDp1dk/9q/bHUh9PbJAmDrci0tVaVyyQuD8GT6Am9iyQLz6BGQ8ESCzBbkWBL/HjCVxyQZ746QDkibkDkCVed7ZzyJ/Hg86f3i6BVxHxetCrvF+fg2/x1rg/3N8RgozIPUsdiiAtgrQI0iJIi6aXVObSIChp0FS0uE0VSoNmotWduDARBolVuUPQYHtY394MpUHuRLq4hJtIgxBLg5zV6uq6eCwNQjAXBqnLFVwGpXsFbmO8ewWuY2yU4D7edz/BS7zpfoKnCIa62eAxXnazwW8EsZoXkmDHRkqp5p8Ot4h/AaD7fskOSTU1AAAAAElFTkSuQmCC", "w": 112, "h": 64, "y0": 18, "y1": 46 },
  ROAD_TV_UP_C: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQwAAABsBAMAAABtIZFOAAAAG1BMVEUAAAD/xyz/xy4AAABAMgv/yi2AZBe/lyL/yS4RlRBnAAAACXRSTlMAQID//7////+54KcgAAADH0lEQVR42s3azY6qMBQHcHgDSjIPIIlPAHHu3mac7ZA0ce8E3V9D2c9FzmPfgOMHCNqPc1r+uxkT+wNaetoaBB4SMsaSZCm6QBu37TOWLMUWHuPuBiSj7TtksPiZwAkjjAUohPY2LLegljkY6BihjoGIEcZ6BhIGE6AfbERsgkBmhG9bAN8McwQiI3wDi8wCgcSwRaAw7BEYDIuOicdAQdgyGA7CjoGGsGGEAsA7AxVhygiXAN4Z6AgTBvLjMGMwCoQuI94C+GbolrkUjDCmM6gywlgAbfwYpCyLouCc870KI2T4/eHI0/t8Pme82Akwzt+0n9UUg7GYRtBlPWCk1Y3B2sTdPhB2+03J0/3tz1M6ziAdALI8d4TD9T//nDOa4/UBvPtiNGVvQEwzfrsojeI4aOzGGzL+EDIervn20a7/waYiZOymGaf2s4zzoiiklPLyMifpGOMd4DJ8xuYUJ4zDy6nNBWMD/hl8X4ErRnNMs8PjxJF9SMV6A+99uRpOo1wqfwMG4/LSru5HrNKzQGSU634Fc06l9yW2DLkeFlJmtSgawh/jW/MlRcPYTU4cThnPJg53jEFZ+QF+GL2iIpPgn2GJ0GY0Y4xsb7+G1SxzVw/zaLYBcMiQfFDrdwM221TgjiG/r3N3r6zEQSgxBksOpIZ1GcexVZZzxin1xZBPlxykjHbp0u0DdeXcYXLisJo5XjGa42RbQ8YnIeNn+s5rLzksGLvpa9ZecpgzHhZ7d4zrllm2oTKoME6/90ECZSYYd0OlJHgWtRB5kiy6nb/zJuAoI6O66lq0jY/sgo520XcaAYsmd4NHNok4+qis8yeCGwPKdhu9KIq9xO+KYhG9PiAA2igZiBm1ooGSUeeRxgka2Y3QO0yk6RFM92CVAhHpHzKjI/LI5MB9FghkhohMf4gxCwQio2ZB4J1hh0Bi1F+2P9yaBQKD8RUF/hkoCFsGEsKOgYawYNSICGMGLsKQIRYBcpwUNfgMjTKXjFHnJAYtRp2zgCxzMCgyxCIKiPNyHb5ggYOY7gTQM2qRJ4wFTnN++F3yJGHM3Q24z38lhSp56uidrwAAAABJRU5ErkJggg==", "w": 134, "h": 54, "y0": 36, "y1": 18 },
  ROAD_TV_UP_D: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQwAAABcBAMAAABpW5bjAAAAG1BMVEUAAAD/xyz/xy4AAABAMgv/yi2AZBe/lyL/yS4RlRBnAAAACXRSTlMAQID//7////+54KcgAAACaElEQVR42u2aTW6DMBCFyw0CN8BSTuCo7T5W0jWSJfaJnOxb4exbyhy7sgktARLA+E+V35JE8qdh/OY58RM0okIZQgilcbx6siy4p1IwpbFrjL8yZRZoYKLKDKUr9xi1MpT6gCHrYqIsoKQy04wCyip1viBYpAytfMCQRYl9wJBFSb3AECa37PWAPi3pWdArqtgpoF8q2wfMKJtZFTCncgYLGFZJJ8UEsKM6Q61cY7SzZlYHzbidNcELBYyAETACRsDQgvFBhHaMMcY5d4VxwF0xFxi4rzf7GN8DGM+dr/KLcYyvAQx8u+wHxpiwk2OM33ptdqeLO4zP9icb3VW5YlSjGL2ttDlZ2bCdFj2M97AGjO/+Mq9jGPii30WBCxXCRQkhGOP97SLvRp1l8kwZcpYXB6PtMIpRcQsYcNw+xqj9jZvGAKgKRu73RvN0p4AyP29wdmwWvHl+44CEzbNatdjDZVX2j7fSZmcjfXUH7vsSf9MXAoeM5Wwf42vUWCq5lwgRFnmSbmkAoxpNTp/9z8/6k/mS6ajzgFBsH2I8ChOazykF294d0oMYb6aOS1Xx5/pndxjXqvT9zQHG4MA93HcWm2fYIWdxcZRmVjbstFHEuXDRozy578PvGwEjYASMgPGfMBpF8j+4BCG0ppQ6w+gqEkhr6hrjV3GCaO4e4wqD1rkHGA2LDxiyZ4ygKN35iBH1AUMoQbkPGPL9UB8wZFHWXmDITsl9wNCxffRdLlzUs1pvW0aJqtVqv38aKVXFzJXcZG6vmLukHCUzpqHpi9txMim0WLrNXmeo3DVGO2uKoCmTZitr/gAuewnP9IterQAAAABJRU5ErkJggg==", "w": 134, "h": 46, "y0": 18, "y1": 28 },
  ROAD_TV_DN_A: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAOAAAACABAMAAADg93iIAAAAG1BMVEUAAAAoIEgqIEYpIUcqIUc+MmZSQ4VmVaV6ZsQncMH4AAAACXRSTlMAQIC///////8trPVxAAADJUlEQVR42u3Z3XXaQBAF4CEVaHEDAdIAWlUQDSQFIOMCbOECbEQBsaWycwBzkBCCufszecm8+cHn866k2btjIoUamel0Zq21GXN8ylpuV0zNzDLuVbSljS1frUhaxkMVg5sNcxHAoa2MBI4zZkXQ3OWCgiPLrAjKuHDgQ8aaoHR5oUDx8sKAoxmzJjjKWBV8YFYFUY9Vt9MbdPBY22PNx+cJunms7bG2x9oea3tu4A/WBX081vZY22MdryjKF0cQ9RaPm2rX7OvDCcS8YnO0jrVyABFvUTXdesNBaH27C6/5g4IjyFs2viB43L76gujx3gefIRCOEz2whj4LPL70wHcE/IbHpac2VlXlCuk0ouNvsWvK9o8nqyxWaC+Veqf34lhl01TbwqF5yx7fut0vv/6EldNpIfJObaz2P57k2xkERLYzBCgLZ2ev+fQCxxnqfbVLN9AIv/VNv126gMLVnV8Xqcf4/HHwlK1XTqnNzKxbh96KvC5oxhbr0P3DQAKOjDFmPLP4ibAEt/MA+qToX7gXBtwiUT8A+M5a4AL3/MDDZ4F5nuDytX5mTdDlfvgf/Nfgcge/Jl7gWpYjgoHr1t1ZA1yLk0sYcNOoguf4ogO24tIbrOQ2neyP+YSIsMd3KAyzE9PJMbLltdMn8FnY1PRSGpw+a/E+psm1EIqOXKTxJZ8MZGzQE8aX3AzeIe7/8m84fQ6uTga+ot785h0QuT+IvDyhQKDsdZnfu8SLwWoVYHkDYHfg8RRuO6+CxaZqOjOlZbjtvAQXRVlducyWIb0TuCirzoz6Az8RvhMAri+HjXBwkTy+FrjzBcUeDUzEP2N51GuXLiDgDYFQ2v0JeANgDXnQf1u604EGaGNuHvUGLvWVuXFAj9r9sq62L2iOR71Tp3ksi4IdCvY874e4R9oeaXuk7XmAc9IFHT3S9kjbI22PtD0XEDluQ4B+Hml7pPn4XEBvj1S3EwXTAB4A5nMiTdAmpAkGWp4YDLU8IRiQk4A3pkoxwJtTpfCgDc3dBPM0IdID80kMbgi0kbSrYJ4ailjdhdmpSShu7Wf81tp0Gp861F930XEain0JcAAAAABJRU5ErkJggg==", "w": 112, "h": 64, "y0": 46, "y1": 18 },
  ROAD_TV_DN_B: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAOAAAACABAMAAADg93iIAAAAG1BMVEUAAAAoIEgqIEYpIUcqIUc+MmZSQ4VmVaV6ZsQncMH4AAAACXRSTlMAQIC///////8trPVxAAADLklEQVR42u3b65GiQBAA4IYIhAh0JAIxAm3YC0C9DUAHA7hTAvCEsK9AysVVpHseXffj+qe17VfDPOxqZgFxnaZpqpSKJiAR2I90oWYTSbCNtZrJgk0s1EQWbAcqDCKil2Hi21jNhEHE9UwYdD5KJMRqKgwiLibCIOJMGsTVRBh0NUgGiCtp0MlyRV5MpUFcSIPWqxX54lQYtJxIlBaNQFTSoIVoCJpvD1PQ+JxDaRGlRZQWUVpEabHL3OnDVka85RV1E9VZHza+xVta/RWVPngV26S8fozTxp/Y5vyov4e/MQ6Av7yJA+Afb/P4cg7r+uptrd4SSkuQUeh0+94WpIvd3+e6OJvPIafQ6adkW1104L738U/ivpyaHd5bXdb1794HzYqq9s4KnfGvObZD1q6q8vFvKRnLaD11B7p6rHTwcSUZ7w8OSJvIkUGO5/cP2hNJfNu9Gk/PDE6gN90rQnZucuYNdj8pyfmxL5KrgdfdT1ru0eyYfdXNJqbqnsgr7BYqMiqE89Ks/OheFygVRVH7ooKedH+sF5tanVPqH6XBrj4XBLuls5cD2zPgioIg5sdqIwpax3/wHwOz8roXBY/8XWkF5oxCxwn4wSl0HIKss8cJyBEBIGh+GpVKLUBiVd6BXxGpOW9X1Nwa+RvYRKyWdPGTXz++KuQCRR7iQ/24NwUBgDzMvkg6AwYr8jgxEDcWIEBMG2XRAy9WIABtLns1cmUJQpjQj1QnIHGQ96rcAQjhkrF0XIAQJPSJfNj8mSHIeayP/au60lsjEELSqVM89a/aH0u93bBBmjjciqjPJ71ngcT9MXgCNXFggXzxCax4IEBiCXYrCnyJn0/ghQvyxA8HIE8sHYAsMSts55A/jztdPr1dAq8iYrbT57Jfn4Nv8da4393fEYKMyD1LHYogLYK0CNIiSIuml1Tm0iAoadBUtLhNFUqDZqLVnbgwEQaJVblD0GB7WN/eDKVB7kS6uISbSIMQS4Oc1erqungsDUIwFwapyxVcBqV7BW5jvHsFrmNslOA+3nc/wUu86X6CpwiGutngMV52s8FvBLGap5Jgx0ZKqeafDpeIfwEgXXBTZP3MvQAAAABJRU5ErkJggg==", "w": 112, "h": 64, "y0": 18, "y1": 46 },
  ROAD_TV_DN_C: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQwAAABsBAMAAABtIZFOAAAAG1BMVEUAAAAoIEgqIEYpIUcqIUc+MmZSQ4VmVaV6ZsQncMH4AAAACXRSTlMAQIC///////8trPVxAAADGklEQVR42s3b4XmyMBAHcOgE4gQldgJ0gnpoB0DaASQ6QGsY4K1k7PcBhQKCEnKH9//Wap/+HnKG5AwO5FkWEUL4njdznhG4zXqZe57OKDWB8BgwSsuMAaPIBBQYlrXwOTCoJWAUstEBw6wFC0Zesa8sGADvPgsG/tjA6KCWKwALCAALCAALCFhH8GCgQDAYsPZZMOwnNMDK+ysLhh0EMDP+pge4CWYsGGMhgJ8xQwMUCXwWDPP1CJDF6KYHhDG4JECbwJ8ZMD6VUicpZbKL8CVDRqd450bXoyT+6Dy6KMXbjrqZX4pCCcSdFk7xlpZCZ2RFuxTdmPzFsM3Q+7+//FSnJELXXDtcnufdY3xXf3Epm0xGpB+oh4yqbEgl3SVaY9R/e5a0jG1/bbReSCgZcGj+szP0MWrXiYAB4W4XSykPKs3LIOpnnEkZ9ezqP3y1HdFUjEY2PBggeTAglAcOjDzxIb293YSpxprShi974ss1+QfNCVZOzMjL5KhV1C7eTE7NaKaaerOEBUPrc8KCofV5z4JhOcvbbBAQF7A2jPbt5kmM9mrp+0kM2BxZMADiIwsGQJyyYADItL2ADZXhjIazo5etieOjYJ2SiRkQysYCtiyYbKiEpL/R2H6dhqxJ6BmD1iSTMPSeB+O3d/9BybjdEzcWsFpn1w5X1eKiYWz7GS3hiZIBcR8j7N4TkzUk5bGTse3ubxH2RUOZ3q7MbhiX7Rdte7aU7B8yihS9sLkQYrlcYUvig/q5szOvMxpxPSHQNVXSzg9Rb7/U9cSCwvLV2ba530J25wKdIlXHPP+4qe6KBX7pXjtcqiybQd8yuPMF0Gbw9y5ixYKRjw4LBuUlMf2ikqhKzL+4fVmwYDiOu2DBIICMPeiAPDTjD368vLFgoELsDgbN31gwHGe+YsFwHMGDgQJBOVdof9NDOmdpC0E7d2oHQTyHawPBPZg8ej2CfVB75ISGf3B91E2P5CS/+dgQPdlgWq50j3oYbfhIn30ZLqF+GGjg1nOKx6Pcx72ByZ4Yu9+ncCZN3lHq7OA4z4hbdrjyFIz/o6r7s8LQ9MwAAAAASUVORK5CYII=", "w": 134, "h": 54, "y0": 18, "y1": 36 },
  ROAD_TV_DN_D: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQwAAABcBAMAAABpW5bjAAAAG1BMVEUAAAAoIEgqIEYpIUcqIUc+MmZSQ4VmVaV6ZsQncMH4AAAACXRSTlMAQIC///////8trPVxAAACZ0lEQVR42u3a23XiMBAAUOiAcQeIDlA6QA5bgEUoIIgUsLEoIDEqe4+dEPBTljwjZ8/RfPKRudZjNI61WISNJQAwxhivQtwiWPIy85PoC2oAJOzhoWdgLIENPH4IhpOAhrFMNm4CfIYfAZcBGy68A2sYJhCQGOA7E3iMJfDphomMyVOBwMCYiokMwBsGXwYk/EmghxuBURBcGJBsuKCLEVsyIRuDEYzvTkWEiVp3BpAwxjY8WPY7Q/yKiIzIiIzIiIz/iiGlPCilzroMNQvjxTTjcwbGvqUwV3qGzBo/vLUZ5i8lI5VKG2Py+o8mJCM9nC+3JNk8jFTeCY8rsJ/xis940c0khZWRoTPO7SSFbYkW6Dul62ELy4a9ZuiMP1ZGNV5a61wpdZJlEBTzY/8CpDxTmtXp2F8jqRhd1anFuOYZIUMedGd1qi1AncvM5Y8uHKuT7iiBjZ2iT5Kw30jrBbJVJKtj3IfgxrgYM8wQqfRe76MZz8bKQGkCq3py689a+6CzWfhAZ6SXvjN4gJGhM948zqUcvTMfOoR7GPod/wXh2co41gukzITAZ+ytjPROOOESnBhfp7SS+AQLoxBo1Wn0TrkYy4YN8w7b7hbexQwMoap321t/Fv+xEBmRERmRERm/n8E53zLG1tUXxtXPF8dg2Rl7TNsM6vw7ztYD6QMw+HYNYz++k40BON1CoCCswfk+BvZEeBCQGbsteN/RwRuG1ZTrSjirAVYTb27NOhVYjIlTgcHgKMMwibHbYg2DNwOd4MwoazQ+wYVBJxjJ4OVRTX0RfODxLZ0KDePrOn55MR+CJf+Jf/cm27GC4TjMAAAAAElFTkSuQmCC", "w": 134, "h": 46, "y0": 28, "y1": 18 },
  RING_DONE: { "es": "data:image/png;base64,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", "w": 92, "h": 92 },
  RING_NEXT: { "es": "data:image/png;base64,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", "w": 92, "h": 92 },
  RING_NOW: { "es": "data:image/png;base64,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", "w": 162, "h": 162 },
  VEIL_DONE: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAKQAAACkCAMAAAAua3VzAAAAYFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD6T+iNAAAAIHRSTlMABAkKDREUFxocIyUnKSwuMTM0ODk8PUBER0lMUFRWV7rr7ykAAALzSURBVHja1Z2LkqIwEEXxgQoywqiIMUj//19uuePOOlO+CXDP/YJTYiedTvdNFIXQKE6yYls5Xx8bs+ZYe1dtiyyJR5GEJkm+83ZTfpcnk0EBp+nmDt8F6SadDkM4Lw72gg7FvHfCdW0vq173yDldeXtTftXPd1+U1krlonPE1FlrubRTxKW3IPJLecQOMRNnQeWS4IhxacFVxmEZV9aJViGXbmcdyQVb3nPrUHmYf+PeOtU+wD8ztc7Vem3/tB702QpxXFkvqsbvM8689SQ/e3uPaaw3NYlsyLQOn8x6VvY644f1rg8A48uUmQ2iTDhm3oqexAbT0yvRrBkOsnlyVR97G1D+uR2yskFVyeQ9LXOi1AbXwxCPTUCPcvW9AuR+wDNXoNPZ3ER076TrVCBd73WKoLWN2IR0K8JLJchSLvd5Ph9yWpBXY2dpYrpWC/ZqkB7wQ177Kb0epBfM0B7nbE4R8leAL0xSC93N5sa2MzVRTTXTn9vJkFeF9IIJ+b0Ufa0Luf6GrHUha8DX/v+9C2XI4gx5UIY8iK/kl+t5qg35lQpttCE32tvNxaYzMXFN9I7b1w/guTrkqQ64U4fc6cfN38gZmbxGWvW+64r1g/sU3pk+ZKadp/3L1rb6kNuhrzufUaVZBPopp7+Wn1bzWh+yjo76kMeo0YdsIgOIAYn43IjAQSxBiMUcsS0iEgxEqoZIehHHB8RBDHGkRRQHEGUWRsEKUfpDFFER5WhEYZ9xRYK4bEJc2yEuQBlXyYhLeUR7A6NRBNFyg2heYrSBIRrqEK2JjCZPRLsso/EY0cLNaIZHjBUwBjQQoy6MoSHE+BVjkA0xEsgYrmSMqSIGfhmj04whdMQ4P8MYgWExwTDrQNieMAxkGFY8DFMjhj0Uw2iLYVnGMH9j2OgxDAkZ1o4Mk0yI3SjDuJVhgQsxE2bYMkMMrhlW4RDTdYh9PeQhAMiTCpDHKb6Wd/lnPs6c8g+mnL+7/NMzZ8k/4vOtjp9D+gNor/zwumDvbAAAAABJRU5ErkJggg==", "w": 82, "h": 82 },
  FRAME_THUMB: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAADABAMAAABfUFTWAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAAGlSURBVHja7dzBrYMwEIRhXqAADhTAwQVwoAAI6b+m6F3jtcTKswNY4wImQuLTDznQddn5gE6+/AdaPvLpF2j6TZ3uQdN7Pj2Aprd8egJNL/l0Ak3P9nRXe+zp1bwlfeffxmj+4Lt2+lXEiJguYNxqp4cixqDp3r4lfWcqYpxrp5N55YHTk31L+s5adB6EMYEw2s4hGOnO99rp/grnCIwF5wgxuzAKoxNjB8JYcI7AyHeOEMN3jsBYcI7AKOdXR/eZGBXdFpxHYUwgMXTnz4xuEEZFt5XoCuPPNAKjnF/uHCFG0VV0hfG+0Y11DsG4UDHGOodgHNnRRWA8qBiDnSMwthRdYeRglHOuc4QYunNFV9FVdO8Q3QGEcTv7euMXQ3cOwTiffb3xYxzPPva4MX5O/9fgFsN3jsDYUnSFkYcx8OFazn+mEWLozhVdRVfRvUl0ozAOIDF051EYEwgj3TlCDN95EEZFt5XoPhNjUHTlnOocgnFXdC+OLgSjoiuMXoyxziEYFyrGWOcQjHTnCIwHFaO+ImD04ZlfEQiaXkHTNsagT3p8AVMCeV/mCwZGAAAAAElFTkSuQmCC", "w": 90, "h": 96 },
  FRAME_FACE: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAADEBAMAAADEwRbAAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAAGdSURBVHja7dzBDcIwEETRBFwABwrIIQXkkAJCSP81Ic5eSzie2cjLuICPkPI0PnkYsnOATl4eQeV3nr6B0rtr+g5Kv/J0AqW3PP0EpZc8PYPSk50eWo+dXs1Psu58bTzMH9xb0zf7n/PSo/1J1p170fnWmk5F50tr+ll0PrWm56JzRLrg/NGaXovOSRhnEEbbOUSMu3MExsMdIzGNELO7YiQ7R2CU8yuda3RDjG4CjW4k5xAx7s5JozuCMMq5nJ9xzhpdOXd1TsJIvFyTnZMwJhBGOb/aOQKjnMt5tfM+MRLTvNHt1zkJY7/ONbq6XF/lHDG6oZwjRtfdOQTjEmV0VxBG18u1nMu5nP+HcwTG4+cbVbUYf+cIjPvPN6pqjO7OIWIiOYdgjOK8z9ElOidiTKDRjeQcMrpRnGt0Q4yunEdxrst1BOcsjAkkxt05C+MMwijnVztHYJRzOT/jHILRdo4Q4++cNLrdOmdhJKa5l2sWRmKaN7py7uocMrq+zjW6EUaX7ByB8e2KUS82GJ9kny82kNIrKG07Jz2f8gHHdYDPkXQlaAAAAABJRU5ErkJggg==", "w": 90, "h": 98 },
  FRAME_THUMB_TV: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAANQAAADsBAMAAAD+2ZXrAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAAICSURBVHja7d29sYMwEARgAyqAgAIIKIDABfDj/mtyA9LNmLd30tOuUs94SfabxYH8euXOx+NkkwaPpDsbNXpEXbWjJo+oMxuVPKKObNTiEbVnozaPqJUoqlzuh6f8feVyPzuD7dIFjBptl9BRhksnMGqyXTqAUcl2aQdGLcVHT+UaPDubTSA6yiBwBka9bZfQWKzFh4BHzcVP0A2mcwmNhVySS626BB8xtV0KjAocMYEuRROIdumUS3KJ2qXBw6WbzSV0g+lcisFCLsml+i6hRwyTS8ljxBgEorFogkC4S2UC4VjMckkuyaUuXYI3mM0lNBZMLo0eWFxyyculoBHTr0voEWO8MqKxaIPA7lyKnmZySS7JJbhLMVh07BIai6N2VJ8uBRMId2luwSX0iKFzCT1imFxaPFza5ZJconZp9HDpInMJ3mA2l+BY1Hbp5eHS59eB/RyLm8ilyQOL88e38T+MGDaX4CNGLskluRTkUvLA4iByafPAogkC0Q2mcwmNhVxycSl4mvXpEnzEsLkUM2LkklySS//ZpWgC0S7dtV0KJhDe4JPMpSAs5JJcqu4SfMSwuQQfMUwubR4urXJJLlG7lDxcKhMIx6IJAuENLk8zeFQTP2WhsZBLcqlVl4JGTL8uoUeMMc3QWBh3+HV3F7uufde173Wj3h5RZZdi/iPiC3XLyB5Wx2FzAAAAAElFTkSuQmCC", "w": 106, "h": 118 },
  FRAME_FOCUS_FACE_TV: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAANQAAAD4BAMAAABmntVmAAAAD1BMVEUAAAD/xyz/xy7/yi3/yS5vBTWRAAAABXRSTlMAQIC///YVGPYAAAIFSURBVHja7d2xsYMwEIRhjCmAgAIIKECBC0DG/df05uXoZoC90520Sj3jdcLnf0g0DGfnp3FOl14aS8fp1Kgx9a099daYyqdTk8bUXntq0ZhKp1ObxtRae+pTfLhvnv/vm4ufHMClV/mnl5+4e2eUCURPCQRm4NRbJnAHTk0ygegpgcAVOLXJBNpMLRpTAoEzcOojE4h2qUwg3KWZLsV2yZrABJxaPBBIlx66RAJJIF0Kn2ZolxJdiu2SNYFolw6mGQkkgXCXygTCseiNQDQWPghEuyQQiMbCB4FolwQC0S6RwBYIRKdZdwSisSCBLRBo5NKmgYULAm1cGjSw8EGgTZo1TCDTLESakcBYadacS9YEol3KF//IHmDBNKNLTDOmWYw0MyYQ7lKq7VK7BNq4ZE0g2qWDaRY8zUhgLALhadYbgWgsSGALBMJd2i+2/AMsXBAId2m92PIPsHBBIDrNuiMQ7dL36uuM+y65eEHHNCOBdCmqS6MGFi4IZJrRJaYZCfSWZkYuTRpY9EYgHIuO0mzQwMIHgUwzEliVQKM0a5dAG5dIYCwC4S7l2i4ZEwh3KdV2yZhAeJr1RiDapaO2SySQBNYnEO5SmUA4FjNdiu3SqOFSmUA4FpkuBU8zEkgC6VL0NINjwTQL7tKg4ZJAINol3kfB+yh4H4XpfRToUybQ5p6cP5OA5M69CjzuAAAAAElFTkSuQmCC", "w": 106, "h": 124 },
  DUEL_TICKS_1: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASYAAAAwCAMAAACL4ifaAAAAYFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAXFRE0KQkmJiY0Mi1BQUFdSRF7YRaUdRuwiyDOoiXltSpTU1NlZWV9fX2RkZH/yS6ZmZmurq7Ly8vc3Nzl5eX///+dUsObAAAAIHRSTlMADzRYfqG/zu3//////////////////////////////4BO6eYAAAFfSURBVHja7drdjoIwFEVh/FcURAVRUOf933IS8QITKxq6yrSze+GNyTLlfInGnCh6faYr6sw9LE8NT2m0pD5x6WN5JEzCJEzC9O2J6fJ7TNnZ5slaIy9/bJ4SLndgym0+pfwxmfvrzepl6LJLTLvgMEUApnOomLYYpqPVu5zg8syEaQFgWrdGfrV6mQ1cHhue0sQrTBVc7sB0EKaAMNVweQBMTfli9TIJXHaJad+6CzHyhTD9T0wFhqkQJtNJ4bIw9cLUfLPuhUmYPv81NhSmGsNUO8Q0vr+7xjClGKbUd0yJt5gmwtQH0wzAtMVGXsBll5gO2MgvdFmY/jKmBMOUCJMwCdMTpjkw8iNcdo+p+Td/A4ycK3dg2mGYKgxT5TmmHBv5FS4PhumEYSLKxk2dZukJwxRjmJBy9Ha5wi6mDBt5CZfDwHSjy9oh7IWJXkiNvSpru1mr8sIkTMIUFqZfD81Z0bptHz0AAAAASUVORK5CYII=", "w": 98, "h": 16 },
  DUEL_TICKS_2: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASYAAAAwCAMAAACL4ifaAAAAYFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAaFgk2KwoyMjJQPw5cSRBdTB1uVhSFaRiaehu3kCHSpSbfsCnntyr/yS5dXV2JiYmwsLDNzc3c3Nzl5eX///+nhIRrAAAAIHRSTlMACyNCaYisxNvv/////////////////////////////0svyqQAAAFwSURBVHja7dvNjoJAEARgUBAUhQFBV/x7/7fcBC59WCaT2DU4s9UXDyRlZuoLF9sk+XvyA2qKAJOzhVtKYd+4DzE5JSaHyZcwwZrZh5hMTN+JKaxXUzV/LGHKpqftj+Z0ovIOljy+NWe0Yyqnx1fVw1SiclzyS/Wa5uTNSpjaKDAlM6YLoHJ08lP1mk7eMZ1hmGTyzT+mgZgcMBli8o/pKCrHJT+8Y2pglZtAMN2nzB0xfTOmJg5MBTEJTFsrplr1LL2oHJe8AqYeVnkfBaYtMa2LCZ18JyaHZOMT046YnDEdYZXjkk+hY6phmGoYpttKmEpwMgJTQUzE9Pk8iMkdU+YR0wDDNMSEqRGVn2HJPjFtiElgKu2YdCs3MEwG9hMmMbnM044pB1TewjC1q2KqVM9yEZXjkomJmPSSVW/p5YKpg1XeBYJp9I7pKnazgMkITKlHTOHuEEa4Kl9xu5mr8lyVJ6Z/8S8e+6o8Mdkx/QK4QBOs+hDEmQAAAABJRU5ErkJggg==", "w": 98, "h": 16 },
  DUEL_TICKS_3: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASYAAAAwCAMAAACL4ifaAAAAYFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGBQEeFwUsIgg4LApFNgxPPw5fSxFvWBSCZxeUdRuhfx2xiyC/lyPNoiXdrijntyr/yS6yRIwYAAAAIHRSTlMACRkxSmaBnrzE0t3o8/////////////////////////OvWo8AAAGDSURBVHja7ZrJDoJAEAUBN0AUN3AB9P//0mS8zMEeTJjX+kzPdZLqQBUxMZ0k789yizo5IXkpvKVsg5q4ISRXqcU0IabUYvLJFtOkmKr4s2qYcjg5C8Z0fsQ8Z8csCMnhmOp71JG7128GIVmKaeFu26gTL55yLrIUU7J21wNKORnZYvqEvNKPiZEcjqmBKeciizGV7rqPOnLvKceRBwB5phjTFaYcTf7DmHqL6ddiKgBiDo5ZEpKlmObu9hR14s1TjiM3APJITB1MeWcxfTUmBDnXjOkIiwlNngdjOsKUc5HFmF7/k95gyrnImjF13rNwkVVjOnlfBhc5HNMBppyLbDFNimkGENPDlKPJhRTTCiCmgSlHky2mCDFdYcq5yItgTHuAmDUhubSYfi2mAaYcTR6J6QJTzkWWYsrc7Q6mnIysGVMLU44m68dUEZLFmBBrXy1sOQtN1ozpXqOUw8mp+g5hTkgeWZWvYTvIVGRblbdVeVuV/99VeeKYMvWYCkKyFNMTf3Ty6A+upUIAAAAASUVORK5CYII=", "w": 98, "h": 16 },
  PLAY: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAC0AAAAzBAMAAADx6JxCAAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAACaSURBVHjaldTdDYAgDARgog7QEVihK7TsP5MB5P+aWB+/MzmUQghXwM8jhicxPEXDYZBdI3ZUURwE1RMbfnQ334PuQti37uFrMPlSMfscLD4Fq4vhI9i8B7u3isO/4PS6S6fXCuAlQJ4rHO+rsR5yrZ/x97LrfypBH/xrfxnPA7vmTY35JNf8s+t8qXF+yXXeGd8P7Lp/bkL6AqqXi1P/82aJAAAAAElFTkSuQmCC", "w": 15, "h": 17 },
  PLAY_WHITE: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAC0AAAAzBAMAAADx6JxCAAAAD1BMVEUAAAD///////////////+PQt5oAAAABXRSTlMAQIC///YVGPYAAACaSURBVHjaldTdDYAgDARgog7QEVihK7TsP5MB5P+aWB+/MzmUQghXwM8jhicxPEXDYZBdI3ZUURwE1RMbfnQ334PuQti37uFrMPlSMfscLD4Fq4vhI9i8B7u3isO/4PS6S6fXCuAlQJ4rHO+rsR5yrZ/x97LrfypBH/xrfxnPA7vmTY35JNf8s+t8qXF+yXXeGd8P7Lp/bkL6AqqXi1P/82aJAAAAAElFTkSuQmCC", "w": 15, "h": 17 },
  ICON_MENU: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABIAgMAAAAog1vUAAAADFBMVEUAAAD///////////84wDuoAAAABHRSTlMAQID/1YicnAAAADpJREFUeNpjYBgFlAPWVUigASyk/x8J/AAL1SML/QUL7UcW+odLCItGLMYzITsiYDRwRgNnqAfOEAYAjP4jzZ+ocAQAAAAASUVORK5CYII=", "w": 24, "h": 24 },
  WHITE: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgAQMAAABJtOi3AAAAA1BMVEX///+nxBvIAAAAAXRSTlP/beQ36wAAAAxJREFUeNpjYBjcAAAAoAABjvuxtAAAAABJRU5ErkJggg==", "w": 16, "h": 16 },
  PITCH: { "es": "data:image/png;base64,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", "w": 380, "h": 214 },
  MATCH: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAvgAAAEIBAMAAADYdp1UAAAAD1BMVEVfAM9fANAHYecHYucHYuhJW6YUAAAABXRSTlP//////9a04d4AAAL/SURBVHja7dvRicRADMDQPUgDCy5hSkgJ7r+m62H/Er2kA2GEGOzP9z3fPu37vIf9PA/+3/ct/3Wfh/0mn3bAB5/zf/3PPu3/KE3aAR98zv/V+Tpf7BS1Az74TeePzjf5Se0s+OAnnX/rfJNPO+CLnYrzr9X5Jp92wAe/4vyj85VmUjvggx91vs43+UXtDPjgJ50/Ot/k0w74Yifj/NX5Jp92wAe/4vzr1vlKs6gd8MGPOl/ni52kdsAHv+n8o/NNflE7Az74SefP0fkmn3bAFzsV59863+TTDvjgZ5y/Ol9pFrUDPvhN51863+QntbPgg590/tH5Jp92wBc7FefP0fkmn3bAB7/i/NX5SjOpHfDBbzr/1vlip6gd8MFvOv/S+SY/qZ0FH/yk84/ON/m0A77YqTh/js43+bQDPvgd5+t8pVnUDvjgN52/Ot/kF7Uz4IOfdP5163yTTzvgi52K84/ON/m0Az74Fec/+DX/+Z0/tAM++JxvayfT+Us74IPP+W5wM51PO0oTfM53g5vpfNoBvwl/Od8NbrLzl3bAB5/zbe1UOn9oB3zwOd/WTqbzaUdpgs/5bnA7nU874CfhD+e7wU12/tAO+OBzvtf8TOcv7YAPPufb2ql0/tAO+OBzvhvcTOfTjtIEn/Pd4HY6n3bAT8IfzneDm+z8oR3wwed8WzuZzl/aAR98zre1k+l82lGa4HO+G9xM59MO+E34y/lucJOdv7QDPvic7zW/0vlDO+CDz/m2djKdv7QDPvic7wY30/m0ozTB53w3uJnOpx3wm/CX893gJjt/aQd88Dnf1k6l84d2wAef823tZDqfdpQm+JzvBrfT+bQDfhL+cL4b3GTnD+2ADz7ne83PdP7SDvjgc76tnUrnD+2ADz7nu8HNdD7tKE3wOd8NbqfzaQf8JPzhfDe4yc4f2gEffM63tZPp/KUd8MHnfFs7mc6nHaUJPue7wc10Pu2A34S/nO8GN9n5Szvgg8/5XvMrnT+0Az74nG9rJ9P57xn8/QdIhaxf9mbH4wAAAABJRU5ErkJggg==", "w": 380, "h": 132 },
  MATCH_TIME: { "es": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASgAAACQBAMAAABJx+uGAAAAD1BMVEUAAAAAAAAAAAAAAAAAAABPDueNAAAABXRSTlMAQIC///YVGPYAAADbSURBVHja7dq7DYQwFARADiiAgAIIKOACCjg+/ddE7IzAJ63RuIKN5mlX7rriXRGvzPSJyHSWofqIUEcDocaIUL8GQs0Rob5lqDUi1NJAqC0i1AR0oP811BARagc60IEOdKADHehAB3o90CNDAR3odiBXJj0U0NUGV8aVAbraYAcCOtCBDnSgAx3oQLcDPQ4FdKDbgVwZHzxfArra4MqoDUBXG+xAQAc60IEOdKADHeh2IKAD3Q7kyvjg+RbQ1QZXRm0AutpgBwI60IEOdKADHehAtwMBHejVQb8BkS0GrW9LWLUAAAAASUVORK5CYII=", "w": 148, "h": 72 }
};
var art = (name, lang5, extra) => {
  const { es, en, w, h } = ART2[name];
  const wide2 = w / h > 5;
  return pic(lang5 === "en" && en || es, wide2 ? void 0 : `${w}:${h}`, { ...wide2 ? { h: 16 } : {}, ...extra });
};

// src/ui/camino.js
var ALL = place(0, 0, 1, 1, 1, 1);
var ON_GOLD = { background: "primary" };
var SOLID = {
  violet: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOIZ7jwHwAEIAIvrUig1gAAAABJRU5ErkJggg==",
  deep: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOQYQj4DwACFAFszhXTYgAAAABJRU5ErkJggg==",
  track: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPwkpv3HwADwgIGU+ocTwAAAABJRU5ErkJggg==",
  gold: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4f1LvPwAHtwL23dV+dAAAAABJRU5ErkJggg==",
  black: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNgYGD4DwABBAEAgLvRWwAAAABJRU5ErkJggg==",
  row: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNQkrL9DwACVAF5EZiufwAAAABJRU5ErkJggg==",
  off: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPQUnT/DwACnQGSzaptkAAAAABJRU5ErkJggg==",
  sheet: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mMQ4lH5DwABuAFChdcDlQAAAABJRU5ErkJggg=="
};
var BADGE = {
  ok: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFQAAABUCAYAAAAcaxDBAAAD/ElEQVR42u1dwcrUMBAeEARBpYIgCkJBFEGQxRdw71569JiLd/8XkD178eixBx9gfQChZ099BB+hj1CdpQX5aZNJM0km3VkYWNhumv12MvPNZDIFkPGqAaD59+YEAC0AdADQA8C4Iv10TTt9p5nGuNoX/ngDAGcAGCzA+cowjWmuAeBq+qE9I4Au6ad7VnvTxjYhiGvSlq61x8nOjcKkm+amGnmNGntidjKxZZjmLO51SOxsYjivgxQwDYdWHl7dG82HR+Pp05Ox+/7iIuPvt4syf47X4nfwu0zaanKDudlWVg/uXMBovzwfh19vVsGjCo6BY+GYOHagbc3CKbutmsgFogvcAM3tUnLXaou9PL67b13GsQTviffeaFcrcWDWT+9mAXIJWJyLJFC9wUSnkRvI24JzkgJq52Mn+x8vxYE5C87N07522bw5etmYDofTceFcc3h/U/ISZzYBhiMCIpF2pCmlgTkLzt2D/AdFVP3ewdwAah+S6NjlMmdY/t4JlZqy1NGo7wXMWYiOavBN/bUUalSCN9/i/YmUiuz1jxS1l8wzOXgqcekfWQj8nuxmoD3tKLbTGZvvHcxZiLF/HWQ7JSQ6UiZUQmxpRUnBlQDE54+PL0lmFHwfMhYx9VdtCjFL0M4l2hMCKlFLjXdUhFRCOpjnr/XqdkvIuAQa1Xs7I+nhJfLHtb2kUECJYWlNXu44Iekk3mbrQu2o7c9aW/bnkkPMbzfPrDSPQxkIIen5f0CHUpe7K6rhiugIy34g20+py90Vd3NGdHgvqh1tSvXuaBtTcmaCt2+ceU+p9tPGD9GB/Pn5Okdq7+QMNyUmQlxeN5bNJyRMWmd2SWJ01Lx/uDpf/CxjbN85IyRpgKagSAGAXiIm60XSKJJtqaf48wmePi2gIZmgVBSpGECXaA6VRdgcQkpqJwrQteWKdjGEIqXc3yoCUJv9Qydj24pw/RlXt+RdZDwXRQoBNBltcsXet/f6bQmJHClFKm1KSuxRC21Lf3ZSrutylZdTiH3y0NM1MbSLMRPGsUPPLMkRW8QjtQSImhzJlr7zrCDOXgJETd9lSzB7FGZloUhbE8xZt0BczkdKkYXPFkj2TTqXk5Kw6+q7SZd9G9nmpLCAQXJCe2kbWUShw5IWSNiC2VLoIKYUh7PQK6F373dbLJappNHsupwxVYmPq5xRC26ZC261JDxCSbgeWmA+tKDHaiIcq9GDX8wHv/RoYoSjiXp4lvnwrB7vjnC8WxsQRGhAoC0ymFtkaBOXiC3ctM2QNsKS3QhLW7VpM0H5zQS13aU2ZC2jIau2DNam1uU0tda26/pggDIfZaGPrtCHq5T10sf/RNZafUBVZIB38Qi1v/vmSKsLIiXZAAAAAElFTkSuQmCC",
  gold: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFQAAABUCAYAAAAcaxDBAAADFElEQVR42u1dS0rEQBAtEARBIa7EhRAQ3QgyeILZu5kjZOM1ZG7hMgsPMBcQeu0qR8kRojV0YEacSXW6etLpfoECwXx6HvXvqmqiOK6SiFa/f6yJqCYiQ0QNEXUHqLH31PaZlX1Hthf/+IqINkTUHgHOlVr7zioHgAv7QxtFAIeosd8sUuPG+oQgHqJ67ly7tHqui4yMXRs4MkeOXSsbmdDU2jVHdy1ObGxCGK9FLGBWGly5eLzoqtfrbv1205mP+y1138//Uv9/vpef4WeVuLWaGszRurK4OtuCUb/fde3X00HwpMTv4HfxO/ndnrp1Ep/SjOVELRCHwPXgXHNK37UYoy+XL5dHxTgU8Tf52yP1ahEdmOXt+SRA/gcsryUmUJ3BZKMxNZB/idcUC6jGRU82nw/RgdkTr81Rv5rJrDlb2ZAGR9Nw8VqnsP7VnEVcWQVUGhGQyGlnN2VuYPbEa3dw/r0iqiZ1MEeA2vgkOpIUcwXxd06olBJRZ6WeCpg9CQ1V65r6qyWu0Rys+RjrL3SpxFZ/KWH7mP1MDT9VKPpLFQc+Jb3pqU+NRHcOxuapg9mTMPYvvXRnDImOUyZUfHRpIUnB5QJmT8LUXzEqxMyJOx25tHKOitiVyA3MngRuVONsjFIILwOHpaVY3HnTK0Un3sXZF2z87Yn9JrcQM0BIutkFtIW4e4t9K9afOYv7rthL9egK1l3N2q8G857Qn056dD0YbuaQCFFMmNSD2aUcoyOPqMkMRkgA1AnQbcR09CYAuU8CSw9AASgABaAAFIDGAyjcJmW3CY69smOP0FM59ERyRDk5gvSdcvoOCWblBDO2QJS3QLBJF2CTDtvIytvIKHRQLnRAKY5yKQ6KxQIUi6GcUbmcEQW3ygW3KAkPUBKOpgXlpgW01QRoq0Hjl3LjF1oTA7QmonlWuXkW7d0B2rsxgCDAAAKMyFAekYEhLgFHuGHMEAZhxT0IC6PaMEww/mGCGHeJgazzGMiKkcEYaj2fodYYu46DAeZ5lAWOrsDhKvO6cPxPYK7FAVWBAU7iCLUf3VVpQGxVZbcAAAAASUVORK5CYII=",
  lila: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFQAAABUCAYAAAAcaxDBAAADI0lEQVR42u1dvWrcQBCePhCrSRUIam0IXJXK4HsEGVy5UmvwA7gK1xm/QEoLXLm7FOlVpHSh1q2fQHkDJXOs4C74TrPa2dNq9xMMGKyfvY/535lZojCunIiKf3+siKgiopqIGiLq9lBj7qnMM4V5R7IX//iSiNZE1B4AzpZa884yBYAz80MbRQCHqDHfzGLjxuqIIO6jau5cuzR6rguMarM2cGSKHLtSNjK+qTVrDu5aHNnY+DBei1DALDW48jT/2l1eXHe3V3fd0/dfG3p9/vMu9f/ne/kZflaJW8upwRytKz9+ONmAcX/zo3t5fNsLnpT4Hfwufie/21G3TuJT1mM5UQvEIXAdOLc+pu+ajdGX387OD4qxL+Jv8rdH6tUsODA/f/oyCZDvActrCQlUazDZaEwN5P/EawoF1NpGT/58+B0cmD3x2iz1az2ZNWcr69PgaBouXusU1r+cs4grq4BSIwISOe3spswNzJ547RbOv1NE1cQO5ghQG5dER5RiriD+1gmVXCLqrNRjAbMnoaFqbVN/lcQ1moM1H2P9hS6V2OovJWwfsp+p4acKRX+p4sDHpDcd9Wkt0Z2DsXnsYPYkjP1zJ90ZQqLjmAkVF12aSVJwqYDZkzD1l40KMVPiTksuLa2jInYlUgOzJ4Eb1VgboxjCS89haS4Wd970itGJt3H2BRt/O2K/Ti3E9BCSrrcBbSHuzmLfivVnyuK+LfZSPVrAuqtZ+2Iw7wn9aaVHV4PhZgqJEMWESTWYXUoxOnKImurBCAmAWgG6iZgO3gQgd0lg6QEoAAWgABSAAtBwAIXbpOw2wbFXduwReiqHnkiOKCdHkL5TTt8hwaycYMYWiPIWCDbpPGzSYRtZeRsZhQ7KhQ4oxVEuxUGxmIdiMZQzKpczouBWueAWJeEeSsLRtKDctIC2Gg9tNWj8Um78Qmuih9ZENM8qN8+ivdtDezcGEHgYQIARGcojMjDExeMIN4wZwiCssAdhYVQbhgmGP0wQ4y4xkHUeA1kxMhhDrecz1Bpj13EwwDyPssDRFThcZV4Xjv/xzLU4oMozwFEcofYXEoQtERhRAZAAAAAASUVORK5CYII="
};
var box = (url2, x, y, w, h, W3, H3, extra) => pic(
  url2,
  w / h > 5 || w / h < 0.2 ? void 0 : `${w}:${h}`,
  { ...w / h > 5 ? { h: 16 } : w / h < 0.2 ? { w: 16 } : {}, positioned: place(x, y, w, h, W3, H3), ...extra }
);
var piece = (name, lang5, x, y, w, h, W3, H3, extra) => art(name, lang5, { positioned: place(x, y, w, h, W3, H3), ...extra });
var column = (positioned, children, extra) => ({ type: "Column", positioned, children, ...extra });
var middle = (positioned, node, extra) => column(positioned, [{ fill: true, textAlign: "center", ...node }], { justify: "center", ...extra });
var backButton = (ctx, y, W3, H3, x = 0) => press2(
  "back",
  place(x, y, 62, 44, W3, H3),
  "back",
  [art("BACK", ctx.en ? "en" : "es", { positioned: ALL, alt: "Volver", altEn: "Back" })]
);
var framed = (node) => ({ type: "Column", key: node.key + "-frame", fill: true, children: [node] });
var playMark = (lang5, key) => ({
  type: "Stack",
  key: key + "-play",
  w: 16,
  h: 24,
  children: [art("PLAY", lang5, { positioned: place(0, 3.5, 15, 17, 16, 24) })]
});
var tap = (ctx, key, event3, arg) => ({ ...ctx.tv ? { ui: [{ focus: key }] } : {}, event: event3, ...arg === void 0 ? {} : { arg: String(arg) } });
var screen = (body, extra) => ({ type: "Scaffold", immersive: true, onBack: "back", ...extra, body });
var hm = (m) => [Math.floor(m / 60), m % 60];
var short = (m) => {
  const [h, r] = hm(m);
  return h ? `${h}\xA0h${r ? "\xA0" + r : ""}` : `${r}\xA0min`;
};
var long = (m) => {
  const [h, r] = hm(m);
  return h ? `${h}\xA0h${r ? `\xA0${r}\xA0min` : ""}` : `${r}\xA0min`;
};
var meta = (s, fmt) => [s.year || "", s.min ? fmt(s.min) : ""].filter(Boolean).join(", ");
var DOWN = [288, 316, 196, 92, 152];
var UP = [288, 172, 92, 210, 318];
var nth = (k) => k === 0 ? 0 : (k - 1) % 5 + 1;
function roadPlan(n, anchor, done = false) {
  const stops = [], pieces = [];
  for (let i = 0; i < n; i++) {
    const r = i - anchor;
    const x = r === 0 ? 112 : r > 0 ? DOWN[(r - 1) % 5] : UP[(-r - 1) % 5];
    const y = i === 0 ? anchor === 0 && !done ? 90 : 62 : stops[i - 1].y + (i === anchor ? 148 : i === anchor + 1 ? 164 : 122);
    stops.push({ x, y });
    if (!i) continue;
    const name = i <= anchor ? `ROAD_UP_${nth(anchor - i)}` : `ROAD_DN_${nth(i - anchor - 1)}`;
    pieces.push({ name, x0: stops[i - 1].x, x1: x, y0: stops[i - 1].y, y1: y });
  }
  const height = stops[n - 1].y + (anchor === n - 1 && !done ? 110 : 84);
  return { stops, pieces, height };
}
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
function roadBox(p, lang5, win) {
  const a = Math.max(p.y0, win.y0), b = Math.min(p.y1, win.y1);
  const full = ART2[p.name].w;
  const x = full >= 412 ? 0 : Math.min(p.x0, p.x1) - (full - Math.abs(p.x1 - p.x0)) / 2;
  const focus = a > p.y0 ? { focus: "bottom" } : b < p.y1 ? { focus: "top" } : {};
  return piece(p.name, lang5, x, a - win.y0, Math.min(full, 412), b - a + 1, 412, win.y1 - win.y0, focus);
}
function medal(s, m, ox, oy, W3, H3, lang5, numberStyle = "h4") {
  const { d, ring, current: current2, done, badge } = m;
  const at3 = (x2, y2, w, h) => place(x2, y2, w, h, W3, H3);
  const out = [
    art(current2 ? "RING_NOW" : done ? "RING_DONE" : "RING_NEXT", lang5, { positioned: at3(ox, oy, d + 2 * ring, d + 2 * ring) }),
    pic(s.poster, "1:1", { focus: "top", radius: "full", alt: s.title, altEn: s.title, positioned: at3(ox + ring, oy + ring, d, d) })
  ];
  if (done) out.push(art("VEIL_DONE", lang5, { positioned: at3(ox + ring, oy + ring, d, d) }));
  if (!badge) return out;
  const size = badge + 8, x = ox + ring + d - badge + (badge > 30 ? 5 : 4), y = oy + ring + d - badge + (badge > 30 ? 0 : -1);
  if (done) out.push(box(BADGE.ok, x, y, size, size, W3, H3));
  else out.push({ type: "Stack", ...ON_GOLD, radius: "full", positioned: at3(x, y, size, size), children: [
    pic(current2 ? BADGE.gold : BADGE.lila, "1:1", { positioned: FILL3 }),
    same(String(m.n), { style: numberStyle, bold: true, textAlign: "center", maxLines: 1, positioned: { left: 0, right: 0, top: pct(10 / 42) } })
  ] });
  return out;
}
function info(camino) {
  const stops = camino?.stops || [];
  const p = stops.length ? progressOf(stops) : null;
  const done = !!p && p.done;
  const anchor = p ? done ? stops.length - 1 : stops.indexOf(p.now) : 0;
  const wait = pending();
  const ask = !!p && !done && !!wait && String(wait.id) === String(camino.id) && wait.tmdb === p.now.tmdb;
  const seen = p ? stops.map((s) => progressOf([s]).done) : [];
  const line = !p ? null : done ? ["Camino completo. Tu carta ya es dorada.", "Path complete. Your card is golden now."] : [`Llevas ${p.seen} de ${p.total}.` + (p.left ? ` Te faltan ${long(p.left)}.` : ""), `${p.seen} of ${p.total} done.` + (p.left ? ` ${long(p.left)} left.` : "")];
  return { stops, p, done, anchor, ask, seen, line };
}
function headOf(camino, f) {
  if (camino?.head) return imgUrl(camino.head);
  const u = (f.p?.now || f.stops[0])?.poster || camino?.img;
  return u ? imgUrl(u.replace("/w342/", "/w780/")) : null;
}
var nextLabel = (i, n) => i + 1 < n ? [`S\xED, ir a la ${i + 2}`, `Yes, go to ${i + 2}`] : ["S\xED, termin\xE9", "Yes, I finished"];
function button(ctx, key, place_, name, action3, label2, extra, play2) {
  const w = ART2[name].w, h = ART2[name].h;
  return press2(key, place_, action3, [
    art(name, ctx.en ? "en" : "es", { positioned: ALL }),
    // La caja del texto cabe entre los dos cortes inclinados: sobre el dorado, su fondo no se ve.
    column(place(16, 0, w - 32, h, w, h), [
      { type: "Row", fill: true, justify: "center", align: "center", gap: 8, children: [
        ...play2 ? [playMark(ctx.en ? "en" : "es", key)] : [],
        txt(label2[0], label2[1], { style: ctx.tv ? "label" : "h4", bold: true, maxLines: 1 })
      ] }
    ], { justify: "center", ...name.startsWith("BTN_GOLD") ? ON_GOLD : {} })
  ], extra);
}
function header(ctx, camino, f, lang5) {
  const top = ctx.insets?.top || 0, W3 = 412, H3 = 312, url2 = headOf(camino, f);
  const n = f.stops.length;
  const ticks = ART2[`TICK_ON_${n}`] ? f.stops.map((s, i) => {
    const w = (372 - 4 * (n - 1)) / n, name = `TICK_${i < f.p.seen ? "ON" : "OFF"}_${n}`;
    return piece(name, lang5, 20 + i * (w + 4) - (ART2[name].w - w) / 2, 266, ART2[name].w, 10, W3, H3);
  }) : [];
  return scene("camino-head", W3, H3, [
    ...url2 ? [box(url2, 0, 0, W3, 290, W3, H3, camino?.head ? {} : { focus: "top" })] : [],
    piece("SHADE_PATH", lang5, 0, 0, W3, H3, W3, H3),
    backButton(ctx, 14 + top, W3, H3),
    column(place(16, 120, 380, 133, W3, H3), [
      ...camino?.title ? [txt(camino.title, camino.titleEn || camino.title, { style: "h1", bold: true, maxLines: 2 })] : [],
      ...f.line ? [txt(f.line[0], f.line[1], { style: "h4", maxLines: 2 })] : []
    ], { justify: "end", gap: 4 }),
    ...ticks
  ]);
}
function panel(ctx, camino, f, at3, H3) {
  const s = f.p.now, i = f.anchor, W3 = 412;
  const big2 = s.title.length > 17;
  if (big2) at3 += 6;
  const name = txt(s.title, s.title, { style: big2 ? "h4" : "h3", bold: true, maxLines: 2 });
  const col = (lines) => column(place(212, at3 - (big2 ? 87 : 90), 188, 94, W3, H3), [name, ...lines], { justify: "end" });
  if (!f.ask) return [
    col([same(meta(s, long), { style: "label", color: "muted", maxLines: 1 })]),
    button(ctx, "play", place(212, at3 + 11, 160, 48, W3, H3), "BTN_GOLD_160", tap(ctx, "play", "cPlay", s.tmdb), [`Ver la ${i + 1}`, `Watch #${i + 1}`], void 0, true)
  ];
  return [
    col([txt("\xBFYa la terminaste?", "Did you finish it?", { style: "label", maxLines: 1 })]),
    button(ctx, "yes", place(212, at3 + 10, 176, 46, W3, H3), "BTN_GOLD_176", tap(ctx, "yes", "cYes", s.tmdb), nextLabel(i, f.stops.length)),
    button(ctx, "no", place(212, at3 + 62, 176, 44, W3, H3), "BTN_DARK_176", tap(ctx, "no", "cNo"), ["Todav\xEDa no", "Not yet"])
  ];
}
function road(ctx, camino, f, lang5) {
  const plan = roadPlan(f.stops.length, f.anchor, f.done);
  return windows(plan, f.anchor).map((win) => {
    const W3 = 412, H3 = win.y1 - win.y0;
    const here = plan.stops.map((c, i) => ({ ...c, i })).filter((c) => c.y >= win.y0 && c.y < win.y1);
    const nodes = plan.pieces.filter((p) => p.y0 < win.y1 && p.y1 > win.y0).map((p) => roadBox(p, lang5, win));
    for (const { x, y, i } of here) {
      const s = f.stops[i], current2 = !f.done && i === f.anchor, done = f.seen[i];
      const d = current2 ? 136 : 82, ring = current2 ? 13 : 5, size = d + 2 * ring, cy = y - win.y0;
      nodes.push(press2(
        `s-${s.tmdb}`,
        place(x - size / 2, cy - size / 2, size + 8, size + 8, W3, H3),
        tap(ctx, `s-${s.tmdb}`, "cJump", s.tmdb),
        medal(s, { d, ring, current: current2, done, badge: current2 ? 0 : 34, n: i + 1 }, 0, 0, size + 8, size + 8, lang5)
      ));
      if (current2) continue;
      const right = x < 206;
      const end = right ? {} : { textAlign: "end" };
      nodes.push(column(place(right ? x + 60 : 12, cy - 48, right ? 412 - x - 72 : x - 72, 96, W3, H3), [
        same(s.title, { style: "h4", bold: true, maxLines: 3, fill: true, ...end }),
        same(meta(s, short), { style: "label", color: "muted", maxLines: 1, fill: true, ...end })
      ], { justify: "center" }));
    }
    if (!f.done && here.some((c) => c.i === f.anchor)) nodes.push(...panel(ctx, camino, f, plan.stops[f.anchor].y - win.y0, H3));
    return scene(`road-${f.stops[here[0].i].tmdb}`, W3, H3, nodes);
  });
}
function goldCard(ctx, camino) {
  const W3 = 412, H3 = 168, u = camino.img || camino.stops?.[0]?.poster, url2 = u ? imgUrl(u) : null;
  return scene("camino-card", W3, H3, [
    box(SOLID.gold, 16, 13, 100, 142, W3, H3),
    ...url2 ? [box(url2, 21, 18, 90, 92, W3, H3, { focus: "top" })] : [],
    column(place(21, 111, 90, 44, W3, H3), [txt(camino.title, camino.titleEn || camino.title, { style: "p", bold: true, maxLines: 2 })], ON_GOLD),
    column(place(134, 40, 262, 88, W3, H3), [txt(
      "Al llegar al final, esta carta queda dorada en tu \xE1lbum.",
      "Reach the end and this card turns golden in your album.",
      { style: "h4", bold: true, maxLines: 4 }
    )], { justify: "center" })
  ]);
}
function others(camino, otros, lang5) {
  if (!otros?.length) return [];
  const cards2 = otros.slice(0, 6).map((o) => {
    const mine = String(o.id) === String(camino?.id), url2 = o.img || o.faceV, title2 = o.title || o.name;
    const at3 = (x, y, w, h) => place(x, y, w, h, 128, 160);
    return { type: "Stack", key: `o-${o.id}`, onTap: { event: "tPath", arg: String(o.id) }, children: [
      pic(CLEAR, "128:160", { h: 160 }),
      box(mine ? SOLID.gold : SOLID.off, 0, 0, 128, 160, 128, 160),
      ...url2 ? [pic(imgUrl(url2), "118:104", { focus: "top", positioned: at3(5, 5, 118, 104) })] : [],
      column(at3(8, 109, 115, 46), [txt(title2, o.titleEn || title2, { style: "label", bold: true, maxLines: 2 })], { justify: "center", ...mine ? ON_GOLD : {} })
    ] };
  });
  return [
    // 412x68 pasa de 5:1 y Kino no le deja el aspect a una escena así: el letrero va en una caja con medidas.
    {
      type: "Column",
      key: "otros-head",
      padding: { top: 24, bottom: 12, start: 16, end: 16 },
      children: [{
        type: "Stack",
        key: "otros-title",
        w: 200,
        h: 32,
        children: [art("L_PATHS", lang5, { positioned: place(0, 1, ART2.L_PATHS.w, ART2.L_PATHS.h, 200, 32) })]
      }]
    },
    { type: "SingleChildScrollView", key: "otros", direction: "horizontal", children: [
      { type: "Row", key: "otros-row", gap: 8, padding: { start: 16, end: 16, top: 0, bottom: 0 }, children: cards2 }
    ] }
  ];
}
function skeleton(lang5) {
  const W3 = 412, H3 = 400;
  return scene("camino-load", W3, H3, [
    ...[[112, 62], [288, 184], [316, 306]].map(([x, y]) => piece("RING_NEXT", lang5, x - 46, y - 46, 92, 92, W3, H3)),
    column(place(16, 370, 380, 24, W3, H3), [txt("Cargando el camino\u2026", "Loading the path\u2026", { style: "p", color: "muted", textAlign: "center", fill: true, maxLines: 1 })])
  ]);
}
var CELL = 112;
var CELL_NOW = 156;
var ROW_H = 240;
var ROW_Y = 300;
var PAD = 32;
var tvY = (i, f) => i === f.anchor && !f.done ? 386 : Math.abs(i - f.anchor) % 2 ? 404 : 376;
function tvRoad(j, f, x, w, total) {
  const from = tvY(j - 1, f), to = tvY(j, f);
  const state = j <= f.anchor ? "UP" : "DN";
  const now = from === 386 || to === 386;
  const kind = !now ? from > to ? "A" : "B" : now && Math.min(from, to) === 386 ? "C" : "D";
  const name = `ROAD_TV_${state}_${kind}`;
  const meta_ = ART2[name];
  const h = meta_?.h ?? Math.abs(to - from) + 36, y0 = meta_?.y0 ?? from - Math.min(from, to) + 18;
  return pic(meta_?.es || CLEAR, void 0, { h: 64, positioned: place(x, from - ROW_Y - y0, w, h, total, ROW_H) });
}
function tvStops(ctx, f, lang5) {
  const widths = f.stops.map((_, i) => i === f.anchor && !f.done ? CELL_NOW : CELL);
  const cells = f.stops.map((s, i) => {
    const current2 = !f.done && i === f.anchor, done = f.seen[i], W3 = widths[i];
    const d = current2 ? 128 : 78, ring = current2 ? 12 : 5, cy = tvY(i, f) - ROW_Y;
    const sub = meta(s, long);
    return {
      type: "Stack",
      key: `s-${s.tmdb}`,
      radius: "large",
      onTap: tap(ctx, `s-${s.tmdb}`, "cJump", s.tmdb),
      focusData: { backdrop: s.poster.replace("/w342/", "/w780/"), title: s.title, titleEn: s.title, subtitle: sub, subtitleEn: sub },
      children: [
        pic(CLEAR, `${W3}:${ROW_H}`, { h: ROW_H }),
        ...medal(s, { d, ring, current: current2, done, badge: 30, n: i + 1 }, W3 / 2 - d / 2 - ring, cy - d / 2 - ring, W3, ROW_H, lang5, "caption"),
        // 56 de alto: dos líneas de la letra agrandada
        column(
          place(0, cy + (current2 ? 84 : 50), W3, 56, W3, ROW_H),
          [same(s.title, { style: current2 ? "label" : "caption", bold: true, textAlign: "center", fill: true, maxLines: 2 })]
        )
      ]
    };
  });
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
      { type: "Row", key: "tv-road-stops", padding: { start: PAD, end: PAD, top: 0, bottom: 0 }, children: cells }
    ] }
  ] };
}
function tvView(ctx, camino, f, lang5) {
  const W3 = 960, H3 = 540, url2 = headOf(camino, f), n = f.stops.length, s = f.p?.now;
  const ticks = n && ART2[`TICK_ON_${n}`] ? f.stops.map((_, i) => {
    const w = (332 - 5 * (n - 1)) / n, extra = ART2[`TICK_ON_${n}`].w - (372 - 4 * (n - 1)) / n;
    return piece(`TICK_${i < f.p.seen ? "ON" : "OFF"}_${n}`, lang5, 52 + i * (w + 5) - extra / 2, 140, w + extra, 10, W3, H3);
  }) : [];
  const focusData2 = url2 && camino.title ? { focusData: { backdrop: url2, title: camino.title, titleEn: camino.titleEn || camino.title } } : {};
  let buttons = [];
  if (f.ask) buttons = [
    button(ctx, "yes", place(48, 175, 176, 46, W3, H3), "BTN_GOLD_176", tap(ctx, "yes", "cYes", s.tmdb), nextLabel(f.anchor, n), { autofocus: true, radius: "small", ...focusData2 }),
    button(ctx, "no", place(240, 176, 176, 44, W3, H3), "BTN_DARK_176", tap(ctx, "no", "cNo"), ["Todav\xEDa no", "Not yet"], { radius: "small" })
  ];
  else if (s) {
    const label2 = [`Ver la ${f.anchor + 1}, ${s.title}`, `Watch #${f.anchor + 1}, ${s.title}`];
    const wide2 = label2[0].length > 22;
    buttons = [button(
      ctx,
      "play",
      place(48, 173, wide2 ? 380 : 232, 50, W3, H3),
      wide2 ? "BTN_GOLD_380" : "BTN_GOLD_232",
      tap(ctx, "play", "cPlay", s.tmdb),
      label2,
      { autofocus: true, radius: "small", ...focusData2 }
    )];
  }
  return { type: "Stack", key: "camino-tv", children: [
    pic(CLEAR, "16:9"),
    ...url2 ? [box(url2, 330, 0, 630, 354, W3, H3, { focusSlot: "backdrop" })] : [],
    piece("SHADE_PATH_TV", lang5, 0, 0, W3, 356, W3, H3),
    column(place(48, 20, 440, 101, W3, H3), [
      ...camino?.title ? [txt(camino.title, camino.titleEn || camino.title, { style: "h1", bold: true, maxLines: 1 })] : [],
      ...f.line ? [txt(f.line[0], f.line[1], { style: "label", maxLines: 1 })] : [txt("Cargando el camino\u2026", "Loading the path\u2026", { style: "label", color: "muted", maxLines: 1 })]
    ], { justify: "end", gap: 8 }),
    ...ticks,
    ...buttons,
    ...n ? [tvStops(ctx, f, lang5)] : []
  ] };
}
function caminoView(ctx, camino, state, otros) {
  const lang5 = ctx.en ? "en" : "es";
  const f = info(camino);
  if (ctx.tv) return screen(tvView(ctx, camino, f, lang5));
  return screen({ type: "ListView", key: `camino-${ctx.visit || 0}`, items: [
    framed(header(ctx, camino, f, lang5)),
    ...f.stops.length ? [...road(ctx, camino, f, lang5).map(framed), framed(goldCard(ctx, camino)), ...others(camino, otros, lang5)] : [framed(skeleton(lang5))],
    space("camino-end", (ctx.insets?.bottom || 0) + 32)
  ] }, PLACES);
}

// src/ui/torneoFilas.js
var slim3 = ({ overview, ...rest }) => rest;
var chips = (data) => data.langs.length > 1 ? [langChips(data.langs, data.lang)] : [];
var margin = { padding: { x: 12, y: 8 } };
var filasPhone = (data) => [...chips(data).map((c) => ({ ...c, ...margin })), ...data.filas.map((f) => ({
  type: "titleRail",
  ...margin,
  key: f.id,
  title: f.title,
  titleEn: f.titleEn,
  ...f.ref ? { ref: f.ref } : {},
  size: "medium",
  items: f.items.map((c) => slim3(cardOf(c)))
}))];
var masPartidos = (matches) => (matches || []).slice(3, 6).map((m) => ({
  type: "ListTile",
  key: "match-more-" + m.id,
  dense: true,
  title: `${m.home.name} vs ${m.away.name}`,
  titleEn: `${m.home.name} vs ${m.away.name}`,
  subtitle: m.league,
  subtitleEn: m.league,
  onTap: goMatch(m)
}));
var filasTv = (data, per = Infinity) => [...chips(data).map((c) => ({ ...c, padding: { x: 48 } })), ...data.filas.map((f, i) => {
  const key = "tvRail-fila-" + i;
  const row3 = rowNode(key, { text: f.title, textEn: f.titleEn, padding: { start: 48 } }, (f.ref ? f.items.slice(0, per) : f.items).map(cardOf), tvFocusData, { more: f.ref ? moreCard(key, f) : null, keyOf: (_, j) => key + "-" + j });
  if (!row3) return row3;
  const [title2, scroll2] = row3.children;
  return { ...row3, children: [title2, { ...scroll2, padding: { start: 48, end: 48 } }] };
}).filter(Boolean)];
var abre = (c) => c.ref ? { go: { browse: { ref: c.ref, title: c.title, titleEn: c.titleEn || c.title } } } : { event: "tPath", arg: String(c.id) };
var verCategoria = (extra) => txt("Ver la categor\xEDa", "See the category", extra);

// src/ui/torneo.js
var BLACK = "onPrimary";
var list2 = (a) => Array.isArray(a) ? a : [];
var clamp = (v, n) => Math.min(Math.max(0, Math.floor(Number(v)) || 0), n - 1);
var lang = (ctx) => ctx.en ? "en" : "es";
var at = (W3, H3) => (x, y, w, h) => place(x, y, w, h, W3, H3);
var flow = (x, y, w, W3, H3) => {
  const { height, ...p } = place(x, y, w, 0, W3, H3);
  return p;
};
var letter = (ctx, name, x, y, line, W3, H3) => {
  const { w, h } = ART2[name];
  return art(name, lang(ctx), { positioned: place(x, y - (h - line) / 2, w, h, W3, H3) });
};
var card = (c) => ({ ref: c.ref, kind: c.kind, id: c.id, title: c.title });
var open = (c) => ({ go: { title: card(c) } });
var play = (c) => ({ go: { play: card(c) } });
var event = (name, arg) => arg === void 0 ? { event: name } : { event: name, arg: String(arg) };
var image = (url2, extra) => pic(url2, "2:3", extra);
var big = (url2) => String(url2 || "").replace("/t/p/w342/", "/t/p/w780/");
var inked = (ctx, key, box2, children, white) => ({
  type: "Stack",
  key,
  background: "primary",
  positioned: box2,
  children: [...white ? [art("WHITE", lang(ctx), { aspect: white, positioned: FILL3 })] : [], ...children]
});
var button2 = (ctx, key, shape, box2, onTap, label2, { ink: ink2, play: play2 } = {}) => {
  const { w, h } = ART2[shape];
  const row3 = {
    type: "Row",
    key: key + "-label",
    positioned: FILL3,
    gap: 8,
    mainAxisAlignment: "center",
    crossAxisAlignment: "center",
    children: [...play2 ? [playMark(lang(ctx), key)] : [], label2]
  };
  return press2(key, box2, onTap, [
    art(shape, lang(ctx), { positioned: FILL3 }),
    ink2 ? inked(ctx, key + "-ink", place(12, h / 4, w - 24, h / 2, w, h), [row3], ink2 === "white" ? `${w - 24}:${h / 2}` : null) : row3
  ]);
};
var label = (es, en, extra) => txt(es, en, { style: "h4", bold: true, maxLines: 1, ...extra });
var block = (key, H3, children) => framed(scene(key, 412, H3, children));
var chipAt = at(204, 44);
function topBar(ctx, H3) {
  const p = at(412, H3), top = Math.min(100, Math.max(0, Number(ctx.insets?.top) || 0));
  const s = ctx.server;
  const flag = s && /^[a-z]{2}$/.test(s.flag || "") ? [pic(`https://flagcdn.com/w80/${s.flag}.png`, "12:7", { key: "srv-flag", w: 24 })] : [];
  return [
    pic(LOGO_DATA, "1:1", { key: "brand", positioned: p(14, 11 + top, 42, 42) }),
    letter(ctx, "L_BRAND", 63, 21 + top, 22, 412, H3),
    { type: "IconButton", key: "search", icon: "search", ...twin("search", "labelText"), onPressed: "openSearch", positioned: p(260, 10 + top, 44, 44) },
    press2(
      "menu",
      p(308, 8 + top, 48, 48),
      event("tMenu"),
      [art("ICON_MENU", lang(ctx), { alt: "Men\xFA", altEn: "Menu", positioned: place(12, 12, 24, 24, 48, 48) })]
    ),
    ...s ? [press2("server", p(0, 60 + top, 204, 44), event("tServers"), [
      art("CHIP_SERVER", lang(ctx), { positioned: FILL3 }),
      { type: "Row", key: "srv-row", positioned: chipAt(14, 0, 184, 44), gap: 8, crossAxisAlignment: "center", children: [
        ...flag,
        txt(`Servidor ${s.n}`, `Server ${s.n}`, { style: "label", bold: true, maxLines: 1 }),
        txt("Cambiar", "Change", { style: "label", bold: true, color: "primary", maxLines: 1 })
      ] }
    ])] : []
  ];
}
var duration = (m) => `${Math.floor(m / 60)}\xA0h${m % 60 ? "\xA0" + m % 60 : ""}`;
function bars(e) {
  const out = [];
  if (e.nota > 0) out.push(["nota", "Nota", "Score", e.nota * 10, e.nota.toFixed(1), e.nota.toFixed(1)]);
  if (e.fama > 0) out.push(["fama", "Fama", "Rank", 104 - 4 * e.fama, `n.\xBA ${e.fama}`, `#${e.fama}`]);
  if (e.min > 0) out.push(["dura", "Dura", "Length", e.min / 1.8, duration(e.min), duration(e.min)]);
  return out;
}
function heroSection(ctx, data, state = {}) {
  const items = list2(data?.estrenos).slice(0, 10);
  if (!items.length) return [block("hero", 208, topBar(ctx, 208))];
  const H3 = 832, p = at(412, H3), picked = clamp(state.tPick, items.length), e = items[picked];
  const rows2 = bars(e);
  const barsTop = 516 - (rows2.length * 25 - 7);
  const cells = items.map((x, i) => {
    const cx = 10 + i % 5 * 75.5, cy = 630 + Math.floor(i / 5) * 100;
    const dim = i === picked ? {} : { opacity: 0.82 };
    const named = { alt: x.title, altEn: x.title, ...dim };
    const photo = x.thumb ? pic(imgUrl(x.thumb), "90:96", { positioned: FILL3, ...named }) : image(x.poster, { positioned: place(10, 0, 70, 96, 90, 96), ...named });
    return press2(
      "pick-" + x.id,
      p(cx, cy, 90, 96),
      event("tPick", i),
      [photo, ...i !== picked ? [] : x.thumb ? [art("FRAME_THUMB", lang(ctx), { positioned: FILL3 })] : [{ type: "Stack", key: "pick-frame", positioned: photo.positioned, border: { width: 4, color: "primary" }, children: [pic(CLEAR, void 0, { h: 16, positioned: FILL3 })] }]]
    );
  });
  return [block("hero", H3, [
    image(e.art ? imgUrl(e.art) : big(e.poster), { key: "hero-art", focus: "top", alt: e.title, altEn: e.title, aspect: "412:600", positioned: p(0, 0, 412, 600) }),
    art("SHADE_HERO", lang(ctx), { positioned: p(0, 0, 412, 601) }),
    ...topBar(ctx, H3),
    {
      type: "Column",
      key: "hero-title",
      positioned: p(16, 300, 380, barsTop - 312),
      mainAxisAlignment: "end",
      children: [same(e.title, { style: e.title.length > 30 ? "h2" : "h1", bold: true, maxLines: 2 })]
    },
    ...rows2.flatMap(([k, es, en, value, shownEs, shownEn], i) => {
      const y = barsTop + i * 25;
      return [
        txt(es, en, { key: `bar-${k}`, style: "label", maxLines: 1, positioned: flow(16, y, 52, 412, H3) }),
        art(`BAR_${Math.round(Math.min(100, Math.max(0, value)) / 5)}`, lang(ctx), { key: `bar-${k}-fill`, positioned: p(68, y + 4, 250, 10) }),
        txt(shownEs, shownEn, { key: `bar-${k}-value`, style: "label", bold: true, maxLines: 1, textAlign: "end", positioned: flow(322, y, 74, 412, H3) })
      ];
    }),
    button2(ctx, "hero-play", "BTN_GOLD_232", p(16, 532, 232, 50), play(e), label("Ver ahora", "Watch now"), { ink: "gold", play: true }),
    {
      type: "Row",
      key: "hero-info",
      positioned: p(252, 532, 148, 50),
      mainAxisAlignment: "center",
      crossAxisAlignment: "center",
      onTap: open(e),
      children: [txt("M\xE1s informaci\xF3n", "More info", { style: "label", bold: true, maxLines: 1 })]
    },
    letter(ctx, "L_PICK", 16, 594, 30, 412, H3),
    ...cells
  ])];
}
function deckCard(ctx, c, i, slot, total, next, prev) {
  const front = slot === "front";
  const [x, y, w, h] = front ? [83, 143, 246, 382] : slot === "left" ? [0, 185, 159, 298] : [253, 185, 159, 298];
  const rel = (ax, ay, aw, ah) => place(ax - x, ay - y, aw, ah, w, h);
  const [fill3, photo] = front ? [[88, 148, 236, 372], [96, 156, 220, 249]] : slot === "left" ? [[0, 190, 154, 288], [0, 198, 146, 190]] : [[258, 190, 154, 288], [266, 198, 146, 190]];
  const ids = list2(c.ids).slice(0, 20);
  const seen = front ? ids.filter((n) => isSeen(n)).length : 0;
  const long2 = c.title.length > 17;
  const title2 = txt(c.title, c.titleEn || c.title, { style: front ? "h2" : "label", bold: true, maxLines: 2 });
  const [tx, ty, tw, th] = front ? [102, 406, 220, long2 ? 92 : 66] : [slot === "left" ? 4 : 338, 393, slot === "left" ? 76 : 72, 82];
  const gap = 3, tick = (208 - gap * (ids.length - 1)) / ids.length;
  const solid = (key, url2, box2, extra) => pic(url2, "1:1", { key, positioned: box2, ...extra });
  return press2("card-" + c.id, place(x, y, w, h, 412, 650), front ? abre(c) : event("tCard", i), [
    solid(`card-${c.id}-edge`, SOLID.black, FILL3),
    front ? solid(`card-${c.id}-fill`, SOLID.gold, rel(...fill3)) : art("WHITE", lang(ctx), { key: `card-${c.id}-fill`, positioned: rel(...fill3) }),
    ...c.img ? [pic(imgUrl(c.img), "220:250", { key: `card-${c.id}-photo`, focus: "top", positioned: rel(...photo) })] : [],
    inked(ctx, `card-${c.id}-ink`, rel(tx, ty, tw, th), [{
      type: "Column",
      key: `card-${c.id}-text`,
      gap: 4,
      mainAxisAlignment: "center",
      positioned: FILL3,
      children: [title2, ...!front ? [] : [c.ref ? verCategoria({ style: "label", maxLines: 1 }) : txt(
        seen ? `Llevas ${seen} de ${ids.length}` : `${ids.length} pel\xEDculas`,
        seen ? `You've seen ${seen} of ${ids.length}` : `${ids.length} movies`,
        { style: "label", maxLines: 1 }
      )]]
    }], front ? null : `${tw}:${th}`),
    ...front ? ids.map((n, k) => solid(
      `card-${c.id}-tick-${n}`,
      SOLID.black,
      rel(102 + k * (tick + gap), long2 ? 499 : 483, tick, 8),
      k < seen ? {} : { opacity: 0.22 }
    )) : []
  ], { animate: { duration: 250 }, ...total > 1 ? { onSwipeLeft: event("tCard", next), onSwipeRight: event("tCard", prev) } : {} });
}
function colsSection(ctx, data, state = {}) {
  const cards2 = list2(data?.cartas);
  const n = cards2.length;
  if (n < 3) return [];
  const H3 = 650, p = at(412, H3), k = clamp(state.tCard, n), next = (k + 1) % n, prev = (k - 1 + n) % n;
  const total = n + list2(data?.peleadores).length;
  const deck = [[prev, "left"], [next, "right"], [k, "front"]].map(([i, slot]) => deckCard(ctx, cards2[i], i, slot, n, next, prev));
  return [block("cols", H3, [
    art("BAND_COLS", lang(ctx), { positioned: FILL3 }),
    letter(ctx, "L_COLS", 16, 46, 52, 412, H3),
    txt(
      ...data.filas ? ["Abre una carta y mira toda su categor\xEDa.", "Open a card to see its whole category."] : ["Abre una carta y sigue su camino de principio a fin.", "Open a card and follow its path from start to finish."],
      { key: "cols-line", style: "p", maxLines: 1, positioned: flow(16, 102, 390, 412, H3) }
    ),
    ...deck,
    button2(
      ctx,
      "cols-open",
      "BTN_BLACK_246",
      p(16, 542, 246, 52),
      abre(cards2[k]),
      cards2[k].ref ? verCategoria({ style: "h4", bold: true, maxLines: 1, color: "primary" }) : label("Abrir el camino", "Open the path", { color: "primary" })
    ),
    ...data.filas ? [] : [button2(
      ctx,
      "cols-all",
      "BTN_WHITE_124",
      p(272, 542, 124, 52),
      event("tAlbum"),
      label(`Ver las ${total}`, `See all ${total}`),
      { ink: "white" }
    )]
  ])];
}
function keepSection(ctx) {
  const recent = list2(ctx?.recent).slice(0, 5);
  if (!recent.length) return [];
  return [
    {
      type: "Row",
      key: "keep-head",
      padding: { top: 16, bottom: 8, start: 16, end: 16 },
      // El letrero es más ancho que 5:1 y Kino no le deja `aspect`: va en una caja con medidas.
      children: [{ type: "Stack", key: "keep-title", w: 200, h: 32, children: [letter(ctx, "L_KEEP", 0, 1, 30, 200, 32)] }]
    },
    {
      type: "SingleChildScrollView",
      key: "keep",
      direction: "horizontal",
      gap: 12,
      padding: { top: 0, bottom: 16, start: 16, end: 16 },
      children: recent.map((c) => ({ type: "Stack", key: "keep-" + c.id, w: 240, onTap: open(c), children: [
        pic(c.backdrop || c.poster || CLEAR, "16:9", { alt: c.title, altEn: c.title }),
        // Recortado a 16:9 queda su franja del medio: de transparente a casi negro, como el dibujo.
        art("SHADE_HERO", lang(ctx), { aspect: "16:9", positioned: FILL3 }),
        { type: "Column", key: `keep-${c.id}-text`, positioned: { left: 12, right: 12, bottom: 11 }, children: [
          same(c.title, { style: "h4", bold: true, maxLines: 1 }),
          ...c.ep ? [txt(c.ep, c.epEn || c.ep, { style: "p", maxLines: 1 })] : []
        ] }
      ] }))
    }
  ];
}
var kindLine = (c) => {
  const nota = c.nota > 0 ? Number(c.nota).toFixed(1) : "";
  const [es, en] = c.kind === "series" ? ["Serie", "Series"] : ["Pel\xEDcula", "Movie"];
  return [nota ? `${es}, nota ${nota}` : es, nota ? `${en}, rated ${nota}` : en];
};
function duelSection(ctx, data, state = {}) {
  const items = list2(data?.duelo).slice(0, 4);
  if (items.length < 2) return [];
  const H3 = 520, p = at(412, H3), s = state.tDuel || {};
  const win = Number.isInteger(s.win) && s.win >= 0 ? clamp(s.win, items.length) : -1;
  const marks = items.length - 1;
  const round2 = clamp((s.next ?? 2) - 2, marks) + 1;
  const head = [
    art("BAND_DUEL", lang(ctx), { positioned: FILL3 }),
    letter(ctx, "L_DUEL", 16, 44, 34, 412, H3),
    art(`DUEL_TICKS_${round2}`, lang(ctx), { key: "rounds", positioned: p(304, 52, 98, 16) })
  ];
  if (win >= 0) {
    const c = items[win], long2 = c.title.length > 30, by = long2 ? 457 : 427;
    return [block("duel", H3, [
      ...head,
      press2("champ-" + c.id, p(103, 82, 206, 299), open(c), [
        { type: "Stack", key: "champ-edge", background: BLACK, positioned: FILL3, children: [pic(CLEAR, "2:3")] },
        { type: "Stack", key: "champ-ring", background: "primary", positioned: place(4, 4, 198, 291, 206, 299), children: [pic(CLEAR, "2:3")] },
        image(c.poster, { alt: c.title, altEn: c.title, positioned: place(10, 10, 186, 279, 206, 299) })
      ]),
      { type: "Stack", key: "champ-plate", background: BLACK, positioned: p(16, 383, 380, long2 ? 66 : 34), children: [pic(CLEAR, "5:1")] },
      txt(`Gan\xF3 ${c.title}`, `${c.title} wins`, { key: "champ-name", style: "h2", bold: true, maxLines: 2, textAlign: "center", positioned: flow(20, 384, 372, 412, H3) }),
      button2(ctx, "champ-play", "BTN_GOLD_176", p(52, by, 176, 46), play(c), label("Ver ahora", "Watch now"), { ink: "gold" }),
      button2(ctx, "champ-again", "BTN_DARK_122", p(238, by, 122, 46), event("tDuelAgain"), label("Otra pelea", "Another fight", { style: "label" }))
    ])];
  }
  const side2 = (c, key, x, y, align) => {
    const [es, en] = kindLine(c), W3 = 184, h = 346, rel = (ax, ay, aw, ah) => place(ax, ay, aw, ah, W3, h);
    return press2("duel-" + c.id, p(x - 4, y - 4, W3, h), event("tDuel", key), [
      { type: "Stack", key: `duel-${c.id}-edge`, background: BLACK, positioned: rel(0, 0, 184, 272), children: [pic(CLEAR, "2:3")] },
      image(c.poster, { alt: c.title, altEn: c.title, positioned: rel(4, 4, 176, 264) }),
      { type: "Column", key: `duel-${c.id}-text`, positioned: flow(4, 280, 176, W3, h), children: [
        // fill: un texto que no ocupa el ancho no tiene dónde alinearse
        same(c.title, { style: "h4", bold: true, maxLines: 2, textAlign: align, fill: true }),
        txt(es, en, { style: "label", maxLines: 1, textAlign: align, fill: true })
      ] }
    ]);
  };
  const a = clamp(s.a ?? 0, items.length), b = clamp(s.b ?? 1, items.length);
  const vs = ART2.VS;
  return [block("duel", H3, [
    ...head,
    side2(items[a], "a", 14, 98, "start"),
    side2(items[b], "b", 222, 126, "end"),
    art("VS", lang(ctx), { positioned: p(206 - vs.w / 2, 236 - vs.h / 2, vs.w, vs.h) })
  ])];
}
function fightSection(ctx, data, state = {}) {
  const people = list2(data?.peleadores).slice(0, 10);
  if (people.length < 5) return [];
  const H3 = 630, p = at(412, H3), k = clamp(state.tFight, people.length), who = people[k];
  const films = who.total || list2(who.ids).length;
  const stage = who.stage ? [pic(imgUrl(who.stage), "412:330", { key: "stage", alt: who.name, altEn: who.name, positioned: p(0, 72, 412, 330) })] : [
    { type: "Stack", key: "stage", background: "primary", positioned: p(0, 72, 412, 330), children: [pic(CLEAR, "412:330")] },
    inked(ctx, "stage-name", p(16, 138, 190, 44), [same(who.name, { style: "h1", bold: true, maxLines: 1, positioned: FILL3 })])
  ];
  return [block("fight", H3, [
    letter(ctx, "L_FIGHT", 16, 24, 36, 412, H3),
    ...stage,
    inked(ctx, "stage-films", p(16, 197, 130, 66), [
      txt(`${films} pel\xEDculas en este servidor`, `${films} movies on this server`, { style: "label", bold: true, maxLines: 3, positioned: FILL3 })
    ]),
    button2(ctx, "fight-open", "BTN_BLACK_166", p(16, 334, 166, 48), event("tPath", who.id), label("Abrir su camino", "Open their path")),
    ...people.map((x, i) => {
      const face = i === k ? x.faceG : x.faceV;
      return press2("face-" + x.id, p(10 + i % 5 * 75.5, 412 + Math.floor(i / 5) * 102, 90, 98), event("tFight", i), [
        ...face ? [pic(imgUrl(face), "90:98", { alt: x.name, altEn: x.name, positioned: FILL3 })] : [
          { type: "Stack", key: `face-${x.id}-back`, background: "surface", positioned: place(10, 0, 70, 98, 90, 98), children: [pic(CLEAR, "5:7")] },
          same(x.name, { key: `face-${x.id}-name`, style: "caption", maxLines: 2, textAlign: "center", positioned: flow(14, 32, 62, 90, 98) })
        ],
        ...i === k ? [art("FRAME_FACE", lang(ctx), { positioned: FILL3 })] : []
      ]);
    })
  ])];
}
function topSection(ctx, data) {
  const top = list2(data?.top10);
  if (top.length !== 10) return [];
  const H3 = 366, p = at(412, H3);
  const podium = [[2, 16, 116, 62], [1, 138, 136, 92], [3, 280, 116, 40]].map(([n, x, w, step2]) => {
    const c = top[n - 1], ph = w * 1.5, h = ph + step2;
    return press2("top-" + c.id, p(x, H3 - h, w, h), open(c), [
      image(c.poster, { alt: `${n}, ${c.title}`, altEn: `${n}, ${c.title}`, positioned: place(0, 0, w, ph, w, h) }),
      art(`POD_${n}`, lang(ctx), { positioned: place(0, ph, w, step2, w, h) })
    ]);
  });
  return [
    block("top", H3, [letter(ctx, "L_TOP", 16, 22, 32, 412, H3), ...podium]),
    {
      type: "SingleChildScrollView",
      key: "top-rest",
      direction: "horizontal",
      gap: 8,
      padding: { top: 16, bottom: 16, start: 16, end: 16 },
      children: top.slice(3).map((c, i) => {
        const n = i + 4, { w, h } = ART2[`N_${n}`];
        return { type: "Stack", key: "top-" + c.id, w: 96, onTap: open(c), children: [
          pic(CLEAR, "92:164"),
          image(c.poster, { alt: `${n}, ${c.title}`, altEn: `${n}, ${c.title}`, positioned: place(0, 0, 92, 138, 92, 164) }),
          art(`N_${n}`, lang(ctx), { positioned: place(2, 164 - h, w, h, 92, 164) })
        ] };
      })
    }
  ];
}
function torneoPhone(ctx, data, state = {}, more = []) {
  return { type: "ListView", key: "torneo", gap: 0, items: [
    ...heroSection(ctx, data, state),
    ...[colsSection, keepSection, duelSection, fightSection, topSection].flatMap((f) => f(ctx, data, state)),
    ...more,
    // Lo último no queda bajo la barra del teléfono ni bajo el botón flotante.
    space("end", (Number(ctx.insets?.bottom) || 0) + 88)
  ] };
}

// src/ui/torneoMas.js
var png = (b64) => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg" + b64;
var flat = (b64) => png("AAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42m" + b64 + "AAAABJRU5ErkJggg==");
var LILAC = flat("N4ffXXfwAJIwO6Xc4L2g");
var BLACK2 = flat("NgYGD4DwABBAEAgLvRWw");
var GOLD = flat("P4f1LvPwAHtwL23dV+dA");
var LINE = flat("Pwtqn9DwAD3gIEF4v9DQ");
var DIM = flat("NgYGBoAAAAhQCBRcqBlw");
var FULL_SCREEN = png("AAAGAAAABgCAYAAADimHc4AAAA40lEQVR42u3bywmAMBBAwS0tpaWzlBbZDkLAXZER3tEEnYO/GBGx1ZqTAACAAAAQAAACAEAAAAgAAAEAIAAABACAAAAQAAACAEAAAAgAgPvGGHvOeVXuWz3u7wDygG+33Ld6XAAAAAAA8C7AWqvsIpxzAWg8Ad3zAwAAAAAAAAAAAAAAAMAnXkdXvg7unt8HGV/EBACAAACQ21CrIjyIAQAAAAAAAAAAAAAAAICliRbnWpwLAAAAAH7S85OeAAAQAAACAEAAAAgAAAEAIAAABACAAAAQAAACAEAAAAgAAAEAoMMeYZK13PSvWA8AAAAASUVORK5CYII=");
var MORE_GRID = png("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");
var CRESTS = png("AAAJQAAABECAYAAABnAhz7AAACu0lEQVR42u2djY3DIAxGO0JH6AgZoaMwSjbJKIyQURjBdzoRpa3S6w8mAft9EtJJVdPe01cwGMxJRE47tUFEwu/fo4jE3J5peX3M7xl2/J6tti741Xz4Of8zk4gkKVfKzwr52dYN1CW/Wr8kLQiv4AxGe6Ju+Wk+7PqiG66lmD+7dyOZ4KfxkMtBILbAXDo0kil+pTBGaU9jR2Yyx69knJ+lXc2Nx1dm+X0DI1QOGDUDz9CgmUzzs9BF9zQEmuf3CYxJ+tXUgJlc8PMAowVTueFntZtuafhzxe+dANKaws4BuCt+r6a2ySCQtNOSgkt+/wGZxa7mHQzlkp+Hcf+IeMotv2e5JS+6VMrNueW3BSQ6AhIrGMo1v60tFN50Vd6C4pqf519XjV7KPb/Haa5XDUrLBO75WUsPfKuJ9IoOv9sN8ckxkFS4cR9+mZ/lFMGnCqRYyvnRXesMe/DL/BYgCR5/DL41FPwyP++zE43ZHvxu+DH+l8dR8Lvh5yWR+a5GEsFl/Lyu7j5TZHW8jB9AMJS6odC9PjUUeoCHMBSGwlAYCkNhKAyFoTAUhjoYHtNelg1Ulw0AgqFUDUXqYBWpl0J+JDfvRXK4kB/bL+7F9pVCfmwQW8UGOwV+bGFdxRZgBX7EAWXxE/we+HEMaO2uOUalwI9uu3y4g9/GQU+OUnMUXYUfq74Uy1DlRzkayvmo8qNgFgXHVPlR0o+SiKr8KDpK0VZVfpRFpqy0Kj8Kt1P4XpUfV0twNYcqPy6/4fIgVX5cz8X1Zqr8uEAQU6ny44pThj9VflzCzCXWqvy4Jv6YZpafxS58bNhI5vlp5a5aSIjGSrm52s0Uv5Py1o14EIhrh0Yyya9WfDBVDjxT/ozBgJFM8asJ5pxnCVpwFgih8EBBL61Lfnv/8kIO+uKL7n15fczvGRwYyAS/H4EDyEA5THxCAAAAAElFTkSuQmCC");
var ALL2 = place(0, 0, 1, 1, 1, 1);
var ALBUM_DARK = png("AAAXwAAAHWCAMAAABDvsJwAAAABlBMVEUAAAAcAFDbMLIvAAAAAXRSTlMAQObYZgAAAyJJREFUeNrt2LERAEAERUH6b1p2yRWAsa+CP5sR2VS8Di+ADx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+/H+BJEmSJEmrc9z77cCHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHD3/UAkmSJEmSVue499uBDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx8+fPjw4cOHDx/+gAUFGf1470JHcGIAAAAASUVORK5CYII=");
var list3 = (a) => Array.isArray(a) ? a : [];
var lang2 = (ctx) => ctx.en ? "en" : "es";
var at2 = (W3, H3) => (x, y, w, h) => place(x, y, w, h, W3, H3);
var black = (width) => ({ border: { width, color: "onPrimary" } });
var flow2 = (x, y, w, W3, H3) => {
  const { height, ...p } = place(x, y, w, 0, W3, H3);
  return p;
};
var letter2 = (ctx, name, x, y, line, H3) => {
  const { w, h } = ART2[name];
  return art(name, lang2(ctx), { positioned: place(x, y - (h - line) / 2, w, h, 412, H3) });
};
var ON_GOLD2 = "primary";
var ink = (key, box2, node) => ({ type: "Stack", key, positioned: box2, background: ON_GOLD2, children: [{ ...node, positioned: ALL2 }] });
var event2 = (name, arg) => ({ event: name, arg: String(arg) });
var card2 = (c) => ({ ref: c.ref, kind: c.kind, id: c.id, title: c.title });
var open2 = (c) => ({ go: { title: card2(c) } });
var stopsOf = (ids) => list3(ids).map((tmdb) => ({ tmdb }));
var poster = (url2, box2, extra) => pic(url2, "2:3", { positioned: box2, ...extra });
var scroll = (key, children, row3, extra) => ({
  type: "SingleChildScrollView",
  key,
  direction: "horizontal",
  ...extra,
  children: [{ type: "Row", gap: 8, padding: { start: 16, end: 16 }, ...row3, children }]
});
var chip = (ctx, key, name, shape, onTap) => {
  const body = { type: "Column", key: key + "-body", h: 48, mainAxisAlignment: "center", padding: { start: 8, end: 8 }, children: [txt(name[0], name[1], { style: "label", bold: true, maxLines: 1 })] };
  const flat_ = { WHITE: art("WHITE", "es").url, BLACK: BLACK2 }[shape];
  const middle2 = flat_ ? { type: "Stack", key: key + "-flat", ...shape === "WHITE" ? { background: ON_GOLD2 } : {}, children: [pic(flat_, "1:1", { positioned: ALL2 }), body] } : { ...body, background: shape === "GOLD" ? ON_GOLD2 : "surface" };
  return { type: "Row", key, onTap, children: [art("CAP_L_" + shape, lang2(ctx), { h: 48 }), middle2, art("CAP_R_" + shape, lang2(ctx), { h: 48 })] };
};
var duration2 = (m) => [m >= 60 ? `${Math.floor(m / 60)}\xA0h` : "", m % 60 ? `${m % 60}\xA0min` : ""].filter(Boolean).join("\xA0");
function featured(sagas) {
  return sagas.find((s) => {
    const p = progressOf(stopsOf(s.ids));
    return p.seen > 0 && !p.done;
  }) || sagas.find((s) => s.ids.length >= 5) || sagas[0];
}
function chain(parts, H3) {
  const p = at2(412, H3);
  const current2 = parts.findIndex((s) => !progressOf([s]).done);
  const c = current2 < 0 ? parts.length - 1 : current2;
  const out = [], seen = [];
  let x = 16, curX = 16;
  for (let i = Math.max(0, c - 3); i < parts.length && x < 412; i++) {
    const cur = i === c, w = cur ? 104 : 64, h = cur ? 156 : 96, y = cur ? 273 : 303, done = progressOf([parts[i]]).done;
    if (cur) {
      curX = x;
      out.push(pic(GOLD, "2:3", { positioned: p(x - 4, y - 4, w + 8, h + 8) }));
    }
    out.push(poster(parts[i].poster, p(x, y, w, h), { key: "story-part-" + i }));
    if (done && !cur) seen.push(pic(DIM, "2:3", { positioned: p(x, y, w, h) }));
    const tag = done ? "STEP_OK" : `STEP_${cur ? "" : "N_"}${i + 1}`;
    if (ART2[tag]) seen.push(art(tag, "es", { positioned: p(x + w / 2 - 15, y + h - 13, 30, 22) }));
    x += w + 10;
  }
  const gold = Math.max(0, curX - 24);
  return [
    pic(GOLD, "1:1", { positioned: p(0, 348, gold, 6) }),
    pic(LINE, "1:1", { positioned: p(gold, 348, 412 - gold, 6) }),
    ...out,
    ...seen
  ];
}
function sagaCard(ctx, s) {
  const card5 = s.card?.[lang2(ctx)];
  const photo = pic(imgUrl(card5 || s.img), "128:150", { alt: s.title, altEn: s.titleEn });
  return {
    type: "Stack",
    key: "saga-" + s.id,
    w: 120,
    border: { width: 3, color: "surfaceVariant" },
    onTap: event2("tPath", s.id),
    children: card5 ? [photo] : [photo, txt(s.title, s.titleEn, { style: "label", bold: true, maxLines: 2, positioned: { left: 10, right: 4, bottom: 9 } })]
  };
}
function storySection(ctx, data) {
  const sagas = list3(data?.sagas);
  if (!sagas.length) return [];
  const saga = featured([...sagas, ...allSagas().filter((s) => !sagas.some((x) => x.id === s.id))]);
  const camino = caminoOf(saga.id);
  const parts = camino ? camino.stops : [];
  const H3 = parts.length ? 520 : 350, p = at2(412, H3);
  const { seen } = progressOf(stopsOf(saga.ids));
  const total = saga.ids.length;
  const left = parts.length ? progressOf(parts).left : 0;
  const time = left ? duration2(left) : "";
  const line = seen === total ? [`La terminaste: ${seen} de ${total}.`, `You finished it: ${seen} of ${total}.`] : seen ? [`Llevas ${seen} de ${total}.${time ? ` Te faltan ${time}.` : ""}`, `You're at ${seen} of ${total}.${time ? ` ${time} to go.` : ""}`] : [`${total} pel\xEDculas${time ? `, ${time}` : ""}`, `${total} movies${time ? `, ${time}` : ""}`];
  const button3 = parts.length ? 452 : 282;
  const others2 = sagas.filter((s) => s !== saga).slice(0, 9);
  return [
    framed(scene("story", 412, H3, [
      pic(imgUrl(saga.head || saga.img), "412:290", { focus: "top", positioned: p(0, 0, 412, 290) }),
      art("SHADE_STORY", "es", { positioned: p(0, 0, 412, 291) }),
      letter2(ctx, "L_STORY", 16, 18, 36, H3),
      txt(saga.title, saga.titleEn, { style: "h2", bold: true, maxLines: 1, positioned: flow2(16, 196, 380, 412, H3) }),
      txt(line[0], line[1], { style: "label", maxLines: 2, positioned: flow2(16, 232, 380, 412, H3) }),
      ...parts.length ? [...chain(parts, H3)] : [],
      press2("story-go", p(16, button3, 380, 50), event2("tPath", saga.id), [
        art("BTN_GOLD_380", lang2(ctx), { positioned: ALL2 }),
        ink("story-go-label", at2(380, 50)(20, 14, 340, 22), {
          type: "Row",
          key: "story-go-row",
          gap: 8,
          mainAxisAlignment: "center",
          crossAxisAlignment: "center",
          children: [playMark(lang2(ctx), "story-go"), txt("Ver el camino", "See the path", { style: "h4", bold: true, maxLines: 1 })]
        })
      ])
    ])),
    // Dos filas que se deslizan juntas, llenadas por columnas como en el dibujo.
    ...others2.length ? [{
      type: "SingleChildScrollView",
      key: "sagas",
      direction: "horizontal",
      children: [{ type: "Column", gap: 8, padding: { top: 8, bottom: 24, start: 16, end: 16 }, children: [0, 1].map((r) => ({ type: "Row", key: "sagas-" + r, gap: 8, children: others2.filter((_, i) => i % 2 === r).map((s) => sagaCard(ctx, s)) })) }]
    }] : []
  ];
}
var COUNT = [["Una", "One"], ["Dos", "Two"], ["Tres", "Three"], ["Cuatro", "Four"], ["Cinco", "Five"], ["Seis", "Six"], ["Siete", "Seven"], ["Ocho", "Eight"], ["Nueve", "Nine"], ["Diez", "Ten"]];
var hasCatch = (data) => !!(data?.ponte?.estreno && list3(data.ponte.ids).length);
function catchParts(ctx, data, H3) {
  const { saga: id, estreno, ids, min } = data.ponte;
  const saga = list3(data.sagas).find((s) => String(s.id) === String(id));
  const stops = list3(caminoOf(id)?.stops);
  const before = ids.map((n2) => stops.find((s) => s.tmdb === n2)).filter(Boolean).slice(-3);
  const p = at2(412, H3), local = at2(412, 326);
  const n = ids.length, word = COUNT[n - 1] || [String(n), String(n)];
  const time = min ? duration2(min) : "";
  const es = `${word[0]} pel\xEDcula${n === 1 ? "" : "s"} antes de ${estreno.title}.${time ? ` Son ${time}.` : ""}`;
  const en = `${word[1]} movie${n === 1 ? "" : "s"} before ${estreno.title}.${time ? ` ${time} in all.` : ""}`;
  const w = before.length > 2 ? 60 : 96, h = w * 1.5;
  const NEW = 263;
  const row3 = before.flatMap((s, i) => {
    const box2 = [19 + i * (w + 10), 282 - h, w, h];
    const inner = at2(w + 6, h + 6)(3, 3, w, h);
    return [press2("catch-" + i, local(box2[0] - 3, box2[1] - 3, w + 6, h + 6), open2(s), [poster(s.poster, inner, { alt: s.title, altEn: s.title })], black(3))];
  });
  if (before.length) row3.push(txt("\u276F", "\u276F", { style: "h1", bold: true, maxLines: 1, textAlign: "center", positioned: flow2(NEW - 32, 190, 22, 412, 326) }));
  const back = saga?.head || saga?.img || estreno.backdrop || estreno.poster;
  const [w_, h_] = [ART2.L_CATCH.w, ART2.L_CATCH.h];
  const light = data.ponte.light === true;
  return [{
    type: "Stack",
    key: "catch-photo",
    positioned: p(0, 0, 412, 326),
    ...light ? { background: ON_GOLD2 } : {},
    children: [
      pic(imgUrl(back), "412:326", { positioned: ALL2, ...light ? {} : { opacity: 0.5 } }),
      art("EDGE_CATCH_TOP", "es", { positioned: local(0, 0, 412, 26) }),
      art(light ? "L_CATCH" : "L_CATCH_W", lang2(ctx), { positioned: local(16, 34 - (h_ - 34) / 2, w_, h_) }),
      txt(es, en, { style: "label", bold: true, maxLines: 3, positioned: flow2(16, 70, 222, 412, 326) }),
      ...row3,
      press2("catch-new", local(NEW - 4, 74, 144, 212), open2(estreno), [poster(estreno.poster, at2(144, 212)(4, 4, 136, 204), { alt: estreno.title, altEn: estreno.title })], black(4)),
      art("TAG_BLACK", lang2(ctx), { positioned: local(NEW - 4, 260, 84, 26) }),
      txt("Estreno", "New", { style: "label", bold: true, color: "primary", maxLines: 1, positioned: flow2(NEW + 6, 264, 70, 412, 326) })
    ]
  }];
}
function catchSection(ctx, data, state = {}) {
  if (!hasCatch(data)) return [];
  const anime = hasAnime(data) ? animeHeight(data, state) : 0;
  const H3 = anime ? 300 + anime : 326;
  return [framed(scene("catch", 412, H3, [
    ...catchParts(ctx, data, H3),
    ...anime ? animeParts(ctx, data, state, 300, H3) : [art("EDGE_CATCH_END", "es", { positioned: place(0, 300, 412, 26, 412, H3) })]
  ]))];
}
var DAYS = [["domingo", "Sunday"], ["lunes", "Monday"], ["martes", "Tuesday"], ["mi\xE9rcoles", "Wednesday"], ["jueves", "Thursday"], ["viernes", "Friday"], ["s\xE1bado", "Saturday"]];
var MONTHS2 = [["enero", "January"], ["febrero", "February"], ["marzo", "March"], ["abril", "April"], ["mayo", "May"], ["junio", "June"], ["julio", "July"], ["agosto", "August"], ["septiembre", "September"], ["octubre", "October"], ["noviembre", "November"], ["diciembre", "December"]];
var midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
function arrives(c) {
  const ep = /E(\d+)/.exec(c.ep || "");
  const next = new Date(c.next || "");
  if (!ep || Number.isNaN(next.getTime())) return null;
  const days = Math.round((midnight(next) - midnight(new Date(Date.now()))) / 864e5);
  if (days < 0) return null;
  const n = Number(ep[1]) + 1;
  const [es, en] = days === 0 ? ["hoy", "today"] : days <= 6 ? DAYS[next.getDay()].map((d, i) => i ? d : "el " + d) : [`el ${next.getDate()} de ${MONTHS2[next.getMonth()][0]}`, `${MONTHS2[next.getMonth()][1]} ${next.getDate()}`];
  return [`El E${n} llega ${es}`, `E${n} arrives ${en}`];
}
function epDigits(ep, x, y, p) {
  let next = x;
  return String(ep || "").split("").flatMap((ch) => {
    const piece2 = ART2["VIO_" + ch];
    const left = next;
    next += piece2 ? piece2.w - 4 : 8;
    return piece2 ? [art("VIO_" + ch, "es", { positioned: p(left, y, piece2.w, 38) })] : [];
  });
}
function newEpisode(c, i) {
  const p = at2(240, 160), sub = arrives(c);
  const top = c.title.length > 12 ? 22 : 32;
  return {
    type: "Stack",
    key: "anime-new-" + i,
    w: 240,
    h: 160,
    onTap: open2(c),
    children: [
      { type: "Stack", key: "anime-new-poster-" + i, positioned: p(0, 0, 110, 160), ...black(3), children: [poster(c.poster, at2(110, 160)(3, 3, 104, 154))] },
      ...epDigits(c.ep, 119, top, p),
      { type: "Column", key: "anime-new-text-" + i, positioned: flow2(119, top + 38, 120, 240, 160), gap: 4, children: [
        txt(c.title, c.title, { style: "h4", bold: true, maxLines: 2 }),
        ...sub ? [txt(sub[0], sub[1], { style: "label", maxLines: 2 })] : []
      ] }
    ]
  };
}
var ZONES = [[0, 0, 380, 189], [0, 189, 197, 191], [197, 189, 183, 191], [0, 390, 380, 150]];
var hasAnime = (data) => list3(data?.anime?.items).length > 0;
var chosen = (data, state) => list3(data.anime.tipos).find((t) => t.id === state.tAnime);
var newOf = (data) => list3(data.anime.nuevos).slice(0, 4);
var pageEnd = (data, state) => 176 + (chosen(data, state) ? 170 : 540);
var animeHeight = (data, state) => pageEnd(data, state) + (newOf(data).length ? 294 : 60);
function animeParts(ctx, data, state, y0, H3) {
  const anime = data.anime;
  const tipo = chosen(data, state);
  const news = newOf(data);
  const end = y0 + pageEnd(data, state), p = at2(412, H3);
  const chips2 = [{ id: "", title: "Todo", titleEn: "All" }, ...list3(anime.tipos)].map((t) => {
    const on = t.id === (tipo ? tipo.id : "");
    return chip(ctx, "anime-tipo-" + (t.id || "todo"), [t.title, t.titleEn || t.title], on ? "BLACK" : "WHITE", event2("tAnime", t.id));
  });
  const page = tipo ? [scroll("anime-" + tipo.id, list3(tipo.items).slice(0, 8).map((c) => ({ type: "Stack", key: "anime-item-" + c.id, w: 96, onTap: open2(c), children: [pic(c.poster, "2:3", { alt: c.title, altEn: c.title })] })), {}, { positioned: p(0, y0 + 176, 412, 170) })] : [
    pic(imgUrl(anime.page[lang2(ctx)]), "380:540", { key: "anime-page", positioned: p(16, y0 + 176, 380, 540) }),
    ...anime.items.slice(0, 4).map((c, i) => {
      const [x, y, w, h] = ZONES[i];
      return press2("anime-zone-" + i, p(16 + x, y0 + 176 + y, w, h), open2(c), [pic(CLEAR, "1:1", { positioned: ALL2, alt: c.title, altEn: c.title })]);
    })
  ];
  return [
    pic(LILAC, "1:1", { positioned: p(0, y0 + 188, 412, H3 - 26 - (y0 + 188)) }),
    // Lo de abajo va sobre dorado tapado por el lila: así sale en negro.
    ...news.length ? [{ type: "Stack", key: "anime-week", positioned: p(0, end + 8, 412, 228), background: ON_GOLD2, children: [
      pic(LILAC, "1:1", { positioned: ALL2 }),
      txt("Sali\xF3 cap\xEDtulo esta semana", "New episodes this week", { style: "h3", bold: true, maxLines: 1, positioned: flow2(16, 8, 380, 412, 228) }),
      scroll("anime-news", news.map(newEpisode), {}, { positioned: at2(412, 228)(0, 39, 412, 189) })
    ] }] : [],
    art("BAND_ANIME_TOP", "es", { positioned: p(0, y0, 412, 190) }),
    art("L_ANIME", lang2(ctx), { positioned: p(16, y0 + 34 - (ART2.L_ANIME.h - 70) / 2, ART2.L_ANIME.w, ART2.L_ANIME.h) }),
    // La caja sobra de alto: las fichas no se encogen con la pantalla.
    scroll("anime-tipos", chips2, {}, { positioned: p(0, y0 + 116, 412, 56) }),
    ...page,
    art("EDGE_ANIME_END", "es", { positioned: p(0, H3 - 26, 412, 26) })
  ];
}
function animeSection(ctx, data, state = {}) {
  if (!hasAnime(data) || hasCatch(data)) return [];
  const H3 = animeHeight(data, state);
  return [framed(scene("anime", 412, H3, animeParts(ctx, data, state, 0, H3)))];
}
function when(ctx, m) {
  if (m.elapsed != null) return `${m.gh ?? 0}-${m.ga ?? 0} (${m.elapsed}')`;
  const [es, en] = clock(m) || ["", ""];
  return ctx.en ? en : es;
}
var logo = (team2, x, y, size, p) => /^https:\/\//.test(team2.logo || "") ? [pic(team2.logo, "1:1", { fit: "contain", positioned: p(x, y, size, size) })] : [];
var crest = (team2, x, p) => {
  const badge = logo(team2, x + 8, 26, 52, p);
  return badge.length ? [pic(art("WHITE", "es").url, "1:1", { radius: "full", positioned: p(x, 18, 68, 68) }), ...badge] : [];
};
function bigMatch(ctx, m, H3) {
  const p = (x, y, w, h) => place(16 + x, y, w, h, 412, 132), mid = (y, w, x) => flow2(16 + x, y, w, 412, 132);
  const name = (team2, centre) => {
    const long2 = team2.name.length > 13;
    return txt(team2.name, team2.name, { style: long2 ? "label" : "h4", bold: true, maxLines: 2, textAlign: "center", positioned: mid(long2 ? 90 : 96, 112, centre - 56) });
  };
  return press2("match-0", place(0, 0, 412, 132, 412, H3), goMatch(m), [
    art("MATCH", "es", { positioned: p(0, 0, 380, 132) }),
    ...crest(m.home, 24, p),
    ...crest(m.away, 288, p),
    name(m.home, 58),
    name(m.away, 322),
    art("MATCH_TIME", "es", { positioned: p(116, 24, 148, 72) }),
    txt(when(ctx, m), when(ctx, m), { style: "h2", bold: true, color: "primary", maxLines: 1, textAlign: "center", positioned: mid(31, 148, 116) }),
    txt(m.league, m.league, { style: "p", maxLines: 1, textAlign: "center", positioned: mid(65, 148, 116) })
  ]);
}
function smallMatch(ctx, m, i, H3) {
  const p = at2(380, 56), time = when(ctx, m);
  return press2("match-" + i, place(16, 138 + (i - 1) * 62, 380, 56, 412, H3), goMatch(m), [
    pic(CRESTS, "74:34", { positioned: p(14, 11, 74, 34) }),
    ...logo(m.home, 18, 15, 26, p),
    ...logo(m.away, 58, 15, 26, p),
    txt(`${m.home.name} y ${m.away.name}`, `${m.home.name} and ${m.away.name}`, { style: "label", bold: true, maxLines: 1, positioned: flow2(98, 19, 180, 380, 56) }),
    txt(time, time, { style: "label", bold: true, color: "primary", maxLines: 1, textAlign: "end", positioned: flow2(280, 19, 86, 380, 56) })
  ], { background: "surface" });
}
function matchBlock(ctx, matches) {
  const H3 = 132 + (matches.length - 1) * 62;
  return framed(scene("matches", 412, H3, matches.map((m, i) => i ? smallMatch(ctx, m, i, H3) : bigMatch(ctx, m, H3)), { margin: { bottom: 24 } }));
}
function channels(ctx, canales, state, matches) {
  const chosen2 = Math.floor(Number(state.tChannel ?? -1));
  const on = canales[chosen2] ? chosen2 : 0;
  const c = canales[on];
  const H3 = 272, p = at2(412, H3);
  const tag = Math.min(280, Math.max(87, 32 + c.title.length * 8.5));
  const full = { go: { play: { ref: c.ref + "~f", kind: "live", id: c.id, title: c.title } } };
  const start = ctx.video ? event2("tChannel", on) : full;
  const screen4 = ctx.video && canales[chosen2] ? [{ type: "video", key: "live-video", source: { ref: c.ref }, aspect: "16:9", positioned: p(16, 58, 380, 214) }] : [
    press2("live-start", p(16, 58, 380, 214), start, [art("PITCH", "es", { alt: "Ver " + c.title, altEn: "Watch " + c.title, positioned: ALL2 })]),
    button(ctx, "live-go", p(118, 142, 176, 46), "BTN_GOLD_176", start, ["Ver ahora", "Watch now"], void 0, true)
  ];
  return [
    framed(scene("live", 412, H3, [
      letter2(ctx, "L_LIVE", 16, 14, 32, H3),
      ...screen4,
      ...tag > 103 ? [pic(BLACK2, "1:1", { positioned: p(16, 240, tag - 102, 32) })] : [],
      art("TAG_BLACK", lang2(ctx), { positioned: p(16 + tag - 103, 240, 103, 32) }),
      txt(c.title, c.title, { style: "label", bold: true, maxLines: 1, positioned: flow2(28, 247, tag - 16, 412, H3) }),
      press2("live-full", p(348, 224, 48, 48), full, [
        pic(FULL_SCREEN, "1:1", { positioned: ALL2, alt: "Ver en pantalla completa", altEn: "Watch full screen" })
      ])
    ])),
    scroll("channels", canales.map((x, i) => chip(ctx, "channel-" + i, [x.title, x.title], i === on ? "GOLD" : "DARK", event2("tChannel", i))), {}, { padding: { top: 8, bottom: matches ? 0 : 24 } })
  ];
}
function liveSection(ctx, data, state = {}) {
  const canales = list3(data?.canales).slice(0, 8);
  const matches = list3(ctx.matches).slice(0, 3);
  if (!canales.length && !matches.length) return [];
  return [
    ...canales.length ? channels(ctx, canales, state, matches.length) : [],
    ...matches.length ? [
      { type: "Column", key: "matches-title", padding: { top: 24, start: 16, end: 16, bottom: 8 }, children: [txt("Partidos de hoy", "Today's matches", { style: "h3", bold: true, maxLines: 1 })] },
      matchBlock(ctx, matches)
    ] : []
  ];
}
function epSection(ctx, data) {
  const caps = list3(data?.caps).slice(0, 8);
  if (!caps.length) return [];
  const p = at2(240, 182);
  return [
    { type: "Stack", key: "eps-title", w: 240, h: 32, margin: { start: 16, bottom: 12 }, children: [art("L_EP", lang2(ctx), { positioned: place(0, 0, ART2.L_EP.w, 32, 240, 32) })] },
    scroll("eps", caps.map((c, i) => {
      const sub = arrives(c);
      return {
        type: "Stack",
        key: "ep-" + i,
        w: 240,
        onTap: open2(c),
        children: [
          pic(art("WHITE", "es").url, "240:182", { opacity: 0 }),
          pic(c.backdrop || c.poster, "16:9", { positioned: p(0, 0, 240, 135) }),
          art("TAG_GOLD", lang2(ctx), { positioned: p(0, 109, 70, 26) }),
          ink("ep-tag-" + i, p(4, 113, 58, 18), txt(c.ep, c.ep, { style: "label", bold: true, maxLines: 1 })),
          txt(c.title, c.title, { style: "h4", bold: true, maxLines: 1, positioned: flow2(0, 143, 240, 240, 182) }),
          ...sub ? [txt(sub[0], sub[1], { style: "label", color: "muted", maxLines: 1, positioned: flow2(0, 163, 240, 240, 182) })] : []
        ]
      };
    }), {}, { padding: { bottom: 24 } })
  ];
}
function albumSection(ctx, data) {
  const cartas = list3(data?.cartas);
  if (!cartas.length || data.filas) return [];
  const H3 = 700, p = at2(412, H3), c = at2(120, 150);
  const nine = [...cartas.slice(7), ...cartas.slice(0, 7)].slice(0, 9);
  const total = cartas.length + list3(data.peleadores).length;
  return [framed({ type: "Stack", key: "album", fill: true, alignSelf: "center", maxWidth: { medium: 480, expanded: 480 }, children: [
    art("BAND_ALBUM", "es"),
    letter2(ctx, "L_ALBUM", 16, 34, 46, H3),
    txt("Termina un camino y su carta queda dorada.", "Finish a path and its card turns gold.", { style: "h4", maxLines: 2, positioned: flow2(16, 84, 380, 412, H3) }),
    pic(ALBUM_DARK, "380:470", { positioned: p(16, 124, 380, 470) }),
    ...nine.map((g, i) => {
      const gold = progressOf(stopsOf(g.ids)).done;
      return press2("album-" + g.id, p(16 + i % 3 * 130, 124 + Math.floor(i / 3) * 160, 120, 150), event2("tPath", g.id), [
        pic(imgUrl(g.img), "110:92", { positioned: c(5, 5, 110, 92) }),
        {
          type: "Column",
          key: `album-${g.id}-name`,
          positioned: c(8, 99, 108, 50),
          mainAxisAlignment: "center",
          children: [txt(g.title, g.titleEn, { style: "label", bold: true, maxLines: 2 })]
        }
      ], gold ? { background: ON_GOLD2 } : {});
    }),
    press2("album-all", p(16, 615, 380, 50), { event: "tAlbum" }, [
      art("BTN_GOLD_380", lang2(ctx), { positioned: ALL2 }),
      ink("album-all-label", at2(380, 50)(20, 14, 340, 22), txt(`Ver las ${total} cartas`, `See all ${total} cards`, { style: "h4", bold: true, maxLines: 1, textAlign: "center" }))
    ])
  ] })];
}
var MORE = [["Netflix"], ["HBO Max"], ["Disney+"], ["Apple TV+"], ["En 4K", "In 4K"], ["Terror", "Horror"], ["Comedia", "Comedy"], ["Para ni\xF1os", "Kids"], ["Todas", "All"]];
function moreSection(ctx, data) {
  if (!list3(data?.estrenos).length && !list3(data?.cartas).length) return [];
  const H3 = 178, p = at2(412, H3), w = 368 / 3;
  return [framed({ type: "Stack", key: "more", fill: true, alignSelf: "center", maxWidth: { medium: 480, expanded: 480 }, children: [
    pic(MORE_GRID, "412:178"),
    ...MORE.map(([es, en = es], i) => press2("more-" + i, p(16 + i % 3 * (w + 6), 22 + Math.floor(i / 3) * 54, w, 48), event2("tMore", es), [
      txt(es, en, { style: "label", bold: true, maxLines: 1, textAlign: "center", positioned: flow2(0, 15, w, w, 48) })
    ]))
  ] })];
}
function torneoMas(ctx, data, state = {}) {
  return [storySection, catchSection, animeSection, liveSection, epSection, albumSection, moreSection].flatMap((section4) => section4(ctx, data, state));
}

// src/ui/torneoTv.js
var W = 960;
var H = 540;
var SIDE = 48;
var ROW_MAX = 12;
var BUDGET = 589;
var cut = (s) => s.length > 80 ? s.slice(0, 79) + "\u2026" : s;
var press3 = (key, action3, focus = key) => ({ ui: [{ focus }], ...action3 });
var titleGo2 = (c) => ({ go: { title: { ref: c.ref, kind: c.kind, id: c.id, title: c.title } } });
var lang3 = (ctx) => ctx.en ? "en" : "es";
function lineOf2(c) {
  const m = Math.round(Number(c.min)) || 0;
  const time = m ? [m >= 60 ? `${Math.floor(m / 60)} h` : "", m % 60 ? `${m % 60}${m < 60 ? " min" : ""}` : ""].filter(Boolean).join(" ") : "";
  const nota = Number(c.nota) > 0 ? Number(c.nota).toFixed(1) : "";
  return [
    [nota && "Nota " + nota, c.fama && `n.\xBA ${c.fama} hoy`, time].filter(Boolean).join(", "),
    [nota && "Rated " + nota, c.fama && `#${c.fama} today`, time].filter(Boolean).join(", ")
  ];
}
var focusData = (title2, es, en, backdrop) => ({
  ...backdrop ? { backdrop } : {},
  title: title2,
  titleEn: title2,
  subtitle: es || "",
  subtitleEn: en || ""
});
var NONE = "\u200B";
var fichaOf = (ctx, c) => ctx.caps?.includes("focusLogo") && c.ficha?.[lang3(ctx)] ? imgUrl(c.ficha[lang3(ctx)]) : null;
function estrenoData(ctx, c) {
  const logo2 = fichaOf(ctx, c);
  return logo2 ? { ...ofCard(c, [NONE, NONE]), logo: logo2 } : ofCard(c, lineOf2(c));
}
var ofCard = (c, [es, en] = [c.year ? String(c.year) : "", c.year ? String(c.year) : ""]) => focusData(c.title, es, en, c.backdrop || c.poster);
var letter3 = (name, ctx, key, x, y, h, Hbox) => art(name, lang3(ctx), { key, positioned: place(x, y, h * ART2[name].w / ART2[name].h, h, W, Hbox) });
var text2 = (key, es, en, box2, extra) => txt(es, en, { key, style: "caption", maxLines: 1, positioned: box2, ...extra });
function bar(ctx, Hbox, animeKey) {
  const tab = (id) => ({ event: "tab", arg: id });
  const items = [
    ["search", "Buscar", "Search", { event: "openSearch" }],
    ["home", "Inicio", "Home", tab("home")],
    ["movies", "Pel\xEDculas", "Movies", tab("movies")],
    ["series", "Series", "Series", tab("series")],
    ...animeKey ? [["anime", "Anime", "Anime", {}]] : [],
    ["live", "En vivo", "Live", tab("live")],
    ["menu", "Men\xFA", "Menu", { event: "go", arg: "settings" }]
  ];
  const nav = { type: "Row", key: "tv-nav", gap: 4, children: items.map(([id, es, en, action3]) => {
    const key = "tv-nav-" + id;
    return { type: "Stack", key, radius: "small", onTap: press3(key, action3, id === "anime" ? animeKey : key), children: [
      { type: "Row", key: key + "-p", padding: { x: 4, y: 8 }, children: [
        txt(es, en, { key: key + "-t", style: "caption", maxLines: 1, ...id === "home" ? { bold: true, color: "primary" } : {} })
      ] }
    ] };
  }) };
  const s = ctx.server;
  const half = (k) => pic(CLEAR, "105:40", { key: k, h: 40 });
  const chip2 = s ? [{ type: "Stack", key: "tv-nav-server", radius: "small", onTap: press3("tv-nav-server", { event: "tServers" }), children: [
    { type: "Row", key: "tv-srv-w", children: [half("tv-srv-w1"), half("tv-srv-w2")] },
    art("CHIP_SERVER_TV", lang3(ctx), { key: "tv-srv-b", h: 40, positioned: FILL3 }),
    { type: "Row", key: "tv-srv", gap: 8, justify: "center", align: "center", positioned: { left: 0, right: 0, top: 10 }, children: [
      ...s.flag ? [pic(`https://flagcdn.com/w40/${s.flag}.png`, "24:14", { key: "tv-srv-f", w: 24 })] : [],
      txt(`Servidor ${s.n}`, `Server ${s.n}`, { key: "tv-srv-n", style: "caption", bold: true, maxLines: 1 }),
      txt("Cambiar", "Change", { key: "tv-srv-c", style: "caption", bold: true, color: "primary", maxLines: 1 })
    ] }
  ] }] : [];
  return [
    pic(LOGO_DATA, "1:1", { key: "tv-logo", positioned: place(48, 20, 40, 40, W, Hbox) }),
    letter3("L_BRAND", ctx, "tv-brand", 95, 28, 24, Hbox),
    // sin chip, el Row queda solo con la barra, a la derecha
    { type: "Row", key: "tv-bar", justify: s ? "spaceBetween" : "end", align: "center", positioned: place(221, 20, W - 221 - 44, 40, W, Hbox), children: [...chip2, nav] }
  ];
}
function inclined(key, y, h, Hbox, items, straight = false) {
  const gap = 8, w = straight ? (W - 2 * SIDE - gap * 9) / 10 : 106;
  const [x0, step2] = straight ? [SIDE, w + gap] : [40, 89];
  const pics = items.map((it, i) => pic(it.url, `${w}:${h}`, { key: `${it.key}-i`, alt: it.name, altEn: it.name, positioned: place(x0 + step2 * i, y, w, h, W, Hbox) }));
  const at3 = straight ? [SIDE, step2 * items.length - gap] : [48.5, 89 * items.length];
  const row3 = { type: "Row", key, ...straight ? { gap } : {}, positioned: place(at3[0], y, at3[1], h, W, Hbox), children: items.map((it) => ({
    type: "Stack",
    key: it.key,
    weight: 1,
    radius: "small",
    onTap: press3(it.key, it.action),
    focusData: it.data,
    ...it.hint ? { tooltip: cut(it.name) } : {},
    ...it.autofocus ? { autofocus: true } : {},
    children: [pic(CLEAR, `${straight ? w : 89}:${h}`)]
  })) };
  return [...pics, row3];
}
function hero2(ctx, list5, pick, animeKey, focusFirst) {
  const c = list5[pick];
  if (!c) return { type: "Stack", key: "tv-hero", fill: true, children: [pic(CLEAR, void 0, { h: 80 }), ...bar(ctx, 80, animeKey)] };
  const data = estrenoData(ctx, c);
  const [es, en] = data.logo ? [NONE, NONE] : lineOf2(c);
  const ficha = list5.map((e) => fichaOf(ctx, e));
  const column2 = place(48, 0, 430, 0, W, H);
  return { type: "Stack", key: "tv-hero", fill: true, children: [
    pic(CLEAR, `${W}:${H}`),
    ...bar(ctx, H, animeKey),
    // anclado por el pie: el título se sienta sobre su línea. Con ficha, Kino no dibuja el título y la imagen ocupa el sitio
    { type: "Column", key: "tv-head", gap: 12, positioned: { left: column2.left, width: column2.width, bottom: pct((H - 292) / H) }, children: [
      same(c.title, { key: "tv-title", style: "h1", bold: true, maxLines: 2, focusSlot: "title" }),
      txt(es || NONE, en || NONE, { key: "tv-line", style: "caption", maxLines: 1, focusSlot: "subtitle" })
    ] },
    ...ficha.some(Boolean) ? [pic(data.logo || CLEAR, "430:208", { key: "tv-ficha", focusSlot: "logo", positioned: place(48, 84, 430, 208, W, H) })] : [],
    // 142 y 178 dp: 4 y 5 partes de 328 con 8 de separación
    { type: "Row", key: "tv-actions", gap: 8, positioned: place(48, 306, 328, 46, W, H), children: [
      // el texto negro solo sale dentro de una caja dorada: una pequeña, del mismo color de la pieza
      { type: "Stack", key: "tv-watch", weight: 4, radius: "small", onTap: press3("tv-watch", { go: { play: titleGo2(c).go.title } }), focusData: data, children: [
        art("BTN_GOLD_TV", lang3(ctx), { key: "tv-watch-b" }),
        { type: "Stack", key: "tv-watch-g", background: "primary", positioned: { left: 20, right: 20, top: 11, height: 25 }, children: [
          txt("Ver ahora", "Watch now", { key: "tv-watch-t", style: "label", bold: true, maxLines: 1, textAlign: "center", positioned: { left: 0, right: 0, top: 0 } })
        ] }
      ] },
      { type: "Stack", key: "tv-info", weight: 5, radius: "small", onTap: press3("tv-info", titleGo2(c)), focusData: data, children: [
        art("BTN_DARK_TV", lang3(ctx), { key: "tv-info-b" }),
        txt("M\xE1s informaci\xF3n", "More info", { key: "tv-info-t", style: "p", bold: true, maxLines: 1, textAlign: "center", positioned: { left: 0, right: 0, top: 11 } })
      ] }
    ] },
    letter3("L_PICK", ctx, "tv-pick", 48, 366, 28, H),
    ...inclined("tv-estrenos", 400, 118, H, list5.map((e, i) => ({
      key: "tv-est-" + i,
      name: e.title,
      url: e.thumb ? imgUrl(e.thumb) : e.poster,
      action: titleGo2(e),
      data: estrenoData(ctx, e),
      autofocus: focusFirst && i === 0
    })), list5.every((e) => !e.thumb))
  ] };
}
function cartaNode(ctx, g, i) {
  const key = "tv-carta-" + i, big2 = i === 0;
  const { seen, total } = progressOf(g.ids.map((tmdb) => ({ tmdb })));
  const count3 = g.ref ? ["Ver la categor\xEDa", "See the category"] : seen ? [`Llevas ${seen} de ${total}`, `${seen} of ${total} watched`] : [`${total} pel\xEDculas`, `${total} movies`];
  const [W_, base, gap, ph] = big2 ? [212, 240, 32, 172] : [156, 200, 16, 136];
  const H_ = base + gap;
  const at3 = (x, y, w, h) => place(x, y, w, h, W_, H_);
  const face = at3(4, 4, W_ - 8, H_ - 8);
  const name = (style) => txt(g.title, g.titleEn, { key: key + "-t", style, bold: true, maxLines: 2 });
  return {
    type: "Stack",
    key,
    radius: "small",
    background: "primary",
    onTap: press3(key, abre(g)),
    focusData: focusData(g.title, ...count3, g.head ? imgUrl(g.head) : void 0),
    children: [
      { type: "Column", key: key + "-s", children: [pic(CLEAR, `${W_}:${base}`, { h: base }), { type: "Spacer", key: key + "-s2", h: gap }] },
      pic(SOLID.black, "1:1", { key: key + "-b", positioned: FILL3 }),
      big2 ? pic(SOLID.gold, "1:1", { key: key + "-g", positioned: face }) : art("WHITE", "es", { key: key + "-w", positioned: face }),
      pic(g.img ? imgUrl(g.img) : CLEAR, `${W_ - 22}:${ph}`, { key: key + "-i", focus: "top", alt: g.title, altEn: g.titleEn, positioned: at3(11, 11, W_ - 22, ph) }),
      big2 ? { type: "Column", key: key + "-c", mainAxisAlignment: "end", positioned: at3(11, 187, W_ - 22, H_ - 187 - 6), children: [
        name("h4"),
        txt(...count3, { key: key + "-s3", style: "caption", maxLines: 1 })
      ] } : { type: "Column", key: key + "-c", mainAxisAlignment: "center", positioned: at3(11, 149, W_ - 22, H_ - 149 - 6), children: [name("p")] }
    ]
  };
}
var scrollRow = (key, gap, cells, extra) => ({ type: "SingleChildScrollView", key: key + "-row", direction: "horizontal", ...extra, children: [
  { type: "Row", key: key + "-strip", gap, align: "center", padding: { start: SIDE, end: SIDE }, children: cells }
] });
function collections(ctx, data) {
  const cartas = data.cartas.length >= 3 ? data.cartas.slice(0, ROW_MAX) : [];
  const fighters = data.peleadores.length >= 5 ? data.peleadores.slice(0, 10) : [];
  if (!cartas.length && !fighters.length) return null;
  const h = cartas.length ? fighters.length ? H : 404 : 200;
  const y = cartas.length ? 378 : 0;
  const band = cartas.length ? [
    art("BAND_COLS_TV", "es", { key: "tv-band", positioned: place(0, 0, W, 404, W, h) }),
    letter3("L_COLS", ctx, "tv-cols-l", 48, 23, 48, h),
    text2("tv-cols-p", ...data.filas ? ["Abre una carta y mira toda su categor\xEDa.", "Open a card to see its whole category."] : ["Abre una carta y sigue su camino de principio a fin.", "Open a card and follow its path from start to finish."], place(360, 40, 560, 30, W, h), { style: "label" }),
    scrollRow("tv-cartas", 8, [
      ...cartas.map((g, i) => cartaNode(ctx, g, i)),
      ...data.filas ? [] : [{
        type: "Stack",
        key: "tv-album",
        radius: "small",
        onTap: press3("tv-album", { event: "tAlbum" }),
        focusData: focusData(ctx.en ? "The album" : "El \xE1lbum"),
        children: [
          { type: "Column", key: "tv-album-s", children: [pic(CLEAR, "156:200", { h: 200 }), { type: "Spacer", key: "tv-album-s2", h: 16 }] },
          pic(SOLID.violet, "1:1", { key: "tv-album-bg", positioned: FILL3 }),
          // el color de la pantalla que abre
          art("L_ALBUM", lang3(ctx), { key: "tv-album-l", positioned: place(10, 84, 136, 136 * ART2.L_ALBUM.h / ART2.L_ALBUM.w, 156, 214) }),
          text2("tv-album-t", "Todas las cartas", "All the cards", { left: 0, right: 0, bottom: 24 }, { textAlign: "center" })
        ]
      }]
    ], { positioned: place(0, 88, W, 272, W, h) })
  ] : [];
  const faces = fighters.length ? [
    letter3("L_FIGHT", ctx, "tv-fight", 48, y, 29, h),
    ...inclined("tv-caras", y + 39, 123, h, fighters.map((p, i) => ({
      key: "tv-pele-" + i,
      name: p.name,
      hint: true,
      url: p.faceV ? imgUrl(p.faceV) : CLEAR,
      action: { event: "tPath", arg: String(p.id) },
      data: focusData(p.name, `${p.total || p.ids.length} pel\xEDculas`, `${p.total || p.ids.length} movies`)
    })))
  ] : [];
  return { type: "Stack", key: "tv-cols", fill: true, children: [pic(CLEAR, `${W}:${h}`), ...band, ...faces] };
}
function poster2(key, c, url2, aspect = "2:3", over = []) {
  return { type: "Stack", key, radius: "medium", onTap: press3(key, titleGo2(c)), focusData: ofCard(c), children: [
    pic(url2, aspect, { key: key + "-i", h: 160, radius: "medium", alt: c.title, altEn: c.title }),
    ...over
  ] };
}
function wide(key, action3, data, url2, lines, over = []) {
  const [name, sub] = lines;
  return { type: "Stack", key, radius: "medium", background: "surface", onTap: press3(key, action3), focusData: data, children: [
    pic(url2 || CLEAR, "214:120", { key: key + "-i", h: 120, radius: "medium", ...url2 ? { opacity: 0.75 } : {} }),
    { type: "Column", key: key + "-c", positioned: { left: 12, right: 8, bottom: 8 }, children: [
      txt(name[0], name[1], { key: key + "-t", style: "caption", bold: true, maxLines: sub ? 1 : 2 }),
      ...sub ? [txt(sub[0], sub[1], { key: key + "-s", style: "caption", maxLines: 1 })] : []
    ] },
    ...over
  ] };
}
function heading(ctx, key, name, es, en) {
  if (!name) return txt(es, en, { key, style: "h3", bold: true, maxLines: 1, padding: { top: 12, start: SIDE } });
  const w = Math.round(32 * ART2[name].w / ART2[name].h);
  const plate = name === "L_ANIME" ? [art("BTN_WHITE_124", "es", { key: key + "-p", aspect: `${w + 32}:40`, positioned: { left: SIDE - 16, top: 8, width: w + 32, height: 40 } })] : [];
  return { type: "Stack", key, fill: true, children: [
    pic(CLEAR, void 0, { h: 48 }),
    ...plate,
    art(name, lang3(ctx), { key: key + "-l", positioned: { left: SIDE, top: 12, width: w, height: 32 } })
  ] };
}
var row = (ctx, id, name, es, en, cells) => cells.length ? [{ type: "Column", key: "tv-row-" + id, gap: 4, children: [
  heading(ctx, "tv-row-" + id + "-h", name, es, en),
  scrollRow("tv-row-" + id, 12, cells)
] }] : [];
var uniq = (list5) => [...new Map(list5.map((c) => [c.id, c])).values()].slice(0, ROW_MAX);
var enEp = (ep) => String(ep || "").replace(/^T(?=\d)/, "S");
function seenCard(c) {
  const ep = c.ep ? [c.ep, c.epEn || enEp(c.ep)] : null;
  return wide("tv-seen-" + c.id, titleGo2(c), ofCard(c, ep || void 0), c.backdrop || c.poster, [[c.title, c.title], ep]);
}
function topCard(c, i) {
  const key = "tv-top-" + i;
  const digits = String(i + 1).split("");
  return poster2(key, c, c.poster, "2:3", [
    {
      type: "Row",
      key: key + "-n",
      background: "onPrimary",
      radius: "small",
      padding: { x: 8 },
      positioned: { left: 0, bottom: 0 },
      children: digits.map((d, k) => art("GOLD_" + d, "es", { key: `${key}-n${k}`, h: 32 }))
    }
  ]);
}
function sagaCard2(ctx, g, i) {
  const key = "tv-saga-" + i;
  const card5 = g.card?.[lang3(ctx)];
  const photo = pic(card5 || g.img ? imgUrl(card5 || g.img) : CLEAR, "128:150", { key: key + "-i", h: 160, radius: "medium", alt: g.title, altEn: g.titleEn });
  return {
    type: "Stack",
    key,
    radius: "medium",
    background: "surface",
    onTap: press3(key, { event: "tPath", arg: String(g.id) }),
    focusData: focusData(g.title, `${g.ids.length} pel\xEDculas`, `${g.ids.length} movies`, g.head ? imgUrl(g.head) : void 0),
    children: card5 ? [photo] : [photo, txt(g.title, g.titleEn, { key: key + "-t", style: "caption", bold: true, maxLines: 2, positioned: { left: 8, right: 8, bottom: 6 } })]
  };
}
function epCard(c, i) {
  const key = "tv-ep-" + i;
  return wide(key, titleGo2(c), ofCard(c, c.ep ? [c.ep, enEp(c.ep)] : void 0), c.backdrop || c.poster, [[c.title, c.title]], c.ep ? [
    {
      type: "Row",
      key: key + "-g",
      background: "primary",
      radius: "small",
      padding: { x: 8 },
      positioned: { left: 8, top: 8 },
      children: [txt(c.ep, enEp(c.ep), { key: key + "-gt", style: "caption", bold: true, maxLines: 1 })]
    }
  ] : []);
}
function channelCard(c, i) {
  const key = "tv-ch-" + i;
  return {
    type: "Stack",
    key,
    radius: "medium",
    onTap: press3(key, { go: { play: { ref: c.ref, kind: "live", id: c.id, title: c.title } } }),
    focusData: focusData(c.title, "En vivo", "Live"),
    children: [
      pic(channelColor(c.title), "214:120", { key: key + "-i", h: 120, radius: "medium" }),
      txt(c.title, c.title, { key: key + "-t", style: "h4", bold: true, maxLines: 2, positioned: { left: 12, right: 8, bottom: 8 } })
    ]
  };
}
function matchCard(m) {
  const key = "tv-match-" + String(m.id).replace(/[^A-Za-z0-9_-]/g, "_");
  const name = [`${m.home.name} y ${m.away.name}`, `${m.home.name} vs ${m.away.name}`];
  const at3 = Date.parse(m.date);
  const live = m.elapsed !== null || m.short !== "NS";
  const over = live || !(at3 > 0) ? txt(`En vivo ${m.gh ?? 0} - ${m.ga ?? 0}`, `Live ${m.gh ?? 0} - ${m.ga ?? 0}`, { key: key + "-w", style: "label", bold: true, color: "primary", maxLines: 1, positioned: { left: 12, top: 12 } }) : { type: "Text", key: key + "-w", style: "label", bold: true, color: "primary", maxLines: 1, time: at3, timeFormat: "clock", positioned: { left: 12, top: 12 } };
  return wide(key, goMatch(m), focusData(name[0], m.league, m.league), null, [name, m.league ? [m.league, m.league] : null], [over]);
}
function moreChip(ctx, [es, en = es], i) {
  const key = "tv-more-" + i;
  return { type: "Stack", key, w: 200, radius: "small", onTap: press3(key, { event: "tMore", arg: es }), focusData: focusData(ctx.en ? en : es), children: [
    art("BTN_DARK_TV", lang3(ctx), { key: key + "-b", aspect: "200:52" }),
    txt(es, en, { key: key + "-t", style: "caption", bold: true, maxLines: 1, textAlign: "center", positioned: { left: 0, right: 0, top: 16 } })
  ] };
}
function torneoTv(ctx, data, state = {}) {
  const list5 = data.estrenos.slice(0, 10);
  const pick = list5[state.tPick] ? state.tPick : 0;
  const rowsOf = (data2, per) => {
    const anime = data2.anime ? uniq([...data2.anime.items, ...(data2.anime.tipos || []).flatMap((t) => t.items)]) : [];
    const animeCells = anime.map((c2, i) => poster2("tv-anime-" + i, c2, c2.poster));
    const channels2 = data2.canales.slice(0, 8).map(channelCard);
    const matches = uniq(ctx.matches || []).map(matchCard);
    return [
      ...row(ctx, "seen", "L_KEEP", "", "", uniq(ctx.recent || []).slice(0, 5).map(seenCard)),
      ...row(ctx, "top", "L_TOP", "", "", data2.top10.map(topCard)),
      ...data2.filas ? filasTv(data2, per) : [],
      ...row(ctx, "saga", "L_STORY", "", "", uniq(data2.sagas).map((g, i) => sagaCard2(ctx, g, i))),
      ...row(ctx, "anime", "L_ANIME", "", "", animeCells),
      ...row(ctx, "ep", "L_EP", "", "", uniq(data2.caps).slice(0, 8).map(epCard)),
      ...row(ctx, "live", "L_LIVE", "", "", [...channels2, ...matches].slice(0, data2.filas ? channels2.length + 6 : ROW_MAX)),
      ...row(ctx, "more", null, "M\xE1s secciones", "More sections", MORE.map((m, i) => moreChip(ctx, m, i)))
    ];
  };
  let rows2 = rowsOf(data);
  const cols = collections(ctx, data);
  const first = list5[pick];
  const c = first && (first.backdrop || first.poster);
  const build = (n2) => ({ type: "Scaffold", immersive: true, body: { type: "Stack", key: "tv-torneo", children: [
    ...c ? [
      pic(c, "750:422", { key: "tv-back", focusSlot: "backdrop", positioned: place(210, 0, 750, 422, W, H) }),
      art("SHADE_TV", "es", { key: "tv-shade", positioned: place(0, 0, W, 424, W, H) })
    ] : [],
    { type: "SingleChildScrollView", key: "tv-page", positioned: FILL3, children: [
      hero2(ctx, list5, pick, rows2.slice(0, n2).some((r) => r.key === "tv-row-anime") ? "tv-anime-0" : null, true),
      ...cols ? [cols] : [],
      ...rows2.slice(0, n2)
    ] }
  ] } });
  let n = rows2.length, out = build(n);
  if (countNodes(out) > BUDGET) {
    rows2 = rowsOf(lighter(data));
    out = build(n);
  }
  for (let per = 16; data.filas && per >= 6 && countNodes(out) > BUDGET; per -= 2) {
    rows2 = rowsOf(data, per);
    out = build(n);
  }
  while (n > 0 && countNodes(out) > BUDGET) out = build(--n);
  const stops = stopsOf2(out.body);
  if (!list5.length) firstStop(stops).autofocus = true;
  const opened = stops.find((s) => state.back?.main === [s.onTap.event, s.onTap.arg].filter(Boolean).join(":"));
  if (opened) {
    for (const s of stops) delete s.autofocus;
    opened.autofocus = true;
  }
  return out;
}
var firstStop = (stops) => stops.find((s) => !s.key.startsWith("tv-nav-")) || stops[0];
function stopsOf2(tree) {
  const stops = [];
  const walk = (n) => {
    if (!n || typeof n !== "object") return;
    if (n.type && n.onTap) stops.push(n);
    for (const [k, v] of Object.entries(n)) if (k !== "onTap" && k !== "focusData") walk(v);
  };
  walk(tree);
  return stops;
}

// src/ui/torneoEstados.js
var GREY = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMIDUr7DwAEGgINHV3UCQAAAABJRU5ErkJggg==";
var SENTENCE = ["No pudimos cargar el Inicio. Revisa tu conexi\xF3n.", "We couldn't load Home. Check your connection."];
var lang4 = (ctx) => ctx.en ? "en" : "es";
var grey = (key, x, y, w, h, W3, H3) => pic(GREY, void 0, { key, h: 16, positioned: place(x, y, w, h, W3, H3) });
var greys = (id, boxes, W3, H3) => boxes.map(([x, y, w, h], i) => grey(`${id}-${i}`, x, y, w, h, W3, H3));
var sign = (ctx, name, key, x, y, line, W3, H3, h = ART2[name].h) => art(name, lang4(ctx), { key, positioned: place(x, y - (h - line) / 2, h * ART2[name].w / ART2[name].h, h, W3, H3) });
var retry = (ctx, key, shape, box2, W3, H3, extra) => press2(key, place(...box2, W3, H3), { event: "retry" }, [
  art(shape, lang4(ctx), { positioned: FILL3 }),
  { type: "Stack", key: key + "-ink", background: "primary", positioned: place(20, box2[3] / 4, box2[2] - 40, box2[3] / 2, box2[2], box2[3]), children: [
    txt("Reintentar", "Retry", { key: key + "-t", style: "label", bold: true, maxLines: 1, textAlign: "center", positioned: { left: 0, right: 0, top: 0 } })
  ] }
], extra);
function phonePage(ctx, key, blocks) {
  return { type: "Scaffold", immersive: true, ...PLACES, body: { type: "ListView", key: "torneo", gap: 0, items: [
    ...blocks,
    space("end", (Number(ctx.insets?.bottom) || 0) + 88)
  ] } };
}
function cargandoPhone(ctx) {
  const thumbs = Array.from({ length: 10 }, (_, i) => [20 + i % 5 * 75.5, 630 + Math.floor(i / 5) * 100, 70, 96]);
  return phonePage(ctx, "cargando", [
    { type: "Column", key: "cargando", fill: true, children: [scene("hero", 412, 832, [
      ...greys("g-hero", [[16, 350, 280, 38], [16, 404, 190, 38], [16, 470, 380, 10], [16, 495, 380, 10], [16, 532, 232, 50], [260, 532, 136, 50], ...thumbs], 412, 832),
      ...topBar(ctx, 832),
      sign(ctx, "L_PICK", "l-pick", 16, 594, 30, 412, 832)
    ])] },
    { type: "Column", key: "cargando-cols", fill: true, children: [scene("cols", 412, 650, [
      art("BAND_COLS", lang4(ctx), { positioned: FILL3 }),
      sign(ctx, "L_COLS", "l-cols", 16, 46, 52, 412, 650),
      ...greys("g-cols", [[16, 106, 320, 14], [0, 190, 75, 288], [337, 190, 75, 288], [83, 143, 246, 382], [16, 542, 246, 52], [272, 542, 124, 52]], 412, 650)
    ])] },
    { type: "Column", key: "cargando-filas", fill: true, children: [scene("filas", 412, 420, greys(
      "g-filas",
      [[16, 20, 180, 30], ...[0, 1, 2, 3].map((i) => [16 + i * 108, 62, 96, 144]), [16, 232, 180, 30], ...[0, 1, 2, 3].map((i) => [16 + i * 108, 274, 96, 144])],
      412,
      420
    ))] }
  ]);
}
function errorPhone(ctx) {
  const H3 = 560;
  return phonePage(ctx, "sin-inicio", [{ type: "Column", key: "sin-inicio", fill: true, children: [scene("hero", 412, H3, [
    art("BAND_COLS", lang4(ctx), { positioned: place(0, 130, 412, 430, 412, H3) }),
    ...topBar(ctx, H3),
    txt(...SENTENCE, { key: "sin-inicio-t", style: "h3", bold: true, maxLines: 4, textAlign: "center", positioned: { left: "8%", width: "84%", top: "40%" } }),
    retry(ctx, "reintentar", "BTN_GOLD_232", [90, 360, 232, 50], 412, H3)
  ])] }]);
}
function tvBar(ctx, Hbox, focus) {
  const nodes = bar(ctx, Hbox, null);
  if (focus) nodes.at(-1).children.at(-1).children.find((n) => n.key === "tv-nav-home").autofocus = true;
  return nodes;
}
var tvPage = (children) => ({ type: "Scaffold", immersive: true, body: { type: "Stack", key: "tv-torneo", children: [
  { type: "SingleChildScrollView", key: "tv-page", positioned: FILL3, children }
] } });
function cargandoTv(ctx) {
  const W3 = 960, H3 = 540;
  return tvPage([
    { type: "Stack", key: "tv-hero", fill: true, children: [
      pic(CLEAR, `${W3}:${H3}`),
      ...tvBar(ctx, H3, true),
      ...greys("g-hero", [
        [48, 130, 380, 44],
        [48, 186, 280, 44],
        [48, 250, 240, 16],
        [48, 306, 142, 46],
        [198, 306, 178, 46],
        ...Array.from({ length: 10 }, (_, i) => [52 + 89 * i, 400, 80, 118])
      ], W3, H3),
      sign(ctx, "L_PICK", "cargando", 48, 366, 28, W3, H3, 28)
    ] },
    { type: "Stack", key: "tv-cols", fill: true, children: [
      pic(CLEAR, `${W3}:404`),
      art("BAND_COLS_TV", "es", { key: "tv-band", positioned: FILL3 }),
      sign(ctx, "L_COLS", "l-cols", 48, 23, 48, W3, 404, 48),
      ...greys("g-cols", [[48, 90, 212, 270], ...[0, 1, 2, 3].map((i) => [268 + i * 164, 126, 156, 214])], W3, 404)
    ] }
  ]);
}
function errorTv(ctx) {
  const W3 = 960, H3 = 540;
  return tvPage([{ type: "Stack", key: "tv-hero", fill: true, children: [
    pic(CLEAR, `${W3}:${H3}`),
    art("BAND_COLS_TV", "es", { key: "tv-band", positioned: place(0, 136, W3, 404, W3, H3) }),
    ...tvBar(ctx, H3, false),
    txt(...SENTENCE, { key: "sin-inicio", style: "h2", bold: true, maxLines: 3, textAlign: "center", positioned: { left: "15%", width: "70%", top: "36%" } }),
    retry(ctx, "reintentar", "BTN_GOLD_TV", [396, 330, 168, 46], W3, H3, { radius: "small", autofocus: true })
  ] }]);
}

// src/torneoFilas.js
var HTTPS3 = /^https:\/\//;
var ESTRENOS2 = 10;
var CARTAS = 12;
var RECENT_SHOWN = 5;
var list4 = (a) => Array.isArray(a) ? a : [];
var clean2 = (a) => list4(a).filter((c) => c && c.id && c.ref && c.title && c.adult !== true);
var image2 = (u) => typeof u === "string" && HTTPS3.test(u) ? u : null;
var TAIL = /\s*[|┃▎│]\s*(?:4K|UHD|FHD|HD|SD|2160p|1080p|720p|HDR|HDTS|HDCAM|SDCAM|CAMRIP|TELESYNC|TSRIP|SCREENER|Latino|Castellano|Español|Subtitulad[ao]|WEB-?DL|BluRay|CAM|TS|LINE|LAT|CAST|SUB|DUAL)\s*$/i;
function showTitle(title2) {
  let t = String(title2 || "");
  while (TAIL.test(t) && t.replace(TAIL, "")) t = t.replace(TAIL, "");
  return t;
}
var showCategory = bareName;
var shown = (c) => ({ ...c, title: showTitle(c.title) });
function cardOfRow(c, wide2) {
  const { rating, runtimeMinutes, overview, ...rest } = c;
  const backdrop = image2(wide2) || image2(c.backdrop);
  return {
    ...rest,
    poster: image2(c.poster) || backdrop,
    ...backdrop ? { backdrop, art: backdrop } : {},
    ...rating > 0 && rating <= 10 ? { nota: rating } : {},
    ...runtimeMinutes > 0 ? { min: runtimeMinutes } : {}
  };
}
function mixed2(rails) {
  const out = [];
  for (let i = 0; rails.some((r) => r.items[i]); i++) for (const r of rails) if (r.items[i]) out.push(r.items[i]);
  return out;
}
var unique = (cards2) => cards2.filter((c, i) => cards2.findIndex((x) => x.id === c.id) === i);
function fill2(shown2, now, max = Infinity, merge = (old) => old) {
  const fresh = new Map(now.map((x) => [x.id, x]));
  const old = new Set(shown2.map((x) => x.id));
  return [...shown2.map((x) => fresh.has(x.id) ? merge(x, fresh.get(x.id)) : x), ...now.filter((x) => !old.has(x.id))].slice(0, max);
}
var scored = (old, now) => ({ ...now.nota ? { nota: now.nota } : {}, ...now.min ? { min: now.min } : {}, ...old });
function keepShown(shown2, now) {
  if (!shown2) return now;
  return {
    ...now,
    estrenos: fill2(shown2.estrenos, now.estrenos, ESTRENOS2, scored),
    cartas: fill2(shown2.cartas, now.cartas, CARTAS),
    top10: shown2.top10.length ? shown2.top10 : now.top10,
    canales: fill2(shown2.canales, now.canales),
    filas: fill2(shown2.filas, now.filas, Infinity, (f, n) => ({ ...f, items: fill2(f.items, n.items) }))
  };
}
function filasTorneo({ key, slides = [], rails = [], recent = [], country = [], langs = [], lang: lang5 = null }) {
  const rows2 = list4(rails).map((r) => ({ ...r, title: showCategory(r.title), items: clean2(r.items).map(shown) })).filter((r) => r.items.length);
  if (!rows2.length) return null;
  const titles = unique(rows2.flatMap((r) => r.items));
  const byId = new Map(titles.map((c) => [c.id, c]));
  const movies = rows2.filter((r) => r.items[0].kind !== "series");
  const fromSlides = clean2(slides).map(shown).map((s) => cardOfRow({ ...byId.get(s.id) || {}, id: s.id, ref: s.ref, kind: s.kind, title: s.title }, s.image));
  const estrenos = unique([...fromSlides, ...[...mixed2(movies), ...mixed2(rows2)].map((c) => cardOfRow(c))].filter((c) => c.poster)).slice(0, ESTRENOS2);
  const rated = titles.filter((c) => c.rating > 0 && c.rating <= 10 && image2(c.poster)).sort((a, b) => b.rating - a.rating || (a.id < b.id ? -1 : 1)).slice(0, 10);
  const cartas = rows2.filter((r) => r.ref).slice(0, CARTAS).map((r) => {
    const img2 = r.items.map((c) => image2(c.backdrop) || image2(c.poster)).find(Boolean);
    return { id: r.id, title: r.title, titleEn: r.title, ref: r.ref, ...img2 ? { img: img2, head: img2 } : {}, ids: [] };
  });
  const rest = list4(recent).slice(RECENT_SHOWN).map(shown);
  const canales = clean2(country);
  const fila = (id, title2, titleEn, items, ref) => ({ id: "fila-" + id, title: title2, titleEn, ...ref ? { ref } : {}, items });
  return {
    v: 1,
    serverKey: key,
    estrenos,
    duelo: [],
    cartas,
    estudios: [],
    peleadores: [],
    sagas: [],
    ponte: null,
    top10: rated.length === 10 ? rated.map((c) => cardOfRow(c)) : [],
    anime: null,
    caps: [],
    canales,
    langs: list4(langs),
    lang: lang5,
    filas: [
      ...rest.length ? [fila("recent", "M\xE1s para seguir viendo", "More to keep watching", rest)] : [],
      ...rows2.map((r) => fila(r.id, r.title, r.title, r.items, r.ref)),
      // La placa del canal en vivo muestra 8.
      ...canales.length > 8 ? [fila("country", "Canales de tu pa\xEDs", "Channels from your country", canales)] : []
    ]
  };
}

// src/ui/album.js
var CAPS = {
  L: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYCAYAAAD1E9caAAABHklEQVR42q3VS43DQBBF0YYwALwIhIEwEAqCIRhCMzAEQ2gIhtAQDMEQOvIiUhRNEn9OATirp7opwetS3BIGQ4OjBqsGm8T+NJg1WDS4MrBL8bthEuw1OGmwMrBL8fPAFBgazBqcNdgY+DxoBQ4aLBpcGLgV7hW7CoYGRw1WDTYGPgonwazBosGVgf89hKtgr8FJg5WBr4UTYGgwa3DWYGPgt0GfAQcNFg0uDHxXuCtgaHDUYNVgY+Cnwp0FswaLBlcG7n0IR8Beg5MGKwP3FO4oGBrMGpw12Bh4ZtDfwEGDRYMLA48Ubi8YGhw1WDXYGHi0cHvArMGiwZWBVx7CO7DX4KTBysCzhfsEhgazBmcNNgaqQT+DgwaLBhcJ3gHFqvDxObNS6wAAAABJRU5ErkJggg==",
  R: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAABYCAYAAAD1E9caAAABGUlEQVR42q3VQW3EMBRF0QchALoIBEMIBEMIhEAwg0AohEIohEAIhEBo1UWlUTWdycTnSt6e1ZN/3lK/4NuDwQ8NLhosFMxPEPzUYNNg1eAgwS2/IfBdg7MGiwSP3EY+BAw2DU4UzN/YoBG4arBqcJTgnnuxQQNw0WChYP6r68JBsGmwanCQ4JZHdV04BM4aLBI88izyIXSATYMTBXMmNugL4KrBqsFRgnvOxgb9IrhosFAwr9R14S6CTYNVg4MEt7xa14W7AM4aLBI8ciXyIZwEmwYnCuZqbNBPwFWDVYOjBPf0xAb9AFw0WCiY3rou3AmwabBqcJDgFlHXhXsCzhosEjyiIh/CHbBpcKJgZGzQN+CqwarBUXrfXa/w8dC21M8AAAAASUVORK5CYII="
};
var MAX_CARDS = 60;
var CARD_W = 120;
var CARD_H = 184;
var TABS2 = [
  ["temas", "Temas", "Themes", 80, 90],
  ["peleadores", "Peleadores", "Fighters", 108, 96],
  ["estudios", "Estudios", "Studios", 92, 92],
  ["sagas", "Sagas", "Sagas", 76, 76]
];
function groupsOf(data) {
  const studio = new Set(data.estudios || []);
  const cartas = data.cartas || [];
  return {
    temas: cartas.filter((c) => !studio.has(c.id)),
    peleadores: data.peleadores || [],
    estudios: cartas.filter((c) => studio.has(c.id)),
    sagas: data.sagas || []
  };
}
var count2 = (n, one, many2) => `${n} ${n === 1 ? one : many2}`;
function lineOf3(id, g) {
  if (id === "peleadores") return ["Las mejores pel\xEDculas de cada peleador.", "The best movies of each fighter."];
  if (id === "estudios") return ["Un camino por cada estudio.", "One path for each studio."];
  const n = g.sagas.length;
  if (id === "sagas") return [`${count2(n, "saga completa", "sagas completas")} en este servidor.`, `${count2(n, "complete saga", "complete sagas")} on this server.`];
  const c = g.temas.length + g.estudios.length + g.peleadores.length;
  return [
    `Este servidor tiene ${count2(c, "carta", "cartas")} y ${count2(n, "saga", "sagas")}.`,
    `This server has ${count2(c, "card", "cards")} and ${count2(n, "saga", "sagas")}.`
  ];
}
function card3(ctx, c, extra) {
  const { seen, total, done } = progressOf(c.ids.map((tmdb) => ({ tmdb })));
  const title2 = c.title || c.name, titleEn = c.titleEn || title2;
  const url2 = c.img || done && c.faceG || c.faceV;
  const at3 = (x, y, w, h) => place(x, y, w, h, CARD_W, CARD_H);
  const bar2 = (color, w) => box(color, 6, 171, w, 7, CARD_W, CARD_H);
  return { type: "Stack", key: `al-${c.id}`, onTap: tap(ctx, `al-${c.id}`, "tPath", c.id), ...extra, children: [
    box(done ? SOLID.gold : SOLID.deep, 0, 0, CARD_W, CARD_H, CARD_W, CARD_H),
    ...url2 ? [pic(imgUrl(url2), "108:112", { focus: "top", alt: title2, altEn: titleEn, positioned: at3(6, 6, 108, 112) })] : [],
    column(at3(8, 119, 108, 50), [txt(title2, titleEn, { style: ctx.tv ? "caption" : "label", bold: true, maxLines: 2 })], { mainAxisAlignment: "center", ...done ? ON_GOLD : {} }),
    bar2(done ? SOLID.black : SOLID.track, 108),
    ...!done && seen ? [bar2(SOLID.gold, Math.round(108 * seen / total))] : []
  ] };
}
function tabs(ctx, shown2, active) {
  return { type: "SingleChildScrollView", key: "al-tabs", direction: "horizontal", children: [
    { type: "Row", key: "al-tabs-row", gap: 4, padding: { start: ctx.tv ? 48 : 16, end: 16, top: 0, bottom: 0 }, children: shown2.map(([id, es, en, wes, wen]) => {
      const on = id === active, w = ctx.en ? wen : wes, key = `tab-${id}`;
      const at3 = (x, width) => place(x, 1, width, 46, w, 48);
      const cap = (side2, x) => on ? art(`CAP_${side2}_GOLD`, "es", { positioned: at3(x, 10) }) : pic(CAPS[side2], "10:46", { positioned: at3(x, 10) });
      return { type: "Stack", key, radius: "small", onTap: tap(ctx, key, "aTab", id), children: [
        pic(CLEAR, `${w}:48`, { h: 48 }),
        cap("L", 0),
        ...on ? [] : [box(SOLID.deep, 10, 1, w - 20, 46, w, 48)],
        cap("R", w - 10),
        middle(at3(10, w - 20), txt(es, en, { style: ctx.tv ? "caption" : "label", bold: true, maxLines: 1 }), on ? ON_GOLD : {})
      ] };
    }) }
  ] };
}
var chunks = (list5, n) => Array.from({ length: Math.ceil(list5.length / n) }, (_, i) => list5.slice(i * n, i * n + n));
function rows(ctx, cards2, back) {
  if (ctx.tv) {
    const start = Math.max(0, cards2.findIndex((c) => back === "tPath:" + c.id));
    return chunks(cards2, 6).map((line, r) => ({
      type: "Row",
      key: `al-row-${line[0].id}`,
      gap: 12,
      padding: { start: 48, end: 48, top: 0, bottom: 12 },
      children: line.map((c, i) => {
        const node = card3(ctx, c, { radius: "small", ...r * 6 + i === start ? { autofocus: true } : {} });
        return {
          ...node,
          focusData: { title: c.title || c.name, titleEn: c.titleEn || c.title || c.name },
          children: [pic(CLEAR, `${CARD_W}:${CARD_H}`, { h: 200 }), ...node.children]
        };
      })
    }));
  }
  return chunks(cards2, 3).map((line) => framed(scene(`al-row-${line[0].id}`, 412, CARD_H + 10, line.map((c, i) => card3(ctx, c, { positioned: place(16 + i * 130, 0, CARD_W, CARD_H, 412, CARD_H + 10) })))));
}
function albumView(ctx, data, state) {
  const lang5 = ctx.en ? "en" : "es";
  const groups2 = groupsOf(data);
  const shown2 = TABS2.filter(([id]) => groups2[id].length);
  const active = groups2[state?.aTab]?.length ? state.aTab : shown2[0]?.[0];
  const top = ctx.tv ? 0 : ctx.insets?.top || 0;
  const W3 = ctx.tv ? 960 : 412, H3 = (ctx.tv ? 120 : 170) + top, x = ctx.tv ? 48 : 16, y = (ctx.tv ? 20 : 72) + top;
  const line = active ? lineOf3(active, groups2) : ["Este servidor todav\xEDa no tiene cartas.", "This server has no cards yet."];
  const parts = [
    ...ctx.tv ? [] : [backButton(ctx, 14 + top, W3, H3)],
    art("L_ALBUM_BIG", lang5, { positioned: place(x, y, ART2.L_ALBUM_BIG.w, ART2.L_ALBUM_BIG.h, W3, H3) }),
    column(place(x, y + 60, 390, 24, W3, H3), [txt(line[0], line[1], { style: ctx.tv ? "p" : "h4", maxLines: 1 })])
  ];
  const head = ctx.tv ? { type: "Stack", key: "al-head", fill: true, h: H3, children: parts } : scene("al-head", W3, H3, parts);
  const list5 = { type: "ListView", key: `al-list-${ctx.visit || 0}`, items: [
    framed(head),
    ...active ? [tabs(ctx, shown2, active), { type: "Spacer", key: "al-gap", h: 16 }, ...rows(ctx, groups2[active].slice(0, MAX_CARDS), state?.back?.album)] : [],
    space("al-end", (ctx.insets?.bottom || 0) + 32)
  ] };
  return screen({ type: "Stack", key: "album", children: [
    pic(SOLID.violet, "9:16", { positioned: ALL }),
    // Kino solo guarda el sitio de una lista que cuelga de una Column; en la TV, al volver, manda el foco.
    ctx.tv ? { ...list5, positioned: FILL3 } : { type: "Column", key: "al-frame", positioned: FILL3, children: [list5] }
  ] }, ctx.tv ? void 0 : PLACES);
}

// src/ui/servidores.js
var BARS_ON = [
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAeElEQVR42u3YQQ3AIBBFwRWDEKRgDC0ckYGUgoH2REhIZ5Mx8E+bF/FyvabSa3oAANiqxccDNgwEALBdVr8AANQvAAD1CwAA9QsA4DpF/QIAOGeoXwAA6hcAwD/rVzMQAMC5+pWNAwCgfgEAqF8AAKhfAAB31a91E09/LaDzecM9AAAAAElFTkSuQmCC",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAApElEQVR42u3YsQ2CUBSG0dsaEhawoSChxtaE0LsEU7ADA1i6gitQOgajwARaPuRxbnIm+JubL+L7DRGxpva4l+vnVQMA5Gr+8X/FsscD9p4qwwAAOevVLwAA9cs4AID6lUTXFkYBANSvlJ7j1TAAQM6Gv6pft+ZiFAAgZ4v6BQCgfhkGADhn/ZrVLwCAdPWrV78AANQvAAD1S/0CAFC/AAAOV782e+ageZXKrgYAAAAASUVORK5CYII=",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAArUlEQVR42u3YoQ2DYBCG4TMV9U0aUtukvhMwCkGjUSzQASo7C7JjMApMAI6fkHsueTY48eWNWL8mIuYs3q/r/P89AQD2Nm7sr5gyDbBv//AQAEAJtfqlfgEA6pf6BQCoX+oXAID6pX4BAKfTqF/qFwBQzqR+qV8AgPqlfgEAOevXmGmAfbrKQwAAh9avOtP4qm4XzwAAqF8lDe3dQwAA6pf6BQCoX+oXAMAu9WsB8PIbg0+g9YgAAAAASUVORK5CYII=",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAArklEQVR42u3YsQnCUBSG0dtISC9IkHSKvRNklJAhrFzD0lle6RgZJU6QdC8i91w4G9zi54tYvzEiFuq639rl874AAHmUjf0Vs4FU3+tx9ogAkMugfqlfAID6pX4BAOoXFVz7xhMCgPqlfu3pOZ08IgDkMqpfP9QdD54QAHKZ1S/1CwBQv9QvACBn/SoGkvoFAOxXvwbjSP0CANQv9QsAUL9QvwAA9Uv9AgD+rn59Abebl0LDSWYwAAAAAElFTkSuQmCC",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAr0lEQVR42u3YsQmDUBSG0YtgE6yCENKGDOIGriDiGNkidSZJYZkxHMVMEMsbfJ4HZ4N34eeL+P2GiFgp07Wt18/rDgDkmzf2VyyGSrke48UBAMB/dOqX+gUAqF+oXwCgfqF+AQDqF+oXAOzOoH6pXwBAnkX9Ur8AAPUL9QsAjlm/ZkNF/QIA8upXZ6SUqzlVPj8AqF9kmvqzAwAA9YvM+vV+3hwAAKhfqF8AcNz69QXA2RJ/SILR5AAAAABJRU5ErkJggg==",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAtUlEQVR42u3YsQnCUBSG0YuQJlhJQNKKg2QD25QhOEAGyBbWTmKR0jEyynMCrcLD8M6FM8KFny/i+w0RkWBLbVOl9/MKACVbfuyvWA0GtjaPZ48HQOk69Qv1CwDUL9QvAFC/QP0CAPWLvZn6xuMBULpB/SKbY31Ir8fF4wFQslX9Iqv77eTxAFC/1C/ULwD4j/q1GAyoXwCQr351xgLqFwCoX6hfAKB+gfoFAOoX6hcA7K5+fQBYhY49Uw+EogAAAABJRU5ErkJggg==",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAt0lEQVR42u3YoQ3CUBSG0RsSDGkQBIMjDVtg6hGsUMEyaDQrdIGKSsboKA+JAvnSXM5Lzgh/7ssX8f31EVEgg8N+XV7PEwAswfTj/xWzw00Wt+vO4AFYik79Ir1msyrjozV4ANQvUL8AUL/UL9QvAFC/QP0CIJFe/UL9AoB6ZvUL9QsA1C9QvwD4z/o1OdyoXwBQr351jjaZqF8AqF9Q0eW8NXgA1C+oabgfDR4A9QvULwDUr897A4IGCXl0NfuQAAAAAElFTkSuQmCC",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAsUlEQVR42u3YsQmDUBSG0UtKCSkygQS3SGNvkRUssoy1dVZwgRSWGcNRnpUgAVMkKBHOg7PC/R9fxPKrIyIB3ztmh/RsL+n1KABg0n/4f8VgQOE399vZoQHgXal+gfoFgPoF6hcA6hegfgGgfoH6BcDu1OoXrKhrcocGgLlB/YIVVdeTQwOA+gXqFwD/Wr964wnqFwDb1a/SeIL6BYD6BeoXAOoXoH4BoH6B+gXA7urXCN0UhR2qdEvWAAAAAElFTkSuQmCC",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAuUlEQVR42u3YsQnCQBiG4R+7qGQBGxHBWlshpHeJTOEO1mLpCi5gkdIxMso5gWJ15OJz8Kzw/ccb8fl1EZGA8izns/S8btLrvgVgfPov/68YHDIo0+lYGziA8WrVL5igx2Vt4ADUL0D9AkD9AvULAPULUL8AJq1Tv0D9AiCfQf0C9QsA9QtQvwD+s371jhioXwDkq1+tIwbqFwDqF/CDZr8wcADqF5DT7bwycADqF5DLYVcZOIAC69cbxUwAbfpH3wwAAAAASUVORK5CYII=",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAqklEQVR42u3YsQmEQBRF0Z+abAMmBsLmpibmNmEV9rAFbGgLtmBoGZaiFaiIMiCcgdPCf8ON2H9dRKwAV4y/Yp2HEoB908H/KxZjAlzR1h+HFeBco34B6heA+gWoXwDqF4D6BaB+AeoXwOt06hegfgGks6hfwGOqb+awAqhfQEr/PndYAW7Ur8mYAOoXQLr61RgTQP0CUL8A9QtA/QJQvwDUL0D9Anhd/doAv5J8EfJzx+oAAAAASUVORK5CYII=",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAtUlEQVR42u3YoQ3CYBCG4TMIDIqEEEwFCR6LqWeJhiFQXYABkF2hK1QyRkdpJyjyh4PnkmeFL5c3YvmaiJgAMugf1fTqjgAZDG/+rxiNOpDB9bIx6EAmtfoFpPe8Hww6oH4BlHI+rQ06oH4BqF8A6hegfgF8g0b9AtQvgHJG9QtQvwDULwD1C/jP+jUYdUD9AihXv2qjDqhfAOoXgPoFqF8An9bedgYdUL8AStlvVwYd+In6NQMY5/dssYgTWAAAAABJRU5ErkJggg==",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAqElEQVR42u3YsQmDQBiG4b+xsA+EYBuwzwSOcmQIK9ewzCyWjuEoZoITPORAeA6eFf7veCPyL0XEDkDePHb7+nsDnLEc/L9ic1wB8j59a0iAEoP6BaB+AeoXgPoFqF8AqF+A+gWgfgG3k9QvAPULqGdTvwAKvR6NIQHUL4Capu/TkACX1q/FcQVQv4B69WtwXAHUL0D9AlC/APULQP0CUL8A1C/gdvXrD8ZpctmkflJ3AAAAAElFTkSuQmCC",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAuklEQVR42u3YsQnCQBiG4R8hhWIZkGAngr0TZJRgbW3lAtZi6SQWKR0jo5wTKKmOXHwOnhX+73gjvr8uIhIA0/O4bNP7uQfK1P/4f8XgyAFMz/GwNGBQtlb9AijM7dwYMFC/AMilqSsDBuoXADldTxsDBuoXAOoXMFKnfgGoX0A+g/oFoH4B6hcA6hf8Z/3qHTkA9QvIV79aRw5A/QLULwD1S/0C9QsA9QtQvwBma71apNd9Z8RghvXrAzZe7oCVUKtMAAAAAElFTkSuQmCC",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAr0lEQVR42u3YsQmDUBSG0UvARlIFIdhKBnGDrCDBMbKFtZNYWGYMR3mpXpk0xqBwHpwV7v/4Ij6/LiISAGTPxzW9xhuwzvzl/xWLYwNAVleF4YTfaNUvANQvUL8AUL9A/QJA/TKcoH4BoH7B4XTqFwDqF/zPon4BoH6B+gXAHvX3i+GEjevX7NgAkJ3LU5qGxnjChvWrdWwAUL9A/QJA/QL1CwD1C1C/AFC/4HD16w1wRGnUVz0DmAAAAABJRU5ErkJggg==",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAtklEQVR42u3YsQmDUBSG0YuQRqxCINgFySBukBVEMkYWSG3tClnAwjJjOIopUiflE57nwRnh8j++iN+vi4gVALb26M/re7xCLuY//69YHD0AW6tPB4NNblr1CwD1C9QvAPiqysJgo34BQEr329Fgo34BQMr6NQ2N0SYnnfoFgPoF6SzqFwDqF6hfAKB+sc/6NTt6ANQvSFe/WkcPgPoF6hcA6heoXwCgfoH6BUBGXs+L0WYX9esD4YbleDfjTwQAAAAASUVORK5CYII=",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAtElEQVR42u3YsQnCUBSG0YulBBEnkOAWadJYWVimTZFlUlu7ggukSOkYGeU5gVb6JLxz4Yxw4eeLeH99RCQAKNVwPaTn/QTfNn/YX7F4PgBKVW03abrVxgK/0KpfAKB+oX4BgPqF+gUA6heoXwCgfrE6vfoFAOoX+SzqFwCoX6hfAPB/3XlvKJC9fs2eD4CSPcajsUDW+tV6PABKdml2hgLqFwCoX6hfAKB+gfoFAOoXa6xfLxX1YLMV4J86AAAAAElFTkSuQmCC",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAArklEQVR42u3YsQnCUBSG0UtKkRSZQCRb2KS3yAopXMba2hWygMUrHSOjPCfQ8oIv58IZ4cLPF/H9loioAECu2zzU93OkXeXH/orNEwBAruOhq6/H2Uhp26R+AYD6hfoFAPulfqlfAECi66U3UNQvACDTej8ZKW1b1C8AUL/Is6lfAKB+oX4BgPrFPutX8QQAoH6RV78mDwAA6hfqFwCoX6hfAID6hfoFAOoXf1e/PjoF3HKHgXyuAAAAAElFTkSuQmCC",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAr0lEQVR42u3YoQ2DYBCG4bM1XaAhQTSpr8XguwRTVNcyQCWGAVgByRiMQicojr9p7rnk2eDElzfi+3URsQEAOTya87YMV4437+yvWD0jAOQx9bVxVEarfgEA6pf6BQCoX+oXAKB+oX4BAOrX3+nULwBA/SpnVb8AAPVL/QIA1K+c9Wv2jACQx/iqjKMf16/WIwJAHvfbyTBSvwCAkt7Pi3GkfgEA6pf6BQCoXxxUvz52qleqtAlWagAAAABJRU5ErkJggg==",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAr0lEQVR42u3YsQ2CYBCG4WuNiQvYUJhYQ2ti6F2CKdzBASxZwRX+kjEYBSeQCjDknkueDa748kb8vi4iJgCANT1up2noL5mUmf0Vo6cAANb2eVXZBlirfgEA6pf6BQCoX+oXAMDi7vVR/VK/AIAtvZ/nbAOsU78AgL9prods42tUvwAA9Uv9AgDUr5z1q3gKAED92q5+tR4CAFC/1C8AQP1SvwAA1C/1CwBQv3ZXv76Ch9NkSYaw/AAAAABJRU5ErkJggg==",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAApUlEQVR42u3YsQ2CUBSG0dtQ2JsQYktCzwSMQqytqVzAASiZ5ZWOwSgwgZYPfZybnAn+5uaL+HxjRGwAACXqu8v2XtojpC//V6zGAQBKNU+3ox6wQf0CANQv9QsAQP0CAFC/1C8AgL+rX6P6BQCoX/ms6hcAoH6pXwAA56xfyTgAQKlej+bn6tdgGACgVM21Ur8AAHJ63mv1CwBA/TIOAKB+ZatfO9H1Tm7Sa7vtAAAAAElFTkSuQmCC",
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAbklEQVR42u3YUQkAIBBEwY1mFJsaxSiaQL9EEOdgCuzX8ZL11SQDAICj2ub/SjcQAMBxRf0CAFC/AADULwAA1C8AgOdU9QsA4J6ufgEAqF8AAH/Wr2YgAIB79asYBwBA/QIAUL8AAFC/AACeq18TQm7BQ7C5Q9QAAAAASUVORK5CYII="
];
var MAX_SERVERS2 = 55;
var countryOf2 = (s) => /^[A-Z]{2} · (.+)$/.exec(s.label)?.[1] || (s.label === "Global" ? "Global" : null);
var nameOf = (s) => {
  const c = countryOf2(s), n = s.i + 1;
  return c ? [`${c}, servidor ${n}`, `${c}, server ${n}`] : [`Servidor ${n}`, `Server ${n}`];
};
var thousands = (n, sep) => String(n).replace(/\B(?=(\d{3})+$)/g, sep);
var many = (n, one, more) => `${thousands(n, ".")} ${n === 1 ? one : more}`;
var manyEn = (n, one, more) => `${thousands(n, ",")} ${n === 1 ? one : more}`;
function row2(ctx, s, c, here, most) {
  const tv = ctx.tv, W3 = tv ? 380 : 412, H3 = 88, key = `srv-${s.i}`;
  const [es, en] = nameOf(s);
  const at3 = (x, y, w, h) => place(x, y, w, h, 380, 82);
  const ink2 = here ? ON_GOLD : {};
  const k = c && most ? Math.min(20, Math.max(1, Math.round(20 * c.pelis / most))) : 0;
  const bar2 = here ? pic(BARS_ON[k], void 0, { h: 16, positioned: at3(62, 60, 304, 7) }) : art(`BAR_${k}`, "es", { positioned: at3(62, 60, 304, 7) });
  return scene(`row-${s.i}`, W3, H3, [
    press2(key, place(tv ? 0 : 16, 0, 380, 82, W3, H3), tap(ctx, key, "srv.pick", s.i), [
      box(here ? SOLID.gold : SOLID.row, 0, 0, 380, 82, 380, 82),
      ...s.flag ? [pic(`https://flagcdn.com/w80/${s.flag}.png`, "34:23", { positioned: at3(14, 30, 34, 23) })] : [],
      column(at3(62, c ? 14 : 30, here ? 214 : 304, 22), [txt(es, en, { style: tv ? "p" : "h4", bold: true, maxLines: 1 })], ink2),
      ...here ? [column(at3(266, c ? 15 : 31, 100, 20), [txt("Est\xE1s aqu\xED", "You're here", { style: tv ? "caption" : "label", bold: true, textAlign: "end", fill: true, maxLines: 1 })], ink2)] : [],
      ...c ? [
        column(at3(62, 36, 314, 20), [txt(
          `${many(c.pelis, "pel\xEDcula", "pel\xEDculas")}, ${many(c.sagas, "saga completa", "sagas completas")}`,
          `${manyEn(c.pelis, "movie", "movies")}, ${manyEn(c.sagas, "complete saga", "complete sagas")}`,
          { style: tv ? "caption" : "label", maxLines: 1 }
        )], ink2),
        bar2
      ] : []
    ], { radius: "small", ...tv && here ? { autofocus: true } : {} })
  ]);
}
var INTRO = [
  "El Inicio se arma de nuevo con lo que tenga el que elijas. Tu avance en los caminos no se pierde.",
  "Home is rebuilt with what the one you pick has. Your progress on the paths is kept."
];
var nextButton = (ctx, x, y, W3, H3, style, extra) => press2("next", place(x, y, 380, 50, W3, H3), tap(ctx, "next", "srv.next"), [
  art("BTN_GOLD_380", ctx.en ? "en" : "es", { positioned: ALL }),
  middle(place(16, 0, 348, 50, 380, 50), txt("Probar el siguiente", "Try the next one", { style, bold: true, maxLines: 1 }), ON_GOLD)
], { radius: "small", ...extra });
function tvServers(ctx, list5, current2, most) {
  const W3 = 960, H3 = 540, lang5 = ctx.en ? "en" : "es";
  const here = list5.some(({ s }) => s.i === current2);
  return screen({ type: "Stack", key: "servers", children: [
    pic(CLEAR, "16:9"),
    pic(SOLID.sheet, "9:16", { positioned: ALL }),
    backButton(ctx, 40, W3, H3, 48),
    art("L_SERVER", lang5, { positioned: place(48, 108, ART2.L_SERVER.w, ART2.L_SERVER.h, W3, H3) }),
    column(place(48, 156, 380, 64, W3, H3), [txt(...INTRO, { style: "caption", maxLines: 3 })]),
    nextButton(ctx, 48, 236, W3, H3, "label", here ? {} : { autofocus: true }),
    { type: "ListView", key: "srv-list", positioned: place(452, 0, 460, H3, W3, H3), items: [
      space("srv-top", 32),
      ...list5.map(({ s, c }) => framed(row2(ctx, s, c, s.i === current2, most))),
      space("srv-end", 32)
    ] }
  ] });
}
function servidoresView(ctx, { current: current2, items }, countsFor2) {
  const lang5 = ctx.en ? "en" : "es";
  const list5 = items.slice(0, MAX_SERVERS2).map((s) => ({ s, c: countsFor2(s.i) }));
  const most = Math.max(0, ...list5.map((x) => x.c?.pelis || 0));
  if (ctx.tv) return tvServers(ctx, list5, current2, most);
  const top = ctx.insets?.top || 0;
  const W3 = 412, H3 = 306 + top;
  const first = readTorneo()?.estrenos[0], photo = first?.art ? imgUrl(first.art) : first?.poster;
  const head = scene("srv-head", W3, H3, [
    ...photo ? [box(photo, 0, 0, W3, 130 + top, W3, H3, { focus: "top", opacity: 0.4 })] : [],
    art("SHEET_SERVER", lang5, { focus: "top", positioned: place(0, 72 + top, W3, 234, W3, H3) }),
    backButton(ctx, 14 + top, W3, H3),
    // la X la pone Kino
    art("L_SERVER", lang5, { positioned: place(16, 128 + top, ART2.L_SERVER.w, ART2.L_SERVER.h, W3, H3) }),
    column(place(16, 170 + top, 380, 56, W3, H3), [txt(...INTRO, { style: "label", maxLines: 3 })]),
    nextButton(ctx, 16, 226 + top, W3, H3, "h4", {})
  ]);
  return screen({ type: "Stack", key: "servers", children: [
    pic(SOLID.sheet, "9:16", { positioned: ALL }),
    { type: "ListView", key: "srv-list", positioned: FILL3, items: [
      framed(head),
      ...list5.map(({ s, c }) => framed(row2(ctx, s, c, s.i === current2, most))),
      space("srv-end", (ctx.insets?.bottom || 0) + 32)
    ] }
  ] });
}

// src/ui/acceso.js
var PIN_OFF = { type: "AlertDialog", key: "pin-off", title: "Vegeta TV" };
var CLOSE3 = { ui: [{ open: PIN_OFF.key }, { close: PIN_OFF.key }] };
var W2 = 306;
var H2 = 62;
var pinDialog = () => ({
  title: "Agrega Vegeta TV a tu pantalla de inicio",
  titleEn: "Add Vegeta TV to your home screen",
  body: [
    { type: "Row", key: "pin-what", gap: 12, crossAxisAlignment: "center", children: [
      pic(LOGO_DATA, "1:1", { key: "pin-logo", w: 64 }),
      txt("\xC1brelo de un toque, sin buscarlo en Kino.", "Open it with one tap, without looking for it in Kino.", { key: "pin-text", style: "p", flex: 1 })
    ] },
    scene("pin-buttons", W2, H2, [
      // El `go` va en el botón: la respuesta de un evento espera a lo que esté cargando, y Kino la descarta a los 5 s.
      button({}, "pin-yes", place(0, 16, 176, 46, W2, H2), "BTN_GOLD_176", { ...CLOSE3, go: { addShortcut: true } }, ["Agregar", "Add"]),
      button({}, "pin-no", place(184, 16, 122, 46, W2, H2), "BTN_DARK_122", CLOSE3, ["Ahora no", "Not now"])
    ], { maxWidth: 320 })
  ]
});

// src/screen.js
var VIEWS = { torneoPhone, torneoMas, torneoTv, caminoView, albumView, servidoresView };
var NODE_BUDGET2 = 590;
var RETRY_MS = 3 * 60 * 1e3;
var TORNEO_STATE = () => ({ tPick: 0, tCard: 0, tFight: 0, tDuel: { a: 0, b: 1, next: 2, win: -1 }, tAnime: null, tChannel: -1, aTab: "temas" });
var dbgUrl = (u) => {
  try {
    const m = /^https?:\/\/([^\/?#]+)([^?#]*)(\?[^#]*)?/.exec(String(u));
    if (!m) return "?";
    const host2 = m[1].replace(/^[^@]*@/, "");
    if (host2 === "raw.githubusercontent.com") return host2 + m[2];
    const seg0 = m[2].split("/").filter(Boolean)[0] || "";
    const seg = /^(player_api\.php|get\.php|panel_api\.php|xmltv\.php|enigma2\.php|movie|series|live|timeshift)$/.test(seg0) ? seg0 : "*";
    const act = /[?&]action=([a-z_]+)/.exec(m[3] || "");
    return host2 + "/" + seg + (act ? "?action=" + act[1] : "");
  } catch (_) {
    return "?";
  }
};
try {
  if (!globalThis.__uhdDbgFetch && kino && typeof kino.fetch === "function") {
    globalThis.__uhdDbgFetch = true;
    const origFetch = kino.fetch;
    kino.fetch = async function(u, o) {
      const t = Date.now();
      try {
        const r = await origFetch.call(kino, u, o);
        console.log("[dbg] http " + dbgUrl(u) + " -> " + (r && r.status) + " " + (Date.now() - t) + "ms");
        return r;
      } catch (e) {
        console.log("[dbg] http " + dbgUrl(u) + " -> EXC " + (e && e.code || e && e.message) + " " + (Date.now() - t) + "ms");
        throw e;
      }
    };
  }
} catch (_) {
}
var TAB_KEY = "browseTab";
var PIN_KEY = "pin1";
var LANG_KEY = "browseLang";
var HIST_KEY = "searchHist:v1";
var HIST_MAX = 24;
var HIST_MAX_BYTES = 10 * 1024 - 100;
var CHANNELS_CAP = 60;
var RAILS_PER_TAB = 12;
var RAIL_ITEMS = 20;
var FEATURED = 6;
var SCREEN_ROUTES = ["main", "search", "live", "settings", "path", "album", "servers"];
var memo2 = /* @__PURE__ */ new Map();
var liveChans = /* @__PURE__ */ new Map();
var homePlan = /* @__PURE__ */ new Map();
var homeRails = /* @__PURE__ */ new Map();
var homeSlides = /* @__PURE__ */ new Map();
var homeHeroDone = /* @__PURE__ */ new Set();
var homeFeedData = /* @__PURE__ */ new Map();
var homeFeedTried = /* @__PURE__ */ new Set();
var liveFeedData = null;
var liveFeedTried = false;
var homeLangsList = null;
var countryCards = null;
var recentCards = null;
var matchList = null;
var torneoTried = null;
var caminosTried = null;
var caminosKey = null;
var liveCats2 = null;
var found = null;
var liveFound = null;
var MATCH_MS = 5 * 60 * 1e3;
var matchHits = /* @__PURE__ */ new Map();
var pickServers = null;
var cacheKey = null;
var mustRefetch = false;
var raceTried = false;
var deferred = /* @__PURE__ */ new Set();
var autoPickTried = false;
var pickedNow = false;
var SRVS_RETRY_MS = 30 * 60 * 1e3;
var srvsRetryAt = 0;
var SRVCHOSEN_KEY2 = "srvChosen:v1";
var markServerChosen = () => {
  try {
    put(SRVCHOSEN_KEY2, "1");
  } catch (_) {
  }
};
function serverChosen() {
  let flag = null;
  try {
    flag = kino.storage.get(SRVCHOSEN_KEY2);
  } catch (_) {
    flag = null;
  }
  if (flag === "1") return true;
  if (!hasChosenServer()) return false;
  markServerChosen();
  return true;
}
var drawn = null;
function resetCaches() {
  drawn = null;
  memo2.clear();
  liveChans.clear();
  homePlan.clear();
  homeRails.clear();
  homeSlides.clear();
  homeHeroDone.clear();
  homeFeedData.clear();
  homeFeedTried.clear();
  liveFeedData = null;
  liveFeedTried = false;
  homeLangsList = null;
  countryCards = null;
  recentCards = null;
  torneoTried = null;
  caminosTried = null;
  caminosKey = null;
  resetTorneo();
  liveCats2 = null;
  found = null;
  liveFound = null;
  matchHits.clear();
  onlyCat.clear();
}
function forgetTries() {
  torneoTried = null;
  if (!serverChosen()) {
    raceTried = false;
    autoPickTried = false;
    pickServers = null;
    deferred.clear();
  }
  for (const [lang5, m] of homeRails) if (![...m.values()].some(Boolean)) {
    homeRails.delete(lang5);
    homePlan.delete(lang5);
    homeHeroDone.delete(lang5);
  }
  for (const [lang5, plan] of homePlan) if (!plan.length) homePlan.delete(lang5);
  for (const lang5 of homeFeedTried) if (!homeFeedData.has(lang5) && !homeRails.has(lang5)) homeFeedTried.delete(lang5);
}
var HOME_SNAP_PREFIX = "homeSnap:";
var SNAP_V = 3;
var SNAP_MAX = 6 * 1024 - 100;
var slimCard = (c) => ({ id: c.id, ref: c.ref, title: c.title, ...c.kind ? { kind: c.kind } : {}, ...c.poster ? { poster: c.poster } : {}, ...c.adult === true ? { adult: true } : {} });
var snapKey = (tab, lang5) => HOME_SNAP_PREFIX + "v" + SNAP_V + ":" + serverKey() + ":" + tab + ":" + (lang5 || "-");
var slimRail = (r, per) => ({ id: r.id, title: r.title, ref: r.ref, items: (r.items || []).slice(0, per).map(slimCard) });
function writeTabSnap(tab, lang5, slides, rails) {
  try {
    if (movedServer()) return;
    if (!rails || !rails.length) return;
    for (const maxRails of [rails.length, 10, 8, 6, 4, 3]) {
      for (let per = 10; per >= 5; per -= 2) {
        const slim4 = { v: SNAP_V, slides: (slides || []).slice(0, FEATURED).map(slimCard), rails: rails.slice(0, maxRails).map((r) => slimRail(r, per)) };
        const text3 = JSON.stringify(slim4);
        if (jsonSize(text3) <= SNAP_MAX) {
          put(snapKey(tab, lang5), text3);
          return;
        }
      }
    }
  } catch (_) {
  }
}
function readSnap(tab, lang5) {
  try {
    const o = JSON.parse(kino.storage.get(snapKey(tab, lang5)) || "null");
    return o && o.v === SNAP_V && Array.isArray(o.rails) && o.rails.length ? o : null;
  } catch (_) {
    return null;
  }
}
function writeHomeSnap(lang5) {
  const m = homeRails.get(lang5);
  if (!m) return;
  const plan = homePlan.get(lang5) || [];
  const rails = plan.map((p) => m.get(`${p.kind}:${p.id}`)).filter((e) => e && e.card).map((e) => e.card);
  writeTabSnap("home", lang5, homeSlides.get(lang5) || [], rails);
}
var readHomeSnap = (lang5) => readSnap("home", lang5);
var movedServer = () => !!cacheKey && serverKey() !== cacheKey;
function syncServer() {
  const key = serverKey();
  if (cacheKey === null || cacheKey === "") {
    cacheKey = key;
    return;
  }
  if (key !== cacheKey) {
    resetCaches();
    cacheKey = key;
  }
}
var langOf = (ev) => ev && ev.lang === "en" ? "en" : "es";
var matchOf = (route) => {
  const m = route && (route.params && route.params.match || route.args && route.args.match);
  return m && typeof m.home === "string" && typeof m.away === "string" ? m : null;
};
var matchKey = (m) => [serverKey(), m.home, m.away, m.date].join("|");
var matchHit = (m) => {
  const h = matchHits.get(matchKey(m));
  return h && Date.now() - h.at < MATCH_MS ? h : null;
};
var getStored = (k) => {
  try {
    return kino.storage.get(k) || null;
  } catch (_) {
    return null;
  }
};
var setStored = (k, v) => {
  put(k, v);
};
var storedTab = () => {
  const t = getStored(TAB_KEY);
  return TAB_IDS.includes(t) ? t : null;
};
var wantedLang = (state) => isLang(state.lang) ? state.lang : isLang(getStored(LANG_KEY)) ? getStored(LANG_KEY) : LANG_ORDER[0];
var histKey = () => HIST_KEY + ":" + serverKey();
function readHistory() {
  try {
    const o = JSON.parse(kino.storage.get(histKey()) || "null");
    return o && o.v === 1 && Array.isArray(o.e) ? o.e.filter((c) => c && typeof c.id === "string" && typeof c.ref === "string").slice(0, HIST_MAX) : [];
  } catch (_) {
    return [];
  }
}
function rememberFound(cards2) {
  try {
    const slimmed = cards2.filter((c) => c.adult !== true).slice(0, 12).map(({ id, ref, title: title2, kind, poster: poster3 }) => ({ id, ref, title: title2, kind, ...poster3 ? { poster: poster3 } : {} }));
    const ids = new Set(slimmed.map((c) => c.id));
    let e = [...slimmed, ...readHistory().filter((c) => !ids.has(c.id))].slice(0, HIST_MAX);
    let text3 = JSON.stringify({ v: 1, e });
    while (jsonSize(text3) > HIST_MAX_BYTES && e.length > 1) {
      e = e.slice(0, -1);
      text3 = JSON.stringify({ v: 1, e });
    }
    put(histKey(), text3);
  } catch (_) {
  }
}
var railCards = (rails) => rails.map((r) => ({ id: r.id, title: r.title, ref: r.ref, items: r.items.map(cardOf) }));
var channelCard2 = (i) => ({ id: i.id, ref: i.ref, title: i.title, kind: "live", poster: i.logo, ...i.adult ? { adult: true } : {} });
async function loadVodTab(tab, lang5, { home: home3 = false, offset = 0 } = {}) {
  const kind = tab === "movies" ? "vod" : "series";
  const maxRails = home3 ? tab === "movies" ? 7 : 4 : RAILS_PER_TAB;
  const info2 = await loadRailsInfo(kind, maxRails, RAIL_ITEMS, { lang: lang5, home: home3, offset });
  const wantFeatured = home3 && tab === "series" ? 0 : FEATURED;
  const featured2 = info2.rails.flatMap((r) => r.items).filter((i) => i.overview).slice(0, wantFeatured);
  if (featured2.length) await enrichFeatured(kind, featured2, wantFeatured);
  const rails = info2.rails.map((r) => ({ ...r, items: r.items.map(withFicha) }));
  const key = `${home3 ? "home-" : ""}${tab}:${lang5}`;
  const prev = offset > 0 ? memo2.get(key) : null;
  const have = new Set(prev ? prev.rails.map((r) => r.id) : []);
  const fresh = railCards(rails).filter((r) => !have.has(r.id));
  memo2.set(key, { slides: prev ? prev.slides : slidesOf(rails), rails: prev ? [...prev.rails, ...fresh] : fresh, langs: info2.langs, lang: info2.lang, partial: info2.failed > 0, hasMore: !home3 && !!info2.hasMore, next: info2.next, cats: prev ? prev.cats : info2.cats });
}
var HOME_MOVIES = 7;
var HOME_SERIES = 4;
async function loadHomeFeed(lang5, opts) {
  homeFeedTried.add(lang5);
  let feed = null;
  try {
    feed = await fetchHomeFeed(serverKey(), lang5, opts);
  } catch (_) {
    feed = null;
  }
  if (!feed || !feed.rows.length) return;
  const key = feed.lang && isLang(feed.lang) ? feed.lang : lang5;
  const entry = { slides: feed.slides || [], rows: feed.rows, langs: feed.langs || [], movies: feed.movies || null, series: feed.series || null };
  homeFeedData.set(key, entry);
  console.log("[dbg] feed ok wanted=" + lang5 + " feed.lang=" + feed.lang + " storedUnder=" + key + (key !== lang5 ? " MISMATCH(wanted!=feed)" : "") + " movies=" + (feed.movies ? feed.movies.rows.length : 0));
  if (Array.isArray(feed.langs) && feed.langs.length) homeLangsList = feed.langs;
  writeTabSnap("home", key, feed.slides, feed.rows);
  if (feed.movies) writeTabSnap("movies", key, feed.movies.slides, feed.movies.rows);
  if (feed.series) writeTabSnap("series", key, feed.series.slides, feed.series.rows);
}
async function loadLiveFeed(opts) {
  liveFeedTried = true;
  let f = null;
  try {
    f = await fetchLiveFeed(serverKey(), opts);
  } catch (_) {
    f = null;
  }
  if (!f || !f.rails || !f.rails.length) return;
  const rails = cleanRails(f.rails, langNow());
  liveFeedData = { slides: [], rails, langs: [], lang: null, partial: false };
  writeTabSnap("live", "-", [], rails);
}
async function loadHomePlan(lang5) {
  const [mv, sr] = await Promise.all([
    homeRailPlan("vod", HOME_MOVIES, lang5).catch(() => ({ cats: [] })),
    homeRailPlan("series", HOME_SERIES, lang5).catch(() => ({ cats: [] }))
  ]);
  const plan = [
    ...mv.cats.map((c) => ({ kind: "movies", id: c.id, title: c.title })),
    ...sr.cats.map((c) => ({ kind: "series", id: c.id, title: c.title }))
  ];
  homePlan.set(lang5, plan);
  if (Array.isArray(mv.langs) && mv.langs.length) homeLangsList = mv.langs;
  if (!homeRails.has(lang5)) homeRails.set(lang5, /* @__PURE__ */ new Map());
}
async function loadHomeRail(kindTab, lang5, catId) {
  const kind = kindTab === "movies" ? "vod" : "series";
  const rail2 = await oneRail(kind, catId, RAIL_ITEMS, lang5);
  if (!homeRails.has(lang5)) homeRails.set(lang5, /* @__PURE__ */ new Map());
  const slot = `${kindTab}:${catId}`;
  if (!rail2 || !rail2.items || !rail2.items.length) {
    homeRails.get(lang5).set(slot, null);
    return;
  }
  const full = { ...rail2, items: rail2.items.map(withFicha) };
  homeRails.get(lang5).set(slot, { rail: full, card: railCards([full])[0] });
  writeHomeSnap(lang5);
}
async function loadHomeHero(lang5) {
  const m = homeRails.get(lang5);
  if (!m) return;
  const plan = homePlan.get(lang5) || [];
  const loaded = plan.map((p) => m.get(`${p.kind}:${p.id}`)).filter((e) => e && e.rail);
  const oneEachVod = loaded.filter((e) => e.rail.id.startsWith("vod-")).map((e) => e.rail.items[0]).filter(Boolean);
  const oneEachSr = loaded.filter((e) => e.rail.id.startsWith("series-")).map((e) => e.rail.items[0]).filter(Boolean);
  if (oneEachVod.length) await enrichFeatured("vod", oneEachVod, 10).catch(() => {
  });
  if (oneEachSr.length) await enrichFeatured("series", oneEachSr, 6).catch(() => {
  });
  const slides = [];
  for (const p of plan) {
    const e = m.get(`${p.kind}:${p.id}`);
    if (!e || !e.rail) continue;
    const refreshed = { ...e.rail, items: e.rail.items.map(withFicha) };
    for (const s of slidesOf([refreshed])) if (slides.length < FEATURED && !slides.some((x) => x.id === s.id)) slides.push(s);
  }
  if (slides.length) {
    homeSlides.set(lang5, slides);
    writeHomeSnap(lang5);
  }
}
async function loadLiveTab() {
  const cats = (await liveCategories()).slice(0, RAILS_PER_TAB);
  let failed = 0;
  const rails = [];
  const results = [];
  for (let i = 0; i < cats.length; i += 3) {
    results.push(...await Promise.all(cats.slice(i, i + 3).map(async (c) => {
      try {
        return { c, page: await liveChannels({ categoryId: c.id }) };
      } catch (_) {
        failed++;
        return null;
      }
    })));
  }
  for (const r of results) {
    if (!r) continue;
    const items = r.page.items.slice(0, RAIL_ITEMS).map(channelCard2);
    if (items.length) rails.push({ id: "lcat-" + r.c.id, title: r.c.title, ref: "lcat:" + r.c.id, items });
  }
  if (!rails.length && failed) throw new Error("live");
  memo2.set("live", { slides: [], rails: railCards(rails), langs: [], lang: null, partial: failed > 0 });
}
async function loadRecent() {
  const key = serverKey();
  const out = [];
  const seen = /* @__PURE__ */ new Map();
  let lookups = 0;
  for (const e of recentEntriesAll()) {
    let card5 = e.card;
    if (!card5 && e.srv === key && lookups < 6) {
      lookups++;
      try {
        const item = await vodInfoItem(e.id);
        card5 = item ? cardOf(item) : null;
        if (card5) rememberCard(key, e.id, card5);
      } catch (_) {
        card5 = null;
      }
    }
    if (!card5 || card5.adult && !showAdult()) continue;
    const dk = findKey(card5.title), tmdb = card5.ids && card5.ids.tmdb || 0, listed = seen.get(dk);
    if (!dk || listed && (!tmdb || listed.has(0) || listed.has(tmdb))) continue;
    let ref = card5.ref;
    if (e.srv !== key) {
      const ix = idxRefFor(card5.kind, card5.title, card5.year);
      if (!ix) continue;
      ref = ix;
    }
    seen.set(dk, (listed || /* @__PURE__ */ new Set()).add(tmdb));
    out.push(ref === card5.ref ? card5 : { ...card5, ref });
    if (out.length >= 12) break;
  }
  recentCards = out;
}
var countryOn = () => homeCountry() !== "none";
function feedTabFor(tab, lang5) {
  const f = homeFeedData.get(lang5);
  if (!f) return null;
  const t = tab === "movies" ? f.movies : tab === "series" ? f.series : null;
  return t && Array.isArray(t.rows) && t.rows.length ? t : null;
}
var FEED_LIST_TIMEOUT_MS = 2500;
async function race(opts) {
  const lang5 = opts && opts.lang || LANG_ORDER[0];
  const feeds = () => publishedFeeds({ timeoutMs: FEED_LIST_TIMEOUT_MS }).then((paths) => paths ? (key) => hasHomeFeed(paths, key, lang5) : null);
  const r = await raceFirstServer({ ...opts, feeds }).catch(() => ({ ok: false }));
  if (r && r.late && !deferred.has("race")) {
    deferred.add("race");
    return;
  }
  raceTried = true;
  if (r && r.ok) {
    pickedNow = !r.kept;
    markServerChosen();
    cacheKey = serverKey();
  }
}
async function autoPick(opts) {
  const r = await autoPickServer(opts).catch(() => ({ ok: false }));
  if (r && r.late && !deferred.has("autopick")) {
    deferred.add("autopick");
    return;
  }
  autoPickTried = true;
  if (r && r.ok) {
    markServerChosen();
    cacheKey = serverKey();
  }
}
var dailyHealth = () => panelsStale() ? ["panels"] : [];
var checkKind = (unit) => unit === "panels" || panelsStale() ? "full" : "live";
var SRVS = "srvs";
function unitsFor(tab, lang5) {
  if (!serverChosen()) return raceTried ? ["health", "autopick", "pick"] : ["race"];
  const hBefore = pickedNow ? [] : ["hcheck"];
  const hAfter = [SRVS, "health", ...dailyHealth()];
  if (tab === "home" && readTorneo()) return ["torneo", "recent", "sports", "caminos", SRVS, "index", ...dailyHealth()];
  if (tab === "home") {
    if (homeFeedData.has(lang5)) return ["torneo", `hfeed:${lang5}`, ...countryOn() ? ["country"] : [], "recent", "sports", SRVS, "index", ...dailyHealth()];
    const plan = homePlan.get(lang5) || [];
    const railUnits = plan.map((p) => `hrail:${p.kind}:${lang5}:${p.id}`);
    const heroUnit = railUnits.length ? [`hhero:${lang5}`] : [];
    return ["torneo", `hfeed:${lang5}`, ...hBefore, `hplan:${lang5}`, ...railUnits, ...heroUnit, ...countryOn() ? ["country"] : [], "recent", "sports", SRVS, "index", "health", ...dailyHealth()];
  }
  if (tab === "movies" || tab === "series") {
    if (feedTabFor(tab, lang5)) return [`hfeed:${lang5}`, SRVS, ...dailyHealth()];
    if (!homeFeedTried.has(lang5)) return [`hfeed:${lang5}`, ...hBefore, `tab:${tab}:${lang5}`, ...hAfter];
    return [...hBefore, `tab:${tab}:${lang5}`, ...hAfter];
  }
  if (tab === "live") {
    if (liveFeedData) return ["lfeed", SRVS, ...dailyHealth()];
    if (!liveFeedTried) return ["lfeed", ...hBefore, "tab:live", ...hAfter];
    return [...hBefore, "tab:live", ...hAfter];
  }
  return [...hBefore, `tab:${tab}:${lang5}`, ...hAfter];
}
function memoKey(unit) {
  const [prefix, tab, lang5] = unit.split(":");
  if (tab === "live") return "live";
  return prefix === "home" ? `home-${tab}:${lang5}` : `${tab}:${lang5}`;
}
function isDone(unit) {
  if (unit === "sports") return matchList !== null;
  if (unit === "torneo") return torneoTried === serverKey();
  if (unit === "caminos") return caminosTried === serverKey();
  if (unit === "country") return countryCards !== null;
  if (unit === "recent") return recentCards !== null;
  if (unit === "index") return !indexNeeded();
  if (unit === "health") return healthReady();
  if (unit === "hcheck") return activeConfirmed();
  if (unit === "panels") return !panelsStale();
  if (unit === SRVS) return Date.now() < srvsRetryAt || serverListFresh();
  if (unit === "race") return raceTried;
  if (unit === "autopick") return autoPickTried;
  if (unit === "pick") return pickServers !== null;
  if (unit === "lfeed") return liveFeedTried;
  if (unit.startsWith("hfeed:")) return homeFeedTried.has(unit.slice("hfeed:".length));
  if (unit.startsWith("hplan:")) return homePlan.has(unit.slice("hplan:".length));
  if (unit.startsWith("hhero:")) return homeHeroDone.has(unit.slice("hhero:".length));
  if (unit.startsWith("hrail:")) {
    const [, kind, lang5, id] = unit.split(":");
    const m = homeRails.get(lang5);
    return !!m && m.has(`${kind}:${id}`);
  }
  return memo2.has(memoKey(unit));
}
function pendingUnit(state, tab) {
  const failed = state.failed || {};
  const lang5 = wantedLang(state);
  return unitsFor(tab, lang5).find((u) => !isDone(u) && !failed[u]) || null;
}
async function runUnit(unit, opts) {
  const until = opts && opts.until || 0;
  if (unit === "sports") {
    matchList = await fetchMatches();
  } else if (unit === "country") {
    const row3 = await countryRow(20);
    countryCards = row3 ? row3.items.map(cardOf) : [];
  } else if (unit === "torneo") {
    torneoTried = serverKey();
    await refreshTorneo({ force: mustRefetch, ...until ? { timeoutMs: Math.max(1e3, until - Date.now()) } : {} });
    mustRefetch = false;
  } else if (unit === "caminos") {
    const key = caminosTried = serverKey();
    if (await loadCaminos()) caminosKey = key;
  } else if (unit === "recent") await loadRecent();
  else if (unit === "index") {
    const out = await indexStep({ budgetMs: INDEX_STEP_MS });
    console.log("[dbg] index step -> " + out);
    if (out === "error" || out === "wait") throw new Error("\xEDndice: " + out);
  } else if (unit === "health" && !serverChosen()) {
    const n = await healthCheck(until ? { until: until - FIRST_FEED_RESERVE_MS } : {});
    console.log("[dbg] health online=" + n);
  } else if (unit === "health" || unit === "hcheck" || unit === "panels") {
    const out = await healthStep({ kind: checkKind(unit) });
    console.log("[dbg] " + unit + " step -> " + out);
    if (out === "failed") throw new Error("health");
    if (out === "done") pickedNow = false;
  } else if (unit === SRVS) {
    if (!await renewServerList()) srvsRetryAt = Date.now() + SRVS_RETRY_MS;
  } else if (unit === "race") await race(opts);
  else if (unit === "autopick") await autoPick(opts);
  else if (unit === "pick") pickServers = await serverList();
  else if (unit === "lfeed") await loadLiveFeed(opts);
  else if (unit.startsWith("hfeed:")) await loadHomeFeed(unit.slice("hfeed:".length), opts);
  else if (unit.startsWith("hplan:")) await loadHomePlan(unit.slice("hplan:".length));
  else if (unit.startsWith("hhero:")) {
    await loadHomeHero(unit.slice("hhero:".length));
    homeHeroDone.add(unit.slice("hhero:".length));
  } else if (unit.startsWith("hrail:")) {
    const [, kind, lang5, id] = unit.split(":");
    await loadHomeRail(kind, lang5, id);
  } else {
    const [prefix, tab, lang5] = unit.split(":");
    if (tab === "live") await loadLiveTab();
    else await loadVodTab(tab, lang5, { home: prefix === "home" });
  }
}
function tabData(tab, lang5, state = {}, seed = 0) {
  if (tab === "live") {
    if (liveFeedData) return liveFeedData;
    const m2 = memo2.get("live");
    if (m2) return m2;
    const snap3 = readSnap("live", "-");
    return snap3 ? { slides: [], rails: cleanRails(snap3.rails, langNow()), langs: [], lang: null, partial: false, stale: true } : null;
  }
  if (tab !== "home") {
    const feedTab = feedTabFor(tab, lang5);
    const fromFeed = feedTab ? { slides: (feedTab.slides || []).slice(0, FEATURED), rails: feedTab.rows, cats: feedTab.cats || [], langs: homeLangsList, lang: lang5, partial: false, hasMore: false } : null;
    const snap3 = !memo2.get(`${tab}:${lang5}`) && !fromFeed ? readSnap(tab, lang5) : null;
    const fromSnap = snap3 ? { slides: (snap3.slides || []).slice(0, FEATURED), rails: snap3.rails, cats: [], langs: homeLangsList, lang: lang5, partial: false, hasMore: false, stale: true } : null;
    const base = memo2.get(`${tab}:${lang5}`) || fromFeed || fromSnap;
    const one = base && state.cat ? onlyCat.get(`${tab}:${lang5}:${state.cat}`) : null;
    return one ? { ...base, rails: one.rails, hasMore: false, catSel: state.cat } : base ? { ...base, catSel: "" } : null;
  }
  const rnd = (rows2) => randomizeHome(rows2, seed);
  const mix = (slides) => shuffleSeeded((slides || []).slice(0, FEATURED), seed);
  const feed = homeFeedData.get(lang5);
  if (feed) return { slides: mix(feed.slides), rails: rnd(feed.rows), langs: homeLangsList || feed.langs, lang: lang5, partial: false };
  const plan = homePlan.get(lang5) || [];
  const m = homeRails.get(lang5);
  const freshRails = m ? plan.map((p) => m.get(`${p.kind}:${p.id}`)).filter((e) => e && e.card).map((e) => e.card) : [];
  const allDone = homePlan.has(lang5) && plan.length > 0 && m && m.size >= plan.length;
  const fresh = () => ({ slides: mix(homeSlides.get(lang5)), rails: rnd(freshRails), langs: homeLangsList, lang: lang5, partial: false });
  const snap2 = readHomeSnap(lang5);
  if (snap2 && !allDone) return { slides: mix(snap2.slides), rails: rnd(snap2.rails), langs: homeLangsList, lang: lang5, partial: false, stale: true };
  if (freshRails.length) return fresh();
  if (snap2) return { slides: mix(snap2.slides), rails: rnd(snap2.rails), langs: homeLangsList, lang: lang5, partial: false, stale: true };
  return null;
}
var tabOf2 = (state, route) => {
  const a = route && route.args && typeof route.args === "object" ? route.args : {};
  return TAB_IDS.includes(state.tab) ? state.tab : TAB_IDS.includes(a.tab) ? a.tab : storedTab() || TAB_IDS[0];
};
function sinTitulos(c, failed, timer) {
  const vctx = viewCtx(c);
  const tree = failed ? vctx.tv ? errorTv(vctx) : errorPhone(vctx) : vctx.tv ? cargandoTv(vctx) : cargandoPhone(vctx);
  return { ...tree, ...timer };
}
var TICK = { every: { ms: POLL_MS, event: "tick" } };
var LATER = { every: { ms: RETRY_MS, event: "hrefresh" } };
function rowsData(lang5, state) {
  const id = serverKey() + "|" + lang5;
  const kept = drawn?.id === id ? drawn : null;
  const seed = kept ? kept.seed : newHomeSeed();
  const data = tabData("home", lang5, state, seed);
  const now = data ? filasTorneo({ key: serverKey(), slides: data.slides, rails: data.rails, recent: recentCards || [], country: countryCards || [], langs: data.langs || [], lang: data.lang }) : null;
  if (!now) return null;
  drawn = { id, seed, data: keepShown(kept?.data, now), opened: !!(kept?.opened || state.drawn) };
  return drawn.data;
}
var bringsRows = (unit) => unit === "torneo" || unit === "hcheck" || /^(hfeed|hplan|hrail):/.test(unit);
function homeView(c, state) {
  const file = readTorneo();
  const data = file || rowsData(wantedLang(state), state);
  if (data) return torneoScreen(c, data, state);
  const unit = pendingUnit(state, "home");
  const waiting = unit !== null && bringsRows(unit);
  return tgDecorate(sinTitulos(c, !waiting, unit !== null ? TICK : LATER), c);
}
var dbgLastView = "";
function mainView(ctx) {
  const state = ctx.state || {};
  if (!serverChosen()) {
    const f = state.failed || {};
    if (!raceTried || !healthReady() && !f.health || !autoPickTried && !f.autopick) return sinTitulos(ctx, false, TICK);
    if (!pickServers) return sinTitulos(ctx, !!f.pick, f.pick ? LATER : TICK);
    return firstPickView({ servers: pickServers });
  }
  const tab = tabOf2(state, ctx.route);
  if (tab === "home") return homeView(ctx, state);
  const lang5 = wantedLang(state);
  const data = tabData(tab, lang5, state);
  {
    const sig = tab + "|" + lang5 + "|" + (data ? data.stale ? "snap" : "data:" + (data.rails || []).length : "null") + "|" + (homeFeedData.has(lang5) ? "feed" : "nofeed");
    if (sig !== dbgLastView) {
      dbgLastView = sig;
      console.log("[dbg] view tab=" + tab + " lang=" + lang5 + " data=" + (data ? data.stale ? "SNAPSHOT" : "rails=" + (data.rails || []).length : "NULL(skeleton)") + " feedForLang=" + homeFeedData.has(lang5) + " movieFeedTab=" + !!feedTabFor("movies", lang5));
    }
  }
  if (!data && !pickedNow && unitsFor(tab, lang5).includes("hcheck") && !isDone("hcheck") && !(state.failed && state.failed.hcheck)) return tgDecorate(verifyingView({ device: ctx.device }), ctx);
  const failed = unitsFor(tab, lang5).some((u) => state.failed && state.failed[u]);
  return tgDecorate(browseView({
    tab,
    data,
    loading: pendingUnit(state, tab) !== null,
    failed: !data && failed,
    // Con una pestaña del feed a la vista (Películas/Series), se re-baja cada 30 min por si el Action publicó uno nuevo.
    refresh: tab !== "live" && homeFeedData.has(lang5),
    device: ctx.device,
    caps: ctx.caps,
    insets: ctx.insets,
    from: state.from
  }), ctx);
}
function viewCtx(c) {
  let video = false;
  try {
    video = kino.screen.widgets.includes("video");
  } catch (_) {
    video = false;
  }
  return {
    en: c.lang === "en",
    tv: c.device === "tv",
    insets: phoneCaps(c.caps, c.insets).insets,
    server: serverNow(),
    caps: Array.isArray(c.caps) ? c.caps : [],
    recent: recentCards || [],
    matches: matchList || [],
    video,
    visit: c.route && c.route.params && c.route.params.v || 0
  };
}
var identity = (x) => [x.ref, x.kind, x.id].join("|");
function openedBy(n, out = /* @__PURE__ */ new Set()) {
  if (!n || typeof n !== "object") return out;
  const g = n.go && (n.go.title || n.go.play);
  if (g) out.add(identity(g));
  else for (const v of Object.values(n)) openedBy(v, out);
  return out;
}
function withCards(tree, cards2) {
  const items = [...new Map(cards2.map((x) => [identity(x), x])).values()].map((x) => cardOf({ ...x, year: x.year ? String(x.year) : "", ids: x.ids || (x.tmdb ? { tmdb: x.tmdb } : null) }));
  return items.length ? withLast(tree, { type: "titleRail", key: "title-cards", title: "Vegeta TV", hidden: true, items }) : tree;
}
function withLast(tree, node) {
  const body = tree.body, slot = body.items ? "items" : "children";
  return { ...tree, body: { ...body, [slot]: [...body[slot] || [], node] } };
}
function withHomeCards(tree, t) {
  const need = openedBy(tree);
  const a = t.anime || { items: [], nuevos: [], tipos: [] };
  const cards2 = [
    ...recentCards || [],
    ...t.estrenos,
    ...t.duelo,
    ...t.top10,
    ...t.caps,
    ...t.ponte ? [t.ponte.estreno] : [],
    ...a.items,
    ...a.nuevos,
    ...a.tipos.flatMap((x) => x.items),
    ...allSagas().flatMap((g) => (caminoOf(g.id) || { stops: [] }).stops)
  ];
  return withCards(tree, cards2.filter((x) => need.has(identity(x))));
}
function torneoScreen(c, data, state) {
  const timer = pendingUnit(state, "home") !== null ? TICK : { every: { ms: REFRESH_MS, event: "hrefresh" } };
  const vctx = viewCtx(c);
  if (vctx.tv) return tgDecorate({ ...withHomeCards(VIEWS.torneoTv(vctx, data, state), data), ...timer }, c);
  const moreOf = (d) => [...d.filas ? filasPhone(d) : [], ...VIEWS.torneoMas(vctx, d, state), ...d.filas ? masPartidos(vctx.matches) : []];
  let shown2 = data, more = moreOf(data);
  for (; ; ) {
    const tree = tgDecorate(withHomeCards({ type: "Scaffold", immersive: true, ...PLACES, ...timer, body: VIEWS.torneoPhone(vctx, shown2, state, more) }, data), c);
    if (countNodes(tree) <= NODE_BUDGET2) return tree;
    if (shown2 === data) {
      shown2 = lighter(data);
      more = moreOf(shown2);
      continue;
    }
    if (!more.length) return tree;
    more = more.slice(0, -1);
  }
}
var routeId = (route) => String(route && (route.params && route.params.id || route.args && route.args.id) || "");
function othersOf(t, id) {
  const list5 = [t.cartas, t.peleadores, allSagas()].find((l) => l.some((g) => String(g.id) === id)) || [];
  return list5.map((g) => ({ ...g, title: g.title || g.name, titleEn: g.titleEn || g.title || g.name }));
}
function caminoScreen(c, name, state) {
  const t = readTorneo();
  if (!t || caminosKey !== serverKey()) return caminoWaitView({ failed: state.cfail === true, device: c.device });
  if (name === "album") return VIEWS.albumView(viewCtx(c), { ...t, sagas: allSagas() }, state);
  const id = routeId(c.route);
  const camino = caminoOf(id);
  return camino && camino.stops.length ? withCards(VIEWS.caminoView(viewCtx(c), camino, state, othersOf(t, id)), camino.stops) : caminoWaitView({ missing: true, device: c.device });
}
function countsFor(x) {
  const i = x && typeof x === "object" ? x.i : x;
  let srv = null;
  try {
    srv = JSON.parse(kino.storage.get("srvs")).list[i];
  } catch (_) {
    srv = null;
  }
  return countsOf(srv ? keyOf(srv) : String(i));
}
async function screen2(ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {};
  const state = c.state && typeof c.state === "object" ? c.state : {};
  const name = c.route && SCREEN_ROUTES.includes(c.route.name) ? c.route.name : "main";
  try {
    syncServer();
    if (name === "main" && drawn?.opened && !state.drawn) drawn = null;
    if (name === "search") {
      const query = typeof state.sq === "string" ? state.sq : "";
      const items = found && found.q === query ? found.items : null;
      const status = query === "" ? "idle" : state.sstate === "fail" ? "fail" : items ? "done" : "loading";
      const enriching = !!(found && found.q === query && items && tmdbAvailable() && found.enr < found.raw.length);
      return searchView({ query, status, items, enriching, partial: !!(found && found.q === query && found.partial), history: query === "" ? readHistory() : [], device: c.device });
    }
    if (name === "live") {
      const match = matchOf(c.route);
      if (match) {
        const hit = matchHit(match), cards2 = (items) => cardsOf(items.map(channelCard2));
        return matchView({ match, found: hit && { ...hit.run, exact: cards2(hit.run.exact), maybe: cards2(hit.run.maybe) }, failed: !hit && state.lfail === true, device: c.device });
      }
      const cur = typeof state.lcat === "string" ? state.lcat : liveCats2 && liveCats2[0] ? liveCats2[0].id : null;
      const lq = typeof state.lq === "string" ? state.lq : "";
      const failed = state.lfail === true;
      if (lq !== "") {
        const done = liveFound && liveFound.q === lq;
        return liveView({ cats: liveCats2, cat: cur, items: done ? liveFound.items : null, query: lq, searching: !done, partial: !!(done && liveFound.partial), failed, device: c.device });
      }
      return liveView({ cats: liveCats2, cat: cur, items: cur !== null && liveChans.has(cur) ? liveChans.get(cur) : null, failed, device: c.device });
    }
    if (name === "path" || name === "album") return caminoScreen({ ...c, state }, name, state);
    if (name === "servers") {
      let list5;
      try {
        list5 = await serverList();
      } catch (_) {
        list5 = { current: -1, items: [] };
      }
      return VIEWS.servidoresView(viewCtx(c), list5, countsFor);
    }
    if (name === "settings") {
      let appVersion = "";
      try {
        appVersion = typeof kino.appVersion === "string" ? kino.appVersion : "";
      } catch (_) {
        appVersion = "";
      }
      return settingsView({ srv: state.srv || null, busy: state.busy === true, pluginVersion: PLUGIN_VERSION, appVersion, device: c.device });
    }
    const tree = mainView({ ...c, state });
    return state.pin ? withLast(tree, PIN_OFF) : tree;
  } catch (_) {
    if (name === "main") {
      try {
        if (tabOf2(state, c.route) === "home" || !serverChosen()) {
          mustRefetch = true;
          return sinTitulos(c, true, LATER);
        }
      } catch (_2) {
      }
    }
    return { type: "Column", padding: 16, children: [{ type: "settings", key: "classicForm" }] };
  }
}
var TICK_BUDGET_MS = 1200;
var CHEAP_MS = 600;
var INDEX_STEP_MS = 900;
function unitCost(unit) {
  if (unit === "recent") return recentLookups() * 300;
  if (unit === "lfeed" || unit === "torneo" || unit.startsWith("hfeed:")) return 300;
  if (unit === "hcheck") return 400;
  if (unit.startsWith("hplan:")) return categoriesCached("vod") && categoriesCached("series") ? 0 : 600;
  if (unit === "caminos" || unit.startsWith("hrail:")) return 600;
  return 1e3;
}
function recentLookups() {
  const key = serverKey();
  let n = 0;
  for (const e of recentEntriesAll()) if (!e.card && e.srv === key) n++;
  return Math.min(n, 6);
}
var FIRST_RUN_BUDGET_MS = 16e3;
var FIRST_FEED_RESERVE_MS = 4e3;
var FIRST_FEED_MIN_MS = 2500;
var FIRST_HEALTH_MIN_MS = 1e4;
function fitsFirstRun(unit, until) {
  const left = until - Date.now();
  if (serverChosen()) return (unit === "torneo" || unit === "lfeed" || unit.startsWith("hfeed:")) && left >= FIRST_FEED_MIN_MS;
  if (unit === "health") return left >= FIRST_HEALTH_MIN_MS;
  if (unit === "autopick") return true;
  if (unit === "pick") return serverListFresh();
  return false;
}
var cardsOf = (items) => (Array.isArray(items) ? items : []).filter((i) => i && typeof i.id === "string" && typeof i.ref === "string").slice(0, CHANNELS_CAP).map(cardOf);
var bump = (state) => ({ n: (state.n || 0) + 1 });
var newHomeSeed = () => Math.random() * 2147483647 | 0;
function mulberry32(a) {
  return function() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffleSeeded(arr, seed) {
  const a = arr.slice();
  const rnd = mulberry32(seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}
function randomizeHome(rows2, seed) {
  return shuffleSeeded(rows2, seed).map((r, i) => r && Array.isArray(r.items) ? { ...r, items: shuffleSeeded(r.items, seed + (i + 1) * 1013904223 | 0) } : r);
}
var onlyCat = /* @__PURE__ */ new Map();
function serverSheet(servers) {
  const cur = servers.current;
  const rows2 = (servers.items || []).slice(0, 60).map((s) => {
    const sel = s.i === cur;
    const leading = s.flag ? { type: "Image", key: "flag-" + s.i, url: `https://flagcdn.com/w40/${s.flag}.png`, w: 32, h: 24 } : { type: "Icon", name: "language" };
    return {
      type: "ListTile",
      key: "srvrow-" + s.i,
      title: serverName("es", s.i),
      titleEn: serverName("en", s.i),
      selected: sel,
      leading,
      ...sel ? { trailing: { type: "Icon", name: "check" } } : {},
      onTap: { event: "srv.pick", arg: String(s.i) }
    };
  });
  const body = rows2.length ? rows2 : [{ type: "Text", key: "srvEmpty", ...twin("liveEmpty", "text") }];
  return { ...twin("setPick", "title"), body };
}
async function loadOnlyCat(tab, lang5, id) {
  const key = `${tab}:${lang5}:${id}`;
  if (onlyCat.has(key)) return;
  const info2 = await loadRailsInfo(tab === "movies" ? "vod" : "series", 1, 60, { lang: lang5, only: id });
  syncServer();
  onlyCat.set(key, { rails: railCards(info2.rails.map((r) => ({ ...r, items: r.items.map(withFicha) }))) });
}
var MORE2 = [
  [/netflix/i, "series", [/netflix/i]],
  [/hbo/i, "series", [/hbo/i]],
  [/disney/i, "series", [/disney/i]],
  [/apple/i, "series", [/apple/i]],
  [/4k/i, "movies", [/4k|uhd/i]],
  [/terror|horror/i, "movies", [/terror|horror/i]],
  [/come/i, "movies", [/comedia|comedy/i]],
  [/niñ|kid/i, "movies", [/infantil|niñ|kids/i, /familia|family/i, /animaci|animation/i]],
  [/tod|^all/i, "movies", []]
];
var cameFrom = ({ state, route }, what) => ({ back: { ...state.back, [route && route.name || "main"]: what } });
var visit = (ev, name, params, what) => {
  const v = (ev.state.visit || 0) + 1;
  return { route: { push: name, params: { ...params, v } }, state: { cfail: null, visit: v, ...cameFrom(ev, what) } };
};
var indexOf = ({ arg, value }) => Number(arg ?? value);
var pickState = (name) => (ev) => indexOf(ev) >= 0 ? { state: { [name]: indexOf(ev) } } : null;
var textState = (name) => ({ arg, value }) => ({ state: { [name]: String(arg ?? value) } });
function serverName(lang5, i) {
  const s = serverNow(i);
  if (!s) return "";
  const n = `${lang5 === "en" ? "server" : "servidor"} ${s.n}`;
  return s.label ? `${s.label}, ${n}` : n[0].toUpperCase() + n.slice(1);
}
var goneToast = (lang5) => ({ toast: { text: say("titleGone", lang5), role: "warning" } });
var stopsOf3 = async (route) => {
  const key = serverKey();
  if (caminosKey !== key && await loadCaminos()) caminosKey = key;
  const c = caminoOf(routeId(route));
  return c ? c.stops : null;
};
var events = {
  tPick: pickState("tPick"),
  tCard: pickState("tCard"),
  tFight: pickState("tFight"),
  tChannel: pickState("tChannel"),
  tAnime: textState("tAnime"),
  aTab: textState("aTab"),
  // The winner stays and the next of the day's four takes the other side; after the last one, `win`.
  tDuel({ arg, value, state }) {
    const side2 = arg ?? value;
    const t = readTorneo();
    const cur = { ...TORNEO_STATE().tDuel, ...state.tDuel };
    if (!t || side2 !== "a" && side2 !== "b" || cur.win >= 0) return null;
    const other = side2 === "a" ? "b" : "a";
    return { state: { tDuel: cur.next < t.duelo.length ? { ...cur, [other]: cur.next, next: cur.next + 1 } : { ...cur, win: cur[side2] } } };
  },
  tDuelAgain() {
    return { state: { tDuel: TORNEO_STATE().tDuel } };
  },
  tPath(ev) {
    const id = String(ev.arg ?? ev.value);
    return visit(ev, "path", { id }, "tPath:" + id);
  },
  tAlbum(ev) {
    return visit(ev, "album", {}, "tAlbum");
  },
  tServers(ev) {
    return { route: { push: "servers" }, state: cameFrom(ev, "tServers") };
  },
  // A pop-up menu, not a sheet: Kino closes it on the tap (an answer's sheet stays open over what the tap does).
  tMenu() {
    const items = menuSheet("home").children[0].items.map((t) => ({
      label: t.title,
      labelEn: t.titleEn,
      icon: t.selected ? "check" : t.leading.name,
      onTap: t.onTap.go ? { go: t.onTap.go } : { event: t.onTap.event === "openServers" ? "tServers" : t.onTap.event, ...t.onTap.arg ? { arg: t.onTap.arg } : {} }
    }));
    return { menu: { title: "Vegeta TV", items } };
  },
  // The path's and the album's own timer: the routes, when the Home has not brought them yet.
  async tCaminos({ state }) {
    const key = serverKey();
    if (!readTorneo()) await refreshTorneo();
    const ok = !!readTorneo() && await loadCaminos();
    if (ok) caminosKey = key;
    return { state: { cfail: ok ? null : true, ...bump(state) } };
  },
  tRetryCaminos({ state }) {
    return { state: { cfail: null, ...bump(state) } };
  },
  async cPlay(ev) {
    const tmdb = indexOf(ev);
    const stops = await stopsOf3(ev.route);
    if (!stops) return { state: bump(ev.state) };
    const stop = stops.find((s) => s.tmdb === tmdb);
    if (!stop) return goneToast(ev.lang);
    const m = /^vod:(\d+)/.exec(stop.ref);
    if (m) {
      let has = true;
      try {
        has = await activeHasVod(m[1]);
      } catch (_) {
      }
      if (!has) return goneToast(ev.lang);
    }
    setPending(routeId(ev.route), tmdb);
    return { go: { play: { ref: stop.ref, kind: stop.kind, id: stop.id, title: stop.title } }, state: bump(ev.state) };
  },
  cYes(ev) {
    const tmdb = indexOf(ev) || (pending() || {}).tmdb;
    if (!tmdb) return null;
    markSeen(tmdb);
    clearPending();
    return { state: bump(ev.state) };
  },
  cNo({ state }) {
    clearPending();
    return { state: bump(state) };
  },
  // That stop becomes the current one: the ones before it are seen; it and the ones after, not.
  async cJump(ev) {
    const stops = await stopsOf3(ev.route) || [];
    const at3 = stops.findIndex((s) => s.tmdb === indexOf(ev));
    if (at3 < 0) return null;
    unmarkFrom(stops, stops[at3].tmdb);
    if (at3 > 0) markSeen(stops[at3 - 1].tmdb, stops);
    clearPending();
    return { state: bump(ev.state) };
  },
  async tMore({ arg, value, state, lang: lang5 }) {
    const name = String(arg ?? value);
    const more = MORE2.find(([re]) => re.test(name));
    if (!more) return null;
    const [, tab, wants] = more;
    const content = wantedLang(state);
    let id = null;
    if (wants.length) {
      const { cats } = await homeRailPlan(tab === "movies" ? "vod" : "series", 500, content);
      for (const re of wants) {
        const c = cats.find((x) => re.test(x.title));
        if (c) {
          id = c.id;
          break;
        }
      }
      if (id !== null) await loadOnlyCat(tab, content, id);
    }
    return { state: { tab, cat: id, from: "tMore:" + name, ...cameFrom({ state }, "tMore:" + name), failed: null, ...bump(state) }, ...wants.length && id === null ? { toast: { text: say("noCategory", lang5), role: "warning" } } : {} };
  },
  async "srv.next"({ state, lang: lang5 }) {
    const r = await switchServer();
    if (!r.changed) return { toast: { text: say("noOther", lang5), role: "warning" } };
    resetCaches();
    cacheKey = serverKey();
    return { route: { pop: true }, state: { ...TORNEO_STATE(), cat: null, ...bump(state), failed: null }, toast: { text: say("switched", lang5, { server: serverName(lang5) }), role: "success" } };
  },
  async open(ev) {
    const { route, state } = ev;
    if (matchOf(route)) return events.ltick(ev);
    if (route && route.name && route.name !== "main") return null;
    forgetTries();
    const answer = { state: { tab: tabOf2(state, route), lang: wantedLang(state), ...bump(state), failed: null } };
    const plain2 = serverChosen() && tgPlainHome(ev);
    answer.state.drawn = 1;
    if (drawn) drawn.opened = true;
    const out = await tgOpen(answer, ev, { id: "vegeta-tv", allowWelcome: plain2 });
    const offer = plain2 && ev.device === "phone" && !(out.state.tg && out.state.tg.welcome) && !getStored(PIN_KEY) && put(PIN_KEY, "1");
    return offer ? { ...out, state: { ...out.state, pin: true }, dialog: pinDialog() } : out;
  },
  tgJoin(ev) {
    return tgHandle(ev);
  },
  tab({ value, arg, state }) {
    const tab = TAB_IDS.includes(value) ? value : TAB_IDS.includes(arg) ? arg : null;
    if (!tab) return null;
    setStored(TAB_KEY, tab);
    const failed = { ...state.failed || {} };
    for (const u of unitsFor(tab, wantedLang(state))) delete failed[u];
    return { state: { tab, from: null, ...bump(state), failed } };
  },
  // Back from a page «Más secciones» opened: the Home, with the focus on the pressed chip (another route may have overwritten it).
  toHome({ state }) {
    return { state: { tab: "home", cat: null, from: null, ...cameFrom({ state }, state.from), failed: null, ...bump(state) } };
  },
  lang({ value, state }) {
    if (!isLang(value)) return null;
    setStored(LANG_KEY, value);
    drawn = null;
    return { state: { lang: value, cat: null, ...bump(state), failed: null } };
  },
  async retry({ state }) {
    if (mustRefetch) {
      mustRefetch = false;
      await refreshTorneo({ force: true, timeoutMs: 8e3 });
    }
    const tab = tabOf2(state);
    const lang5 = wantedLang(state);
    forgetTries();
    drawn = null;
    for (const u of unitsFor(tab, lang5)) {
      const key = memoKey(u);
      if (memo2.has(key) && memo2.get(key).partial) memo2.delete(key);
    }
    return { state: { failed: null, ...bump(state) } };
  },
  async vcat({ value, arg, state }) {
    const tab = tabOf2(state);
    if (tab === "live" || tab === "home") return null;
    const id = typeof arg === "string" ? arg : typeof value === "string" ? value : "";
    if (id === "" || id === "all") return { state: { cat: null, ...bump(state) } };
    const lang5 = wantedLang(state);
    await loadOnlyCat(tab, lang5, id);
    return { state: { cat: id, ...bump(state) } };
  },
  async more({ state }) {
    const tab = tabOf2(state);
    if (tab === "live" || tab === "home") return null;
    const lang5 = wantedLang(state);
    const m = memo2.get(`${tab}:${lang5}`);
    if (!m || !m.hasMore) return null;
    await loadVodTab(tab, lang5, { offset: m.next });
    return { state: { ...bump(state) } };
  },
  async tick({ state }) {
    const tab = tabOf2(state);
    let unit = pendingUnit(state, tab);
    if (!unit) return null;
    const failed = { ...state.failed || {} };
    const t0 = Date.now();
    const until = serverChosen() ? 0 : t0 + FIRST_RUN_BUDGET_MS;
    console.log("[dbg] tick start tab=" + tab + " wantedLang=" + wantedLang(state) + " storedLang=" + String(getStored(LANG_KEY)) + " unit=" + unit + " plan=[" + unitsFor(tab, wantedLang(state)).join(",") + "] feedLangs=[" + [...homeFeedData.keys()].join(",") + "] tried=[" + [...homeFeedTried].join(",") + "] server=" + serverKey() + " healthReady=" + healthReady());
    for (; ; ) {
      const t1 = Date.now();
      try {
        await runUnit(unit, { until, lang: wantedLang(state) });
      } catch (_) {
        failed[unit] = true;
      }
      console.log("[dbg] unit " + unit + " tab=" + tab + " " + (Date.now() - t1) + "ms" + (failed[unit] ? " FAILED" : ""));
      if (movedServer()) break;
      const next = pendingUnit({ ...state, failed }, tab);
      if (!next || next === unit) break;
      if (until) {
        if (!fitsFirstRun(next, until)) break;
      } else if (unitCost(next) > CHEAP_MS || Date.now() - t0 + unitCost(next) > TICK_BUDGET_MS) break;
      unit = next;
    }
    const moved = movedServer();
    syncServer();
    return { state: { ...bump(state), failed: moved ? null : failed } };
  },
  // Sesión larga: cada 30 min vuelve a pedir el archivo del Inicio (y el feed, si el Inicio sale de él) por si hay uno nuevo.
  // Nunca falla la vista: sin nada nuevo se queda con lo que ya mostraba. Sin nada en pantalla, se intenta todo de nuevo.
  async hrefresh({ state }) {
    const lang5 = wantedLang(state);
    if (tabOf2(state) === "home") {
      if (!readTorneo() && !tabData("home", lang5, state)) {
        forgetTries();
        return { state: { ...bump(state), failed: null } };
      }
      if (await refreshTorneo({ force: true })) return { state: bump(state) };
      if (readTorneo()) return null;
    }
    if (!homeFeedData.has(lang5)) return null;
    let feed = null;
    try {
      feed = await fetchHomeFeed(serverKey(), lang5);
    } catch (_) {
      feed = null;
    }
    if (!feed || !feed.rows.length) return null;
    const key = feed.lang && isLang(feed.lang) ? feed.lang : lang5;
    const cur = homeFeedData.get(key);
    if (cur && cur.rows.length === feed.rows.length && JSON.stringify(cur.rows[0]) === JSON.stringify(feed.rows[0])) return null;
    homeFeedData.set(key, { slides: feed.slides || [], rows: feed.rows, langs: feed.langs || [], movies: feed.movies || null, series: feed.series || null });
    if (Array.isArray(feed.langs) && feed.langs.length) homeLangsList = feed.langs;
    writeTabSnap("home", key, feed.slides, feed.rows);
    if (feed.movies) writeTabSnap("movies", key, feed.movies.slides, feed.movies.rows);
    if (feed.series) writeTabSnap("series", key, feed.series.slides, feed.series.rows);
    return { state: { ...bump(state) } };
  },
  openSearch(ev) {
    return { route: { push: "search" }, state: { sq: "", sstate: null, ...cameFrom({ ...ev, state: ev.state || {} }, "openSearch") } };
  },
  search({ value, route }) {
    const raw = typeof value === "string" ? value : value && typeof value.q === "string" ? value.q : "";
    const q = raw.trim().slice(0, 100);
    if (q === "") return null;
    const state = { sq: q, sstate: "loading" };
    return route && route.name === "search" ? { state } : { route: { push: "search" }, state };
  },
  // Pósters del resto de los resultados: 20 por tick (límite de TMDB de Kino), mientras el usuario mira los primeros.
  async senrich({ state }) {
    if (!found || !found.raw) return null;
    const slice = found.raw.slice(found.enr, found.enr + 20);
    found.enr += 20;
    if (slice.length) await enrichTmdb(slice, { max: 20, budgetMs: 2500 });
    found.items = found.raw.map(cardOf);
    return { state: { senr: (state.senr || 0) + 1 } };
  },
  async stick({ state }) {
    const q = typeof state.sq === "string" ? state.sq : "";
    if (q === "") return null;
    if (found && found.q === q) return { state: { sstate: "done" } };
    try {
      const out = await searchDetailed({ q }, { budgetMs: 14e3 });
      const raw = out.items.slice(0, 60);
      syncServer();
      found = { q, raw, enr: 20, items: raw.map(cardOf), partial: out.partial };
      rememberFound(found.items);
      return { state: { sstate: "done" } };
    } catch (_) {
      return { state: { sstate: "fail" } };
    }
  },
  sretry({ state }) {
    if (typeof state.sq !== "string" || state.sq === "") return null;
    found = null;
    return { state: { sstate: "loading" } };
  },
  // Solo la primera ruta trae `args`: desde ahí no hay a cuál volver y se cierra.
  back({ route }) {
    return route && route.args ? { close: true } : { route: { pop: true }, state: { sq: null, sstate: null } };
  },
  async ltick({ state, route }) {
    const match = matchOf(route);
    if (match) {
      const hit = matchHit(match);
      let run;
      try {
        run = await matchChannels(match, hit && hit.run);
      } catch (_) {
        return { state: { lfail: true } };
      }
      if (hit && run === hit.run) return null;
      syncServer();
      matchHits.set(matchKey(match), { at: Date.now(), run });
      return { state: { ...bump(state), lfail: null } };
    }
    const lq = typeof state.lq === "string" ? state.lq : "";
    if (lq !== "") {
      if (!(liveFound && liveFound.q === lq)) {
        let out;
        try {
          out = await liveSearchDetailed({ query: lq }, { budgetMs: 14e3 });
        } catch (_) {
          return { state: { lfail: true } };
        }
        syncServer();
        liveFound = { q: lq, items: cardsOf(out.items.map(channelCard2)), partial: out.partial };
      }
      return { state: { lq } };
    }
    if (!liveCats2) {
      let cats;
      try {
        cats = await liveCategories();
      } catch (_) {
        return { state: { lfail: true } };
      }
      syncServer();
      liveCats2 = cats;
      return { state: { lcat: typeof state.lcat === "string" ? state.lcat : null } };
    }
    const cur = typeof state.lcat === "string" ? state.lcat : liveCats2[0] ? liveCats2[0].id : null;
    if (cur === null) return { state: { lcat: null } };
    if (!liveChans.has(cur)) {
      let page;
      try {
        page = await liveChannels({ categoryId: cur });
      } catch (_) {
        return { state: { lfail: true } };
      }
      syncServer();
      liveChans.set(cur, cardsOf(page.items.map(channelCard2)));
    }
    return { state: { lcat: cur } };
  },
  lsearch({ value, route }) {
    const raw = typeof value === "string" ? value : value && typeof value.lq === "string" ? value.lq : "";
    const q = raw.trim().slice(0, 100);
    if (!matchOf(route)) return { state: { lq: q } };
    return q ? { route: { push: "live" }, state: { lcat: null, lq: q, lfail: null, inputs: { lq: null } } } : null;
  },
  async lsports() {
    let id = null;
    try {
      id = await sportsCategory();
    } catch (_) {
    }
    return { route: { push: "live" }, state: { lcat: id, lq: null, lfail: null } };
  },
  lcat({ value }) {
    return typeof value === "string" && value !== "" ? { state: { lcat: value, lfail: null } } : null;
  },
  lretry() {
    liveFound = null;
    return { state: { lfail: null } };
  },
  go(ev) {
    const { arg } = ev, from = () => cameFrom(ev, "go:" + arg);
    if (typeof arg === "string" && arg.startsWith("match:")) return { route: { push: "live", params: { match: JSON.parse(arg.slice(6)) } }, state: { lcat: null, lq: null, lfail: null, ...from() } };
    if (arg === "live") return { route: { push: "live" }, state: { lcat: null, lq: null, lfail: null, ...from() } };
    if (arg === "settings") return { route: { push: "settings" }, state: { srv: null, busy: false, ...from() } };
    return null;
  },
  async sstatus() {
    return { state: { srv: await serverStatus() } };
  },
  async "srv.check"() {
    return { state: { srv: await serverStatus(), busy: false } };
  },
  async "srv.switch"({ lang: lang5 }) {
    const r = await switchServer();
    const srv = await serverStatus();
    return { state: { srv, busy: false }, toast: { text: say(r.changed ? "switched" : "noOther", lang5, { server: serverName(lang5) }), role: r.changed ? "success" : "warning" } };
  },
  async "srv.refresh"({ lang: lang5 }) {
    const r = await refreshServers();
    const srv = await serverStatus();
    return { state: { srv, busy: false }, toast: { text: say(r.ok ? "refreshed" : "refreshFail", lang5, { n: r.total }), role: r.ok ? "success" : "error" } };
  },
  // Modal (sheet) del selector de servidor, abierto desde el botón del header.
  async openServers() {
    let servers;
    try {
      servers = await serverList();
    } catch (_) {
      servers = { current: -1, items: [] };
    }
    return { state: { servers }, sheet: serverSheet(servers) };
  },
  // Elegido un servidor: fijar, recargar por debajo y re-dibujar el sheet con el ✓ en el elegido (NO cerrar el plugin).
  async "srv.pick"({ arg, state, lang: lang5, route }) {
    const r = await selectServer(arg);
    if (r.ok) {
      resetCaches();
      cacheKey = serverKey();
    }
    const toast = { text: say(r.ok ? "srvSelected" : "srvSelectFail", lang5, { server: serverName(lang5, r.ok ? r.index - 1 : arg) }), role: r.ok ? "success" : "error" };
    if (route && route.name === "servers") return r.ok ? { route: { pop: true }, state: { ...TORNEO_STATE(), cat: null, lcat: null, lfail: null, ...bump(state), failed: null }, toast } : { toast };
    let servers;
    try {
      servers = await serverList();
    } catch (_) {
      servers = { current: -1, items: [] };
    }
    return { state: { ...r.ok ? TORNEO_STATE() : {}, ...bump(state), failed: null, servers }, sheet: serverSheet(servers), toast };
  },
  // Elegido un servidor en el selector de la primera vez: lo fija, lo recuerda y manda al Home (que ya carga con ese servidor).
  // Si no respondió, se queda en el selector (con el aviso) para elegir otro.
  async "srv.first"({ arg, state, lang: lang5 }) {
    const r = await selectServer(arg);
    if (r.ok) {
      resetCaches();
      cacheKey = serverKey();
      markServerChosen();
    }
    return { state: { ...bump(state), failed: null }, toast: { text: say(r.ok ? "srvSelected" : "srvSelectFail", lang5, { server: serverName(lang5, r.ok ? r.index - 1 : arg) }), role: r.ok ? "success" : "error" } };
  },
  saved({ state }) {
    return { state: bump(state) };
  }
};
async function screenEvent(ev) {
  const e = ev && typeof ev === "object" ? ev : {};
  const handler = Object.hasOwn(events, e.name) ? events[e.name] : null;
  if (!handler) return null;
  try {
    syncServer();
    return await handler({ ...e, state: e.state || {}, lang: langOf(e) }) ?? null;
  } catch (_) {
    return { toast: { text: say("failed", langOf(e)), role: "error" } };
  }
}
var SECTION_TABS = [
  { id: "movies", label: "Pel\xEDculas", en: "Movies" },
  { id: "series", label: "Series", en: "Series" },
  { id: "live", label: "En vivo", en: "Live" }
];
function heroOf(rows2) {
  for (const row3 of rows2) {
    for (const item of row3.items) {
      const text3 = typeof item.overview === "string" ? item.overview.trim() : "";
      if (item.adult === true || !item.backdrop || !/^https:\/\//.test(item.backdrop) || text3 === "") continue;
      return { title: item.title, text: text3.length <= 300 ? text3 : `${text3.slice(0, 299).trimEnd()}\u2026`, image: item.backdrop };
    }
  }
  return null;
}
async function section2(arg) {
  const asked = arg && typeof arg === "object" ? arg.tab : null;
  const tab = asked || SECTION_TABS[0].id;
  if (!SECTION_TABS.some((t) => t.id === tab)) throw kino.error("not_found", "No se encontr\xF3 esa pesta\xF1a");
  const english = /^en/i.test(String(kino.lang || ""));
  let rows2 = [];
  if (tab === "live") {
    const cats = (await liveCategories()).slice(0, RAILS_PER_TAB);
    for (let i = 0; i < cats.length; i += 3) {
      const batch = await Promise.all(cats.slice(i, i + 3).map(async (c) => {
        try {
          const page = await liveChannels({ categoryId: c.id });
          const items = page.items.slice(0, RAIL_ITEMS).map(channelCard2);
          return items.length ? { id: "lcat-" + c.id, title: c.title, ref: "lcat:" + c.id, items } : null;
        } catch (_) {
          return null;
        }
      }));
      rows2.push(...batch.filter(Boolean));
    }
  } else {
    const kind = tab === "movies" ? "vod" : "series";
    const info2 = await loadRailsInfo(kind, RAILS_PER_TAB, RAIL_ITEMS, {});
    await enrichFeatured(kind, info2.rails.flatMap((r) => r.items).filter((i) => i.overview).slice(0, FEATURED), FEATURED);
    rows2 = info2.rails.map(({ genre, lang: lang5, ...r }) => ({ ...r, items: r.items.map(withFicha) }));
  }
  const hero3 = heroOf(rows2);
  return { tabs: SECTION_TABS.map((t) => ({ id: t.id, label: english ? t.en : t.label })), tab, ...hero3 ? { hero: hero3 } : {}, rows: rows2 };
}

// src/homeSection.js
var MAX2 = 10;
var HOUR2 = 60 * 60 * 1e3;
var VIOLET = "#5F00D0";
var crest2 = (team2) => ({
  type: "Image",
  .../^https:\/\//.test(team2.logo || "") ? { url: team2.logo } : { radius: "full" },
  alt: "Escudo de " + team2.name,
  altEn: team2.name + " crest",
  width: 64,
  aspect: "1:1",
  fit: "contain",
  fallback: {
    type: "Column",
    background: VIOLET,
    mainAxisAlignment: "center",
    crossAxisAlignment: "center",
    children: [same([...team2.name][0].toUpperCase(), { style: "h2" })]
  }
});
function day(m) {
  const d = new Date(m.date);
  if (Number.isNaN(d.getTime())) return ["", ""];
  const [w, mo] = [DAYS[d.getDay()], MONTHS2[d.getMonth()]].map((names) => names.map((s) => s.slice(0, 3)));
  return [`${w[0]} ${d.getDate()} ${mo[0]}`, `${w[1]} ${mo[1]} ${d.getDate()}`];
}
function when2(m) {
  const [es, en] = (clock(m) || ["", ""]).map((s) => s.replace(/ /g, "\xA0"));
  const line = (a, b, extra) => txt(a, b, { fill: true, textAlign: "center", ...extra });
  if (isLive(m)) {
    return { type: "Column", width: 96, padding: { x: 8, y: 4 }, background: "#D50032", polygon: [[0.08, 0], [1, 0], [0.92, 1], [0, 1]], children: [
      line("EN VIVO", "LIVE", { style: "label", bold: true }),
      ...es ? [line(`desde ${es.startsWith("1:") ? "la" : "las"} ${es}`, `since ${en}`, { style: "caption" })] : []
    ] };
  }
  const [[hour, half], [, halfEn]] = [es, en].map((s) => s.split(/\u00a0(.*)/));
  return { type: "Column", width: 96, children: [
    line(hour, hour, { style: "h2", color: VIOLET }),
    line(half, halfEn, { style: "label", bold: true, color: VIOLET })
  ] };
}
var card4 = (m) => {
  const [es, en] = day(m).map((d) => [d, m.league].filter(Boolean).join(" \xB7 "));
  return {
    type: "Column",
    width: 240,
    radius: "large",
    padding: { y: 12 },
    gap: 8,
    background: { type: "gradient", colors: [VIOLET, "#1C0050"], angle: 160 },
    // Abre En vivo buscando el canal de este partido (matchOf, screen.js). Un `go` no despierta al plugin.
    onTap: { go: { screen: { route: "live", args: { match: matchRef(m) } } } },
    children: [
      txt(es || "F\xFAtbol", en || "Soccer", { style: "caption", bold: true, color: "#FFC92E", maxLines: 1, padding: { x: 12 } }),
      // Dentro de lo que se desliza de lado Kino no reparte `flex`: la banda va en dp (8 + 64 + 96 + 64 + 8).
      {
        type: "Row",
        fill: true,
        padding: { x: 8, y: 16 },
        background: "#FFFFFF",
        polygon: [[0, 0.1], [1, 0], [1, 0.9], [0, 1]],
        mainAxisAlignment: "spaceBetween",
        crossAxisAlignment: "center",
        children: [crest2(m.home), when2(m), crest2(m.away)]
      },
      // El alto de dos líneas aunque haya una: todas las tarjetas miden lo mismo.
      same(`${m.home.name} vs ${m.away.name}`, { bold: true, maxLines: 2, fill: true, textAlign: "center", padding: { x: 12 }, minHeight: 40 })
    ]
  };
};
async function homeSection() {
  const matches = await fetchMatches({ maxAge: HOUR2 });
  if (!matches.length) return null;
  const at3 = (m) => Date.parse(m.date) || 0;
  const soon = matches.some((m) => isLive(m) || at3(m) - Date.now() < HOUR2);
  const shown2 = matches.slice(0, MAX2).sort((a, b) => isLive(b) - isLive(a) || at3(a) - at3(b));
  return {
    ttlMinutes: soon ? 15 : 60,
    // si no, al próximo le falta más de una hora y manda el tope
    root: { type: "SingleChildScrollView", direction: "horizontal", children: [
      // El margen va dentro de lo que se desliza: la fila sale por el borde del teléfono.
      { type: "Row", padding: { x: 16 }, gap: 12, children: shown2.map(card4) }
    ] }
  };
}

// src/door.js
var CATALOG_MAX = 40;
var OVERVIEW_MAX = 300;
var HTTPS4 = /^https:\/\//;
function catalogItems(found2) {
  const out = [];
  const list5 = Array.isArray(found2) ? found2 : found2 && Array.isArray(found2.items) ? found2.items : [];
  for (const it of list5) {
    if (out.length >= CATALOG_MAX) break;
    if (!it || typeof it.id !== "string" || !it.id || typeof it.ref !== "string" || !it.ref || typeof it.title !== "string" || !it.title) continue;
    const item = { id: it.id, ref: it.ref, title: it.title, kind: typeof it.kind === "string" && it.kind ? it.kind : "movie" };
    if (typeof it.poster === "string" && HTTPS4.test(it.poster)) item.poster = it.poster;
    if (typeof it.backdrop === "string" && HTTPS4.test(it.backdrop)) item.backdrop = it.backdrop;
    if (it.year !== void 0 && it.year !== null && String(it.year)) item.year = String(it.year);
    if (typeof it.overview === "string" && it.overview.trim()) item.overview = it.overview.trim().slice(0, OVERVIEW_MAX);
    const tmdb = it.ids && Number.isInteger(it.ids.tmdb) ? it.ids.tmdb : Number.isInteger(it.tmdb) ? it.tmdb : 0;
    if (tmdb > 0) item.tmdb = tmdb;
    out.push(item);
  }
  return out;
}
function catalogQuery(arg) {
  const q = String(arg && arg.q || "").trim().slice(0, 200);
  const type = arg && (arg.type === "movie" || arg.type === "series") ? arg.type : "any";
  return { q, type, season: 0, episode: 0, tmdbId: 0, year: 0, originalTitle: "", altTitles: [], cursor: null };
}
function catalogDoor(search3) {
  return async (arg) => {
    const query = catalogQuery(arg);
    if (!query.q) return [];
    return catalogItems(await search3(query));
  };
}

// src/plugin.js
var once = (fn) => async (...args) => {
  try {
    return await fn(...args);
  } finally {
    flush();
  }
};
var home2 = once(home);
var browse2 = once(browse);
var search2 = once(search);
var episodes2 = once(episodes);
var resolve2 = once(resolve);
var liveCategories2 = once(liveCategories);
var liveChannels2 = once(liveChannels);
var liveSearch2 = once(liveSearch);
var guide2 = once(guide);
var settingsStatus2 = once(settingsStatus);
var action2 = once(action);
var screen3 = once(screen2);
var screenEvent2 = once(screenEvent);
var section3 = once(section2);
var homeSection2 = once(homeSection);
var proto_catalog_search = once(catalogDoor(catalogSearch));
export {
  action2 as action,
  browse2 as browse,
  episodes2 as episodes,
  guide2 as guide,
  home2 as home,
  homeSection2 as homeSection,
  liveCategories2 as liveCategories,
  liveChannels2 as liveChannels,
  liveSearch2 as liveSearch,
  proto_catalog_search,
  resolve2 as resolve,
  screen3 as screen,
  screenEvent2 as screenEvent,
  search2 as search,
  section3 as section,
  settingsStatus2 as settingsStatus
};
