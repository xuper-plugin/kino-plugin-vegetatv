// El acceso directo a Vegeta TV en la pantalla de inicio del celular: la ventana que lo ofrece. Kino lo pide y el celular confirma.
import { pic, place, scene, txt } from "./scene.js";
import { button } from "./camino.js";
import { LOGO_DATA } from "../logo.js";

// Un toque no puede cerrar una ventana que trajo una respuesta, pero abrir una declarada la quita: esta, que se abre y se cierra
// en el mismo toque y nunca se ve. Va en la pantalla mientras la ventana se ofrece.
export const PIN_OFF = { type: "AlertDialog", key: "pin-off", title: "Vegeta TV" };
const CLOSE = { ui: [{ open: PIN_OFF.key }, { close: PIN_OFF.key }] };

const W = 306, H = 62;
export const pinDialog = () => ({
  title: "Agrega Vegeta TV a tu pantalla de inicio", titleEn: "Add Vegeta TV to your home screen",
  body: [
    { type: "Row", key: "pin-what", gap: 12, crossAxisAlignment: "center", children: [
      pic(LOGO_DATA, "1:1", { key: "pin-logo", w: 64 }),
      txt("Ábrelo de un toque, sin buscarlo en Kino.", "Open it with one tap, without looking for it in Kino.", { key: "pin-text", style: "p", flex: 1 }),
    ] },
    scene("pin-buttons", W, H, [
      // El `go` va en el botón: la respuesta de un evento espera a lo que esté cargando, y Kino la descarta a los 5 s.
      button({}, "pin-yes", place(0, 16, 176, 46, W, H), "BTN_GOLD_176", { ...CLOSE, go: { addShortcut: true } }, ["Agregar", "Add"]),
      button({}, "pin-no", place(184, 16, 122, 46, W, H), "BTN_DARK_122", CLOSE, ["Ahora no", "Not now"]),
    ], { maxWidth: 320 }),
  ],
});
