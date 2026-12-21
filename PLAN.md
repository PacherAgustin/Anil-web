# PLAN — Reproductor web de Pokémon Añil (RPG Maker XP / Essentials) para Safari en iPhone

> **Al empezar cada sesión: leer este archivo completo primero.**
> Estado actual: **Etapa 5 (retoques finales) cerrada el 20-dic-2026** (el usuario: «se ve bien»; «se ve bien la
> pantalla de carga»). **Las 5 etapas del plan están terminadas.** Barra de arriba solo con la ✕ y los FPS; el log
> se abre manteniendo apretados los FPS 2 s; carga con «Cargando.» «Cargando..» «Cargando...». Ver «Etapa 5 —
> hecho» (sección 5) y la sección 6 (qué queda, solo si el usuario lo pide).
> URL: **https://pacheragustin.github.io/Anil-web/** → «🎮 Mi juego».

---

## 0. Reglas de trabajo (obligatorias en todas las sesiones)

1. **Una etapa por vez.** Al terminar cada etapa, **detenerse** y esperar el OK del usuario antes de seguir.
2. **Actualizar este PLAN.md** al final de cada etapa (y cuando cambie algo importante): estado actual,
   qué está hecho, qué funciona, qué falta, problemas conocidos.
3. **Dar la URL de prueba** (GitHub Pages) al terminar cada etapa, con qué probar y qué reportar.
4. **Recomendar modelo y esfuerzo** (p. ej. "Opus, esfuerzo alto") para la siguiente etapa.
5. **Versiones fijadas** (ver `versions.env` y la sección "Versiones fijadas"): **no actualizar mkxp-z
   (ni RetroArch / emsdk / WASI SDK) sin avisar antes al usuario** y esperar su OK.
6. Se trabaja directamente sobre **`main`** (GitHub Pages publica desde `main` vía GitHub Actions).
7. **Nunca** subir archivos del juego (Añil, Essentials, RTP) al repo ni a la página.
8. El usuario solo tiene un iPhone (sin PC): todo se compila en GitHub Actions, y las pruebas y
   diagnósticos tienen que poder leerse y copiarse desde la pantalla del teléfono.
9. **Hablarle siempre en español** al usuario (todos los mensajes, sin excepción).

## Versiones fijadas

Definidas en [`versions.env`](versions.env) (las lee el workflow). **No actualizar sin avisar.**

| Componente | Repo | Commit / versión | Notas |
|---|---|---|---|
| **mkxp-z** | `white-axe/mkxp-z` | **`a77623ac2f2df6a9c1c2a220e24e6fc3fac3c365`** | Rama `libretro-syntax-transform` (= `libretro` + transformación de sintaxis Ruby 1.8), commit del 17-dic-2026. Mismo commit que usa la demo oficial `white-axe/mkxp-z-libretro-emscripten` @ `6491d54`. Ruby MRI 3.3 (WASI). |
| RetroArch | `libretro/RetroArch` | `69a4f0ea1e8aaf442ae4858f2e7f2b31a1776576` | Mismo commit que la demo. |
| Emscripten SDK | — | 4.0.8 | Igual que el CI de mkxp-z. |
| WASI SDK | — | 30 | Igual que el CI de mkxp-z. |
| Nostalgist.js | npm | 0.20.2 | Igual que la demo (en `web/package-lock.json`). |
| coi-serviceworker | npm | 0.1.7 | |

---

## 1. Resumen de la investigación (Etapa 0)

### 1.1 Pokémon Añil
- Añil hoy se distribuye como **Pokémon Añil 4.x** (la ex "Definitive Edition" de Skyflyer y DPertierra,
  con permiso de EricLostie). El repo público `Pokemon-Fan-Games/AnilDefinitiveEdition-Releases`
  tiene tags hasta **v4.1.1**. Descarga oficial: blog de Sky Fangames (y el blog de Lostie Fangames).
- Su README dice que el juego se pasó "a una versión más actualizada del programa" (= Pokémon Essentials
  moderno). Varias fichas dicen **"MKXP-Z implementado"** y un error conocido se arregla borrando el
  `mkxp.json` → **el juego ya corre sobre mkxp-z**. Esto implica Essentials **v20/v21** (las que exigen
  mkxp-z y Ruby 3). La versión exacta se confirma en la Etapa 3 leyendo `Data/Scripts.rxdata`
  (constante `Essentials::VERSION`) con el juego que subas.
- Funciones de Añil 4.x que **no pueden andar en el navegador** y habrá que desactivar con stubs:
  - **Modo online** (combates/intercambios en los Centros Pokémon) → usa red (HTTP/sockets).
  - **Actualizador del juego** (consulta si hay versión nueva) → usa HTTP.
- **Acelerador propio**: los comentarios de jugadores y guías mencionan un modo **"Turbo" con la tecla
  ALT** (alterna velocidad). Hay que confirmar en los scripts (Etapa 3) qué velocidades usa
  (probablemente x1/x2/x3 o similar) para que el botón de velocidad de la Etapa 4 use las mismas.
- Formato de descarga oficial: no pude abrir las páginas oficiales desde acá (el proxy de esta
  sesión bloquea blogspot). Lo vemos cuando lo descargues: soportaremos `.zip`, `.rar` y `.7z`.

### 1.2 Motores / ports web existentes
| Opción | Estado | Veredicto |
|---|---|---|
| **mkxp-web** (pulsejet) | Fork del mkxp *original* (no mkxp-z), usa **mruby**; sin cambios desde abr-2023. Requiere "portar" los juegos (mruby no soporta Fibers ni toda la sintaxis de Ruby). | **Descartado**: Essentials v20/v21 necesita Ruby MRI 3.x. Solo reutilizamos ideas. |
| **mkxp-z upstream** (`mkxp-z/mkxp-z`, rama `dev`) | Windows/Linux/macOS. Sin target web. | Base de referencia (scripts `preload/`, Win32API wrap). |
| **mkxp-z libretro** (PR #255 de white-axe, rama `libretro` / `libretro-syntax-transform`) | **Muy activo** (último commit 17-dic-2026). Compila a WebAssembly con Emscripten. Usa **Ruby MRI 3.3 real** (compilado a WASI → `wasm2c` → C, ejecutado como "sandbox" con corrutinas, sin threads ni excepciones). Ya tiene CI que genera el core Emscripten + RetroArch web. Demo pública: `white-axe.github.io/mkxp-z-libretro-emscripten` (corre juegos de RMXP/VX/VXAce sin modificar, incluido uno con Win32API). | **ELEGIDO como base.** Es exactamente "mkxp-z + Ruby MRI en WebAssembly", ya resuelto por el autor de mkxp-z. Nos ahorra la parte más difícil de la Etapa 1. |

Datos técnicos clave del core libretro (revisados en el código):
- Acepta como contenido: `Game.ini`, `mkxp.json`, carpeta, o un archivo `.zip/.7z/.mkxpz`
  (se monta con PhysFS; si es zip, conviene que esté **sin compresión** ("store") por rendimiento).
- Soporta `preloadScript` de `mkxp.json` → **podemos inyectar nuestro script Ruby de compatibilidad**
  (stubs de Win32API, HTTP, online, etc.) sin tocar los archivos del juego.
- `Win32API` existe pero **lanza RuntimeError** en builds libretro → hay que reemplazarlo con
  `win32_wrap.rb` (incluido en mkxp-z) + nuestros stubs.
- El módulo `System` está casi completo (`data_directory`, `platform`, `is_libretro?`, `user_name`…).
  Falta `HTTPLite` (red) → stub.
- Dos variantes Emscripten:
  - **threaded** (+ **OPFS vía WasmFS**): el juego se lee directo del disco del navegador, **no se
    carga entero en RAM**. Necesita `SharedArrayBuffer` → página "cross-origin isolated" →
    en GitHub Pages se logra con `coi-serviceworker` (ya lo usa la demo).
  - **unthreaded**: más simple, pero el juego entero va a la RAM (MEMFS). Con un juego de cientos de MB
    es muy probable que Safari en iPhone cierre la pestaña.
- Frontend de la demo: **Nostalgist.js** (envoltorio de RetroArch web; MIT) + OPFS + Dexie.
  Tiene `pressDown/pressUp` para botones → sirve para nuestros controles táctiles propios.

### 1.3 Licencias
mkxp-z: GPL v2+. RetroArch: GPL v3. → el sitio completo queda **GPL v3**; el repo es público, OK.
**Nunca** se suben archivos del juego al repo ni a la página.

---

## 2. Arquitectura propuesta

```
iPhone Safari / PWA (GitHub Pages, HTTPS)
│
├─ coi-serviceworker.js      → habilita cross-origin isolation (SharedArrayBuffer) + caché offline
├─ index.html + app.js       → nuestra UI: subir juego, progreso, partidas, controles, aviso de girar
│    ├─ Worker de descompresión (zip: streaming con zip.js/fflate; rar/7z: libarchive en wasm)
│    │     └─ escribe los archivos extraídos en OPFS:  /anil/game/...   (no en RAM)
│    ├─ Saves: OPFS /anil/saves/...  ← exportar/importar como .zip
│    └─ Nostalgist.js → RetroArch (Emscripten) + core mkxp-z libretro (wasm)
│             └─ Ruby MRI 3.3 (sandbox) ejecuta los scripts de Essentials/Añil
│                   └─ preload: anil-web-compat.rb (stubs Win32API, HTTP, online, actualizador)
└─ manifest.webmanifest + íconos (PWA standalone/fullscreen)
```

Compilación: **todo en GitHub Actions** (vos no tenés PC). El workflow:
1. Clona `white-axe/mkxp-z` en un **commit fijo** (no seguir la rama, para que no se rompa sola).
2. Compila el sandbox Ruby (WASI SDK 30) → core Emscripten (emsdk 4.0.8, igual que su CI) → RetroArch
   web con el core enlazado.
3. Arma el sitio (frontend + wasm) y lo publica en **GitHub Pages**.

---

## 3. Riesgos principales (y plan B)

| # | Riesgo | Prob. | Mitigación / Plan B |
|---|---|---|---|
| R1 | **Memoria en Safari iOS.** WebAssembly con memoria compartida (threads) y un máximo grande puede fallar al reservar en iOS ("Out of memory"). | Media | Fijar `MAXIMUM_MEMORY` moderado (512 MB–1 GB) y medir. Usar OPFS para no cargar el juego en RAM. Plan B: build unthreaded + archivos "lazy" (leer cada archivo del juego bajo demanda). |
| R2 | **coi-serviceworker en iOS** (y en modo PWA de pantalla de inicio). Requiere una recarga extra la primera vez. | Media-baja | Probarlo en la Etapa 1 antes que nada. Plan B: build unthreaded. Alternativa: hosting con cabeceras COOP/COEP reales (Cloudflare Pages / Netlify, gratis). |
| R3 | **Rendimiento**: Ruby interpretado dentro de wasm (vía wasm2c) en el A15 del iPhone 14 Plus. Essentials v21 + Pokémon visibles en el mapa pueden bajar de 60 fps. | Media | Medir FPS en Etapa 2. Opciones: `frameSkip`, bajar efectos, desactivar en Añil la opción de Pokémon en el mapa si es pesada. |
| R4 | **PR #255 no está mergeado** en mkxp-z; puede cambiar. | Baja | Fijar commit. Actualizar solo a propósito. |
| R5 | **Scripts de Añil** que usen Win32API, red, `Graphics`/`Bitmap` no implementados, o diferencias Ruby 3.1→3.3. | Alta (esperable) | Script de compatibilidad en `preloadScript`; corregir caso por caso en Etapa 3 (Opus). |
| R6 | **Descomprimir `.rar`/`.7z` grande en el iPhone** sin agotar la RAM (libarchive.js suele cargar el archivo entero). | Media | `.zip`: lectura por partes (bajo consumo). `.rar/.7z`: libarchive wasm leyendo el `File` por trozos desde un Worker. Si falla, recomendar re-subir como zip. |
| R7 | **Safari borra datos** de sitios no usados (7 días) y OPFS puede perderse. | Media | `navigator.storage.persist()`, usarlo como PWA (las apps de pantalla de inicio no tienen el borrado de 7 días), y **exportar partidas** (prioridad). |
| R8 | Audio: iOS exige un toque antes de reproducir sonido; MIDI no soportado sin soundfont. | Baja | Pantalla "Tocá para empezar". Essentials usa OGG, no MIDI. |
| R9 | El acelerador de RetroArch (fast-forward) podría no acelerar el juego porque el core usa reloj real (frame-time callback). | Media | Usar el turbo propio de Añil (ALT) o, si no existe, cambiar `Graphics.frame_rate`/ejecutar varios frames desde el preload. |
| R10 | ~~GitHub Pages: publicar desde la rama de trabajo~~ | — | **Resuelto**: se trabaja sobre `main` y Pages está en "Source: GitHub Actions". |

---

## 4. Etapas (orden fijo; me detengo al final de cada una)

### Etapa 1 — Motor mínimo
- Workflow de GitHub Actions: compilar sandbox Ruby + core mkxp-z libretro (Emscripten, **threaded** y
  **unthreaded**) + RetroArch web. Cachear lo posible (la 1ª compilación puede tardar ~1 h).
- Página mínima en GitHub Pages con Nostalgist.js + coi-serviceworker.
- **Proyecto de prueba propio** (sin RTP ni nada con copyright): `Game.ini` + `Data/Scripts.rxdata`
  generado por nosotros, que muestre texto, un sprite que se mueve con las flechas, FPS, versión de
  Ruby y un test de guardar/cargar archivo.
- Página de diagnóstico: `crossOriginIsolated`, OPFS, memoria wasm, WebGL2, AudioWorklet.
- Prueba en tu iPhone: ¿arranca? ¿cuál variante (threaded/unthreaded)? ¿FPS?

> **Cambio de plan (18-dic-2026, pedido del usuario):** se dejó de buscar la descarga completa de Essentials
> (el repo oficial `Maruno17/pokemon-essentials` solo trae scripts, PBS y fuentes; no gráficos ni mapas) y
> **las Etapas 2 y 3 se unieron**: la prioridad es que el usuario suba su **Añil v4.14 (.zip, 604 MB)** desde
> el iPhone y lo arranque con el motor con hilos. Ver "Etapas 2+3 — hecho" en la sección 5.

### Etapa 2 — Essentials (unida a la 3)
- Probar con **Pokémon Essentials v21.1 limpio** (o la versión que use Añil) — se descarga
  en el CI desde su fuente pública si está disponible, si no, lo subís vos por la misma vía que Añil.
- `anil-web-compat.rb` (preload): `win32_wrap.rb` de mkxp-z + stubs de Win32API faltantes
  (GetAsyncKeyState, GetPrivateProfileString, ShowCursor, GetSystemMetrics, MessageBox…),
  `HTTPLite` falso, etc.
- Medir rendimiento y memoria en el iPhone.

### Etapa 3 — Añil (unida a la 2; cerradas las dos el 19-dic-2026)
- Botón "Subir juego" (`.zip/.rar/.7z`), descompresión en Worker con barra de progreso, guardado en OPFS.
- Detectar versión de Essentials/Añil. "Reemplazar juego" sin tocar las partidas.
- Partidas en OPFS + **Exportar / Importar** (.zip). Aviso si el almacenamiento no es persistente.
- Corregir scripts de Añil que fallen (online, actualizador, Win32API, etc.).
- Confirmar el turbo propio de Añil (tecla y velocidades).

### Etapa 4 — Controles y pantalla
- Cruceta en "+", botones A, B, Correr (y los que Añil use), "MENÚ", velocidad x1/x2/x3.
- Multitáctil, deslizar entre direcciones, vibración leve (si iOS la permite: en Safari la API
  `navigator.vibrate` **no existe**; se evaluará la alternativa del `<input type=checkbox switch>` de
  iOS 18 que produce un "tick" háptico), sin zoom ni selección.
- Aviso "Girá el teléfono" en vertical, zonas seguras (notch), PWA (manifest + meta de Apple) y guía
  de "Agregar a pantalla de inicio" que se muestra una vez.
- **Ya hecho en las etapas 2+3**: cruceta en "+" que deja deslizar entre direcciones, A, B, «Menú», «Correr»,
  ⏩ (turbo de Añil: x1/x2/x3 con su propio cartel) y W A S D; multitáctil (eventos de puntero), sin zoom ni
  selección, zonas seguras (notch) y vertical con las teclas en una fila (no hace falta el aviso "Girá el
  teléfono": en vertical se juega).
- **Pedidos del usuario (19-dic-2026)**: los botones le gustan como están, salvo: quitar «Correr» (B mantenido
  ya corre), A y B «un poquito más grandes, no mucho», y quitar «Respaldar» e «Importar». **No quiere mando
  Bluetooth.** No pidió poder mover los botones (no se hace salvo que lo pida).
- **Hecho en la Etapa 4** (ver la sección 5): lo pedido + app en la pantalla de inicio (pantalla completa).
- **Cerrada el 19-dic-2026**: el usuario confirmó botones, FPS de colores y pantalla completa (app de la
  pantalla de inicio, con almacenamiento persistente). Vibración leve: pregunta pendiente para la Etapa 5.

### Etapa 5 — Retoques finales
- Tamaño/posición/estilo en iPhone 14 Plus (926×428 pt en horizontal; notch a un costado).
- **Pedido del usuario (19-dic-2026)**: al final de la Etapa 5 quitar de la pantalla del juego el texto
  «threaded + OPFS» y el botón «Log» (ya no los va a necesitar). Propuesta para no quedarse sin diagnóstico
  si algo falla más adelante: dejar una forma escondida de abrir el log (p. ej. mantener apretado el
  contador de FPS 2 s). Preguntarle también si quiere quitar los MB de memoria de arriba.
- **Respuestas del usuario (19-dic-2026)**, ver la sección 6: sin vibración; quitar «threaded + OPFS», los MB
  de memoria y el botón «Log»; el log se abre manteniendo apretado los FPS, bien escondido; el resto del HUD
  queda como está.

---

## 5. Qué está hecho / qué funciona / qué falta

### Etapa 1 — hecho
- `versions.env` con todo fijado (mkxp-z `a77623ac`, ver "Versiones fijadas").
- `.github/workflows/build.yml` (se dispara con push a `main` o a mano):
  1. **Sandbox Ruby** (WASI SDK 30) → caché por commit de mkxp-z.
  2. **Core mkxp-z Emscripten** threaded y unthreaded + **RetroArch web** (emsdk 4.0.8) → caché.
  3. **Sitio** (Vite) + juego de prueba + `build-info.json` → **GitHub Pages**.
  - Tiempos de la 1ª compilación: sandbox ~19 min, core threaded ~17 min, core unthreaded ~55 min
    (el enlace con Asyncify es lento). Con caché (sin tocar `versions.env` ni `CORE_RECIPE`) solo se
    rearma la página: unos pocos minutos.
  - Tamaños: threaded `.wasm` 42 MB (+ `.js` 258 KB); unthreaded `.wasm` 54 MB (+ `.js` 297 KB).
- `web/index.html`: inicio con versión (commits) y enlaces.
- `web/diag.html`: diagnóstico copiable (HTTPS, crossOriginIsolated, SharedArrayBuffer, wasm threads/
  BigInt/SIMD, reserva de memoria wasm 2 GB/1 GB/512 MB, WebGL2, WebGL2/WebGL1 en OffscreenCanvas (Worker)
  y con canvas transferido (como RetroArch), AudioWorklet, OPFS con createWritable y con
  createSyncAccessHandle, almacenamiento/persistencia) +
  prueba opcional de crecer memoria hasta 1.5 GB.
- `web/play.html?v=threaded|unthreaded`: carga el motor con Nostalgist.js.
  - threaded: coi-serviceworker (recarga sola para activar crossOriginIsolated), juego copiado a
    **OPFS** con un Worker (createSyncAccessHandle) y montado vía WasmFS; partidas en OPFS.
  - unthreaded: juego en memoria; partidas copiadas a **IndexedDB** (`web/src/save-sync.js`).
  - Controles táctiles **mínimos** (cruceta que sigue al dedo, A, B, X, Correr) — los definitivos son la Etapa 4.
  - `&opfs=0` (threaded): juego en memoria, sin OPFS (para aislar problemas; en CI se usa en WebKit).
  - **Log en pantalla** (botón "Log" → "Copiar log"), porque en el iPhone no hay consola. El panel muestra
    una foto fija (botón "Actualizar"), oculta las líneas repetidas del motor y guarda el principio y el
    final si la sesión es larga. "Copiar log" confirma con "✅ Copiado (N líneas)".
  - Memoria del motor threaded: la crea la página (`Module.wasmMemory`, compartida, mínimo 128 MB) con
    **máximo 1 GB**, y si Safari no puede, reintenta con 768/512/384 MB (ver error corregido 10).
    `&mem=N` fuerza un máximo de N MB.
- `test-game/`: proyecto RMXP **propio** (sin RTP): `build.rb` genera `Data/Scripts.rxdata` y lo empaqueta
  como `.mkxpz` (zip "store"). Muestra versión de Ruby, `System.platform`, Fiber, Zlib, Win32API,
  FPS (medido con reloj real), contador de **arranques** (prueba de persistencia), sprite movible y una
  pelota, y un **menú de pausa como el de Essentials** (B abre, A elige): "Guardar partida" / "Cargar
  partida" (posición del cuadrado y de la pelota, con `Marshal` en `System.data_directory` = "/Save/",
  con sonido WAV generado) y "300 sprites" (prueba de rendimiento).

### Funciona (verificado)
- La compilación completa en GitHub Actions y la publicación en Pages.
- **Prueba automática en el CI** (`web/scripts/smoke.mjs`, Playwright, job "Prueba automática del motor",
  que corre **en paralelo** con la publicación; el log completo se lee en el log de ese job): sirve el sitio con COOP/COEP reales,
  corre el diagnóstico y abre `play.html` en Chromium y WebKit: toca "empezar", mueve el cuadrado, abre el
  menú → "Guardar partida", recarga y verifica "Arranques: 2" (persistencia) y colores de la captura.
  Resultado (commit `9223d1b`): ✅ chromium/threaded, ✅ chromium/unthreaded, ✅ webkit/unthreaded
  (Ruby **3.3.10**, ~60 FPS, guardar/leer archivo OK, Win32API responde vía el shim de mkxp-z).
  ❌ webkit/threaded: el WebKit de Playwright para Linux no tiene WebGL en hilos ni OPFS (en el iPhone
  sí) → no bloquea. También prueba que "Copiar log" confirme la copia.
- Diagnóstico en el iPhone (Safari y Brave): todo ✅ tras el arreglo de COEP.
- **Prueba final en el iPhone 14 Plus** (Safari, iOS 18.7, sitio `9223d1b`):
  - Diagnóstico: todo ✅, incluido WebGL1/WebGL2 en Worker y con canvas transferido, y OPFS con
    createSyncAccessHandle. Almacenamiento: cuota ~39 GB, persistente: false (esperable fuera de la PWA).
  - **threaded + OPFS: ✅** arranca ~2 s después del toque (WebGL 2.0, AudioWorklet 48 kHz),
    **60 FPS estables** (bajadas de 0–1) **con y sin 300 sprites**, el menú → "Guardar partida" anda y
    la partida **persiste** (Arranques sube al salir y volver a entrar).
  - **unthreaded: ✅** 60 FPS sin carga, **~48 FPS con 300 sprites** y moviéndose mucho (Asyncify),
    guardar/cargar anda y **persiste** (IndexedDB).
  - **Conclusión: la variante objetivo es threaded + OPFS**; unthreaded queda de reserva para navegadores
    sin `crossOriginIsolated`.

### Persistencia de partidas (verificación final de la Etapa 1)
| Variante | Dónde se guarda | iPhone (usuario) | CI (sitio `b3f5a6f`, Chromium/WebKit) |
|---|---|---|---|
| **threaded + OPFS** | OPFS (disco privado del sitio), directo desde el motor | ✅ Arranques 2 → 3 → 4 al salir y entrar, y tras cerrar Safari | ✅ "Arranques: 2" + partida leída tras recargar (6 de 6 en Chromium) |
| **unthreaded** | IndexedDB (`save-sync.js` copia cada 2 s y al salir) | ✅ "Arranques: 2" tras salir y entrar | ✅ "Arranques: 2" + partida leída, en Chromium y WebKit |

Las dos variantes **no comparten** partidas (cada una tiene su contador). Se borran si el usuario borra los
datos de Safari o tras ~7 días sin usar la página fuera de la PWA (ver R7).

### Errores encontrados y corregidos en la Etapa 1
1. coi-serviceworker usaba `COEP: credentialless` en Safari → nunca se aislaba (ver abajo).
2. Los Blob del core no tenían tipo MIME → los hilos (module workers) no cargaban y el motor threaded
   se colgaba en "emscripten preRun" sin error.
3. Nostalgist renombra el canvas a `id="canvas"` → el CSS por id dejaba de aplicar y RetroArch dibujaba
   en 64×64. Ahora el canvas se llama `canvas` desde el HTML.
4. `display:flex` en el panel de Log pisaba el atributo `hidden` → el log tapaba la pantalla
   (regla global `[hidden]{display:none!important}`).
5. Sin `mkxp.json`, mkxp-z ejecuta los juegos RMXP en **compatibilidad Ruby 1.8**
   (`syntaxTransform: 2`). Añil trae su propio `mkxp.json` (→ Ruby 3 puro); el juego de prueba ahora
   también trae uno con `"syntaxTransform": 0`. **Ojo en la Etapa 2/3**: si se borra el `mkxp.json` del
   juego, se activaría el modo 1.8 y Essentials v20/21 fallaría.
6. Cruceta: cada flecha "capturaba" el dedo → al deslizar no cambiaba de dirección. Ahora la cruceta
   es una sola zona que calcula la dirección según la posición del dedo (4 direcciones, zona muerta central).
7. unthreaded sin IDBFS → las partidas no persistían. Ahora `web/src/save-sync.js` copia la carpeta de
   partidas a **IndexedDB** cada 2 s y al salir de la página, y la restaura antes de arrancar
   (verificado en CI: "Arranques: 2" tras recargar, en Chromium y WebKit).
8. **threaded en Safari/iPhone: pantalla negra.** Reproducido en el WebKit del CI con `?opfs=0`:
   `[EMSCRIPTEN/WebGL] Failed to initialize webgl` — RetroArch estaba compilado para **WebGL1**
   (`HAVE_OPENGLES3=0`) y WebKit no crea ese contexto desde el hilo de RetroArch (canvas transferido).
   Arreglo: threaded compilado con `HAVE_OPENGLES3=1` (WebGL2; el diagnóstico del iPhone confirmó WebGL2
   en OffscreenCanvas). El diagnóstico ahora prueba también WebGL1/WebGL2 con canvas transferido.
   **No se puede verificar en el CI**: el WebKit de Playwright para Linux no crea WebGL (ni 1 ni 2) en
   Workers ni tiene OPFS → webkit/threaded siempre falla ahí. Se verifica solo en el iPhone.
   Si el motor threaded no puede iniciar WebGL, ahora lo dice en pantalla (no queda negro).
   **Confirmado en el iPhone**: con WebGL2 el motor threaded anda a 60 FPS.
9. **"Copiar log" en el iPhone**: el panel reemplazaba el texto con cada línea nueva (cada pocos
   segundos) → se perdía la selección y no se podía copiar a mano; además era larguísimo (RetroArch
   repite ~40 líneas negociando el contexto de OpenGL, y todo salía con "WARN" delante). Ahora: foto fija
   del log + "Actualizar", `textarea` de solo lectura (permite "Seleccionar todo"), copia con
   `execCommand` y, si falla, con `navigator.clipboard`, con confirmación en el botón; repetidas ocultas.
10. **"Out of memory" en el iPhone** (riesgo R1, threaded, sitio `0ab9771`): después de varias pruebas,
    `new WebAssembly.Memory` falló al preparar el motor. El core pedía memoria compartida con máximo
    **2 GB** (default de Emscripten); Safari reserva todo el máximo de una memoria compartida y no libera
    enseguida la de cargas anteriores. Ahora la página crea la memoria con máximo 1 GB (y menos si falla) y,
    si no puede, pide cerrar la pestaña/Safari. **Ojo Etapa 2**: medir cuánta memoria usa Essentials; si
    1 GB no alcanza, el juego fallaría al crecer la memoria (malloc sin memoria).
    Verificado en CI (2 veces, con recarga) y en el iPhone (video del usuario: threaded a 60 FPS con 300 sprites).
11. **Lupa de selección de texto / zoom al tocar dos veces los controles en iOS**: cancelar solo los
    eventos de puntero no alcanza; ahora se cancelan `touchstart/touchmove/touchend` sobre `#pad` y el
    canvas (los eventos de puntero siguen llegando) + `user-select/touch-callout: none` en los controles.
    **Confirmado en el iPhone.**
12. **Controles como en Rojo Fuego / Essentials** (pedido del usuario): sin botón "Correr" ni "X";
    **mantener B = correr** y botón **"Menú"** para guardar/cargar. Verificado en el código público de
    Essentials (Maruno17/pokemon-essentials, `Game_Player#can_run?` usa `Input::BACK`; `Scene_Map#update_input`
    abre el menú con `Input::ACTION` = `Input::A`, y no caminando). En mkxp-z libretro `Input::A` = botón X
    de RetroArch → el botón "Menú" manda ese. **Confirmado en el iPhone.** **Etapa 3**: confirmar que Añil no cambió estas teclas.

Prueba del usuario en el iPhone (video, commit `450bb28`): unthreaded ✅ (52–60 FPS, se mueve, guarda y
carga en la sesión); threaded ❌ pantalla negra (punto 8). El usuario aclaró que en Añil la partida se
guarda desde el **menú** ("Guardar partida"), no con un botón: el juego de prueba ahora tiene un menú de
pausa (B abre, A elige) igual que Essentials. En la prueba final (sitio `9223d1b`) el usuario preguntó si
era normal que "Cargar partida" no devolviera la pelota verde a su lugar: el juego de prueba solo
guardaba el cuadrado; ahora guarda los dos.

### Falta
- Etapa 1: nada. **Sonido confirmado en el iPhone** (se oyen los efectos al guardar/cargar). Ojo: con el
  iPhone en modo silencio, Safari no reproduce Web Audio (si molesta, existe `navigator.audioSession.type = "playback"`).
- Etapas 2 a 5.
- (Para más adelante) cachear el motor (~42–54 MB) en el dispositivo para no bajarlo en cada visita
  (hoy depende de la caché HTTP del navegador); se resuelve con la PWA (Etapa 4).

### Problemas conocidos
- Las partidas de cada variante están en lugares distintos (threaded: OPFS; unthreaded: IndexedDB) y no
  se comparten. En la Etapa 3 (partidas + exportar/importar) hay que unificarlas.
- unthreaded baja a ~48 FPS con mucha carga en el iPhone (threaded no): usar threaded salvo que no haya
  `crossOriginIsolated`.
- En vertical la imagen 4:3 queda chica arriba de los controles (el aviso de "girá el teléfono" es Etapa 4).
- **Cuelgue ocasional en el CI** (Chromium, threaded): 2 de 20 cargas con nuestra memoria de 1 GB se
  quedaron sin que arranque el hilo principal (sin error; la 2ª vez después de "[OPFS] Mount OPFS"),
  0 de 12 con la memoria del core (`&wasmmem=0`). Ambas fueron el primer caso de la tanda → no concluyente.
  En el iPhone el usuario entró/salió y cerró Safari muchas veces sin que pase. Se deja 1 GB (arregla el
  "Out of memory"); la prueba automática sigue comparando ambos. Si vuelve a pasar: sospechar del arranque
  de hilos (OPFS de WasmFS crea su propio hilo) y agregar un reintento automático.
- La fuente "Arial" no existe → mkxp-z usa su fuente incluida (Liberation Sans). Añil trae sus fuentes.
- (**Resuelto**) Safari y Brave en iPhone daban `crossOriginIsolated: false` con el service worker activo:
  coi-serviceworker 0.1.7 usa por defecto `COEP: credentialless` en todo navegador sin
  `window.chrome`/`window.netscape` (Safari y todos los de iOS) y WebKit no lo soporta. Arreglo:
  `window.coi = { coepCredentialless: () => false }` antes del script → `require-corp` (todo el sitio es
  del mismo origen). Confirmado en el iPhone (commit `770ed29`) en Safari y Brave.
- Ver Riesgos (sección 3). Pendiente confirmar versión exacta de Essentials de Añil.
- El core unthreaded tarda ~55 min en compilarse la primera vez (solo vuelve a pasar si cambian versiones).

### Lecciones de la Etapa 1 (revisar antes de tocar el motor en las etapas siguientes)
Resumen de los errores 1–12 de arriba, como reglas:
1. **Safari/iOS + coi-serviceworker**: siempre `window.coi = { coepCredentialless: () => false }` antes del
   script. Sin eso `crossOriginIsolated` queda en `false` y no hay hilos.
2. **Todo Blob que cargue código lleva tipo MIME** (`text/javascript`, `application/wasm`); si no, los
   workers de los hilos no arrancan y el motor se cuelga sin error.
3. **Nostalgist renombra el canvas a `id="canvas"`**: no usar otro id ni CSS por id.
4. **`mkxp.json` decide Ruby 3 vs. compatibilidad 1.8**: nunca correr un juego Essentials v20+ sin su
   `mkxp.json` (o sin `"syntaxTransform": 0`).
5. **WebGL en Safari desde un hilo = WebGL2**: el RetroArch threaded se compila con `HAVE_OPENGLES3=1`.
   El WebKit del CI no puede probar esto (no tiene WebGL en workers ni OPFS): lo threaded se verifica
   en Chromium (CI) y en el iPhone.
6. **Memoria**: el motor threaded usa memoria compartida creada por la página con máximo 1 GB
   (reintenta con menos). Si un juego necesita más, falla al crecer → medir en la Etapa 2.
7. **iOS táctil**: cancelar `touchstart/touchmove/touchend` sobre controles y canvas (no alcanza con los
   eventos de puntero); `user-select/touch-callout: none`; la cruceta es una sola zona que sigue al dedo.
8. **Log para el usuario**: foto fija + "Copiar log" con confirmación; nunca reescribir el texto mientras
   lo lee. Todo error del motor tiene que verse en pantalla (no dejar pantalla negra muda).
9. **Teclas de Essentials** (código público): USE = `Input::C` (A), BACK = `Input::B` (B; mantenido =
   correr), ACTION = `Input::A` (botón "Menú", abre el menú de pausa si no camina).
10. **Desde la sesión de desarrollo no se pueden bajar artefactos ni abrir github.io** (proxy): la
    verificación es con la prueba automática del CI (`web/scripts/smoke.mjs`) y su log, más el iPhone.
11. **Rendimiento: medir dentro del motor antes de publicar** (compatibilidad v10). Un banco local con un
    motor falso cuenta llamadas, pero no dice cuánto cuestan: una llamada simple al motor (`Sprite#x=`) cuesta
    ~0,25–0,5 µs en el navegador, igual o menos que unas pocas instrucciones de Ruby en WebAssembly. Lo que
    pesa en el mapa es el Ruby del juego; lo que ayuda es hacer menos trabajo de Ruby (como los tiles:
    5,01 → 0,72 ms), no envolver métodos del motor. Agregar siempre al juego de prueba una medición con y
    sin el cambio (como `Tiles rápidos: … original X ms, rápido Y ms`).

### Etapas 2+3 — hecho (primera versión, rama `claude/epic-babbage-cmr7xa` → `main`)
- **«🎮 Mi juego»** (`play.html?v=threaded`): si no hay juego, botón **«📦 Elegir el .zip del juego»** (app Archivos).
  - `web/src/unzip-worker.js`: descomprime en un Worker con **zip.js 2.27.0** (BSD-3) leyendo el .zip en tramos de
    8 MB (no lo carga entero) y escribiendo cada archivo en **OPFS `game/`** con `createSyncAccessHandle`.
    Busca la carpeta menos profunda con `Game.ini` (o `mkxp.json`) y la usa como raíz; saltea `.exe`, `.dll`,
    `__MACOSX`, `.DS_Store`. Avisa si hay nombres con acentos/ñ. Pide `wakeLock` (pantalla encendida) y
    `storage.persist()`. Barra de progreso con MB y tiempo restante.
  - `web/src/game-store.js`: `anil-game.json` en OPFS (título, entrada, archivos, MB) se escribe **solo si la
    descompresión terminó bien** → si se corta, al volver pide el .zip otra vez. «Cambiar de juego» borra `game/`
    y el marcador; **las partidas (`saves/`) no se tocan**.
  - El motor abre `/anil/opfs/game/Game.ini` (el core monta la carpeta; `valid_extensions` incluye `ini|json`).
  - Medido en local (Chromium, sin motor): .zip falso de 601 MB / 1 135 archivos → **7,4 s**; 12 000 archivos
    chicos (34 MB) → 27 s (el costo es por archivo). En el iPhone va a tardar más: falta medirlo.
- **Script de compatibilidad `web/compat/zz-anil-web.rb`** (precarga): la página lo copia a
  `system/mkxp-z/Scripts/Preload/` en OPFS y lo activa con la opción del core
  `mkxp-z_preload-<nombre en hex>` = `enabled` (el core lista esa carpeta; `win32_wrap.rb` y `kgl2_wrap.rb`
  vienen activados por defecto; el nombre "zz-" hace que corra después de `win32_wrap.rb`). Contiene:
  - `HTTPLite` falso (lanza "Sin conexión"; Essentials lo atrapa con `rescue`).
  - Win32API extra: `GetPrivateProfileString(A/W)` (lee el Game.ini del juego), `WritePrivateProfileString`,
    `GetTickCount`, `QueryPerformanceCounter/Frequency`, `Sleep` (no bloquea), idioma = español,
    `MultiByteToWideChar`/`WideCharToMultiByte` (UTF-8↔UTF-16), `GetSystemMetrics`, `MessageBox(A/W)` (al log),
    ventana (`GetForegroundWindow`, `FindWindow`, `GetWindowRect`, `SetWindowPos`… sin efecto),
    `GetUserName`, `ShellExecute` (al log). Lo no imitado devuelve 0 y se anota una vez (`win32_wrap`).
  - `[anil-web] FPS …` en el log cada 10 s (FPS reales del juego).
- **Cuadros de mensaje del juego en pantalla**: mkxp-z libretro no muestra `print`/`msgbox` (solo escribe
  `[mkxp-z msgbox] …` en el log, ahí salen también los errores de scripts de Essentials) → la página los muestra.
- **Memoria**: `Memoria wasm: N MB` en el log cada vez que sube, y en la barra de arriba.
- `?debug=1` activa `$DEBUG` (core option `mkxp-z_debug`; Essentials recompila los PBS si son más nuevos).
- Juego de prueba de la Etapa 1: ahora en `play.html?v=threaded&game=prueba` (también verifica la precarga,
  `GetPrivateProfileString` y el `HTTPLite` falso).
- CI: el workflow corre también en ramas `claude/**` (compila y prueba, **sin publicar**). La prueba automática
  arma un .zip del juego de prueba "como lo sube el usuario" (con carpeta adentro y un `Game.exe` falso), lo sube
  con el botón, y verifica que arranque desde OPFS y que persista la partida.
- Revisado en el código de mkxp-z (`src/core.cpp`, `binding-sandbox/wasi.cpp`, `src/config.cpp`):
  - Los nombres de archivo **no distinguen mayúsculas** (`pathCache`, activado por defecto) → OK para juegos
    hechos en Windows.
  - Un `mkxp.json` **sin** `syntaxTransform` usa 0 (Ruby 3 puro); solo sin `mkxp.json` se usa el modo 1.8.
  - Las partidas van a `saves/mkxp-z/Saves/<título del juego>/` (OPFS) y esa carpeta también se monta sobre
    `/Game`, así que lo que el juego escriba "en su carpeta" va ahí y no toca los archivos descomprimidos.
  - Essentials v21.1 (scripts oficiales) **no usa Win32API**; la red solo en `pbPostData`/`pbDownloadData`.

- **Primera prueba con Añil v4.14 en el iPhone** (19-dic, sitio `ce1e683`): .zip de 604 MB → **26 535 archivos,
  704 MB, descomprimido en ~16 s** ✅; título «Pokémon Añil 4.0», entrada `Game.ini`; el motor arrancó
  (WebGL2/GLES3, memoria 128 MB) pero **se quedó en «Loading path cache...»** con pantalla negra.
  - **Causa** (leyendo el código de WasmFS 4.0.8 `opfs_backend.cpp` / `libwasmfs_opfs.js` y de RetroArch
    `vfs_implementation.c`): con OPFS cada archivo que el motor consulta o abre es una operación **asíncrona**
    (`getChild` → `getFileHandle`, `stat` → `getFile().size`, abrir en solo lectura → `getFile()` y cada lectura →
    `blob.slice().arrayBuffer()`). El `pathCache` de mkxp-z hace `PHYSFS_stat` de **cada** archivo del juego →
    26 535 × varias operaciones asíncronas = minutos.
  - **Arreglo** (sin tocar el motor): el .zip ya no se descomprime en archivos sueltos sino que se copia a
    **OPFS `game.mkxpz`, un zip SIN compresión** con la carpeta raíz quitada (cabeceras escritas por nosotros,
    CRC del .zip original, nombres UTF-8). El core monta archivos `.mkxpz` con PhysFS: el índice (directorio central)
    se arma en memoria y cada archivo del juego se lee dentro del mismo archivo (lecturas con el búfer de stdio).
    Es como ya corría el juego de prueba. Límite actual: < 65 535 archivos y < 4 GB (sin ZIP64).
    El formato viejo (carpeta `game/`) se borra solo y se pide el .zip otra vez.
  - Indicador **«Cargando el juego… N s»** después de «Jugar», con la fase (índice de archivos → Ruby → scripts →
    primer cuadro) y `Carga: «…» tardó X s` en el log (el script de precarga avisa el primer `Graphics.update`).
  - Prueba automática nueva: el juego de prueba **con 26 000 archivos de relleno** (como Añil), mide copia, índice
    y tiempo hasta el primer cuadro con el motor real.
  - **Primera medición en el CI** (commit `b61b228`, Chromium en Linux sin GPU): copia 41 s, abrir el archivo 14.8 s,
    índice de archivos 26.2 s → **42 s hasta el primer cuadro**. Leyendo PhysFS 3.2.0 y el core: (1) `ZIP_stat`
    lee el encabezado local de cada archivo (un seek + lectura por archivo), (2) al abrir el zip se hace un seek por
    entrada del directorio central (cada seek tira el búfer de stdio → una lectura OPFS por archivo) y (3) la carpeta
    de partidas está montada **delante** del juego en `/Game`, así que cada `stat` falla primero en OPFS.
  - **Primer parche propio del motor**: `core-patches/mkxp-z-0001-carga-rapida.patch` (el CI lo aplica con
    `git apply` sobre el commit fijado; no cambia versiones). Arma el índice antes de montar las partidas sobre
    `/Game` y agrega a PhysFS `physfs-anil-web-zip-speed.patch` (stat sin leer el encabezado local; sin seek si ya
    está en la entrada siguiente). Probado en Linux con PhysFS 3.2.0 y un zip de 26 001 archivos: mismos resultados
    de `stat`/lectura, 260 000 lecturas y 26 000 seeks menos. La caché del motor en el CI incluye el hash de
    `core-patches/`.
  - **Resultado en el CI** (commit `272be06`): abrir el archivo 14.8 → **2.4 s**, índice 26.2 → **0.8 s**, total hasta
    el primer cuadro 42 → **5.5 s**. El resto de la prueba automática sigue igual (✅). La copia del .zip en el CI
    varía mucho (41–77 s para 26 000 archivos chicos); en el iPhone la descompresión de Añil tardó ~16 s.
  - **Vigía del arranque**: en una corrida del CI el motor se trabó para siempre justo después de
    `[OPFS] Mount OPFS` (dentro de `wasmfs_create_opfs_backend()` de RetroArch, antes de su cartel). Pasó 1 vez en
    ~20 arranques; causa no encontrada todavía. Si en 15 s no aparece el cartel de RetroArch, la página avisa y
    ofrece **«🔄 Recargar»**; la prueba automática recarga una vez y lo anota como ⚠️.
- **Segunda prueba con Añil v4.14 en el iPhone** (sitio `149b7e1`, iOS 18.7): copia del .zip a `game.mkxpz`
  **9.7 s** (704 MB, 26 535 archivos, 73 MB/s); abrir el juego 3.1 s; índice **0.2 s**; Ruby 2.9 s → total 6.2 s hasta
  los scripts (antes: trabado para siempre). Memoria 184 → 283 MB. Essentials v21.1 + Hotfixes 1.0.9 arranca
  (avisa que fue hecho para mkxp-z `d13f35c`, es solo un aviso) y **se cae en el primer plugin con red**:
  `[Cable Club] … require 'socket'` → `LoadError: cannot load such file -- socket.so` (el Ruby web de mkxp-z no
  trae `socket`, `openssl`, `io/wait`, `io/console` ni `fiddle`; sí trae zlib, json, digest, date, stringio,
  strscan, bigdecimal, psych, nkf, pathname, fiber, monitor…). Essentials muestra el error y llama a
  `Kernel.exit!`, que en el motor web mata Ruby sin escribir nada: pantalla negra con «Cargando los scripts…».
- **Compatibilidad v2** (`web/compat/zz-anil-web.rb`, verificada en el CI en el commit `2e7b5de`):
  - `require "socket"`, `"io/wait"`, `"io/nonblock"`, `"io/console"` cargan **versiones falsas**: las clases
    existen (TCPSocket, Socket::Constants…) y conectarse lanza `Errno::ECONNREFUSED` ("sin conexión"), que es lo
    que los plugins online atrapan. Si falta otra biblioteca se anota `falta la biblioteca "…"`.
  - `Kernel.exit!` → `exit`: el juego se cierra normalmente, mkxp-z escribe "Game exited" y la página avisa
    («El juego se cerró por un error… mandame el Log») en vez de quedar en negro.
  - **Revisión de scripts y plugins** al arrancar: lee `Data/Scripts.rxdata` y `Data/PluginScripts.rxdata` y
    anota la lista de plugins, todos los `require` (marcando los que faltan en la web) y las funciones de
    Win32API que todavía no están imitadas. Así un solo log muestra todos los arreglos pendientes.
  - Juego de prueba: un plugin propio en `Data/PluginScripts.rxdata` (require socket/io/wait + una Win32API sin
    imitar), evaluado como lo hace Essentials; la prueba automática verifica el socket falso y la revisión.
- **Tercera prueba con Añil** (sitio `1e4739f`): el socket falso funciona (Cable Club carga). La revisión encontró
  450 secciones + **52 plugins** (320 archivos, 10 MB de código), `require` solo de socket/io/wait y ninguna
  `Win32API.new` con nombres literales. Después de Cable Club la memoria sube 283 → 573 MB en 5 s y el juego
  **queda cargando para siempre** sin escribir nada más (ni error ni primer cuadro).
  - Leyendo mkxp-z: en el sandbox el **reloj monotónico** (`Process.clock_gettime`, `System.uptime`, `times()`)
    es el tiempo de cuadros de libretro: **no avanza dentro de un cuadro**. Toda la carga de Essentials ocurre
    antes del primer `Graphics.update` (un solo cuadro), así que un bucle que espere a ese reloj no termina.
    `sleep` está resuelto por mkxp-z (planificador propio de hilos); los hilos de Ruby son cooperativos
    (no hay forma de interrumpir un bucle desde otro hilo).
- **Compatibilidad v3 — seguimiento de la carga** (para ver dónde se traba sin depurador):
  - `TracePoint(:script_compiled)` avisa cada sección y archivo de plugin que empieza a correr; `load_data`,
    `File.open` y `Dir.glob` también. Van a la página como líneas `[anil-web] »s/»f …` que **no** se guardan en
    el log: la página muestra el script actual debajo de «Cargando…» y, si el motor no escribe nada en
    20/60/180/600 s, anota `⏳ … último script: «…» · último archivo: «…»`.
  - En el log: scripts que tardan > 2 s, las primeras 25 excepciones (aunque el juego las atrape), un resumen de
    actividad cada 5 s (scripts, load_data, imágenes, archivos, excepciones), el primer uso de cada Win32API,
    `sleep` y `Thread.new` (con el lugar), y en la revisión: usos de Thread.new, sleep, Fiddle, system(),
    Process.clock_gettime y Win32API con nombres no literales.
  - GetTickCount / QueryPerformanceCounter usan el reloj de pared (el monotónico se congela durante la carga).
- **Cuarta prueba con Añil** (sitio `ba5b448`): la revisión y el seguimiento funcionan. Carga los 450 scripts y
  los plugins hasta el 48 de 52; `«449:Main» tardó 2.6 s`; excepción atrapada `NameError: MiniFFI` en el plugin de Discord (sin efecto:
  el plugin la atrapa y queda apagado). **Se traba en `[Box Auto-Sort] 002_BoxIntegration.rb`** (plugin 48),
  memoria 404 MB, último archivo `open /Save/errorlog.txt`. Causas (las dos encontradas leyendo los scripts del
  usuario, que quedan solo en la sesión, fuera del repo):
  1. **Error mío de la v3**: el gancho de `Thread.new`/`sleep` llamaba `caller(1, 1)`, pero el motor web reemplaza
     `Kernel#caller` por una versión **sin argumentos** (`binding-sandbox.cpp`; la de escritorio acepta argumentos
     y los ignora) → `ArgumentError` dentro del `Thread.new` de Box Auto-Sort → Essentials lo trató como error de
     plugin. Además el plugin Cable Club hace `caller(1, 1)` en su parche de RNG (solo en combates online).
  2. Después del error, `PluginManager.pluginErrorMsg` (y también `pbPrintException`, el cartel de cualquier
     error) espera 0,5 s con `until System.uptime - t >= 0.5; Input.update; …` **sin `Graphics.update`**: con el
     reloj de cuadros congelado esa espera **no termina nunca** → el juego queda colgado sin avisar.
  - Hilos en el motor web (leído en `mkxp-sandbox.c`): los hilos de Ruby avanzan solo cuando el juego dibuja
    (`Graphics.update` llama a `mkxp_sandbox_pump_threads`) y `sleep` usa el reloj de cuadros. El `Thread.new {
    sleep(2); …prepend… }` de Box Auto-Sort termina ~2 s después de que aparece el título (sin problema).
    `sleep` en el hilo principal termina bien (cede cuadros).
- **Compatibilidad v4**:
  - Ganchos de diagnóstico seguros: el lugar de la llamada sale de `caller_locations` y nunca lanzan excepciones.
  - **`caller` acepta argumentos** otra vez (sin argumentos devuelve lo mismo que el motor; con argumentos, lo
    que da Ruby).
  - **`System.uptime` no se congela** dentro de un cuadro largo: si en el mismo cuadro pasaron más de 0,1 s
    reales, suma el tiempo real (en los cuadros normales devuelve exactamente lo del motor; nunca va hacia atrás).
    Las esperas activas de Essentials terminan, el cartel de error aparece y el juego sigue (o se cierra avisando).
    La primera vez se anota `espera con System.uptime dentro de un cuadro … desde <script:línea>`.
  - Revisado en los scripts de Añil: el actualizador (`network_available?` atrapa el HTTPLite falso → no busca
    actualizaciones), Discord (MiniFFI no existe → queda apagado), Opciones (reiniciar por vsync: solo Windows),
    `Compiler.main` (no corre sin `$DEBUG`). Las únicas esperas activas sin `Graphics.update` son las dos de error.
  - Juego de prueba: el plugin propio ahora también crea un hilo con `sleep` (como Box Auto-Sort) y llama a
    `caller(1, 1)`; `main.rb` hace una espera activa con `System.uptime`. La prueba automática verifica los tres.
  - **Verificado en el CI** (commit `230a29e`, run 50439113192): ✅ `caller con argumentos: OK da online.rb:23`,
    ✅ `Espera sin cuadros (System.uptime): OK terminó en 0.4 s` (y el log anota `espera con System.uptime dentro de
    un cuadro … desde 000:main:70`), ✅ `Hilo con sleep (como Box Auto-Sort): terminó`, en chromium threaded
    (con y sin .zip subido), unthreaded y webkit unthreaded. El resto igual (webkit threaded ❌ esperable; una vez
    se trabó el montaje de OPFS y el vigía lo resolvió recargando). Juego grande: 5.0 s hasta el primer cuadro.
  - Para la Etapa 4 (controles), leído en los scripts de Añil: el **turbo** (`425_Turbo.rb`) se cambia con
    `Input::ALT` o `Input::AUX1` (velocidades ×1, ×2, ×2,5; redefine `System.uptime` encima del nuestro, sin
    problema) y los nombres se escriben con `Input.text_input` (teclado) → en el iPhone hará falta otra forma.
- **Quinta prueba con Añil** (sitio `34598b6`, compatibilidad v4): **pasa todos los plugins** (Box Auto-Sort ya
  no falla) y entra a `Game.initialize`. Dos problemas:
  1. `load_data Data/PkmnAnimations.rxdata tardó 41.5 s` (y `Animations.rxdata` 1.6 s, la revisión de scripts
     4.9 s). Leyendo `wasi.cpp` del motor: **cada lectura** de Ruby hace `PHYSFS_seek` + `PHYSFS_readBytes`; el
     seek llega a `fseek`, que tira el búfer de stdio → cada lectura es una operación de OPFS. `Marshal.load`
     de un archivo lee de a ~1 KB (BUFSIZ de wasi-libc) → decenas de miles de operaciones por archivo.
  2. Error al crear las opciones (`PokemonSystem#vsync_initial_value?`, 312:UI_Options): `HTTPLite::JSON.parse`
     de `mkxp.json` → `NameError: uninitialized constant HTTPLite::JSON` (nuestro HTTPLite falso no lo tenía; en
     escritorio existe y es JSON5). El cartel de error **se mostró** (la espera con `System.uptime` de la v4
     terminó, vía el turbo de Añil) y el juego se cerró avisando.
- **Compatibilidad v5**:
  - **`Marshal.load` de un archivo lo lee entero de una vez** (`File#read` → una sola lectura) y carga desde un
    `StringIO`; el archivo queda en la posición en que lo dejaría Marshal (sirve para varios objetos seguidos).
    `load_data` del motor llama a `Marshal.load`, así que también se acelera (y la revisión de scripts).
  - **`HTTPLite::JSON`** (`parse` JSON5: comentarios, comas de más, comillas simples, claves sin comillas;
    `stringify`; `ParserError`), propio y sin `require "json"` (no define `::JSON` ni cambia nada del juego).
  - El HTTPLite falso lanza `AnilWeb::NoNetworkError` (un `RuntimeError`) y **`rescue MKXPError` también lo
    atrapa** (como en escritorio, donde la falta de red da `MKXPError`); el aviso del log sale una vez por URL.
  - El aviso `espera con System.uptime …` saltea los métodos que envuelven `System.uptime` (el turbo de Añil)
    y muestra el script que espera.
  - Juego de prueba: `mkxp.json` con comentarios (leído con `HTTPLite::JSON`), `rescue MKXPError` alrededor de
    `HTTPLite.get` y `Data/PruebaGrande.rxdata` (~2 MB, generado) leído con `load_data` y cronometrado.
  - **Verificado en el CI** (commit `b21ba00`, run 50441619335): ✅ HTTPLite falso atrapado por `rescue MKXPError`,
    ✅ `HTTPLite::JSON` lee el `mkxp.json` con comentarios (`vsync=true`), ✅ `load_data` de 2 MB en 0.66–0.84 s
    (threaded/OPFS) y 1.2 s (unthreaded, desde memoria: o sea que ese tiempo ya es casi todo CPU de Ruby, no
    lectura). Todo lo demás igual (webkit threaded ❌ esperable; el montaje de OPFS se trabó una vez y recargó).
- **Sexta prueba con Añil** (sitio `08cca58`, compatibilidad v5): **el juego arranca** (revisión de scripts 3.8 s,
  `PkmnAnimations.rxdata` 2.3 s en vez de 41.5 s, primer cuadro a los 14.3 s; memoria 541 MB). Problemas:
  1. «Tamaño Pantalla» achica la imagen cada vez más: `Graphics.scale=` en el motor web llama a `request_resize`
     y cambia el tamaño de la imagen que sale del motor (RetroArch no lo acompaña).
  2. No se puede poner nombre: con «Entrada de Texto: Teclado» (valor por defecto de Añil) Essentials usa
     `Input.gets`, y el core libretro **descarta los caracteres** del teclado (solo guarda qué tecla está
     apretada). Lo mismo con `pbFreeText` (buscar en la PC, en la Bolsa y la Pokédex, regalo misterioso): sin
     teclado físico el juego queda esperando para siempre.
  3. «VSync» reescribe `mkxp.json` (en la carpeta de partidas: persiste) y cierra el juego con `Kernel.exit!`
     para "reiniciar". Además la regla de Añil deja **dos comas seguidas** (`"syncToRefreshrate": false,,`) →
     `HTTPLite::JSON::ParserError … (posición 985)` en el arranque siguiente (atrapado por el juego).
  4. Se siente a 10–15 FPS. El log decía `FPS 39.6–39.9 (objetivo 40)`: el motor web usa 40 (RGSS1) e ignora
     `syncToRefreshrate`/`fixedFramerate` de `mkxp.json` (en escritorio Añil corre a 60). El contador de la v5
     medía con el reloj del motor, y además aparecían `FPS 2148` en los bucles entre `Graphics.freeze` y
     `transition` (`Graphics.update` vuelve sin dibujar). RetroArch tiene `fps_show` pero no se ve en pantalla.
- **Compatibilidad v6**:
  - **Cuadros por segundo como en escritorio**: se lee `mkxp.json` del juego (`syncToRefreshrate: true` → 60;
    `fixedFramerate` → ese número; si el JSON está roto se buscan las dos claves a mano) y se fija
    `Graphics.frame_rate`; si un script lo cambia se ignora (en escritorio, con esas opciones, tampoco cambia la
    velocidad real).
  - `Graphics.scale=` y `Graphics.resize_window` **sin efecto** (la página ya ajusta la imagen a la pantalla).
  - Essentials, después de cargar los scripts (se revisa en los cuadros 1, 30, 120 y 600): se **quitan del menú**
    «Tamaño Pantalla», «VSync» y «Entrada de Texto» (`MenuHandlers.remove`); `PokemonSystem#update_vsync` no hace
    nada; **escribir texto usa la grilla de letras** (`PokemonEntryScene.new` → `PokemonEntryScene2`, y
    `pbFreeText`/`pb_free_text_with_on_input` → `pbEnterText` con el texto del mensaje como título).
  - El lector de JSON5 ignora comas dobles en objetos (el `mkxp.json` que dejó la opción VSync vuelve a leerse).
  - **FPS reales**: por cada `Graphics.update` se mide con el reloj real el tiempo de Ruby (desde el update
    anterior) y el del motor (dentro del update); los cuadros se cuentan con `Graphics.frame_count` (incluye
    transiciones). Cada 1 s va a la página (línea `»p`, no se guarda) y se muestra **arriba a la izquierda**
    («58 FPS / 60», en rojo si baja del 75 %); cada 10 s al log: `FPS 58.9 (objetivo 60) · Ruby 9.1 ms por cuadro
    (máx 40) · motor 7.8 ms · tirones (>100 ms) 0 · updates sin cuadro N`. La página anota los **Hz de la
    pantalla** (requestAnimationFrame; Safari en bajo consumo baja a 30).
  - Menos costo por cuadro: `System.uptime` mira el reloj real una vez por cuadro y luego cada 64 llamadas (el reloj
    real del motor hace `gmtime`+`mktime` en cada lectura); después de 25 excepciones solo se cuentan.
  - Juego de prueba: `mkxp.json` con `"syncToRefreshrate": true` y `Graphics.frame_rate = 40` en `main.rb` (debe
    quedar en 60), `Graphics.scale = 2` sin efecto. La prueba automática verifica eso y el FPS de la barra.
  - **Verificado en el CI** (commit `8467118`, run 50446074184): ✅ `Cuadros por segundo (syncToRefreshrate): OK 60`
    (y el log: `Graphics.frame_rate = 40: se mantiene 60`), ✅ `Graphics.scale sin efecto: OK sigue en 1.0`,
    ✅ barra «60 FPS / 60» y log `FPS 59.7 (objetivo 60) · Ruby 0.3 ms por cuadro (máx 6) · motor 16.4 ms ·
    tirones (>100 ms) 0` en chromium threaded (con y sin .zip subido); unthreaded y webkit unthreaded también ✅
    (en el CI la primera ventana de 10 s incluye el arranque lento: 28–44 FPS; después ~57–60). Todo lo demás igual
    (webkit threaded ❌ esperable; el montaje de OPFS se trabó una vez y el vigía recargó). Las opciones quitadas,
    la grilla de letras y `update_vsync` se probaron con un Essentials simulado (no hay Essentials en el CI).
- **Séptima prueba con Añil** (sitio `6488e85`, compatibilidad v6): **se juega** (nombre con la grilla, mapa,
  eventos). En el log, sin grabar: `FPS 51–56 (objetivo 60) · Ruby 7–11 ms por cuadro · motor 9–12 ms`, pantalla
  58 Hz, memoria 573 MB. En el video (grabando la pantalla, que también gasta) la barra marcaba 26–50, casi
  siempre 35–41; el video muestra cuadros de 1 y 2 refrescos mezclados (tirones). Problemas:
  1. Se cerró en el **primer combate** (vs Azul): `NoMethodError: undefined method 'exists?' for class File`
     (`190:Battle_Scene:314`). Escritorio trae **Ruby 3.1**; la web, **3.3**, y Ruby 3.2 quitó `File.exists?`.
  2. «B» abre el menú y «Menú» no hace nada. En Essentials v21 (`012_Input`, `037_Scene_Map`, `051_Game_Player`):
     BACK (B) cancela y **en el mapa abre el menú** (como X/Esc en el teclado), y ACTION (`Input::A`, el botón que
     yo había llamado «Menú») **mantenido es correr**. El juego de prueba imitaba un mapeo viejo.
  3. "Pocos FPS". Simulando la regla del core (`frame_time_remainder >= referencia`) con las variaciones normales
     del navegador (±1–2 ms a 60 Hz): saltea 2–5 % de los refrescos (1–3 tirones por segundo) aunque haya tiempo.
     El resto es costo real: Ruby en WebAssembly sin JIT (7–11 ms por cuadro en Añil) + dibujo y espera del
     refresco; cuando un cuadro pasa de 16,7 ms queda dos refrescos en pantalla.
- **Compatibilidad v7** (+ parche del core 0002):
  - **Ruby 3.1 → 3.3**: vuelven `File.exists?`, `Dir.exists?`, `FileTest.exists?`, `taint`/`trust` (no hacen nada),
    `Object#=~` (nil), `Fixnum`/`Bignum` (= Integer) y `Random::DEFAULT`, como en 3.1. La revisión de scripts los
    anota (`Ruby 3.1 en los scripts …`: en Añil, `File/Dir.exists?` en Battle_Scene, Map Exporter y el
    actualizador) y el primer uso desde cada lugar se anota en el log. Revisado en los scripts de Añil: no usan
    `Fixnum`, `taint`, `lambda(&…)`, `Regexp.new` con 3 argumentos ni `Encoding#replicate`.
  - **Botones** (adelanto de la Etapa 4): «Menú» → BACK (abre el menú en el mapa; B hace lo mismo, como en
    escritorio), **«Correr»** (ACTION, mantener) y **«⏩»** (AUX1 = `Input::L`: el turbo propio de Añil, ×1 → ×2 →
    ×2,5). `fps_show` de RetroArch apagado (no se veía y costaba un poco por cuadro).
  - **Parche `mkxp-z-0002-ritmo-de-cuadros.patch`** (`retro_run`): el core corre un cuadro del juego cuando hay
    **medio cuadro** de tiempo acumulado (antes, uno entero); el saldo puede quedar negativo (a la larga nunca
    supera `Graphics.frame_rate`) y se limita a medio cuadro (sin ráfagas después de un cuadro largo). En la
    simulación: con ±1 ms pasa de 2,3 % a 0,3 % de refrescos salteados; con ±2 ms, de 4,6 % a 1,2 %.
  - Log de FPS: `cuadros dobles N %` (cuadros que tardaron 2 refrescos o más) y `System.uptime N por cuadro`.
  - Juego de prueba con el mapeo de Essentials v21 (BACK abre el menú, ACTION corre), `File.exists?` en el plugin
    y en `main.rb`, y registro de los botones ⏩ y Correr; la prueba automática los verifica.
  - **Hallazgo en el CI** (commit `b7da7e9`, run 50480863727): el motor **ya trae** `File.exists?`,
    `Dir.exists?`, `FileTest.exists?` y `Kernel#=~`, pero **ocultas** salvo que mkxp.json pida `syntaxTransform`
    (parches "syntax-transform" del Ruby de mkxp-z: el método existe —`method_defined?` dice que sí— y al
    llamarlo da `NoMethodError`). La imitación preguntaba con `method_defined?`, así que no se instalaba y el
    combate se seguía cerrando. Ahora se prueba **llamándolas** (`AnilWeb.missing? { … }`) y se definen encima.
    El banco local imita esas funciones ocultas (con la versión anterior reproduce la falla). No se activó el
    `syntaxTransform` del motor (Ruby 3.1 "custom"): cambia el parser de todos los scripts y Añil no lo pide.
  - Contador de FPS: cuenta los cuadros dibujados en cada `Graphics.update` (y los de transiciones entre
    updates); si el juego cambia `Graphics.frame_count` (Essentials lo hace al cargar la partida) el salto no
    cuenta. En el log del usuario aparecía «FPS 1510.1» por eso.
  - **Verificado en el CI** (commit `89dc8f4`, run 50485227363): ✅ `Ruby 3.1 (File.exists?, Fixnum): OK sí`
    (también `FileTest.exists?` y `5 =~ /x/`) y el plugin con `File.exists?` arranca; el log anota
    `File.exists? (Ruby 3.1; en la web se imita) desde [Prueba Online] …` · ✅ botones ⏩ y Correr · ✅ 60 FPS
    (chromium con hilos: 55–59 FPS, cuadros dobles 2–7 %) · ✅ chromium sin hilos · ✅ webkit sin hilos ·
    ❌ webkit con hilos (esperable). El montaje de OPFS se trabó 3 veces y el vigía lo recuperó al recargar.
- **Octava prueba con Añil** (sitio `3f7b1c8`, compatibilidad v7): **el juego funciona normal** (combate con Azul
  pasado; `File.exists? (Ruby 3.1; en la web se imita) desde 190:Battle_Scene:314`). Log del iPhone: en combate
  `FPS 54–58 · Ruby 1,6–3,5 ms`; **en el mapa** `FPS 30–53 · Ruby 6–22 ms · motor 10–16 ms · cuadros dobles 13–94 %`
  (Ruby + motor pasan de 16,7 ms → un cuadro cada dos refrescos), `System.uptime` 35–87 llamadas por cuadro,
  memoria 541 MB, scripts 9,7 s. Problemas que reportó:
  1. **El celular se calienta un poco.**
  2. **Faltan botones para los atajos del menú de pausa** (`43_PauseMenuDP`: «[S] Volar», «[A] Vial», «[D] Radar»,
     y W = repelente) y para **tirar una Poké Ball** en combate («INFO A», «BALL S» de `[DBK] Enhanced Battle UI`).
     Son las letras del teclado de escritorio: A = `Input::X` (JUMPUP), S = `Input::Y` (JUMPDOWN), D = `Input::Z`
     (SPECIAL), W = `Input::R` (AUX2). «[F1] Controles» es la ventana de controles de mkxp-z de escritorio: no
     existe en la web y el usuario pidió no ponerla.
  3. **B y «Menú» abren los dos el menú** (lo marcó otra vez como problema): quiere la convención de Game Boy.
- **Compatibilidad v8**:
  - **Teclas [W] [A] [S] [D]** en la página (a la izquierda, sobre la cruceta, con forma de tecla para no
    confundirlas con los botones redondos A y B; en vertical, en una fila). Mapeo en `retroarchConfig`:
    y = "a" (`Input::X`), l3 = "s" (`Input::Y`), r3 = "d" (`Input::Z`), r = "w" (`Input::R`); «Correr» pasa de
    "s" a "shift" (`Input::A`). Las teclas coinciden con lo que el core ya entiende del teclado
    (`input-retro.cpp`: A→X, S→Y, D→Z, W→R, LShift→A, Z→C, X→B), así el estado de teclas crudas
    (`Input.pressex?`) coincide con el botón. Select de RetroArch → "nul" (traía "rshift").
  - **B y «Menú» como en Game Boy**: «Menú» manda `r2 b` (`Input::SHIFT` como marca + BACK; se aprietan en ese
    orden y se sueltan al revés). En la precarga (sección 12), `Scene_Map#call_menu` se cancela si BACK se apretó
    sin la marca; `Game_Player#can_run?` toma B mantenido (sin la marca) como ACTION. En menús y combates B y
    «Menú» siguen siendo BACK. `Input::SHIFT` no lo usa Añil en el juego (solo el compilador de DBK).
  - **Opción «Modo ahorro (web)»** en Opciones (`MenuHandlers`, `EnumOption`): 30 cuadros por segundo. Essentials
    v21 y el turbo de Añil (`425_Turbo`: escala `System.uptime`) miden el tiempo con el reloj, así que el juego va
    a la misma velocidad, solo menos suave. Se guarda en la carpeta de partidas (`anil-web-ajustes.txt`,
    `ahorro=1`; Multi Save solo mira `Partida N.rxdata`) y se aplica desde el arranque.
  - **Perfil del mapa** en el log cada 10 s: `mapa (ms de Ruby por cuadro): total · eventos (updateMaps) · sprites
    (updateSpritesets; tiles = TilemapRenderer, on_frame_update) · jugador · resto · eventos en el mapa`. Descarta
    lo que abarca más de un `Graphics.update` (combates y menús corren dentro de `Scene_Map#update`).
  - Los métodos del juego se envuelven con **alias** (no `prepend`): con prepend, un `alias` posterior del mismo
    método entra en un bucle infinito (lo encontró el banco local).
  - Juego de prueba: imita `Scene_Map#call_menu`, `Game_Player#can_run?`, `MenuHandlers`/`EnumOption`; la prueba
    automática toca los botones reales de la página (`pointerdown`/`pointerup`): ⏩, Correr, W A S D, B solo,
    B mantenido + derecha, «Menú» → Guardar partida; y prueba el modo ahorro (30 → 60) y el perfil del mapa.
  - **Verificado en el CI** (commit `8501955`, run 50494878717): ✅ teclas [W] [A] [S] [D] (`Tecla A (Input::X): OK`…)
    · ✅ `Mapa: B solo no abre el menú: OK`, `Mapa: B mantenido corre: OK`, `Mapa: «Menú» abre el menú: OK` y después
    Guardar partida · ✅ `Modo ahorro (opción de la web): OK 30 → 60` · ✅ línea `mapa (ms de Ruby por cuadro)` · en
    chromium con y sin hilos y webkit sin hilos; ❌ webkit con hilos (esperable).
- **Novena prueba con Añil** (sitio `5e3b918`, compatibilidad v8, iPhone iOS 18.7): **«Funciona todo»** (teclas
  W A S D, B/«Menú» como en Game Boy, B mantenido corre, modo ahorro, `File.exists?` desde `Battle_Scene`). Log:
  - Mapa a 60: `FPS 40–53 · Ruby 9–10 ms`. Perfil: total 8,9–10,1 ms; **sprites 8–10 ms (tiles 4,7–6,3 ms)**,
    eventos 1,4–2 ms, jugador 0,5 ms → lo que más pesa es el `TilemapRenderer` de Essentials (663 sprites de
    tiles; cada llamada al motor pasa por el sandbox de Ruby: corrutinas + varias llamadas de vuelta).
  - Modo ahorro: 28–30 FPS estables, pero Ruby en el mapa sube a 11–17 ms (probablemente iOS baja el reloj de la
    CPU a 30 FPS); combate: Ruby 1–5 ms, con tirones al cargar por primera vez imágenes y sonidos.
  - Las partes del perfil sumaban más que el total: los cuadros de mensajes/menús (`miniupdate` llama a
    `updateSpritesets` fuera de `Scene_Map#update`) se contaban en las partes y no en el total.
  - «Excepciones #1–#10» del log eran las pruebas de funciones de Ruby 3.1 (`missing?`), no errores del juego.
- **Compatibilidad v9** (tiles más rápidos):
  - **Sección 13, `TilemapRenderer#update` equivalente**: el mismo resultado que el de Essentials v21.1 pero sin
    las llamadas al motor que no cambian nada. Si nada se movió (ni mapas, ni datos del mapa —se cuentan las
    escrituras a `Table`—, ni puente, ni tono, ni viewport) recorre solo la lista guardada de tiles visitados:
    nada en cuadros quietos (salvo los autotiles animados cuando cambian de cuadro), solo `x`/`y` al caminar.
    Cuando la pantalla cambia de tile hace la pasada completa con las mismas condiciones que el original
    (`refresh_tile`, `refresh_tile_z` si cambió la fila o el puente) y no vuelve a "vaciar" los tiles fuera del
    mapa que ya están vacíos (en mapas chicos el original lo hacía en cada cuadro). Llamadas al motor por cuadro
    (banco local): caminando 3–6 veces menos, quieto 4–7, mapas chicos 10–34, mapas conectados 2–4.
  - **Solo se activa si el código es el de Essentials v21.1**: compara una huella (CRC32) del texto de los 8
    métodos que reemplaza/usa (`update`, `check_if_screen_moved`, `refresh_tile*`) y `TileSprite#set_bitmap`,
    tomado de los scripts del juego (`Scripts.rxdata`/plugins, por `source_location`). Añil = v21.1 en esa parte
    (su único cambio en ese archivo es `AutotileBitmaps`, que no se toca). Si no coincide: "tiles: se deja el
    dibujo original"; si algo falla en el juego: vuelve al original para siempre y lo anota.
  - **Perfil del mapa** sin cuadros de mensajes/menús (cuenta solo lo medido dentro de un `Scene_Map#update` sin
    `Graphics.update` en el medio); agrega `personajes` (Spriteset_Map) y `tiles rápidos: X % quietos, Y %
    moviendo, Z % completos`.
  - Las pruebas de Ruby 3.1 (`missing?`) ya no se anotan como excepciones.
  - **Pruebas**: banco local (motor falso con el `077_TilemapRenderer` de Añil): 36 escenarios por semilla
    (mapa grande/chico/conectados/superpuestos, caminar/quieto/mezcla, viajes a mapas nuevos, puente, tono,
    temblor, cambios del mapa), 600 cuadros, estado de todos los sprites idéntico (semillas 1–13); 7 variantes
    rotas a propósito son detectadas. **En el CI dentro del motor**: el job baja el `001_TilemapRenderer.rb`
    oficial de v21.1 (raw.githubusercontent, con sha256) **fuera del repo y del sitio**, `build.rb` lo agrega
    (`ANIL_TILEMAP_OFICIAL`) solo al .zip privado de la prueba, y `test-game/scripts/0_prueba_tiles.rb` (código
    propio) corre el original y el rápido lado a lado con un mundo falso (720 cuadros, 120 comparaciones de
    todos los sprites) y mide los dos. El juego de prueba publicado no lo trae ("sin TilemapRenderer").
  - **Verificado en el CI** (commit `373e6bb`, run 50506633556): ✅ `tiles: dibujo rápido activado` y
    `Tiles rápidos: OK · 720 cuadros iguales (120 comparaciones de todos los sprites) · caminando: original 5.01
    ms/cuadro, rápido 0.72 ms/cuadro` (en el run anterior: 6,17 → 0,97 ms) con el archivo oficial de v21.1 · ✅ el
    juego de prueba publicado dice `sin TilemapRenderer` · ✅ todo lo anterior (teclas, B/Menú, modo ahorro,
    perfil, respaldar/importar) en chromium con y sin hilos y webkit sin hilos; ❌ webkit con hilos (esperable).
    La prueba de tiles tarda ~11 s sin dibujar: va antes del bucle del juego de prueba (en el 1er intento corría
    mientras la prueba automática tocaba botones). La sesión de restaurar ahora también recarga si el montaje de
    OPFS se trabó (pasó en ese run: lo anotó el vigía y ya no hizo fallar la prueba).
- **Décima prueba con Añil** (sitio `7b1c43c`, compatibilidad v9, iPhone): **«Funciona mejor. El mapa se ve
  bien, pasar de una ruta a otra baja los fps un momento y luego se vuelve a estabilizar»**. Log:
  - `tiles: dibujo rápido activado`; tiles 0,1–2,9 ms por cuadro (antes 4,7–6,3): ya no es lo que más pesa.
  - Mapa de 81 eventos a 60: FPS 48–54 · Ruby 9–11 ms (**personajes 3,7–4,3 ms**, eventos 2,0–2,4, jugador
    0,9–1,5) · motor ~10 ms · cuadros dobles 8–19 %. Mapa de 40 eventos: FPS 56–59 · Ruby ~5 ms. Modo ahorro:
    30 estables. `System.uptime` se pedía ~97 veces por cuadro (cada evento lo pide).
  - Lo que más pesa ahora son los sprites de personajes: `Sprite_Character#update` asigna x, y, z, ox, oy,
    src_rect, opacity, tono… en **cada cuadro aunque no cambien**, y Overworld Shadows EX (`418`) actualiza la
    sombra de **todos** los eventos aunque estén fuera de pantalla; más los reflejos (`067`). Banco local con
    ese código de Añil (81 sprites, 11 en pantalla): 1694 llamadas al motor por cuadro (después se midió que
    son baratas: lo caro es el Ruby de esos scripts; ver la compatibilidad v10).
  - Al pasar de una ruta a otra: «resto» hasta 34 ms por cuadro de promedio y tirones de 400–700 ms. En 10 s
    hay hasta 13 `load_data` (Map004 y Map006 una y otra vez: el `MapFactory` carga los mapas conectados que
    entran en rango y suelta los que salen) y ~170 imágenes cargadas (`Spriteset_Map` nuevos; en los traslados
    por puertas Essentials además vacía la caché de imágenes, `RPG::Cache.clear`, y carga todo de nuevo). El
    plugin de huellas (Marin's Footprints) hace `Bitmap.new("Graphics/Characters/steps…")` (lee y decodifica
    el archivo) **en cada paso**. El log no decía en qué se iba cada tirón → sección 14 de la compatibilidad v10.
- **Compatibilidad v10** (tirones medidos):
  - **Sección 14, tirones anotados**: si entre dos cuadros pasan más de 100 ms (sin contar los cuadros que el
    motor dibujó a propósito, p. ej. transiciones o `Graphics.wait`), el log dice en qué se fue el tiempo:
    `tirón de 540 ms en Scene_Map (motor 12 ms): Game_Map#setup 1 (310 ms, mapa 6) · imágenes 14 (120 ms, última
    Graphics/Characters/…) · load_data 2 (…) · Spriteset_Map.new 1 (…) · audio 1 (…) · limpieza de memoria de
    Ruby (GC) 3`. Mide `Game_Map#setup`, el `$map_factory` (cambio de mapa), `Spriteset_Map` (crear/liberar),
    `Sprite_Character.new`, `Game_Event.new`, los tilesets/autotiles del `TilemapRenderer`, `load_data`, cada
    imagen cargada de archivo, la música/sonidos, el GC de Ruby (solo cuántas veces: en la web Ruby no puede
    medir su tiempo, `GC.stat(:time)` queda en 0) y las excepciones. Lo de adentro también cuenta en lo de
    afuera. Como mucho 1 línea por segundo y 80 por sesión (las demás se cuentan). Solo mide, no cambia nada.
  - Prueba: el juego de prueba provoca un cuadro de 0,2 s con un `load_data` adentro y la prueba automática
    revisa que aparezca `tirón de … ms en …: load_data 1 (… ms, último Data/PluginScripts.rxdata)`.
  - **Probado y descartado: «sprites sin llamadas repetidas al motor»** (commits `9f68597`…`bd469bc`). Una capa
    sobre `Sprite`/`Rect`/`Tone`/`Color`/`Bitmap` que no volvía a mandar al motor un valor que no cambió (con
    las mismas reglas que mkxp-z; estado idéntico con y sin la capa en 3415 valores de borde + 2500 operaciones
    al azar dentro del motor, y 200 semillas en el banco local). El banco local (motor falso) prometía 1694 →
    ~30 llamadas por cuadro, **pero medida dentro del motor la capa es más lenta**: cuadro típico de 80
    personajes con sombra, sin la capa **0,53 ms**, con la capa **1,02 ms** (Chromium con hilos); 1,43 contra
    3,47 ms en WebKit (sin hilos). Una llamada simple al motor (`x=`) cuesta ~0,25–0,5 µs, menos que el Ruby
    extra de la capa. Tampoco se dejó "System.uptime una vez por cuadro": ~97 llamadas × ≤0,5 µs = <0,05 ms.
  - **Verificado en el CI** (commit `3a9357e`, run 50520274503): ✅ `tirones anotados` (`tirón de 217 ms en sin
    escena (motor 16 ms): load_data 1 (… ms, último Data/PluginScripts.rxdata)`) en chromium con y sin hilos,
    con el .zip subido y webkit sin hilos · ✅ `Tiles rápidos: OK · … original 3.52 ms/cuadro, rápido 0.50
    ms/cuadro` · ✅ todo lo anterior (teclas, B/Menú, modo ahorro, perfil, respaldar/importar); ❌ webkit con
    hilos (esperable). Dos tropiezos de la prueba en el camino: el reloj monotónico de Ruby no avanza dentro
    de un cuadro (la espera de 0,2 s del juego de prueba no terminaba: se usa `AnilWeb.wall`), y el límite de
    una línea por segundo salteaba el tirón provocado justo después de la prueba de tiles.
- **Undécima prueba con Añil** (sitio `cab2de6`, compatibilidad v10, iPhone iOS 18.7, con hilos, 60 Hz):
  **«Sinceramente está funcionando de maravilla. Cuando está en velocidad x3 y corro, el pokemon que me está
  siguiendo se queda en un lugar hasta que dejo de correr y camino y vuelve a mi lado»**. Log (~35 min):
  - Mapas comunes (23–40 eventos): FPS 55–59 · Ruby 3,4–9 ms por cuadro · motor 10–12 ms. Mapas de 71–83
    eventos: Ruby 8–19 ms (personajes lo que más pesa) y FPS 41–50. Combates bien.
  - **Tirones al cambiar de mapa**: 250–670 ms. Casi todo es `Spriteset_Map.new` (130–310 ms): cargar
    tileset/autotiles 9 veces (100–230 ms; después de cada traslado se cargan de nuevo), imágenes 9–30
    (120–300 ms, adentro: tiles, seguidores `Graphics/Characters/Followers/…`, transiciones) y
    `Sprite_Character.new` 26–50 (35–200 ms). `Game_Map#setup`, `load_data` y el `$map_factory` pesan poco
    (5–27 ms). Uno de 205 ms fue del motor (172 ms), no de Ruby.
  - **Turbo de Añil** (`425_Turbo.rb`): después de cambiar de velocidad, su `Graphics.update` hace
    `Bitmap.new("Graphics/Pictures/TurboN")` (leer y decodificar el archivo) **en cada cuadro durante 150
    cuadros** para mostrar el cartel: ~+144 imágenes cargadas por cada cambio. Candidato a arreglar.
  - Al pasar la app a segundo plano: `InvalidStateError: Failed to start the audio device` (Safari no deja
    reanudar el audio sin tocar la pantalla; el juego siguió bien al volver). Solo se anota.
  - **Causa del acompañante quieto**: Añil corre a velocidad 5,5 (un paso = 0,044 s del juego; caminar, 3,5 =
    0,177 s) y el turbo multiplica `System.uptime` (`SPEEDUP_STAGES = [1, 2, 2.5]`; «x3» en pantalla = x2,5):
    un paso corriendo dura **17,7 ms reales**. `Game_Character#update` empieza el paso (`update_command`) y lo
    avanza (`update_move`) en el mismo update; si el cuadro dura más de 17,7 ms el paso empieza y termina ahí
    mismo. `Game_Player#update` solo llama a `move_followers` si al final del update el jugador `moving?` →
    el acompañante no recibe la orden. En escritorio el cuadro dura 16,7 ms justos (2 cuadros por paso); en la
    web el tiempo de cada cuadro varía (16–18 ms, 33 ms en un cuadro doble). Caminando (pasos de varios
    cuadros) vuelve a recibir órdenes y `fancy_moveto` lo teletransporta al lado.
- **Compatibilidad v11** (acompañante con turbo):
  - **Sección 15**: si en un `Game_Player#update` empezó un paso (`increase_steps`) que ya terminó, justo antes
    de actualizar a los acompañantes (`Game_FollowerFactory#update`) se llama a `move_followers` y se vuelven
    a mostrar los acompañantes ocultos tras cruzar una puerta (lo mismo que Essentials hace con un paso en
    curso). La velocidad del jugador no cambia; con pasos de más de un cuadro no hace nada. El estado va en
    el módulo `AnilWeb` (nada nuevo en la partida guardada). La línea `[anil-web] mapa …` agrega
    `· pasos de un solo cuadro N` cuando pasó.
  - **Simulación local con los scripts reales de Añil** (Ruby 3.3 nativo; `049`–`054`, Following Pokemon EX,
    el `Game_FollowerFactory#update` de Marin Side Stairs; mapa, entrada y reloj falsos; 240 cuadros
    corriendo a la derecha): sin el arreglo, turbo x2,5 con cuadros de 18 ms → el jugador avanza 235 casillas
    y **el acompañante queda a 236** (no se movió nunca); con cuadros de 16,7 ± 2 ms queda hasta 4 casillas
    atrás. Con el arreglo: **siempre a 1 casilla**, el jugador avanza lo mismo. Sin turbo o con cuadros de
    16,7 ms justos: igual con y sin el arreglo (0 pasos de un solo cuadro).
  - Prueba: el juego de prueba imita `Game_Player#update` / `Game_FollowerFactory` de Essentials y revisa
    que un paso de un cuadro dé 1 orden, uno de varios cuadros 1 (no 2) y sin paso 0 (`Acompañante con
    turbo: OK 1 orden por paso`).
  - **Verificado en el CI** (commit `0e36031`, run 50529598201): ✅ `acompañante con turbo` en chromium con y
    sin hilos (con el .zip subido, juego de prueba con y sin memoria propia) y webkit sin hilos · ✅ todo lo
    anterior (tiles rápidos, tirones, teclas, B/Menú, modo ahorro, perfil, respaldar/importar); ❌ webkit con
    hilos (esperable).
- **Duodécima prueba con Añil** (sitio `746c789`, compatibilidad v11, iPhone iOS 18.7, con hilos, 58 Hz):
  **«Yo creo que está todo bien ya»** → **Etapas 2+3 cerradas**. Log (~13 min: rutas, pueblo, Centro
  Pokémon, combates contra entrenadores y salvajes, mochila, una evolución):
  - **Acompañante ✅**: `pasos de un solo cuadro` 74, 16, 20 y 13 en las líneas `mapa` (corriendo con turbo);
    el usuario no vio que se quedara atrás.
  - FPS: mapa de 38–42 eventos 45–59 (Ruby 6–10 ms, motor 10–14 ms); mapas de 28–32 eventos 55–59;
    combates 55–59; mochila 47–50.
  - `Almacenamiento persistente (al abrir): no`: Safari puede borrar los datos de un sitio que no se abre en 7
    días (juego y partidas); las apps agregadas a la pantalla de inicio no tienen esa regla → Etapa 4.
  - **Tirones que quedan** (ninguno impide jugar; para más adelante, midiendo **dentro del motor**):
    - **Limpieza de memoria de Ruby (GC)**: tirones de 1,0–1,5 s donde lo único anotado es `GC 3–4`
      (después de la evolución, en el Centro Pokémon), y antes de los combates contra entrenadores 0,8–2,3 s
      con `GC 1–7` y solo 48 ms de música medidos. En la web Ruby no puede medir el tiempo del GC; con ~540 MB
      de memoria cada limpieza completa parece costar cientos de ms. Ideas: medirlo con el reloj real
      alrededor de cada cuadro según `GC.stat(:major_gc_count)`, ajustar los límites del GC, o adelantar la
      limpieza a una transición en negro.
    - **Pokémon salvajes visibles** (Visible Overworld Wild Encounters): cuando aparece uno, tirones de
      0,4–1,8 s (`Sprite_Character.new 1 · Game_Event.new 1`; el resto es Ruby sin medir + `GC 2–3`); en esos
      ratos `on_frame_update` sube a 7–8,5 ms por cuadro.
    - **Mochila** (Bag Screen with Party): carga `overlay_lv.png` del archivo una y otra vez (8–11 tirones
      de 100–300 ms cada 10 s).
    - **Después de los combates**: 470–500 ms con 58 imágenes (`Graphics/Pictures/expicon.png` muchas veces).
    - **En combate**: tirones de ~210 ms con 170–190 ms dentro del motor (no Ruby), varios por combate
      (¿`Graphics.snap_to_bitmap`, que en WebGL espera a la GPU? Sin confirmar).
    - Cambio de mapa: como en la v10 (`Spriteset_Map.new` 250–280 ms; tiles 9 cargas, ~205 ms).
- **Respaldo de partidas** (pedido del usuario, prioritario) — `web/src/backup.js`. **En la Etapa 4 el usuario
  pidió quitar los botones**: el código quedó para llevar las partidas a la app de la pantalla de inicio.
  - Botón **«💾 Respaldar»** siempre visible arriba (antes y durante el juego): arma un .zip con toda la carpeta
    `saves/` de OPFS + `anil-respaldo.json` (fecha, juego, lista de archivos) y abre la **hoja de compartir de iOS**
    (Web Share API, `navigator.share({files})`) → «Guardar en Archivos» / iCloud Drive. Nombre con fecha y hora
    local: `anil-partida-2026-12-18-2030.zip` (no se pisan). Si el navegador no comparte archivos, se descarga.
    Safari exige llamar a `share()` enseguida después del toque: si se "vence" mientras se arma el .zip
    (`NotAllowedError`), aparece un botón «📤 Compartir» que lo completa con un toque más.
  - Botón **«📥 Importar»**: elegir el respaldo .zip → se restaura en un paso. Valida que tenga `saves/`, guarda
    antes las partidas actuales en OPFS `respaldo-previo.zip` y escribe los archivos. **Con el juego andando** los
    archivos abiertos por el motor quedan bloqueados para escribir (no para leer; probado en Chromium): el .zip se
    deja en OPFS `importar-pendiente.zip`, la página se recarga y lo aplica antes de abrir el motor.
  - **Almacenamiento persistente**: `navigator.storage.persist()` al abrir, al jugar, al respaldar y al importar;
    si Safari dice que no, la pantalla de inicio avisa que conviene respaldar seguido (y muestra el último respaldo,
    guardado en `localStorage`). Solo para el motor con hilos (OPFS); el sin hilos guarda en IndexedDB y no tiene respaldo.
  - **Verificado en el CI** (commit `1137322`): respaldar con el juego andando (el .zip trae
    `saves/mkxp-z/mkxp-z/Saves/<título>-/PruebaAnil.rxdata` + manifiesto), e importarlo en un navegador limpio
    antes de jugar y con el juego andando (recarga) → la partida vuelve ("Arranques: 2"). La hoja de compartir de
    iOS no se puede probar en el CI (ahí se descarga): **se verifica en el iPhone**.

**Verificado en el CI** (rama `claude/epic-babbage-cmr7xa`, commit `cf1328a`, run 50410284264):
✅ chromium/threaded **subiendo el .zip** (descomprime a OPFS, abre `/anil/opfs/game/Game.ini`, precarga cargada,
`GetPrivateProfileString` lee el título del Game.ini, `HTTPLite` falso, ~59 FPS, guarda y la partida persiste al
recargar sin volver a pedir el .zip) · ✅ chromium/threaded juego de prueba (con y sin memoria propia) ·
✅ chromium/unthreaded · ✅ webkit/unthreaded · ❌ webkit/threaded (esperable, ver error 8 de la Etapa 1).
Memoria del juego de prueba: 128 → 184 MB.

**Falta (Etapas 2+3):**
- **Decimotercera prueba del usuario** (Etapa 4): ver «Etapa 4 — hecho» (la app anda; arreglo del respaldo elegido como juego).
- **Tirones de la duodécima prueba** (GC de Ruby, Pokémon salvajes visibles, mochila, `expicon.png`, ~190 ms
  del motor en combate): ver arriba. Para la Etapa 5 o antes si molestan.
- **Tirones al cambiar de mapa** (250–670 ms, ver la undécima prueba): lo que pesa es `Spriteset_Map.new`:
  cargar tileset/autotiles (100–230 ms), imágenes y `Sprite_Character.new`. Candidatos, midiendo **dentro
  del motor**: no vaciar toda la caché de imágenes en cada traslado (`RPG::Cache.clear`) si la memoria
  alcanza (los tilesets y seguidores se volverían a usar sin leerlos), que las huellas (Marin's Footprints)
  no lean `steps*.png` del disco en cada paso, y recordar los últimos mapas que soltó el `MapFactory`.
- **Cartel del turbo**: `425_Turbo.rb` carga `Graphics/Pictures/TurboN` de archivo en cada cuadro durante 150
  cuadros después de cambiar de velocidad (~144 imágenes de más): cargarlo una vez y reusarlo.
- **Mapa de 81 eventos a ~50 FPS** (Ruby 9–11 ms, motor ~10 ms): lo que pesa es el **Ruby** de Añil (las
  llamadas simples al motor son baratas, ver la capa descartada en la compatibilidad v10). Ideas, siempre
  midiendo **dentro del motor** antes de publicar: reemplazos equivalentes de métodos de Añil que hacen
  trabajo de más (como los tiles), p. ej. Overworld Shadows EX (`418`) actualiza la sombra de todos los
  eventos aunque estén fuera de pantalla; ver cuánto es dibujo del motor (~10 ms); y, más riesgoso, quitar
  los chequeos de límites de memoria del runtime de wasm2c (todo Ruby más rápido).
- Tirones en combate al cargar imágenes/sonidos por primera vez (el log muestra búsquedas con varias extensiones,
  p. ej. `SLEEP.gif`, «GUI sel decision»): ver si conviene recordar lo que no existe o precargar.
- Idea a futuro (riesgosa): el runtime de wasm2c del motor revisa los límites de memoria en cada acceso
  (`WASM_RT_MEMCHECK_GUARD_PAGES` sin definir); quitarlo aceleraría todo Ruby, pero un error de Ruby podría
  corromper memoria en vez de cerrarse. No se hizo.
- Teclado de verdad para escribir: parche del core para pasar los caracteres de libretro a `Input.gets`
  (`retro_keyboard_callback` ya recibe `character`) + un campo de texto de la página que abra el teclado del iPhone.
- Si las lecturas de imágenes/sonido (lado C++ del motor) también resultan lentas: parche del motor para no
  descartar el búfer en cada lectura (p. ej. `PHYSFS_setBuffer` en los archivos que abre `wasi.cpp`, o no hacer
  `PHYSFS_seek` si ya está en esa posición).
- Corregir lo que falle de Añil (scripts, Win32API, online/actualizador, memoria > 1 GB…).
- `.rar`/`.7z` (hoy solo `.zip`; en el iPhone, Archivos → mantener apretado → «Comprimir» arma un .zip).
- Respaldo/importación para el motor sin hilos (IndexedDB), si hace falta.
- Prueba automática con los scripts oficiales de Essentials v21.1 (del repo público; armar los datos mínimos) —
  quedó en pausa por el cambio de plan (hoy el CI baja solo `001_TilemapRenderer.rb` para probar los tiles).
- Acelerar la descompresión con muchos archivos chicos (~2 ms por archivo en Chromium) si en el iPhone es lenta.

**Problemas conocidos / riesgos nuevos:**
- Si el .zip trae nombres con acentos o ñ codificados en una página de códigos rara (zips hechos en Windows sin
  UTF-8), zip.js los lee como CP437; se avisa en el log ("letras no ASCII").
- "Mi juego" solo existe en el motor con hilos (necesita OPFS). El motor sin hilos sigue solo con el juego de prueba.
- Si iOS suspende la página durante la descompresión (pantalla bloqueada, cambiar de app), hay que volver a elegir
  el .zip (no se reanuda).

### Etapa 4 — hecho (rama `claude/epic-babbage-cmr7xa` → `main`)
- **FPS al lado de la ✕** (pedido del usuario): letra de 12 px, 75 % de opacidad, y el color va de **verde**
  cerca del objetivo (≥ 57 de 60) pasando por amarillo (~45) hasta **rojo** con la mitad o menos (≤ 30):
  tono HSL `140 × (fps/objetivo − 0,5) / 0,45`. Con «Modo ahorro» el objetivo es 30, así que 30 se ve verde.
- **Botones** (pedido del usuario): sin «Correr» (B mantenido corre, como en Game Boy; la tecla Shift del motor
  sigue siendo `Input::A`), A y B de 60 → **68 px** (y letra de 20 px), y sin «💾 Respaldar» ni «📥 Importar»
  en la barra de arriba (quedan ✕, FPS y Log).
- **Pantalla completa = app en la pantalla de inicio**: en el iPhone Safari no deja pantalla completa en una
  página (la API Fullscreen no existe para páginas en iPhone); una página agregada a la pantalla de inicio se
  abre sin las barras de Safari. `web/public/manifest.webmanifest` («Añil», `display: standalone`,
  `start_url: ./play.html?v=threaded`), ícono propio (`web/scripts/make-icons.mjs`: fondo añil, cruceta y dos
  botones; nada de Pokémon) y metas de Apple (`apple-mobile-web-app-capable`, título «Añil», barra de estado
  `black-translucent`) en `index.html` y `play.html`. `web/src/app-mode.js` detecta la app
  (`navigator.standalone` / `display-mode: standalone`); el log dice `Modo: app de la pantalla de inicio`.
- **Almacenamiento aparte**: en el iPhone la app de la pantalla de inicio guarda sus datos aparte de Safari →
  adentro hay que elegir el .zip otra vez y traer las partidas. Sin botones durante el juego:
  - En Safari, el Inicio muestra la guía **«📲 Pantalla completa»** (no aparece en la app): 1) «📤 Guardar mis
    partidas en Archivos» (arma el .zip al abrir el Inicio, así la hoja de compartir se abre enseguida
    después del toque; si no hay partidas dice que el paso no hace falta), 2) Compartir → «Agregar a
    inicio», 3) abrir la app, elegir el .zip y traer las partidas.
  - En la app, mientras no tenga partidas, el menú del juego muestra **«📥 Traer mis partidas de Safari»**
    (se va después de traerlas). Ya no se importa con el juego andando (se quitó la recarga con importación
    pendiente; si quedó una de antes, se aplica igual al abrir).
  - En Safari, si no hay almacenamiento persistente, el menú del juego avisa que Safari puede borrar todo a
    los 7 días sin abrir la página y sugiere la pantalla de inicio. En la app se espera `Almacenamiento
    persistente: sí` (para confirmar en el iPhone).
- Prueba automática: botones (sin Correr ni respaldo arriba, A y B de 68 px), manifest e íconos servidos,
  «Guardar mis partidas» desde el Inicio (se descarga el .zip), y en un navegador limpio con
  `navigator.standalone = true`: el Inicio sin la guía, «Traer mis partidas» en el menú del juego, que se
  vaya al traerlas y que el juego diga «Arranques: 2».
- **Verificado en el CI** (commit `9c7fc61`, run 50549347685): ✅ manifest e íconos (3/3 + apple-touch-icon) ·
  ✅ botones (sin Correr ni respaldo arriba, A y B de 68 px) en todas las variantes que arrancan · ✅ guardar
  partidas desde el Inicio (`anil-partida-….zip`) · ✅ app: el Inicio sin la guía · ✅ app: «Traer mis
  partidas de Safari» (botón sí → se va · Arranques: 2) · ✅ todo lo anterior con el .zip subido.
  ❌ webkit con hilos (esperable) y ❌ chromium juego de prueba con hilos: **el montaje de OPFS se trabó dos
  veces seguidas** (el vigía avisó, recargó y volvió a trabarse). Es una falla intermitente del Chromium del
  CI que ya había aparecido (run 50529598201: en el juego grande; este run: también en el .zip subido, que
  al recargar arrancó); ese camino no cambió en esta etapa. Si se vuelve frecuente: investigar el montaje
  de OPFS del core (en el iPhone nunca pasó).
- **Verificado en el CI y publicado** (commit `fc022c8`, run 50550563535, con los FPS al lado de la ✕ y su
  color): ✅ todas las variantes (incluido el juego de prueba con hilos: la traba de OPFS del run anterior
  fue intermitente) y ✅ los chequeos nuevos; ❌ solo webkit con hilos (esperable).

- **Decimotercera prueba del usuario** (19-dic-2026, sitio `96c1c4a`, desde la app de la pantalla de inicio):
  ✅ `Modo: app de la pantalla de inicio (pantalla completa)` y ✅ `Almacenamiento persistente (al abrir): sí`
  (en la app el iPhone no borra los datos a los 7 días). En el primer intento el juego no arrancó: en
  «📦 Elegir el .zip del juego» se eligió por error un **respaldo de partidas** (`anil-partida-2026-12-19-2015.zip`,
  6 archivos, 1 MB, con `saves/mkxp.json`) y la página lo aceptó como juego (la raíz se elegía solo por tener
  Game.ini o mkxp.json) → el motor: `Failed to parse mkxp.json`, `Could not read Game.ini`, `Errno::EINVAL` en
  Marshal y «Game threw an exception». El usuario eligió después el .zip correcto: **«Ya funciona»**.
- **Arreglo preparado, NO publicado y descartado** (el usuario pidió no seguir arreglando lo que ya anda y
  después decidió no incluirlo): commit `a919128` de la rama `claude/epic-babbage-cmr7xa`, deshecho en el commit
  siguiente. Recuperarlo con `git checkout a919128 -- web/src/unzip-worker.js web/src/play.js
  web/scripts/smoke.mjs`. Qué hace: la raíz del juego tiene que tener Game.ini (o mkxp.json) **y** los datos
  del juego (`Data/*.rxdata`/`.rvdata`/`.rvdata2` o `Game.rgssad`/`.rgss2a`/`.rgss3a`); un respaldo de partidas
  (`anil-respaldo.json`, o todo bajo `saves/`) se rechaza con «es un respaldo de partidas, no el juego» y qué
  elegir; otro .zip, con «no parece un juego de RPG Maker / Essentials». El rechazo pasa antes de escribir
  nada. Prueba automática: en la app, elegir el respaldo como juego se rechaza y después el .zip del juego
  anda. Probado en Chromium local; en el CI (run 50553401481) el job terminó bien, pero no se revisó el
  RESUMEN.
- **Actualizaciones en la app de la pantalla de inicio**: la app abre la página de internet cada vez (el
  service worker solo agrega las cabeceras de aislamiento, no guarda copias), así que se actualiza sola: no
  hay que volver a agregarla. Para tomar una versión nueva: cerrarla del todo (deslizar hacia arriba en el
  selector de apps) y abrirla; GitHub Pages puede tardar hasta ~10 min en servir lo nuevo (caché de 10 min).
  **No borrar el ícono**: en iOS borrar la app de la pantalla de inicio borra sus datos (juego y partidas).
  El log dice la versión en `Sitio <commit>`.

### Etapa 5 — hecho (rama `claude/peaceful-babbage-d9pxul` → `main`)
- **Barra de arriba** (`web/play.html`): solo la ✕ y los FPS. Se quitaron `#variant` («threaded + OPFS»), `#mem`
  (MB de memoria) y `#logbtn`. La variante y la memoria siguen en el log (`Variante: …`, `Memoria wasm: N MB`).
- **Log escondido**: mantener apretado el contador de FPS **2 s** abre el panel de siempre (con «Copiar log»);
  un toque corto no hace nada y no hay nada en pantalla que lo delate. `#fps` con `user-select: none`,
  `-webkit-touch-callout: none`, `touch-action: none` y sus `touchstart/move/end` cancelados (sin lupa ni menú
  de iOS); zona de toque un poco más grande e invisible (`::after`, sin tapar la ✕). `openLog()` en `log.js`.
- **Sin FPS no hay gesto** (antes de jugar o si el motor falla al arrancar): con un mensaje de error
  (`setStatus` que empieza con «❌») aparece **«📋 Ver el log»** debajo; el aviso de «el juego se cerró» y el del
  vigía del arranque traen su botón «📋 Log». Los textos que decían «Tocá «Log» (arriba a la derecha)» ahora
  nombran ese botón. Nada de esto se ve jugando normalmente.
- Sin vibración (el usuario no la quiere) y el HUD igual (botones, FPS, ✕).
- Prueba automática: `barra de arriba: solo ✕ y FPS` y `log escondido: se abre manteniendo apretados los FPS 2 s`
  (toque corto de 0,3 s → no abre; a 1,2 s sigue cerrado; a 2,5 s abierto), después «Copiar log» como antes.
  Probado en Chromium local (sin motor).
- **Pantalla de carga** (pedido del usuario, 20-dic-2026, después de ver la Etapa 5 publicada en `d9ee13d`): después
  de «Jugar», el cuadro de carga muestra **solo «Cargando.» → «Cargando..» → «Cargando...»** en bucle (cada 0,5 s,
  ancho fijo) hasta el primer cuadro. Se quitaron de la pantalla la fase, los segundos y el script actual; la fase
  y cuánto tardó cada una siguen en el log (`Carga: «…» tardó X s`). Prueba automática: `pantalla de carga: solo
  «Cargando.» «Cargando..» «Cargando...» en orden` (anota todo texto que muestre el cuadro). Las pantallas de antes
  de «Jugar» (descargar/preparar el motor) no cambiaron. **Verificado en el CI** (commit `0a073b8`, run 50559833429:
  la prueba ahora mira el cuadro desde antes del toque) y **por el usuario en el iPhone** (sitio `c10aa71`).
- **Cerrada el 20-dic-2026**: el usuario confirmó la barra, el log escondido y la pantalla de carga.
- **Menú del emulador** (pedido del usuario, 21-dic-2026; reemplaza al log escondido):
  - Arriba a la izquierda, botón chico **«Emulador»** (11 px, en un cuadro) + los FPS. **La ✕ se sacó de la barra.**
  - «Emulador» (o mantener apretados los FPS ~2 s, que sigue andando) abre **«Menú del emulador»**: **📋 Log** (el
    panel de siempre), **📤 Exportar partidas** (.zip de `saves/` + `anil-respaldo.json` → hoja de compartir de iOS; si
    Safari "vence" el toque, aviso con «📤 Compartir»), **📥 Importar partidas (.zip)** (con el juego andando: pide
    confirmación, deja el .zip en OPFS `importar-pendiente.zip`, recarga y lo aplica antes del motor; las partidas
    actuales quedan en `respaldo-previo.zip`; antes de jugar se aplica directo), **✕ Salir del juego** (vuelve al
    Inicio; con el juego andando pide confirmación) y **Cerrar** (o tocar afuera). Se reusó `backup.js` (Etapas 2+3).
  - Exportar/importar solo con el motor con hilos (OPFS); en el sin hilos avisa.
  - Prueba automática: barra «Emulador» + FPS (sin ✕), el menú se abre con el botón y con los FPS, «Log» abre el log,
    y en la sesión de la app: «Exportar partidas» (se descarga con la partida) e «Importar partidas» con el juego
    andando (confirmación → recarga → «Arranques: 2»).
  - **Pausa mientras el menú está abierto** (pedido del usuario, 21-dic-2026): se aprieta la **tecla de pausa de
    RetroArch** (`input_pause_toggle: "pause"`, tecla `Pause` con `getEmulator().keyboardDown/Up`, 150 ms) al abrir y
    al cerrar. No corren cuadros ni Ruby y el sonido se detiene. **No usar `nostalgist.pause()`**: en el motor con
    hilos llama a RetroArch desde la página y choca con WebGL (`reading 'useProgram'`); a veces pausaba y a veces no.
    Al reanudar el reloj del juego **no salta** (el juego de prueba anota `Salto del reloj` si pasa > 1 s en un
    cuadro). El log anota `Menú del emulador: juego en pausa / reanudado` y después un `tirón de ~N ms (motor N ms)`
    del tiempo en pausa (es esperable). Verificado en el CI (commit `72d1f82`): imagen quieta en pausa, se mueve al
    cerrar, sin salto del reloj, en chromium con y sin hilos y webkit sin hilos.
  - Prueba de la pantalla de carga: si el vigía recarga la página (montaje de OPFS trabado) se vuelve a mirar.
  - **Recomendaciones que el usuario no eligió** (21-dic-2026; no hacer salvo que las pida): «🔄 Reiniciar el
    juego», «↩️ Deshacer la última importación» (`respaldo-previo.zip`) y la versión del sitio al pie del menú.
- **Verificado en el CI** (commit `87bb97e`, run 50555857610): ✅ `barra de arriba: solo ✕ y FPS («✕ 60 FPS / 60»)`,
  ✅ `log escondido … (OK)` y ✅ `copiar log` en chromium con hilos (con el .zip subido y el juego de prueba con y
  sin memoria propia), chromium sin hilos y webkit sin hilos · ✅ todo lo anterior; ❌ webkit con hilos (esperable).

### Variante elegida para las etapas siguientes: **threaded + OPFS**
- **Rendimiento**: en el iPhone mantiene **60 FPS con 300 sprites**; unthreaded baja a ~48 FPS (todo el
  código pasa por Asyncify, que es más lento). Essentials/Añil con mapas, eventos y Pokémon en el mapa
  van a exigir más que el juego de prueba.
- **Memoria**: el juego se lee **desde OPFS** a medida que se necesita; en unthreaded el juego entero va a
  la RAM (MEMFS). Añil pesa cientos de MB → en unthreaded es muy probable que Safari cierre la pestaña.
- **Partidas**: se escriben directo en OPFS (persisten sin copias periódicas a IndexedDB).
- **Requisito**: `crossOriginIsolated` (funciona en Safari y Brave de iPhone con el arreglo de COEP).
- **unthreaded queda solo de reserva** (navegadores sin `crossOriginIsolated`); no se le agregan
  funciones nuevas salvo que haga falta. El usuario confirmó (19-dic-2026) que casi no la usa: solo el motor
  con hilos. En la prueba automática se mantiene para que no se rompa, sin invertir más en ella.

## 6. Próximo paso: **ninguno fijo — las 5 etapas están cerradas** (20-dic-2026)
Solo si el usuario lo pide: los tirones pendientes (sección 5, «Falta (Etapas 2+3)»: GC de Ruby, Pokémon salvajes
visibles, mochila, cambio de mapa, cartel del turbo), teclado de verdad para escribir, `.rar`/`.7z`, o la pantalla
de antes de «Jugar» con «Cargando…» (hoy dice «Descargando el motor…», «Listo»). Modelo recomendado para los
tirones: **Opus, esfuerzo alto** (hay que medir dentro del motor); para retoques de la página: **Opus, esfuerzo medio**.

### Lo que se pidió para la Etapa 5 (hecho)
Modelo recomendado: **Opus, esfuerzo medio** (página, CSS y app de la pantalla de inicio; rarezas de iOS).

**Lo que pidió el usuario para la Etapa 5** (19-dic-2026; quiere cambios chicos y directos, pocos tokens):
1. **Sin vibración** al tocar los botones: no la quiere (no hacer nada).
2. **El HUD está perfecto** («el hud está perfecto»): no cambiar botones, FPS (posición, color, fondo) ni la
   ✕.
3. **Quitar de la barra de arriba**: el texto «threaded + OPFS» (`#variant`), los **MB de memoria** (`#mem`)
   y el botón **«Log»**. Basta con ocultarlos (el log se sigue juntando en memoria para poder copiarlo).
4. **Log escondido**: se abre **manteniendo apretado el contador de FPS** (~2 s). Palabras del usuario:
   «abrir manteniendo presionado los fps pero sin un cuadro, que esté bien escondido» → nada en la pantalla
   que delate que existe (ni botón, ni ícono, ni aviso, ni pista al tocar los FPS normalmente). Al abrirse,
   la ventana del log puede ser la de siempre (con «Copiar log»). Cuidar que mantener apretado no seleccione
   texto ni abra el menú de iOS (lupa/copiar): `user-select: none`, `-webkit-touch-callout: none`.
5. **Arreglo del respaldo: NO incluirlo** (el usuario, 19-dic-2026: «No lo incluyas»). No recuperar el
   commit `a919128` ni volver a proponerlo.
6. Al terminar: prueba automática (ajustar los chequeos que buscan `#variant`, `#mem` o el botón Log), CI,
   PLAN.md, publicar, y darle al usuario qué probar en el iPhone (cerrar la app del todo y abrirla).

Opcional, solo si el usuario lo pide: los tirones pendientes (sección 5, «Falta»).

Actualizaciones en la app de la pantalla de inicio: se actualiza sola (cerrarla del todo y abrirla; Pages
tarda hasta ~10 min). No hace falta volver a agregarla; **no borrar el ícono** (se borran el juego y las
partidas).

Pasos si hay que volver a cargar el juego (en Safari o en la app):
1. Abrir la página (o la app «Añil») → **«🎮 Mi juego»** (la 1ª vez se recarga sola una vez).
2. **«📦 Elegir el .zip del juego»** → Examinar → el .zip de Añil en Archivos. Esperar con la pantalla encendida
   (no cambiar de app) hasta que diga «Listo».
3. **«▶ Jugar «…»»**. Las próximas veces entra directo (el juego queda guardado en el iPhone).
4. Reportar: cuánto tardó la descompresión, si arranca, FPS (arriba), cualquier mensaje que aparezca en
   pantalla, y el log (mantener apretados los FPS 2 s, o «📋 Ver el log» si hubo un error → «Copiar log»).

A tener en cuenta:
- **Regla 7**: nada de Añil/Essentials en el repo ni en la página. Para probar Essentials en el CI se puede bajar
  el repo oficial (`Maruno17/pokemon-essentials`, tag `v21.1`: scripts + PBS) dentro del job, sin publicarlo.
- Desde la sesión de desarrollo **no** se pueden crear releases ni disparar el workflow a mano: para iterar,
  subir a la rama `claude/**` (el CI compila y corre la prueba automática sin publicar) y leer el log del job
  "Prueba automática del motor" con `gh api …/actions/jobs/<id>/logs`.
- Para probar la descompresión sin el motor: armar un .zip falso y abrir `play.html` con Playwright (ver la
  sección "Etapas 2+3 — hecho").

## 7. Referencias
- mkxp-z: https://github.com/mkxp-z/mkxp-z (PR #255: https://github.com/mkxp-z/mkxp-z/pull/255)
- Rama libretro: https://github.com/white-axe/mkxp-z/tree/libretro
- Demo web libretro: https://white-axe.github.io/mkxp-z-libretro-emscripten/ (código: https://github.com/white-axe/mkxp-z-libretro-emscripten)
- mkxp-web: https://github.com/pulsejet/mkxp-web
- Nostalgist.js: https://nostalgist.js.org/
- coi-serviceworker: https://github.com/gzuidhof/coi-serviceworker
- Añil 4.x releases: https://github.com/Pokemon-Fan-Games/AnilDefinitiveEdition-Releases
