// Los árboles de la pantalla de Vegeta TV: funciones puras sobre lo que screen.js guarda en memoria. Sin red.
import { twin } from "./i18n.js";
import { LOGO_DATA } from "./logo.js";
import { langLabel } from "./names.js";
import { tvBody } from "./tvView.js";
import { phoneCaps, phoneHero, phoneShell } from "./phoneView.js";

export const TAB_IDS = ["home", "movies", "series", "live"];
const TAB_KEYS = { home: "tabHome", movies: "tabMovies", series: "tabSeries", live: "tabLive" };
// The screen's timer while something loads: Kino's minimum (ScreenLimits). A tick keeps itself near a second (several
// cheap units, or one heavy one), so the wait after it stays short (Kino stretches it to twice a slow tick's time).
export const POLL_MS = 1_000;
const GRID_CAP = 60;
const MAX_SLIDES = 6;
const MAX_SLIDE_TEXT = 160;
const HTTPS = /^https:\/\//;
export const PRESS_MS = 30_000;

export function cardOf(item) {
  const out = { id: item.id, ref: item.ref, title: item.title, kind: item.kind };
  const poster = item.poster || item.logo;
  if (poster && HTTPS.test(poster)) out.poster = poster;
  if (item.backdrop && HTTPS.test(item.backdrop)) out.backdrop = item.backdrop;
  if (item.adult === true) out.adult = true;
  if (typeof item.rating === "number") out.rating = item.rating;
  if (item.ids) out.ids = item.ids;
  if (item.overview) out.overview = item.overview;
  if (item.year) out.year = item.year;
  return out;
}

export function slidesOf(rails) {
  const out = [];
  const seen = new Set();
  for (const rail of rails) {
    for (const item of rail.items) {
      if (out.length >= MAX_SLIDES) return out;
      const image = item.backdrop && HTTPS.test(item.backdrop) ? item.backdrop : null;
      const text = typeof item.overview === "string" ? item.overview.trim() : "";
      if (item.adult === true || seen.has(item.id) || !image || !HTTPS.test(image) || text === "") continue;
      seen.add(item.id);
      out.push({
        id: item.id, ref: item.ref, kind: item.kind, title: item.title, image,
        text: text.length <= MAX_SLIDE_TEXT ? text : `${text.slice(0, MAX_SLIDE_TEXT - 1).trimEnd()}…`,
      });
    }
  }
  return out;
}

const slim = (card) => {
  const { overview, ...rest } = card;
  return rest;
};

const railSkeleton = (n) => ({
  type: "Column", key: "skel" + n, gap: 8, children: [
    { type: "Skeleton", shape: "line", width: 120 },
    { type: "Row", gap: 12, sizes: ["compact"], children: [1, 2, 3].map((i) => ({ type: "Skeleton", shape: "card", key: `sk${n}c${i}`, flex: 1 })) },
    { type: "Row", gap: 12, sizes: ["medium", "expanded"], children: [1, 2, 3, 4, 5, 6].map((i) => ({ type: "Skeleton", shape: "card", key: `sk${n}w${i}`, flex: 1 })) },
  ],
});

const gridSkeleton = () => ({
  type: "Column", key: "gridSkeleton", gap: 12, children: [
    ...[1, 2].map((r) => ({ type: "Row", gap: 12, sizes: ["compact"], key: `gc${r}`, children: [1, 2, 3].map((i) => ({ type: "Skeleton", shape: "card", key: `gc${r}-${i}`, flex: 1 })) })),
    ...[1, 2].map((r) => ({ type: "Row", gap: 12, sizes: ["medium", "expanded"], key: `gw${r}`, children: [1, 2, 3, 4, 5, 6].map((i) => ({ type: "Skeleton", shape: "card", key: `gw${r}-${i}`, flex: 1 })) })),
  ],
});

const slideNode = (s) => ({
  type: "heroCard", key: "slide-" + s.id, h: { compact: 200, expanded: 240 }, title: s.title, text: s.text, image: s.image,
  buttons: [
    { type: "ElevatedButton", key: "watch-" + s.id, ...twin("watch", "labelText"), icon: "play",
      onPressed: { go: { play: { ref: s.ref, kind: s.kind, id: s.id, title: s.title } } } },
    { type: "TextButton", key: "info-" + s.id, ...twin("info", "labelText"),
      onPressed: { go: { title: { ref: s.ref, kind: s.kind, id: s.id, title: s.title } } } },
  ],
});

// La clave lleva el número de slides: el paginador de Kino conserva la cuenta de su primer dibujo.
const hero = (slides) => (slides.length === 1 ? slideNode(slides[0]) : {
  type: "PageView", key: "hero" + slides.length, autoPlayMs: 6_000, children: slides.map(slideNode),
});

const brandText = () => ({ type: "Text", key: "brandText", text: "Vegeta TV", textEn: "Vegeta TV", style: "h4" });
const title = () => ({
  type: "Row", key: "brand", gap: 8, crossAxisAlignment: "center",
  children: [{ type: "Image", key: "logo", url: LOGO_DATA, aspect: "1:1", fit: "contain", h: 32, alt: "Vegeta TV", altEn: "Vegeta TV" }, brandText()],
});

const tabBar = (active) => ({
  type: "TabBar", key: "tabs", divider: false, value: active, onChanged: "tab",
  tabs: TAB_IDS.map((id) => ({ value: id, ...twin(TAB_KEYS[id], "label") })),
});

export const langChips = (langs, lang) => ({
  type: "Chips", key: "langChips", value: lang, onChanged: "lang",
  options: langs.map((l) => ({ value: l, label: langLabel(l)[0], labelEn: langLabel(l)[1] })),
});

const roundChannel = (c, n) => ({
  type: "Column", key: "ch-" + n, w: 120, gap: 8, crossAxisAlignment: "center",
  onTap: { go: { play: { ref: c.ref, kind: "live", id: c.id, title: c.title } } },
  children: [
    { type: "CircleAvatar", key: "chl-" + n, radius: 44, ...(c.poster ? { image: c.poster } : { text: String(c.title).slice(0, 2).toUpperCase() }), labelText: c.title, labelTextEn: c.title },
    { type: "Text", text: c.title, textEn: c.title, style: "caption", maxLines: 1, textAlign: "center" },
  ],
});

const rail = (r, key, titleProps) => ({
  type: "titleRail", key, ...(titleProps || { title: r.title, titleEn: r.title }), ...(r.ref ? { ref: r.ref } : {}), items: r.items.map(slim), size: "medium",
});

const barButton = (key, icon, labelKey, onPressed) => ({ type: "IconButton", key, icon, ...twin(labelKey, "labelText"), ...twin(labelKey, "tooltip"), onPressed });

// While a TV page loads something of it takes the focus, or Kino gives it to «Cerrar» and it stays there when the titles arrive.
const waitBox = (children, extra) => ({ type: "Column", key: "loadingFocus", autofocus: true, onTap: { event: "tick" }, ...extra, children });

export const REFRESH_MS = 30 * 60 * 1000; // en una sesión larga, el Home del feed se vuelve a bajar cada 30 min
// Las pestañas Películas, Series y En vivo (el Inicio es «El torneo», src/ui/torneo*.js). `data`: { slides, rails } de la pestaña
// o null. `loading`: algo falta por cargar (el temporizador solo corre entonces). `failed`: la pestaña no cargó.
export function browseView({ tab, data, loading, failed, refresh = false, device = "phone", caps = [], insets, from = null }) {
  const tv = device === "tv";
  // A phone where Kino draws full screen (caps "immersive"): MegaVideo's frame, the hero edge to edge (src/phoneView.js).
  const pc = phoneCaps(caps, insets);
  const fullPhone = !tv && pc.immersive;
  // A TV with Kino's focusDetails: the focused title's backdrop, name and line, and rows of titleCards (src/tvView.js).
  const focusTv = tv && Array.isArray(caps) && caps.includes("focusDetails") && tab !== "live";
  const active = TAB_IDS.includes(tab) ? tab : TAB_IDS[0];
  // Opened from the Home («Más secciones»): Back returns there instead of leaving the plugin.
  const back = from && active !== "home" ? { onBack: "toHome" } : {};
  const body = [];
  const chips = data && data.langs && data.langs.length > 1 && active !== "live" ? langChips(data.langs, data.lang) : null;
  // Categorías: un icono en la barra (junto a buscar) abre una hoja con la lista; así no ocupa una franja de la página.
  const hasCats = !!(data && data.cats && data.cats.length > 1 && active !== "live");
  const catSheet = hasCats ? {
    type: "BottomSheet", key: "catSheet", ...twin("category", "title"),
    children: [{ type: "ListView", key: "catList", items: [{ id: "all", title: null }, ...data.cats.slice(0, 200)].map((c) => {
      const val = c.id === "all" ? "all" : String(c.id);
      const sel = val === (data.catSel || "all");
      return {
        type: "ListTile", key: "cat-" + val, dense: true, ...(c.id === "all" ? twin("allCats", "title") : { title: c.title, titleEn: c.title }),
        ...(sel ? { selected: true, trailing: { type: "Icon", name: "check" } } : {}),
        onTap: { ui: [{ close: "catSheet" }], event: "vcat", arg: val },
      };
    }) }],
  } : null;
  // El botón de categorías va a la derecha de la fila de chips de idioma (o solo, a la derecha, si no hay chips). Con una categoría
  // elegida muestra su nombre y se resalta; sin ella dice "Categoría". Abre la hoja de abajo.
  const clip = (t) => (String(t).length > 22 ? String(t).slice(0, 21) + "…" : String(t));
  const curCat = hasCats && data.catSel ? data.cats.find((c) => String(c.id) === String(data.catSel)) : null;
  const catBtn = hasCats ? {
    type: curCat ? "ElevatedButton" : "TextButton", key: "catButton", radius: "full", icon: "filter_list",
    ...(curCat ? { labelText: clip(curCat.title), labelTextEn: clip(curCat.title) } : twin("category", "labelText")),
    onPressed: { ui: [{ open: "catSheet" }] },
  } : null;
  if (catBtn) {
    body.push({ type: "Row", key: "chipsCat", gap: 16, crossAxisAlignment: "center", stackOnNarrow: true, ...(chips ? {} : { mainAxisAlignment: "end" }),
      children: [chips ? { ...chips, flex: 1 } : { type: "Spacer" }, catBtn] });
  } else if (chips) body.push(chips);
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
    body.push(tv && active !== "live" ? waitBox([heroSkeleton]) : heroSkeleton,
      railSkeleton(1), railSkeleton(2), railSkeleton(3));
  }
  // On a focus TV with titles: the chips/category row and its sheet stay above; the rows go in the Stack, with the country's
  // channels, «Cargar más categorías» and the warning after them.
  let stack = null, top = [];
  if (focusTv && data) {
    const tail = [];
    if (data.hasMore) tail.push({ type: "ElevatedButton", key: "moreCats", ...twin("more", "labelText"), icon: "expand_more", onPressed: "more" });
    if (data.partial) tail.push({ type: "MaterialBanner", key: "partialRows", role: "warning", ...twin("partial"), action: { ...twin("retry", "label"), onTap: "retry" } });
    stack = tvBody({ data, tail });
    if (stack) top = body.filter((n) => n.key === "chipsCat" || n.key === "langChips" || n.key === "catSheet").map((n) => (n.key === "catSheet" ? n : { ...n, padding: { x: 48, y: 4 } }));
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
      type: "AppBar", divider: false, mergeWithKinoBar: true, dense: true,
      leading: barButton("close", "close", "close", { go: { close: true } }),
      title: tv ? { type: "Row", key: "titleRow", gap: 24, crossAxisAlignment: "center", children: [title(), tabBar(active)] } : title(),
      actions: [
        ...(tv ? [barButton("searchButton", "search", "search", "openSearch")] : []),
        barButton("liveButton", "tv", "live", { event: "go", arg: "live" }),
        barButton("serverBtn", "language", "setPick", "openServers"),
        barButton("settings", "settings", "settings", { event: "go", arg: "settings" }),
      ],
    },
    ...(tv ? {} : { floatingActionButton: { type: "FloatingActionButton", key: "searchFab", icon: "search", ...twin("search", "tooltip"), onPressed: "openSearch" } }),
    body: { type: "Column", key: "page", children: [
      ...(tv ? [] : [{ type: "Column", key: "tabsRow", padding: { compact: 0, expanded: 24 }, children: [tabBar(active)] }]),
      ...(stack ? [...top, { type: "Stack", key: "tvBrowse-" + active, flex: 1, children: stack }]
        : [{ type: "SingleChildScrollView", key: "browse-" + active, flex: 1, children: [{ type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: body }] }]),
    ] },
    ...(loading ? { every: { ms: POLL_MS, event: "tick" } } : refresh ? { every: { ms: REFRESH_MS, event: "hrefresh" } } : {}),
  };
}

const searchForm = (tv, query, key, field, event, hintKey, goKey) => ({
  type: "Form", key, onSubmitted: event, gap: 8, children: tv
    ? [{ type: "Row", key: key + "Row", gap: 16, crossAxisAlignment: "center", children: [
      { type: "TextField", key: field, kind: "text", value: query, ...twin(hintKey, "labelText"), maxLength: 100, autofocus: field === "q", onSubmitted: event, weight: 1 },
      { type: "ElevatedButton", key: goKey, ...twin("search", "labelText"), icon: "search", submit: true },
    ] }]
    : [
      { type: "TextField", key: field, kind: "text", value: query, ...twin(hintKey, "labelText"), maxLength: 100, autofocus: field === "q", onSubmitted: event },
      { type: "ElevatedButton", key: goKey, ...twin("search", "labelText"), icon: "search", submit: true },
    ],
});

const backBar = (tv, extra) => ({
  type: "AppBar", mergeWithKinoBar: true, dense: true, divider: false,
  leading: barButton("back", "arrow_back", "back", "back"),
  ...extra,
});

// The path and the album while their routes come (timer `tCaminos`), when they did not, or when this server has no such path.
export function caminoWaitView({ failed = false, missing = false, device = "phone" } = {}) {
  const body = missing ? [{ type: "Text", key: "noPath", ...twin("noPath", "text"), color: "muted" }]
    : failed ? [{ type: "MaterialBanner", key: "pathFailed", role: "error", ...twin("failed"), action: { ...twin("retry", "label"), onTap: "tRetryCaminos" } }]
      : [{ type: "CircularProgressIndicator", key: "pathSpin" }];
  return {
    type: "Scaffold",
    appBar: backBar(device === "tv", {}),
    body: { type: "Column", key: "pathWait", flex: 1, mainAxisAlignment: "center", crossAxisAlignment: "center", gap: 16, padding: { compact: 24, expanded: 48 }, children: body },
    ...(failed || missing ? {} : { every: { ms: POLL_MS, event: "tCaminos" } }),
  };
}

export function searchView({ query, status, items, enriching = false, partial = false, history = [], device = "phone" }) {
  const tv = device === "tv";
  const form = () => searchForm(tv, query, "searchForm", "q", "search", "searchHint", "searchGo");
  const body = tv ? [] : [form()];
  if (status === "fail") {
    body.push({ type: "MaterialBanner", key: "searchFailed", role: "error", ...twin("searchFailed"), action: { ...twin("retry", "label"), onTap: "sretry" } });
  } else if (status === "done" && items) {
    if (items.length === 0) body.push({ type: "Text", ...twin("noResults", "text"), color: "muted" });
    else body.push({ type: "titleGrid", key: "results", columns: { compact: 3, expanded: 6 }, items: items.slice(0, GRID_CAP).map(slim) });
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
    ...(status === "loading" ? { every: { ms: 1_000, event: "stick" } } : enriching ? { every: { ms: 1_500, event: "senrich" } } : {}),
  };
}

export function liveView({ cats, cat, items, query = "", searching = false, partial = false, failed = false, device = "phone" }) {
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
    ...(!failed && (searching || (query === "" && (!cats || !items))) ? { every: { ms: 1_000, event: "ltick" } } : {}),
  };
}

// La ruta live abierta desde un partido. `found`: lo que lleva la búsqueda (matchChannels, src/catalog.js), null antes de la primera
// tanda. Los canales nuevos van al final de su grupo y los botones salen siempre: cada clave es siempre lo mismo, y el foco de la TV
// sigue donde estaba. Un canal por fila y no en cuadrícula: hay que leer su nombre entero («14:10 · Premier League · Fulham vs. Arsenal»).
export function matchView({ match, found, failed = false, device = "phone" }) {
  const tv = device === "tv";
  const form = () => searchForm(tv, "", "liveSearch", "lq", "lsearch", "liveSearchHint", "lsearchGo");
  const heading = (key) => ({ type: "Text", ...twin(key, "text"), style: "h4" });
  const channels = (key, list) => list.map((c, n) => ({
    type: "ListTile", key: `${key}-${n}`, dense: true, title: c.title, titleEn: c.title,
    leading: { type: "CircleAvatar", ...(c.poster ? { image: c.poster } : {}), text: c.title.slice(0, 2).toUpperCase() },
    onTap: { go: { play: { ref: c.ref, kind: "live", id: c.id, title: c.title } } },
  }));
  const otherWays = { type: "Row", key: "matchElse", wrap: true, gap: 8, children: [
    { type: "ElevatedButton", key: "matchSports", ...twin("seeSports", "labelText"), icon: "sports", onPressed: "lsports" },
    { type: "Button", variant: "secondary", key: "matchServer", ...twin("changeServer", "labelText"), icon: "language", onPressed: "tServers" },
  ] };
  const { exact, maybe, done, partial } = found || { exact: [], maybe: [], done: false };
  const body = [
    ...(tv ? [] : [form()]),
    { type: "Column", key: "matchTitle", gap: 4, children: [
      { type: "Text", text: `${match.home} vs ${match.away}`, textEn: `${match.home} vs ${match.away}`, style: "h3" },
      ...(match.league ? [{ type: "Text", text: match.league, textEn: match.league, style: "caption", color: "muted" }] : []),
    ] },
  ];
  if (failed) body.push({ type: "MaterialBanner", key: "matchFailed", role: "error", ...twin("failed"), action: { ...twin("retry", "label"), onTap: "lretry" } });
  else if (exact.length) body.push(heading("matchHere"), ...channels("match", exact));
  else if (!done) body.push({ type: "CircularProgressIndicator", key: "matchSpin", ...twin("matchLooking", "text") });
  else body.push(heading("matchNone"), ...(partial ? [{ type: "Text", ...twin("searchPartial", "text"), style: "caption", color: "muted" }] : []));
  body.push(otherWays);
  if (maybe.length) body.push(heading("matchMaybe"), ...channels("maybe", maybe));
  return {
    type: "Scaffold",
    appBar: backBar(tv, tv ? { title: form() } : twin("live", "title")),
    body: { type: "SingleChildScrollView", key: "live-match", children: [{ type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: body }] },
    ...(!failed && !done ? { every: { ms: 1_000, event: "ltick", steady: true } } : {}), // steady: sin él, Kino espera el doble de lo que tardó la tanda
  };
}

const text = (key, extra = {}, vars) => ({ type: "Text", ...twin(key, "text", vars), ...extra });
const caption = (key, extra = {}, vars) => text(key, { style: "caption", color: "muted", ...extra }, vars);
const section = (key) => text(key, { style: "h4" });
const press = (event, arg) => ({ event, ...(arg !== undefined ? { arg } : {}), timeoutMs: PRESS_MS });

export function settingsView({ srv, busy, pluginVersion, appVersion, device }) {
  const status = !srv ? { badge: "checking", sub: null }
    : !srv.host ? { badge: "setServerNone", sub: null }
      : { badge: srv.ok ? "setServerOk" : "setServerDown", sub: srv.total ? twin("setServerPos", "subtitle", { i: srv.index, n: srv.total }) : null };
  const deviceName = device === "tv" ? ["televisor", "TV"] : device === "desktop" ? ["computador", "desktop"] : ["teléfono", "phone"];
  const rows = [
    ["aboutPlugin", [pluginVersion, pluginVersion]],
    ["aboutKino", [appVersion || "?", appVersion || "?"]],
    ["aboutDevice", deviceName],
  ].map(([k, v], n) => ({ type: "TableRow", key: "diag" + n, children: [
    { type: "TableCell", ...twin(k) },
    { type: "TableCell", text: v[0], textEn: v[1] },
  ] }));
  return {
    type: "Scaffold",
    appBar: backBar(device === "tv", { ...twin("setTitle", "title") }),
    body: { type: "SingleChildScrollView", key: "settings-page", children: [{ type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: [
      { type: "Card", key: "connCard", children: [
        section("setConnection"),
        caption("setConnectionHint"),
        { type: "ListTile", key: "serverRow", ...twin("setServer", "title"), ...(status.sub || {}), leading: { type: "Icon", name: "language" },
          trailing: { type: "Badge", ...twin(status.badge) } },
        { type: "Row", wrap: true, gap: 8, children: [
          { type: "ElevatedButton", key: "switchServer", ...twin("setSwitch", "labelText"), icon: "refresh", ...twin("setSwitchHint", "tooltip"), enabled: !busy, onPressed: press("srv.switch") },
          { type: "Button", variant: "secondary", key: "refreshServers", ...twin("setRefresh", "labelText"), icon: "download", ...twin("setRefreshHint", "tooltip"), enabled: !busy, onPressed: press("srv.refresh") },
          { type: "TextButton", key: "checkServer", ...twin("setCheck", "labelText"), enabled: !busy, onPressed: press("srv.check") },
        ] },
      ] },
      { type: "Card", key: "adultCard", children: [
        section("setAdultTitle"),
        caption("setAdultHint"),
        { type: "settings", key: "adultForm", keys: ["showAdult"], autoSave: true, onSaved: "saved" },
      ] },
      { type: "Card", key: "liveCard", children: [
        section("setLiveTitle"),
        caption("setLiveHint"),
        { type: "settings", key: "liveForm", keys: ["liveFormat"], autoSave: true, onSaved: "saved" },
      ] },
      { type: "Card", key: "homeCard", children: [
        section("setHomeTitle"),
        caption("setHomeHint"),
        { type: "settings", key: "homeForm", keys: ["homeCountry"], autoSave: true, onSaved: "saved" },
      ] },
      { type: "Card", key: "aboutCard", children: [
        section("setAbout"),
        { type: "DataTable", key: "aboutTable", columns: [{ flex: 2 }, { flex: 3 }], wrap: true, zebra: true, children: rows },
      ] },
    ] }] },
    ...(!srv ? { every: { ms: 1_000, event: "sstatus" } } : {}),
  };
}

// Pantalla previa al Home mientras se verifican los servidores (health check). El tick dispara el chequeo.
export function verifyingView({ device } = {}) {
  const wait = [{ type: "CircularProgressIndicator", key: "verifySpin" }, { type: "Text", ...twin("verifying", "text"), textAlign: "center", color: "muted" }];
  return {
    type: "Scaffold",
    appBar: {
      type: "AppBar", divider: false, mergeWithKinoBar: true, dense: true,
      leading: barButton("close", "close", "close", { go: { close: true } }),
      title: title(),
    },
    body: { type: "Column", key: "verifying", flex: 1, mainAxisAlignment: "center", crossAxisAlignment: "center", gap: 16, padding: { compact: 24, expanded: 48 }, children: device === "tv" ? [waitBox(wait, { crossAxisAlignment: "center", gap: 16, padding: 16 })] : wait },
    every: { ms: POLL_MS, event: "tick" },
  };
}

// Selector de servidor al abrir el plugin por primera vez: la persona elige desde dónde ver (no se entra con uno al azar).
// `servers`: { current, items } ya ordenados (hispanohablantes primero). El primero sale resaltado. Mientras cargan (o si
// no llegan) se ve la carga (o el error) del torneo, src/ui/torneoEstados.js.
export function firstPickView({ servers }) {
  const appBar = {
    type: "AppBar", divider: false, mergeWithKinoBar: true, dense: true,
    leading: barButton("close", "close", "close", { go: { close: true } }),
    title: title(),
  };
  const items = (servers.items || []).slice(0, 60);
  const rows = items.map((s, idx) => {
    const hasCountry = s.label !== s.host;
    const ttl = hasCountry ? s.label : s.host;
    const sub = hasCountry ? (s.https ? s.host : `${s.host} · http`) : (s.https ? "" : "http");
    const leading = s.flag
      ? { type: "Image", key: "fpflag-" + s.i, url: `https://flagcdn.com/w40/${s.flag}.png`, w: 32, h: 24 }
      : { type: "Icon", name: "language" };
    return {
      type: "ListTile", key: "fprow-" + s.i, title: ttl, titleEn: ttl, selected: idx === 0, leading,
      ...(sub ? { subtitle: sub, subtitleEn: sub } : {}),
      ...(idx === 0 ? { trailing: { type: "Icon", name: "check" } } : {}),
      onTap: { event: "srv.first", arg: String(s.i) },
    };
  });
  const list = items.length ? rows : [{ type: "Text", key: "fpEmpty", ...twin("setServerNone", "text"), color: "muted" }];
  return {
    type: "Scaffold", appBar,
    body: { type: "Column", key: "fpPage", flex: 1, children: [
      { type: "SingleChildScrollView", key: "fpScroll", flex: 1, children: [{ type: "Column", padding: { compact: 16, expanded: 24 }, gap: 12, children: [
        { type: "Text", ...twin("firstPickTitle", "text"), style: "h4" },
        { type: "Text", ...twin("firstPickHint", "text"), color: "muted" },
        ...list,
      ] }] },
    ] },
  };
}
