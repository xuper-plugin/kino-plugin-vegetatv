import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { OUT, pack } from "../scripts/render-torneo-art.mjs";
import { ART } from "../src/ui/torneoArt.js";

const range = (prefix, from, to) => Array.from({ length: to - from + 1 }, (_, i) => prefix + (from + i));
const words = (s) => s.split(" ");
const BILINGUAL = words("L_PICK L_COLS L_KEEP L_DUEL L_FIGHT L_TOP L_STORY L_CATCH L_ANIME L_LIVE L_EP L_ALBUM L_ALBUM_BIG L_SERVER L_PATHS L_CATCH_W");
// piezas de la TV, con su caja
const TV = {
  ROAD_TV_UP_A: [112, 64], ROAD_TV_UP_B: [112, 64], ROAD_TV_UP_C: [134, 54], ROAD_TV_UP_D: [134, 46],
  ROAD_TV_DN_A: [112, 64], ROAD_TV_DN_B: [112, 64], ROAD_TV_DN_C: [134, 54], ROAD_TV_DN_D: [134, 46],
  BAND_COLS_TV: [960, 404], CHIP_SERVER_TV: [210, 40], BTN_GOLD_TV: [142, 46], BTN_DARK_TV: [178, 46],
  FRAME_THUMB_TV: [106, 118], FRAME_FOCUS_FACE_TV: [106, 124],
};
const NAMES = [
  ...BILINGUAL, "L_BRAND", "VS",
  ...words("BAND_COLS BAND_DUEL BAND_ALBUM BAND_ANIME_TOP EDGE_ANIME_END EDGE_CATCH_TOP EDGE_CATCH_END SHEET_SERVER"),
  ...words("SHADE_HERO SHADE_STORY SHADE_PATH SHADE_TV SHADE_PATH_TV"),
  ...words("BTN_GOLD_232 BTN_GOLD_380 BTN_GOLD_160 BTN_GOLD_176 BTN_BLACK_246 BTN_WHITE_124 BTN_BLACK_166 BTN_DARK_176 BTN_DARK_122"),
  ...words("CHIP_SERVER BACK TAG_GOLD TAG_BLACK"),
  ...words("GOLD DARK BLACK WHITE").flatMap((c) => [`CAP_L_${c}`, `CAP_R_${c}`]),
  ...range("BAR_", 0, 20), ...range("TICK_ON_", 3, 20), ...range("TICK_OFF_", 3, 20),
  "POD_1", "POD_2", "POD_3", ...range("N_", 4, 10), ...range("GOLD_", 0, 9), "VIO_T", "VIO_S", "VIO_E", ...range("VIO_", 0, 9),
  "STEP_OK", ...range("STEP_", 1, 20), ...range("STEP_N_", 1, 20),
  ...range("ROAD_UP_", 0, 5), ...range("ROAD_DN_", 0, 5), ...words("RING_DONE RING_NEXT RING_NOW VEIL_DONE"),
  ...words("FRAME_THUMB FRAME_FACE WHITE PITCH MATCH MATCH_TIME"),
  ...Object.keys(TV),
  ...words("DUEL_TICKS_1 DUEL_TICKS_2 DUEL_TICKS_3 PLAY PLAY_WHITE ICON_MENU"),
];

test("están todas las piezas, con su caja y su PNG", () => {
  assert.deepEqual(Object.keys(ART).sort(), [...NAMES].sort());
  for (const [name, p] of Object.entries(ART)) {
    assert.ok(p.w > 0 && p.h > 0, name);
    for (const url of [p.es, p.en ?? p.es]) {
      assert.ok(url.startsWith("data:image/png;base64,iVBOR"), name);
      assert.ok(url.length < 200_000, `${name}: ${url.length}`);
    }
  }
  for (const name of BILINGUAL) assert.ok(ART[name].en, name);
  for (const [name, box] of Object.entries(TV)) assert.deepEqual([ART[name].w, ART[name].h], box, name);
});

test("los tramos de la TV dan la altura de sus centros", () => {
  const ends = { A: [46, 18], B: [18, 46], UP_C: [36, 18], UP_D: [18, 28], DN_C: [18, 36], DN_D: [28, 18] };
  for (const state of ["UP", "DN"])
    for (const k of ["A", "B", "C", "D"]) {
      const p = ART[`ROAD_TV_${state}_${k}`];
      assert.deepEqual([p.y0, p.y1], ends[k] ?? ends[`${state}_${k}`], state + k);
    }
});

test("las piezas sueltas del duelo, los botones y el menú", () => {
  const box = (n) => [ART[n].w, ART[n].h];
  for (const n of [1, 2, 3]) assert.deepEqual(box(`DUEL_TICKS_${n}`), [98, 16]);
  assert.deepEqual([box("PLAY"), box("PLAY_WHITE"), box("ICON_MENU")], [[15, 17], [15, 17], [24, 24]]);
  assert.deepEqual(box("L_CATCH_W"), box("L_CATCH"));
});

test("el módulo pesa 420 KB o menos y es lo que sale de art/torneo/", () => {
  assert.ok(statSync(OUT).size <= 420 * 1024, `${statSync(OUT).size}`);
  assert.equal(readFileSync(OUT, "utf8").replace(/\r\n/g, "\n"), pack()); // git en Windows puede sacar CRLF
});
