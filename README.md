# Vegeta TV

Plugin de Kino: películas, series y TV en vivo en Vegeta TV. No pide usuario ni contraseña: las credenciales se obtienen solas desde el servicio, y el plugin cambia de servidor si uno falla.

Requiere Kino 0.9.94 o posterior. Ver un canal dentro del Inicio, Kino 0.9.95. La sección «Hoy en vivo» para el Inicio de Kino, Kino 1.2.0.

- **Inicio "El torneo":** la portada con los estrenos para elegir, colecciones por tema, estudio, actor y saga, duelo del día, Top 10, anime, capítulos nuevos, un canal en vivo ahí mismo y los partidos de hoy. Todo sale de lo que **ese servidor** tiene: al cambiar de servidor se arma de nuevo. En el celular ofrece una vez poner Vegeta TV en la pantalla de inicio; después queda en el menú.
- **Caminos y álbum:** cada colección abre un camino con sus películas en orden de estreno; al volver de ver una, el plugin pregunta si la terminaste. El avance se guarda por película (id de TMDB), así que no se pierde al cambiar de servidor, y la carta de un camino completo queda dorada en el álbum.
- **Más pantallas:** Películas, Series y En vivo, buscador con historial, cambio de servidor y ajustes. El Inicio es siempre «El torneo»: si un servidor aún no tiene su archivo, se arma con las filas de su catálogo (sin duelo, peleadores, sagas ni anime); mientras carga se ve el diseño con bloques grises; sin red ni copia, una frase con «Reintentar». De cada servidor usado se guarda una copia, que no caduca: se queda hasta que llega otra más nueva.
- **Búsqueda instantánea:** un índice de ≈ 46.000 títulos (películas y series) vive en el `kino.catalog` de Kino y se busca ahí, sin recorrer categorías en vivo. Si no está listo, o no hay resultados, se busca en vivo como siempre.
- **Series:** ficha con temporadas y episodios.
- **En vivo:** categorías, canales con logo y número, búsqueda de canales y guía de programación (cuando el servidor la publica).
- **Partidos:** «Hoy en vivo» (`src/homeSection.js`) pone los partidos del día en el Inicio de Kino del celular; la agrega cada persona. Tocar uno, ahí o en «Partidos de hoy», busca su canal por los nombres de los equipos y de la liga (`src/matchNames.js`) en las categorías de deportes del servidor, por tandas y hasta 100 categorías; si no está, lo dice y ofrece los canales de deportes u otro servidor.
- **TMDB al vuelo:** solo el id de lo que se muestra (primeras filas del Home y primeros resultados de búsqueda), con `kino.tmdb`: la clave y la caché son de Kino, el plugin no lleva ninguna.
- **Contenido 18+:** las categorías adultas se marcan y Kino las muestra solo con el código 18+ desbloqueado; el inicio las omite.
- **Servidores:** guarda una lista, prefiere HTTPS, recuerda el que elegiste (también al renovar la lista cada 6 horas) y pasa a otro cuando falla. Las cuentas muertas ("Invalid username or password") se recuerdan un día y no gastan peticiones.
- **Paneles y canal caído:** muchos servidores son cuentas del MISMO panel (mismas categorías y mismos ids). El chequeo de salud los agrupa sin peticiones extra (`src/panels.js`, con las categorías de películas). Si la cuenta que reproduce un canal en vivo lo rechaza (407, 509, una respuesta muerta) o Kino lo reabre dos veces seguidas, el canal pasa a otra cuenta del mismo panel con el mismo id y, si no hay, al mismo canal buscado POR NOMBRE en otro panel (`src/liveFailover.js`, `src/channelMatch.js`); nunca el mismo id en un panel ajeno. Los canales del Inicio no esperan: traen anotados hasta tres servidores donde el mismo canal abrió, y al primer fallo siguen ahí. No cambia el servidor elegido, y solo ese canal se mueve: los demás siguen en tu cuenta salvo que una prueba muestre que la cuenta los rechaza (407, 509).
- **Nombres de canal limpios:** lo que el panel le pone alrededor al nombre de un canal en vivo (`┃ES┃ M+ DEPORTES`, `ES ▎DAZN 1`, `|MX| ESPN`, `[ES] …`, `ES: …`, `MULTI ▎ VIAPLAY`, `ESPN ┃MX┃`) no se muestra (`src/channelTitle.js`, idéntico en kino-plugin-supertv). La calidad se queda (`4K ▎DAZN 1` → `DAZN 1 4K`). Si dos canales de una misma lista quedarían iguales, vuelve el país al final (`ESPN · México`), salvo el país de la propia categoría. Solo cambia el título: el id, el ref y el emparejamiento por nombre entre paneles siguen leyendo el nombre original del panel. Los títulos de películas y series no cambian.
- **Servidor del índice:** los ids del índice son del panel que lo generó. Si su servidor está muerto o no responde, los resultados del índice se buscan en otra cuenta de ese panel (la que trae las categorías del índice con los mismos ids y nombres), sin cambiar tu servidor; nunca se vuelve a ella sola.
- **Hosts declarados:** Kino solo deja HTTP con hosts declarados en el manifiesto, así que un workflow (`.github/workflows/hosts.yml`, `scripts/health-hosts.mjs`) mantiene `hosts`: conserva los declarados mientras el servicio los liste y agrega uno nuevo solo si respondió en esa corrida y el plugin lo usa (está entre sus 30 servidores); el tope de 50 nunca quita uno declarado. `hosts-state.json` solo guarda cuántas corridas lleva sin listarse un host declarado, así que una corrida con las mismas respuestas no cambia nada ni hace commit. **No sube la versión:** la firma del autor no cubre `hosts`, así que el job no necesita la llave. Las instalaciones nuevas reciben la lista al instante; las instaladas, con la próxima versión firmada (`npm run release`).
- **Ojo con el job entre dos versiones:** si una corrida agrega hosts, la siguiente versión firmada le pide a CADA persona que apruebe esos hosts antes de actualizar (Kino retiene la actualización); `npm run release` se niega sin `--allow-new-hosts`. Por eso el workflow corre solo a mano (`workflow_dispatch`) hasta que salga la versión que lo trae; después se le puede devolver el `schedule` diario.
- **Hosts:** el servicio de arranque va por HTTP (`insecureHttp`) y el video puede salir de otros hosts (`streamHosts: any`, aviso en rojo al instalar).

## Cómo se arma el Inicio

Tres veces al día `scripts/gen-torneo.mjs` entra a cada servidor, cruza su catálogo con TMDB y publica en la rama `torneo` (huérfana, un solo commit):

- `torneo/<servidor>.v2.enc.json`: el Inicio, sellado y de 40 KB como mucho; `caminos/<servidor>.v2.enc.json`: las paradas de todas las colecciones, que se bajan después.
- `servidores.json`: cuántas películas, series, canales y sagas completas tiene cada uno.
- `img/`: los recortes inclinados y las tarjetas del dibujo, hechos con Chrome a partir de imágenes de TMDB. El nombre cambia solo si cambia la imagen.

Una colección entra solo con películas que el servidor tiene, y una saga solo si está completa. Los tráileres no cuentan y las grabaciones de sala van al final. Los canales se prueban dos veces, con un trozo de video y todo: a cada uno se le anotan los servidores donde el mismo canal abrió, y el que no abre en ninguna parte no sale. Lo que una corrida no pudo rehacer conserva lo anterior hasta 72 horas. El arte fijo (`art/`, `src/ui/torneoArt.js`) sale de `node scripts/render-torneo-art.mjs`.

Las imágenes y los datos de títulos vienen de [TMDB](https://www.themoviedb.org/); este producto usa su API, pero no está avalado ni certificado por TMDB.

## Cómo funciona el índice

Lo genera a diario un workflow en [kino-plugin-vegetatv-data](https://github.com/xuper-plugin/kino-plugin-vegetatv-data) y lo publica en su rama `data`: un snapshot por trozos (≈ 540 KB comprimido), más los deltas de los últimos 7 días y una `revision`. El plugin (`src/titleIndex.js`):

1. Guarda en `kino.storage` (texto pequeño) la revisión aplicada.
2. Al abrir, o pasado un día, pide solo el manifiesto (una petición pequeña). Si ya está en la revisión actual, no descarga nada.
3. Si está a ≤ 7 revisiones, descarga solo los deltas intermedios y aplica `upsert` de las altas y `remove` de las bajas (lotes de 500), en orden. Tras cada delta comprueba que el catálogo tenga exactamente los títulos que el delta declara.
4. Solo desde cero, con el catálogo vacío (por ejemplo, tras restaurar una copia de seguridad), con un delta ausente, dañado o incoherente, o si está a más de 7 revisiones, vuelca el snapshot completo (`upsert` idempotente por trozos) y retira lo que ya no está; mientras tanto el catálogo anterior sigue sirviendo búsquedas.
5. Un índice dañado, de otra versión o con cobertura baja nunca reemplaza al bueno.

Se puebla por etapas cortas: los jobs de Kino no pueden usar `kino.catalog`, así que cada paso corre en un tick de la pantalla (2,5 s como máximo) y el Home y la búsqueda solo dan un empujón de 1,5 s, sin esperar al índice. Los lotes son adaptativos (empiezan en 100 filas y se ajustan a ~300 ms por lote según lo que mida el aparato), los trozos del snapshot son de ≈100 KB y el último trozo descargado se guarda en memoria para no repetirlo al reanudar. Los ajustes muestran el tiempo medio por lote. Los resultados llevan una referencia perezosa (`idx:m:…` / `idx:s:…`): al abrirlos, el id real se pide en vivo solo a las categorías del título.

El catálogo admite 100.000 títulos; si se pasara, el plugin se queda con lo que cupo y lo marca.

## Estado

0.3.6: «Hoy en vivo», una sección con los partidos del día para el Inicio de Kino 1.2.0 en el celular; tocar un partido busca su canal en el servidor (antes salía una lista vacía). Se probó en un Redmi y en un emulador de Android TV.

0.3.5: en la TV, Películas y Series: al volver de un título el control queda en su tarjeta, la tarjeta elegida se ve entera y cada pulsación baja una fila; lo que se abre desde «Más secciones» vuelve al Inicio con Atrás. Se probó en un emulador de Android TV.

0.3.4: en la TV el control se queda en su sitio cuando cambia la lista y vuelve a la tarjeta que se abrió; en un servidor sin datos la portada ya no cambia sola mientras carga; al pasar a otro servidor no quedan títulos del anterior.

0.3.3: el Inicio es siempre "El torneo": al cargar, en un servidor sin datos (se arma con sus categorías), con una copia vieja o sin red (una frase y Reintentar). Se probó en un Redmi y en un emulador de Android TV.

0.3.2: Inicio "El torneo", caminos y álbum, en celular y TV. La 0.3.0 se probó en un Redmi (Kino 1.1.2) y en Android TV (Kino 1.1.1) contra los servidores reales; lo nuevo de la 0.3.2, en un emulador de celular.

## Construir y probar

```bash
npm install
npm run build        # empaqueta src/plugin.js en plugin.js con esbuild
npm run validate     # build + node sdk/validate.mjs . + chequeo QuickJS
npm test             # node --test test/*.test.mjs (kino falso, sin red) + test:storage
npm run test:index   # índice, deltas y TMDB perezoso (necesita el repo hermano kino-plugin-vegetatv-data; UHD_DATA=ruta)
npm run test:storage # presupuesto de los 256 KB de kino.storage
npm run hosts        # revisa los servidores y actualiza "hosts" en el manifiesto (--dry para no escribir)
git pull --ff-only && npm run release -- 0.8.6   # la versión siguiente: los archivos de versión quedan en la última
                                                 # publicada; release la sube, compila, firma con la llave del autor
                                                 # (solo en la máquina del dueño), verifica, valida y prueba
npm run e2e          # extremo a extremo con red real (usa el índice publicado y el servicio)
node sdk/run.mjs . home
node sdk/run.mjs . search "spider"
node sdk/run.mjs . liveCategories
```
