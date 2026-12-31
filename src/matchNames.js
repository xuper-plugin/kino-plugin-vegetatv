// Qué canales de un servidor pueden pasar un partido, leyendo sus nombres. Funciones puras, sin kino.
// La regla es no inventar: «este partido» es solo un canal que nombra a los dos equipos sin que le sobre nada (ni otro equipo, ni
// un filial, ni el femenino, ni otra fecha). Ante la duda baja de grupo o no sale.

// ---- palabras ----

// Los paneles disfrazan los nombres: «€VENTO 2 · L1g4 Ingl3sa · Fulh4m Vs Ars3nal», «Cⓐmpeoⓝes», «ᴸᴵᴳᴬ ᴹˣ» (NFKD deshace los dos últimos).
const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", $: "s", "€": "e", "@": "a" };
const LETTERS = { æ: "ae", ø: "o", ß: "ss", ł: "l", đ: "d", ı: "i" };
const plain = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f'’`´]/g, "").toLowerCase()
  .replace(/[æøßłđı]/g, (c) => LETTERS[c]).replace(/\b([a-z])\.(?=[a-z]\b)/g, "$1"); // «F.C» es «fc»
const unmask = (s) => (/[013457$€@]/.test(s) ? s.replace(/[a-z0-9$€@]*[a-z][a-z0-9$€@]*/g, (w) => w.replace(/[013457$€@]/g, (c) => LEET[c])) : s);
/** Cada palabra de un texto ya `plain`, como está escrita y sin disfraz. */
const words = (s) => s.split(/[^a-z0-9$€@]+/).filter((w) => /[a-z0-9]/.test(w)).map((w) => [w, unmask(w)]);
/** El texto sin disfraz, con las palabras separadas por un espacio. */
const clear = (s) => unmask(plain(s)).replace(/[^a-z0-9]+/g, " ").trim();
const set = (s) => new Set(s.split(" "));

const MONTHS = ["jan(?:uary)?|ene(?:ro)?", "feb(?:ruary|rero)?", "mar(?:ch|zo)?", "apr(?:il)?|abr(?:il)?", "mayo?", "june?|junio", "july?|julio",
  "aug(?:ust)?|ago(?:sto)?", "sept?(?:ember|iembre)?", "oct(?:ober|ubre)?", "nov(?:ember|iembre)?", "dec(?:ember)?|dic(?:iembre)?"];
// Lo que un club lleva o no lleva según quién lo escriba.
const AFFIX = set("fc cf sc ac as afc cfc cd ud sd ca cs cp rc rcd ssc ss us sv vfb vfl tsg fk sk if ff bk club deportivo deportiva deportes futbol futebol football de del la las el los al y and of the e do da dos di");
// Lo que un panel escribe al lado de un equipo y no es otro equipo: hora, día, calidad, cadena, competición.
const NOISE = new RegExp("^(?:" + [
  "\\d+(?:am|pm|hs?|hrs?|p|fps)?", "am|pm|hs?|hrs?|utc|gmt|es?t|pt|cet", ...MONTHS, "(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?",
  "lun(?:es)?|mar(?:tes)?|mie(?:rcoles)?|jue(?:ves)?|vie(?:rnes)?|sab(?:ado)?|dom(?:ingo)?", "[fuq]?hd[rtv]*|fullhd|sd|hq|lq|low|[48]k|hevc|h26[45]|raw|vip|backup|op\\d*|opc\\d*|opcion|feed|alt",
  "vs?|x|live|vivo|en|directo|hoy|today|ppv|tv|canal|channel|ch|eventos?|events?|partidos?|match(?:es)?|games?|time|jornada|fecha|ronda|round|match(?:week|day)|final|full|epl\\d*|soccer",
  "espn\\d*|dazn\\d*|sky|sports?|fox|tnt\\d*|bein|movistar|m|disney|prime|plus|premium",
  "uefa|conmebol|liga|laliga|ligue|league|lega|serie|premier|bundesliga|champions?|libertadores|sudamericana|copa|cup|coupe|championship|spfl|mls",
  "uk|usa|gb|eng|es|esp|mx|lat|latam|nl|fr|it", "english|spanish|italian|german|french|portugal|spain|england|inglesa|espanola",
  "wom[ae]ns?|fem|femen\\w*|femin\\w*|ladies|frauen|wsl|nwsl|uwcl|youth|juvenil(?:es)?|u\\d\\d|sub\\d*", // solo llegan aquí si el partido también lo es (kindOf)
].join("|") + ")$");
const spare = (w) => w.some((f) => NOISE.test(f) || AFFIX.has(f));

// ---- equipos ----

const SAME = { utd: "united", atco: "atletico", barca: "barcelona", barcellona: "barcelona", nottm: "nottingham", munchen: "munich", lisboa: "lisbon" };
// Como los llama el servicio: como también los llaman.
const ALSO = {
  "internazionale": ["inter milan"], "athletic club": ["athletic bilbao"], "tottenham hotspur": ["spurs"], "wolverhampton wanderers": ["wolves"],
  "borussia monchengladbach": ["gladbach"], "fc cologne": ["koln", "colonia"], "guadalajara": ["chivas"], "manchester united": ["man u"], "paris saint germain": ["psg"],
};
// Una palabra que llevan varios equipos, o un país: sola no dice cuál es («Real», «Inter», «Manchester», «Atlético»).
const SHARED = set("real atletico athletic inter internacional sporting sport united city town county rovers wanderers albion union racing nacional independiente america central universidad universitario estudiantes gimnasia olimpia olympique santa santo san saint st manchester madrid milan sheffield bristol dundee borussia bayer eintracht red bull star new york los angeles dynamo dinamo lokomotiv spartak cska paris rio sao buenos aires ciudad cali cordoba guadalajara "
  + "mexico argentina brasil brazil chile colombia peru ecuador uruguay paraguay bolivia venezuela panama honduras guatemala salvador espana spain francia france italia italy alemania germany inglaterra england portugal canada australia japon japan marruecos morocco turquia turkey egipto egypt");
const FILIAL = set("b c ii iii castilla atletic promesas");
const OF_KIND = /^(?:w|f|wom[ae]ns?|fem|femen\w*|femin\w*|ladies|frauen|youth|juvenil|u\d\d|sub\d*)$/;

const teamWords = (name) => {
  const all = clear(name).split(" ").filter((w) => !OF_KIND.test(w));
  const own = all.filter((w) => !AFFIX.has(w) && !/^\d+$/.test(w));
  return own.length ? own : all;
};
/** Si una palabra dice sola de qué equipo se habla. [common]: las que llevan los dos del partido («Melbourne City» y «Melbourne Victory»). */
const tells = (t, common) => t.length > 2 && !SHARED.has(t) && !common.has(t);
/** Una letra de más, de menos o cambiada en una palabra larga («N0tt1nghtm», «B0urn3moth»). */
function typo(a, b) {
  if (Math.min(a.length, b.length) < 8 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0;
  while (i < a.length && a[i] === b[i]) i++;
  while (j < a.length - i && j < b.length - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

/**
 * Cuánto de un equipo ([want], sus palabras) nombran [ws]: { score, rest }. 2: el nombre entero, con abreviaturas claras («Man Utd»,
 * «Atl. Madrid», «CC Mariners»); 1: una parte que no se confunde («Newcastle»); 0: nada seguro. [rest]: lo que no es del equipo.
 */
function take(want, ws, common) {
  const left = [...want];
  let exact = 0, short = Infinity;
  const pass = (list, find) => list.filter((w) => { const hit = find(w); if (hit) left.splice(hit[0], hit[1]); return !hit; });
  const at = (ok) => { const i = left.findIndex(ok); return i < 0 ? null : [i, 1]; };
  let rest = pass(ws, (w) => { const hit = at((t) => w.some((f) => f === t || SAME[f] === t || typo(f, t))); if (hit) exact++; return hit; });
  rest = pass(rest, (w) => {
    if (spare(w)) return null; // «LIVE» no es Liverpool
    const f = w[1];
    let hit = at((t) => t.startsWith(f));
    for (let i = 0; !hit && f.length > 1 && i + f.length <= left.length; i++) if (left.slice(i, i + f.length).every((t, k) => t[0] === f[k])) hit = [i, f.length];
    if (hit) short = Math.min(short, f.length);
    return hit;
  });
  const abbreviated = short < Infinity;
  const whole = !left.length && (!abbreviated || (want.length > 1 ? exact > 0 || short > 2 : short > 3));
  const part = left.length > 0 && !abbreviated && !left.some((t) => FILIAL.has(t)) && want.some((t) => !left.includes(t) && tells(t, common));
  return { score: whole ? 2 : part ? 1 : 0, rest };
}
/** [names]: el equipo con cada nombre suyo. Si a [ws] le sobra una palabra sin explicar («Inter Miami», «Real Sociedad», «Barcelona B»), no es él. */
const isTeam = (names, ws, common) => Math.max(...names.map((want) => { const r = take(want, ws, common); return r.rest.every(spare) ? r.score : 0; }));
/** [ws] puede ser el equipo sin que sea seguro: una palabra suya con otras de más («Estoril Praia»), o solo una que comparte («Manchester»). */
const akin = (names, ws, common) => names.some((want) => {
  const { rest } = take(want, ws, common);
  return ws.some((w) => tells(w[1], common) && !spare(w) && want.includes(w[1])) || (rest.length < ws.length && rest.every(spare));
});
/** Los dos en un mismo trozo, sin nada que los separe («Coventry 19:30 Brentford»): al menos uno, entero. */
const together = (a, b, ws, common) => a.some((want) => { const r = take(want, ws, common); return r.score > 0 && r.score + isTeam(b, r.rest, common) > 2; });

// ---- fecha, femenino y otros deportes ----

const MONTH = "(" + MONTHS.join("|") + ")";
const monthOf = (s) => MONTHS.findIndex((m) => new RegExp("^(?:" + m + ")$").test(s));
// Cada forma de escribir la fecha con su lectura, [día, mes] (o las dos posibles).
const DATES = [
  [/\b20\d\d-(\d\d)-(\d\d)\b/, (a, b) => [[b, a - 1]]],
  [/\b(\d\d)-(\d\d)-20\d\d\b/, (a, b) => [[a, b - 1]]],
  [new RegExp("\\b(\\d{1,2})\\.?\\s+(?:de\\s+)?" + MONTH + "\\b"), (a, b) => [[a, monthOf(b)]]],
  [new RegExp("\\b" + MONTH + "\\.?\\s+(\\d{1,2})\\b"), (a, b) => [[b, monthOf(a)]]],
  [/\b(\d{1,2})\/(\d{1,2})\b/, (a, b) => [[a, b - 1], [b, a - 1]]],
];
const NEAR = 42 * 60 * 60 * 1000; // el día de antes o el de después: cada panel escribe la hora de su país
/** Si [s] trae una fecha que no es la del partido: muchas listas guardan eventos de hace meses. */
function otherDay(s, when) {
  if (!(when > 0)) return false;
  for (const [re, read] of DATES) {
    const m = re.exec(s);
    if (!m) continue;
    const y = new Date(when).getUTCFullYear();
    return !read(m[1], m[2]).some(([d, mo]) => [y - 1, y, y + 1].some((yy) => Math.abs(Date.UTC(yy, mo, d, 12) - when) < NEAR));
  }
  return false;
}

// Femenino y juveniles: el partido y el canal tienen que decir lo mismo, esté en el nombre o en su categoría.
const WOMEN = /\b(?:wom[ae]ns?|fem|femen\w*|femin\w*|ladies|frauen|nwsl|wsl|uwcl|liga f)\b|\((?:w|f)\)/;
const YOUTH = /\b(?:u ?-?(?:1[4-9]|2[0-3])|sub ?-?(?:1[4-9]|2[0-3])|youth|juvenil(?:es)?|reserv\w*|primavera)\b/;
const kindOf = (s) => (WOMEN.test(s) ? 1 : 0) + (YOUTH.test(s) ? 2 : 0);
const OTHER_SPORT = /\b(?:ufc|mma|pfl|bkfc|bellator|box(?:ing|eo)?|fights?|walki|combate|wwe|aew|nba|wnba|nbl|acb|endesa|euroleague|ncaa\w*|nfl|cfl|college football|american football|nhl|ahl|ohl|whl|khl|mlb|milb|lmp|basket\w*|baloncesto|pallavolo|pallamano|vol+ey\w*|voleibol|hand ?ball|balonmano|futsal|hockey|beisbol|baseball|tenn?is|padel|golf|f ?1|formula|moto\w*|mxgp|nascar|rugby|cricket|afl|nrl|gaa\w*|darts|pdc|snooker|cycling|ciclismo|horse|clipmyhorse|esports)\b/;
const OVER = /\b(?:replays?|repeticion|highlights?|resumen)\b|(?:^|[|·])\s*(?:end|ended|finalizado)\s*(?:[|·]|$)/;

// ---- liga ----

// [cómo la escribe el servicio, cómo la escriben los paneles, y cuándo es la de otro país]. Una que no está se busca por su nombre entero.
const LEAGUES = [
  [/^(english )?premier league$/, /\b(premier league|epl|liga inglesa)\b(?! darts)/, /russia|egypt|india|ukrain|kazakh/],
  [/^uefa champions league$/, /\b(champions( league)?|campeones|ucl)\b/, /\b(afc|caf|concacaf)\b/],
  [/europa league$/, /\beuropa league\b/], [/conference league$/, /\bconference league\b/],
  [/libertadores/, /\blibertadores\b/], [/sudamericana/, /\bsudamericana\b/],
  [/^(spanish )?la ?liga$/, /\b(la ?liga|liga espanola|liga spagnola)\b(?! (mx|pro|argentina|hypermotion|smartbank))/],
  [/^(italian )?serie a$/, /\b(serie a|liga italiana)\b/, /bras|braz|ecuador/],
  [/^(german )?bundesliga$/, /\b(bundesliga|liga alemana)\b/], [/^(french )?ligue 1$/, /\bligue ?1\b/],
  [/liga (bbva )?mx$/, /\bliga (bbva )?(mx|mexico|mexicana)\b/],
  [/^liga portugal$|primeira liga/, /\b(liga portugal|primeira liga)\b/], [/^saudi pro league$/, /\b(saudi (pro )?league|roshn)\b/],
  [/^a league( men)?$/, /\ba league\b/], [/^(spfl|scottish) premiership$/, /\b(spfl|scottish)\b/], [/^(mls|major league soccer)$/, /\b(mls|major league soccer)\b/],
  [/colombian|betplay/, /\b(betplay|liga colombiana|futbol colombiano)\b/], [/liga profesional/, /\b(liga profesional|liga argentina|futbol argentino)\b/],
  [/^brazilian serie a$|brasileir/, /\bbrasileir\w*\b/],
];
// En una categoría, la segunda división; en un canal («DAZN LaLiga 2»), su número.
const SECOND = /\b(?:premier league|la ?liga|bundesliga|liga portugal|primeira liga) 2\b|\b2 bundesliga\b/g;
const speaksOf = ([, re, other], s) => re.test(s) && !(other && other.test(s));
/** «Serie A / Bundesliga / Premier / Ligue 1»: una categoría de varias ligas no es la de ninguna; ahí cada canal nombra la suya. */
const mixed = (s) => LEAGUES.filter((l) => speaksOf(l, s)).length > 1;
/** Si un texto `clear` nombra la liga. Un amistoso no es de ninguna. */
function leagueTest(league) {
  const l = clear(league), known = LEAGUES.find(([re]) => re.test(l));
  if (known) return (s) => speaksOf(known, s);
  return l.split(" ").length > 1 && !/friendly/.test(l) ? (s) => (" " + s + " ").includes(" " + l + " ") : () => false;
}

// ---- un partido contra las categorías y los canales de un servidor ----

/** { home, away, league, date } del servicio, listo para comparar. */
export function readMatch({ home, away, league, date }) {
  const teams = [home, away].map((t) => [t, ...(ALSO[clear(t)] || [])].map(teamWords));
  const ours = new Set(teams[0].flat());
  return {
    teams, common: new Set(teams[1].flat().filter((w) => ours.has(w))),
    // Casi ningún nombre habla de estos equipos: se descartan por las tres primeras letras antes de leerlos despacio.
    hint: new RegExp("\\b(?:" + [...new Set(teams.flat(2).map((w) => w.slice(0, 3)))].join("|") + ")"),
    league: leagueTest(league), known: LEAGUES.some(([re]) => re.test(clear(league))), kind: kindOf(plain([league, home, away].join(" | "))), when: Date.parse(date),
  };
}

const EVENTS = /\b(?:eventos?|events?|evenements?|partidos?|match(?:es)?|agenda|futbol|football|soccer|listings?|live only)\b/;
const ON_DEMAND = /\b(?:od|on demand|24 7|series|movies?|cinema|cine|peliculas)\b/;
const PLATFORMS = /\b(?:ppv|espn play|dazn|disney|prime video|paramount|peacock|fanatiz|viaplay|stan|optus|shahid)\b|\bespn ?\+/;

/**
 * Dónde mirar, lo más probable primero. 0: nombra la liga; 1: habla de partidos o de varias ligas; 2: plataformas con un canal por
 * partido; 3: otra de deportes; 4: la de otra liga (un amistoso o una copa sí puede estar ahí: esos no la dejan para el final);
 * null: ahí no.
 */
export function categoryTier({ title, genre }, who) {
  const raw = plain(title), s = clear(title), kind = kindOf(raw);
  if (OTHER_SPORT.test(s) || OTHER_SPORT.test(raw) || OVER.test(raw) || (kind && kind !== who.kind)) return null; // `s` lee «f1» como «fi»
  if (who.league(s)) return who.league(s.replace(SECOND, " ")) ? 0 : null;
  const tier = EVENTS.test(s) || mixed(s) ? 1 : PLATFORMS.test(raw) && !ON_DEMAND.test(s) ? 2 : genre === "deportes" ? 3 : null;
  return tier !== null && who.known && !mixed(s) && LEAGUES.some((l) => speaksOf(l, s)) ? 4 : tier;
}

const CLOCK = /\b\d{1,2}[:.]\d\d(?::\d\d)?\s*(?:am|pm|hs?)?\b/g;
const FIELD = /[^a-z0-9\s.&+()$€@#!*_–—-]+/; // «|», «·», «:», «[UK]», «◘»…
const VERSUS = /\s+(?:vs?\.?|x|contra|@)\s+|\s+[-–—]+\s*|\s*[-–—]+\s+/;
const CLASH = /\s(?:vs?\.?|x|contra|@)\s/;
const OTHER_MATCH = -1;

function rankOf(name, cat, inLeague, who) {
  const raw = plain(name).replace(/\bv\/s\b/g, "vs"), s = unmask(raw);
  const hinted = who.hint.test(raw) || who.hint.test(s), named = inLeague || who.league(s.replace(/[^a-z0-9]+/g, " "));
  if (!hinted && !named) return 0;
  if (OTHER_SPORT.test(s) || OVER.test(raw) || kindOf(raw + " | " + cat) !== who.kind) return 0;
  if (hinted) {
    if (otherDay(raw, who.when)) return OTHER_MATCH;
    const [home, away] = who.teams, { common } = who;
    let one = false;
    for (const field of raw.replace(CLOCK, " ").replace(/\((?:w|f)\)/g, " ").split(FIELD)) {
      const sides = field.split(VERSUS).map(words).filter((l) => l.length);
      const h = sides.map((x) => isTeam(home, x, common)), a = sides.map((x) => isTeam(away, x, common));
      if (h.some((x, i) => x && a.some((y, j) => y && i !== j))) return 1;
      if (sides.length === 1 && (together(home, away, sides[0], common) || together(away, home, sides[0], common))) return 1;
      // Suelto (o al lado de «LA LIGA -») es el canal propio del equipo; con un rival, otro partido, salvo que ese lado se le parezca.
      const own = (names, got, other) => got.some((x, i) => {
        const rival = sides.filter((l, j) => j !== i && !l.every(spare));
        return rival.length ? x > 0 && rival.some((l) => akin(other, l, common)) : x > (named ? 0 : 1) && names.some((n) => n.length > 1 || !SHARED.has(n[0]));
      });
      one = one || own(home, h, away) || own(away, a, home);
    }
    if (one) return 2;
  }
  if (CLASH.test(raw)) return OTHER_MATCH;
  return /#{3}|☰/.test(name) ? 0 : inLeague ? 3 : named ? 4 : 0; // «##### EPL #####» es un rótulo de la lista
}

/**
 * Los canales [names] de la categoría [cat], cada uno con su grupo. 1: nombra a los dos equipos; 2: a uno (su canal propio, o el
 * otro mal escrito); 3: es de la categoría de la liga; 4: nombra la liga; 0: nada que ver. En una lista que va por partido o por
 * equipo, lo que no es de este partido es de otro.
 */
export function rankChannels(names, cat, who) {
  const inLeague = who.league(clear(cat)) && !mixed(clear(cat)), context = plain(cat);
  const ranks = names.map((n) => rankOf(n, context, inLeague, who));
  const byMatch = ranks.some((r) => r === 1 || r === 2 || r === OTHER_MATCH) || (ranks.includes(4) && names.some((n) => CLASH.test(plain(n))));
  return ranks.map((r) => (r === OTHER_MATCH || (byMatch && r > 2) ? 0 : r));
}
