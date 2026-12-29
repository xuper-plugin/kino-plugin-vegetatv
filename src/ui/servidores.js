// Cambiar de servidor: probar el siguiente o elegir uno de la lista, con lo que trae cada uno. Nunca se muestra el host.
import { CLEAR, FILL, place, pic, txt, scene, press, space } from "./scene.js";
import { ART, art } from "./torneoArt.js";
import { imgUrl, readTorneo } from "../torneo.js";
import { SOLID, ALL, ON_GOLD, box, column, middle, backButton, framed, screen, tap } from "./camino.js";

// Barra inclinada de la fila elegida (negra sobre dorado), de a 5 %: la del arte es dorada.
const BARS_ON = [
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
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAmAAAAAOCAYAAACICqDTAAAAbklEQVR42u3YUQkAIBBEwY1mFJsaxSiaQL9EEOdgCuzX8ZL11SQDAICj2ub/SjcQAMBxRf0CAFC/AADULwAA1C8AgOdU9QsA4J6ufgEAqF8AAH/Wr2YgAIB79asYBwBA/QIAUL8AAFC/AACeq18TQm7BQ7C5Q9QAAAAASUVORK5CYII=",
];
// shortcut: Kino admite 600 nodos; la lista real ronda los 30.
const MAX_SERVERS = 55;

// El label llega como "MX · México", "Global" o el host: solo lo primero y lo segundo son un nombre.
const countryOf = (s) => /^[A-Z]{2} · (.+)$/.exec(s.label)?.[1] || (s.label === "Global" ? "Global" : null);
const nameOf = (s) => {
  const c = countryOf(s), n = s.i + 1;
  return c ? [`${c}, servidor ${n}`, `${c}, server ${n}`] : [`Servidor ${n}`, `Server ${n}`];
};
const thousands = (n, sep) => String(n).replace(/\B(?=(\d{3})+$)/g, sep);
const many = (n, one, more) => `${thousands(n, ".")} ${n === 1 ? one : more}`;
const manyEn = (n, one, more) => `${thousands(n, ",")} ${n === 1 ? one : more}`;

function row(ctx, s, c, here, most) {
  // En la TV la fila va en su columna, sin los 16 de margen; la letra agrandada pide estilos más chicos.
  const tv = ctx.tv, W = tv ? 380 : 412, H = 88, key = `srv-${s.i}`;
  const [es, en] = nameOf(s);
  const at = (x, y, w, h) => place(x, y, w, h, 380, 82);
  const ink = here ? ON_GOLD : {};
  const k = c && most ? Math.min(20, Math.max(1, Math.round((20 * c.pelis) / most))) : 0;
  const bar = here ? pic(BARS_ON[k], undefined, { h: 16, positioned: at(62, 60, 304, 7) })
    : art(`BAR_${k}`, "es", { positioned: at(62, 60, 304, 7) });
  return scene(`row-${s.i}`, W, H, [
    press(key, place(tv ? 0 : 16, 0, 380, 82, W, H), tap(ctx, key, "srv.pick", s.i), [
      box(here ? SOLID.gold : SOLID.row, 0, 0, 380, 82, 380, 82),
      ...(s.flag ? [pic(`https://flagcdn.com/w80/${s.flag}.png`, "34:23", { positioned: at(14, 30, 34, 23) })] : []),
      column(at(62, c ? 14 : 30, here ? 214 : 304, 22), [txt(es, en, { style: tv ? "p" : "h4", bold: true, maxLines: 1 })], ink),
      ...(here ? [column(at(266, c ? 15 : 31, 100, 20), [txt("Estás aquí", "You're here", { style: tv ? "caption" : "label", bold: true, textAlign: "end", fill: true, maxLines: 1 })], ink)] : []),
      ...(c ? [
        column(at(62, 36, 314, 20), [txt(`${many(c.pelis, "película", "películas")}, ${many(c.sagas, "saga completa", "sagas completas")}`,
          `${manyEn(c.pelis, "movie", "movies")}, ${manyEn(c.sagas, "complete saga", "complete sagas")}`, { style: tv ? "caption" : "label", maxLines: 1 })], ink),
        bar,
      ] : []),
    ], { radius: "small", ...(tv && here ? { autofocus: true } : {}) }),
  ]);
}

const INTRO = ["El Inicio se arma de nuevo con lo que tenga el que elijas. Tu avance en los caminos no se pierde.",
  "Home is rebuilt with what the one you pick has. Your progress on the paths is kept."];
const nextButton = (ctx, x, y, W, H, style, extra) => press("next", place(x, y, 380, 50, W, H), tap(ctx, "next", "srv.next"), [
  art("BTN_GOLD_380", ctx.en ? "en" : "es", { positioned: ALL }),
  middle(place(16, 0, 348, 50, 380, 50), txt("Probar el siguiente", "Try the next one", { style, bold: true, maxLines: 1 }), ON_GOLD),
], { radius: "small", ...extra });

/** En la TV, dos columnas: a la izquierda lo fijo y a la derecha la lista, que es la que se desliza. */
function tvServers(ctx, list, current, most) {
  const W = 960, H = 540, lang = ctx.en ? "en" : "es";
  const here = list.some(({ s }) => s.i === current);
  return screen({ type: "Stack", key: "servers", children: [
    pic(CLEAR, "16:9"),
    pic(SOLID.sheet, "9:16", { positioned: ALL }),
    backButton(ctx, 40, W, H, 48),
    art("L_SERVER", lang, { positioned: place(48, 108, ART.L_SERVER.w, ART.L_SERVER.h, W, H) }),
    column(place(48, 156, 380, 64, W, H), [txt(...INTRO, { style: "caption", maxLines: 3 })]),
    nextButton(ctx, 48, 236, W, H, "label", here ? {} : { autofocus: true }),
    { type: "ListView", key: "srv-list", positioned: place(452, 0, 460, H, W, H), items: [
      space("srv-top", 32),
      ...list.map(({ s, c }) => framed(row(ctx, s, c, s.i === current, most))),
      space("srv-end", 32),
    ] },
  ] });
}

/** [items] de cat.serverList(); countsFor(i) da { pelis, series, canales, sagas } o null. */
export function servidoresView(ctx, { current, items }, countsFor) {
  const lang = ctx.en ? "en" : "es";
  const list = items.slice(0, MAX_SERVERS).map((s) => ({ s, c: countsFor(s.i) }));
  const most = Math.max(0, ...list.map((x) => x.c?.pelis || 0));
  if (ctx.tv) return tvServers(ctx, list, current, most);
  const top = ctx.insets?.top || 0;
  const W = 412, H = 306 + top;
  const first = readTorneo()?.estrenos[0], photo = first?.art ? imgUrl(first.art) : first?.poster;
  const head = scene("srv-head", W, H, [
    ...(photo ? [box(photo, 0, 0, W, 130 + top, W, H, { focus: "top", opacity: 0.4 })] : []),
    art("SHEET_SERVER", lang, { focus: "top", positioned: place(0, 72 + top, W, 234, W, H) }),
    backButton(ctx, 14 + top, W, H), // la X la pone Kino
    art("L_SERVER", lang, { positioned: place(16, 128 + top, ART.L_SERVER.w, ART.L_SERVER.h, W, H) }),
    column(place(16, 170 + top, 380, 56, W, H), [txt(...INTRO, { style: "label", maxLines: 3 })]),
    nextButton(ctx, 16, 226 + top, W, H, "h4", {}),
  ]);
  return screen({ type: "Stack", key: "servers", children: [
    pic(SOLID.sheet, "9:16", { positioned: ALL }),
    { type: "ListView", key: "srv-list", positioned: FILL, items: [
      framed(head),
      ...list.map(({ s, c }) => framed(row(ctx, s, c, s.i === current, most))),
      space("srv-end", (ctx.insets?.bottom || 0) + 32),
    ] },
  ] });
}
