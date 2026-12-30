// Las filas del Inicio armado con el catálogo (src/torneoFilas.js), debajo del diseño. En el celular son los titleRail de
// Kino (un nodo cada uno, con su «ver todo»); en la TV, las filas de titleCard con «Ver más» al final (src/tvView.js). PURO.
import { txt } from "./scene.js";
import { rowNode, moreCard, tvFocusData } from "../tvView.js";
import { cardOf, langChips } from "../screenView.js";
import { matchQuery } from "../football.js";

const slim = ({ overview, ...rest }) => rest;

/** Los idiomas de las filas, como en el Inicio de antes: solo cuando hay más de uno. */
const chips = (data) => (data.langs.length > 1 ? [langChips(data.langs, data.lang)] : []);
// El Inicio de antes metía sus filas en una columna con margen; en la lista del torneo cada una lleva el suyo.
const margin = { padding: { x: 12, y: 8 } };

export const filasPhone = (data) => [...chips(data).map((c) => ({ ...c, ...margin })), ...data.filas.map((f) => ({
  type: "titleRail", ...margin, key: f.id, title: f.title, titleEn: f.titleEn, ...(f.ref ? { ref: f.ref } : {}), size: "medium",
  items: f.items.map((c) => slim(cardOf(c))),
}))];

/** Los partidos que la placa del en vivo no alcanza a mostrar (tiene 3; la lista de antes, 6). */
export const masPartidos = (matches) => (matches || []).slice(3, 6).map((m) => ({
  type: "ListTile", key: "match-more-" + m.id, dense: true,
  title: `${m.home.name} vs ${m.away.name}`, titleEn: `${m.home.name} vs ${m.away.name}`,
  subtitle: m.league, subtitleEn: m.league, onTap: { event: "go", arg: "match:" + matchQuery(m) },
}));

/** [per]: cuántos títulos muestra cada categoría; el resto está tras su «Ver más». */
// Filas y tarjetas van por posición, no por categoría ni título (ver torneoTv.js: el foco no se pierde si la lista cambia).
export const filasTv = (data, per = Infinity) => [...chips(data).map((c) => ({ ...c, padding: { x: 48 } })), ...data.filas.map((f, i) => {
  const key = "tvRail-fila-" + i;
  const row = rowNode(key, { text: f.title, textEn: f.titleEn, padding: { start: 48 } }, (f.ref ? f.items.slice(0, per) : f.items).map(cardOf), tvFocusData, { more: f.ref ? moreCard(key, f) : null });
  if (!row) return row;
  const [title, scroll] = row.children;
  // Kino recuerda la key pulsada por el `focus` y al volver la enfoca; el `go` de una tarjeta es el que Kino usaría solo (el
  // título que está en pantalla), así abre al instante.
  const cards = scroll.children.map((n, j) => {
    const more = n.key === key + "-more", k = more ? n.key : key + "-" + j;
    return { ...n, key: k, onTap: { ui: [{ focus: k }], go: more ? n.onTap.go : { title: { ref: n.item.ref, kind: n.item.kind, id: n.item.id } } } };
  });
  // Las tarjetas empiezan donde su título, con el mismo margen al final.
  return { ...row, children: [title, { ...scroll, children: cards, padding: { start: 48, end: 48 } }] };
}).filter(Boolean)];

/** Lo que una carta abre: la página de su categoría si la carta es de una categoría, si no su camino. */
export const abre = (c) => (c.ref ? { go: { browse: { ref: c.ref, title: c.title, titleEn: c.titleEn || c.title } } } : { event: "tPath", arg: String(c.id) });
export const verCategoria = (extra) => txt("Ver la categoría", "See the category", extra);
