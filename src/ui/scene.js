// Base del Inicio "El torneo": una escena es un Stack medido en dp del dibujo y armado con porcentajes.
export const CLEAR = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQMAAAAl21bKAAAAA1BMVEUAAACnej3aAAAAAXRSTlMAQObYZgAAAApJREFUeNpjYAAAAAIAAeUn3vwAAAAASUVORK5CYII=";
export const FILL = { top: 0, left: 0, right: 0, bottom: 0 };

export const pct = (v) => `${Math.min(100, Math.round(v * 1e6) / 1e4)}%`;
/** El sitio x, y, w, h (en dp del dibujo) dentro de un Stack que dibuja W x H. */
export const place = (x, y, w, h, W, H) => ({ left: pct(x / W), top: pct(y / H), width: pct(w / W), height: pct(h / H) });

// Con la caja entera dada por `positioned`, una Image la llena solo con `h` y sin `aspect`: con él guarda su proporción y se sale.
const side = (from, to, size) => size != null || (from != null && to != null);
const boxed = (p) => !!p && side(p.left, p.right, p.width) && side(p.top, p.bottom, p.height);
export const pic = (url, aspect, extra) => {
  const node = { type: "Image", url, fit: "cover", alt: "", altEn: "", aspect, ...extra };
  // Las que siguen al foco (`focusSlot`) no: Kino las mete en otra caja, y con `h` salen de 16 dp.
  if (!boxed(node.positioned) || node.focusSlot) return node;
  const { aspect: _a, w: _w, ...rest } = node;
  return { ...rest, h: 16 };
};
export const txt = (es, en, extra) => ({ type: "Text", text: es, textEn: en, ...extra });
export const same = (s, extra) => txt(s, s, extra);

// El dibujo de 412 es de un teléfono: en tablet o acostado se queda de ese ancho y centrado.
const PHONE = { alignSelf: "center", maxWidth: { medium: 480, expanded: 480 } };
/** w:h tiene que quedar entre 0.2 y 5: fuera de eso Kino descarta el aspect de CLEAR. */
export const scene = (key, w, h, children, extra) => ({
  type: "Stack", key, fill: true, ...(w === 412 ? PHONE : {}), ...extra,
  children: [pic(CLEAR, `${w}:${h}`), ...children],
});

/** El color de marca de cada canal, el del dibujo (TorneoAbajo); un canal que no está toma uno de los cinco por su nombre. */
const BRANDS = [
  [/espn|sport|deport|dazn/i, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQ77IGAAGwAOXdc4oAAAAAAElFTkSuQmCC"],
  [/caracol/i, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPg9j8EAAGFAR1i8CX4AAAAAElFTkSuQmCC"],
  [/hbo/i, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPQks4GAAEjALGMLyRdAAAAAElFTkSuQmCC"],
  [/cartoon/i, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPYIN4FAALMAVLSfQMPAAAAAElFTkSuQmCC"],
  [/amc/i, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOoElEAAAG6AK9Te5ueAAAAAElFTkSuQmCC"],
];
export function channelColor(title) {
  const known = BRANDS.find(([re]) => re.test(title));
  const hash = [...String(title)].reduce((n, c) => n + c.charCodeAt(0), 0);
  return "data:image/png;base64," + (known || BRANDS[hash % BRANDS.length])[1];
}

// Una Image no recibe toques: el onTap va en el Stack.
export const press = (key, box, onTap, children, extra) => ({ type: "Stack", key, positioned: box, onTap, ...extra, children });

/**
 * Lo que un Scaffold del celular lleva para que Kino guarde el sitio de cada lista por su `key`: solo lo hace bajo una barra
 * inferior, y esta nunca se dibuja. Sin ella todas comparten posición: un camino abría a la altura donde iba el Inicio.
 */
export const PLACES = { bottomNavigationBar: { type: "NavigationBar", key: "places", hidden: true, value: "a",
  items: ["a", "b"].map((key) => ({ key, icon: "home", label: "Vegeta TV" })) } };

/** Aire de al menos [h] dp: un Spacer solo admite la escala de Kino, así que se apilan. */
export const space = (key, h) => {
  const children = [];
  for (let left = Math.ceil(h / 16) * 16; left > 0; left -= children.at(-1).h) {
    children.push({ type: "Spacer", key: `${key}-${children.length}`, h: [64, 48, 32, 16].find((v) => v <= left) });
  }
  return { type: "Column", key, children };
};

/** Lo primero que se recorta cuando la página no cabe: capítulos a 4 y sagas a 8. */
export const lighter = (data) => ({ ...data, caps: (data.caps || []).slice(0, 4), sagas: (data.sagas || []).slice(0, 8) });

// Los toques y focusData no son nodos, aunque alguno lleve un `type`.
const NOT_NODES = ["onTap", "onLongPress", "focusData"];
const kids = (n) => Object.entries(n).filter(([k]) => !NOT_NODES.includes(k)).map(([, v]) => v);
export const countNodes = (n) => (!n || typeof n !== "object" ? 0
  : (n.type ? 1 : 0) + kids(n).reduce((a, x) => a + countNodes(x), 0));
export const depthOf = (n) => (!n || typeof n !== "object" ? 0
  : (n.type ? 1 : 0) + Math.max(0, ...kids(n).map(depthOf)));
