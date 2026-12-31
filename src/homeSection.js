// «Hoy en vivo», la sección que Vegeta TV ofrece para el Inicio del celular (homeSections, apiVersion 44; la agrega la persona).
// Los colores son propios, no papeles del tema: la tarjeta se lee igual en una página clara y en una oscura.
import { fetchMatches, isLive, matchQuery } from "./football.js";
import { same, txt } from "./ui/scene.js";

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

// Ni marcador ni minuto: Kino muestra lo guardado 15 minutos o más, y serían viejos.
const when = (m) => (isLive(m)
  ? { type: "Column", width: 80, padding: 8, background: "#D50032", polygon: [[0.1, 0], [1, 0], [0.9, 1], [0, 1]],
    children: [txt("EN VIVO", "LIVE", { style: "label", bold: true, fill: true, textAlign: "center" })] }
  : same(new Date(m.date).toTimeString().slice(0, 5), { style: "h2", color: VIOLET, width: 96, textAlign: "center" }));

const name = (team, textAlign) => same(team.name, { bold: true, maxLines: 2, fill: true, textAlign });

const card = (m) => ({
  type: "Column", width: 240, radius: "large", padding: { y: 12 }, gap: 8,
  background: { type: "gradient", colors: [VIOLET, "#1C0050"], angle: 160 },
  // El servicio no dice qué canal lo pasa: abre En vivo ya buscado (liveQuery, screen.js). Un `go` no despierta al plugin.
  onTap: { go: { screen: { route: "live", args: { lq: matchQuery(m) } } } },
  children: [
    txt(m.league || "Fútbol", m.league || "Soccer", { style: "caption", bold: true, color: "#FFC92E", maxLines: 1, padding: { x: 12 } }),
    // Dentro de lo que se desliza de lado Kino no reparte `flex`: la banda va en dp (8 + 64 + 96 + 64 + 8) y los nombres en un GridView.
    { type: "Row", fill: true, padding: { x: 8, y: 16 }, background: "#FFFFFF", polygon: [[0, 0.1], [1, 0], [1, 0.9], [0, 1]],
      mainAxisAlignment: "spaceBetween", crossAxisAlignment: "center", children: [crest(m.home), when(m), crest(m.away)] },
    // El alto de dos líneas aunque haya una: todas las tarjetas miden lo mismo.
    { type: "GridView", columns: 2, gap: 8, padding: { x: 12 }, minHeight: 40, children: [name(m.home, "start"), name(m.away, "end")] },
  ],
});

export async function homeSection() {
  // Si el servicio no responde y lo guardado ya es viejo, lanza: Kino deja la sección como estaba.
  const matches = await fetchMatches({ maxAge: HOUR });
  if (!matches.length) return null;
  const soon = matches.some((m) => isLive(m) || Date.parse(m.date) - Date.now() < HOUR);
  return {
    ttlMinutes: soon ? 15 : 60, // si no, al próximo le falta más de una hora y manda el tope
    root: { type: "SingleChildScrollView", direction: "horizontal", children: [
      // El margen va dentro de lo que se desliza: la fila sale por el borde del teléfono.
      { type: "Row", padding: { x: 16 }, gap: 12, children: matches.slice(0, MAX).map(card) },
    ] },
  };
}
