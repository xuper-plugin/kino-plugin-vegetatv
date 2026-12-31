// «Hoy en vivo», la sección que Vegeta TV ofrece para el Inicio del celular (homeSections, apiVersion 44; la agrega la persona).
// Los colores son propios, no papeles del tema: la tarjeta se lee igual en una página clara y en una oscura.
import { fetchMatches, isLive, matchRef, clock } from "./football.js";
import { same, txt } from "./ui/scene.js";
import { DAYS, MONTHS } from "./ui/torneoMas.js";

const MAX = 10;
const HOUR = 60 * 60 * 1000;
const VIOLET = "#5F00D0";

/** El escudo; sin uno https, la inicial en un círculo. La inicial sale también si el escudo no carga. */
const crest = (team) => ({
  type: "Image", ...(/^https:\/\//.test(team.logo || "") ? { url: team.logo } : { radius: "full" }),
  alt: "Escudo de " + team.name, altEn: team.name + " crest", width: 64, aspect: "1:1", fit: "contain",
  fallback: { type: "Column", background: VIOLET, mainAxisAlignment: "center", crossAxisAlignment: "center",
    children: [same([...team.name][0].toUpperCase(), { style: "h2" })] },
});

/** ["mié 31 dic", "Wed Dec 31"], el día del teléfono; vacío sin fecha. */
function day(m) {
  const d = new Date(m.date);
  if (Number.isNaN(d.getTime())) return ["", ""];
  const [w, mo] = [DAYS[d.getDay()], MONTHS[d.getMonth()]].map((names) => names.map((s) => s.slice(0, 3)));
  return [`${w[0]} ${d.getDate()} ${mo[0]}`, `${w[1]} ${mo[1]} ${d.getDate()}`];
}

// Kino puede dibujar por la mañana la tarjeta guardada de anoche: por eso el día, y desde cuándo está en vivo. Sin marcador ni
// minuto, que serían los de entonces.
function when(m) {
  const [es, en] = (clock(m) || ["", ""]).map((s) => s.replace(/ /g, "\u00a0")); // «2:30 p. m.» no se parte en dos líneas
  const line = (a, b, extra) => txt(a, b, { fill: true, textAlign: "center", ...extra });
  if (isLive(m)) {
    return { type: "Column", width: 96, padding: { x: 8, y: 4 }, background: "#D50032", polygon: [[0.08, 0], [1, 0], [0.92, 1], [0, 1]], children: [
      line("EN VIVO", "LIVE", { style: "label", bold: true }),
      ...(es ? [line(`desde ${es.startsWith("1:") ? "la" : "las"} ${es}`, `since ${en}`, { style: "caption" })] : []),
    ] };
  }
  const [[hour, half], [, halfEn]] = [es, en].map((s) => s.split(/\u00a0(.*)/));
  return { type: "Column", width: 96, children: [
    line(hour, hour, { style: "h2", color: VIOLET }), line(half, halfEn, { style: "label", bold: true, color: VIOLET }),
  ] };
}

const card = (m) => {
  const [es, en] = day(m).map((d) => [d, m.league].filter(Boolean).join(" · "));
  return {
    type: "Column", width: 240, radius: "large", padding: { y: 12 }, gap: 8,
    background: { type: "gradient", colors: [VIOLET, "#1C0050"], angle: 160 },
    // Abre En vivo buscando el canal de este partido (matchOf, screen.js). Un `go` no despierta al plugin.
    onTap: { go: { screen: { route: "live", args: { match: matchRef(m) } } } },
    children: [
      txt(es || "Fútbol", en || "Soccer", { style: "caption", bold: true, color: "#FFC92E", maxLines: 1, padding: { x: 12 } }),
      // Dentro de lo que se desliza de lado Kino no reparte `flex`: la banda va en dp (8 + 64 + 96 + 64 + 8).
      { type: "Row", fill: true, padding: { x: 8, y: 16 }, background: "#FFFFFF", polygon: [[0, 0.1], [1, 0], [1, 0.9], [0, 1]],
        mainAxisAlignment: "spaceBetween", crossAxisAlignment: "center", children: [crest(m.home), when(m), crest(m.away)] },
      // El alto de dos líneas aunque haya una: todas las tarjetas miden lo mismo.
      same(`${m.home.name} vs ${m.away.name}`, { bold: true, maxLines: 2, fill: true, textAlign: "center", padding: { x: 12 }, minHeight: 40 }),
    ],
  };
};

export async function homeSection() {
  // Si el servicio no responde y lo guardado ya es viejo, lanza: Kino deja la sección como estaba.
  const matches = await fetchMatches({ maxAge: HOUR });
  if (!matches.length) return null;
  const at = (m) => Date.parse(m.date) || 0;
  const soon = matches.some((m) => isLive(m) || at(m) - Date.now() < HOUR);
  // Se escogen por importancia (el orden de fetchMatches) y se muestran por hora, lo que está en vivo primero.
  const shown = matches.slice(0, MAX).sort((a, b) => isLive(b) - isLive(a) || at(a) - at(b));
  return {
    ttlMinutes: soon ? 15 : 60, // si no, al próximo le falta más de una hora y manda el tope
    root: { type: "SingleChildScrollView", direction: "horizontal", children: [
      // El margen va dentro de lo que se desliza: la fila sale por el borde del teléfono.
      { type: "Row", padding: { x: 16 }, gap: 12, children: shown.map(card) },
    ] },
  };
}
