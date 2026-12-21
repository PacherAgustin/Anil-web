import "./common.css";
import "./play.css";
import { Nostalgist } from "nostalgist";
import { getBuildInfo, short } from "./build-info.js";
import { installLog, openLog } from "./log.js";
import { restoreSaves, startSaveSync } from "./save-sync.js";
import { getInstalledGame, installGame, forgetGame } from "./game-store.js";
import { listSaveFiles, readBackup, applyBackup, takePendingImport, buildBackup, shareOrDownload, rememberBackup, savePendingImport } from "./backup.js";
import { isStandalone } from "./app-mode.js";
// Script de compatibilidad (precarga de mkxp-z): ver compat/zz-anil-web.rb
import compatRb from "../compat/zz-anil-web.rb?raw";

installLog();

const params = new URLSearchParams(location.search);
const VARIANT = params.get("v") === "unthreaded" ? "unthreaded" : "threaded";
const THREADED = VARIANT === "threaded";
// ?mem=1024 → fuerza el máximo de memoria de WebAssembly (en MB) del motor threaded (riesgo R1).
const MEM_MB = parseInt(params.get("mem") || "", 10) || 0;
let MEM_MAX_MB = 0; // máximo de memoria que se pudo reservar (para el informe de memoria)
// ?opfs=0 (solo threaded): no usar OPFS; el juego va en memoria. Sirve para aislar problemas.
const USE_OPFS = THREADED && params.get("opfs") !== "0";
// ?game=prueba → juego de prueba propio (Etapa 1). Si no, el juego que subió el usuario (.zip → OPFS),
// que solo se puede con OPFS (motor con hilos).
const USER_GAME = USE_OPFS && params.get("game") !== "prueba";
const TEST_GAME_FILE = "anil-prueba.mkxpz";
const COMPAT_NAME = "zz-anil-web.rb";
// Opción del core que activa un script de precarga: "mkxp-z_preload-" + nombre en hexadecimal.
const COMPAT_OPTION = "mkxp-z_preload-" + [...COMPAT_NAME].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");

// Directorios dentro del sistema de archivos de RetroArch.
// Con OPFS: la raíz de OPFS se monta en PERSIST (necesita ≥ 2 niveles de carpeta) y todo persiste solo.
// Sin OPFS: disco en memoria + copia de las partidas a IndexedDB (save-sync.js).
const PERSIST = USE_OPFS ? "/anil/opfs" : "/anil/mem";
const SAVE_DIR = PERSIST + "/saves";
const STATE_DIR = PERSIST + "/states";
const SYSTEM_DIR = USE_OPFS ? PERSIST + "/system" : "/home/web_user/retroarch/userdata/system";

const $ = (id) => document.getElementById(id);
// Con un mensaje de error aparece «📋 Ver el log» (antes de jugar no hay contador de FPS para abrirlo).
const setStatus = (t) => {
  $("status").textContent = t;
  $("logopen").hidden = !t.startsWith("❌");
};
const setProgress = (f) => ($("bar").style.width = `${Math.round(Math.max(0, Math.min(1, f)) * 100)}%`);

// Fases de carga: se registran en el log y un "perro guardián" avisa si una fase se cuelga.
let phaseName = "inicio";
let phaseStart = Date.now();
const T0 = Date.now();
function phase(name) {
  phaseName = name;
  phaseStart = Date.now();
  window.__anilPhase = name;
  console.log(`Fase: ${name} (t=${((Date.now() - T0) / 1000).toFixed(1)} s)`);
}
setInterval(() => {
  if (phaseName === "jugando" || phaseName === "error" || phaseName === "esperando toque") return;
  console.log(`… sigue en «${phaseName}» hace ${Math.round((Date.now() - phaseStart) / 1000)} s`);
}, 10000);

function fail(msg, err) {
  phase("error");
  setStatus("❌ " + msg + "\n\nTocá «📋 Ver el log» y copiámelo.");
  $("progress").hidden = true;
  console.error(msg, err ?? "");
  throw new Error(msg);
}

// Menú del emulador (pedido del usuario): botón chico «Emulador» arriba a la izquierda (o mantener apretado el
// contador de FPS ~2 s). Tiene el log, exportar/importar partidas y «✕ Salir del juego».
// Con un error antes de jugar, el log se abre con «📋 Ver el log» o el botón del aviso.
$("logopen").onclick = openLog;
// Mientras el menú está abierto el juego queda en pausa (pedido del usuario): pausa de RetroArch, que deja de
// llamar al core (no corren cuadros ni Ruby; el sonido se detiene). Al cerrarlo, sigue. Se aprieta su tecla de
// pausa (input_pause_toggle = "pause"), que cambia de pausado a andando y al revés.
let emu = null; // Nostalgist, cuando el juego ya arrancó
let emuPaused = false;
function togglePause() {
  const e = emu.getEmulator();
  e.keyboardDown("Pause");
  setTimeout(() => e.keyboardUp("Pause"), 150);
}
function openEmuMenu() {
  if (!$("emumenu").hidden) return;
  $("emumenu").hidden = false;
  if (emu && !emuPaused) {
    try {
      togglePause();
      emuPaused = true;
      console.log("Menú del emulador: juego en pausa");
    } catch (e) {
      console.warn("No se pudo pausar:", e?.message || e);
    }
  }
}
function closeEmuMenu() {
  $("emumenu").hidden = true;
  if (emuPaused) {
    emuPaused = false;
    try {
      togglePause();
      console.log("Menú del emulador: juego reanudado");
    } catch (e) {
      console.warn("No se pudo reanudar:", e?.message || e);
    }
  }
}
$("emubtn").onclick = openEmuMenu;
$("emuexit").onclick = (e) => {
  if (engineStarted && !confirm("¿Salir del juego?\nLo que no guardaste se pierde.")) e.preventDefault();
};
$("emuclose").onclick = closeEmuMenu;
$("emumenu").onclick = (e) => e.target === $("emumenu") && closeEmuMenu(); // tocar afuera del cuadro cierra
$("emulog").onclick = () => {
  closeEmuMenu();
  openLog();
};
$("emuexport").onclick = () => {
  closeEmuMenu();
  doExport();
};
$("emuimportfile").onchange = () => {
  const f = $("emuimportfile").files?.[0];
  $("emuimportfile").value = "";
  closeEmuMenu();
  if (f) doImport(f);
};
{
  let timer = 0;
  const cancel = () => clearTimeout(timer);
  $("fps").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    cancel();
    timer = setTimeout(openEmuMenu, 2000);
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) $("fps").addEventListener(ev, cancel);
}

// Evitar que el "back-forward cache" de Safari restaure una página a medio cargar
addEventListener("pageshow", (ev) => ev.persisted && location.reload());
// Sin menú contextual ni zoom con doble toque sobre el juego (pero sí en el panel de Log, para poder copiar).
const outsideLog = (e) => !e.target?.closest?.("#log");
document.addEventListener("contextmenu", (e) => outsideLog(e) && e.preventDefault());
document.addEventListener("dblclick", (e) => outsideLog(e) && e.preventDefault(), { passive: false });
// iOS muestra la lupa de selección de texto / zoom al tocar dos veces o mantener apretado un botón:
// eso viene de los eventos táctiles "nativos" (no alcanza con cancelar los de puntero). Sobre los
// controles y la imagen del juego se cancelan touchstart/touchmove/touchend; los eventos de puntero
// (que usa la cruceta y los botones) siguen llegando igual.
const onGame = (e) => e.target?.closest?.("#pad, canvas.game, #fps");
for (const ev of ["touchstart", "touchmove", "touchend"]) {
  document.addEventListener(ev, (e) => onGame(e) && e.cancelable && e.preventDefault(), { passive: false });
}

// ---------- 1. Aislamiento (SharedArrayBuffer) para la variante threaded ----------
function ensureIsolation() {
  const KEY = "anil-coi-reloads";
  if (!THREADED || window.crossOriginIsolated) {
    sessionStorage.removeItem(KEY);
    return true;
  }
  if (!window.isSecureContext) fail("La página no está en HTTPS.");
  if (!("serviceWorker" in navigator)) {
    fail("Este navegador no permite service workers (¿navegación privada?). Probá la variante sin hilos.");
  }
  const tries = Number(sessionStorage.getItem(KEY) || 0);
  if (tries >= 3) {
    sessionStorage.removeItem(KEY);
    fail("No se pudo activar crossOriginIsolated (coi-serviceworker). Probá la variante sin hilos.");
  }
  sessionStorage.setItem(KEY, String(tries + 1));
  setStatus("Activando el modo aislado…\n(la página se recarga sola)");
  console.log("crossOriginIsolated=false; recargando (intento " + (tries + 1) + ")");
  setTimeout(() => location.reload(), navigator.serviceWorker.controller ? 300 : 4000);
  return false;
}

// ---------- 2. Descargas con progreso ----------
// `type` importa: los hilos del motor se cargan como "module workers" desde este Blob, y un
// módulo sin tipo MIME de JavaScript no carga (el motor se quedaba colgado sin error).
async function fetchBlob(url, onBytes, type) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  if (!res.body) {
    const b = await res.blob();
    onBytes(b.size);
    return new Blob([b], { type });
  }
  const reader = res.body.getReader();
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  return new Blob(chunks, { type });
}

// Memoria de WebAssembly del motor threaded, creada por nosotros (Module.wasmMemory).
// El core la pediría con máximo 2 GB, y como es memoria COMPARTIDA, Safari reserva todo ese máximo de una:
// después de unas cuantas recargas Safari no la libera a tiempo y falla con "Out of memory" (riesgo R1).
// Pedimos 1 GB y, si falla, menos. El mínimo (128 MB) tiene que ser el que declara el core (INITIAL_HEAP).
const WASM_INITIAL_MB = 128;
function createSharedMemory() {
  const tries = MEM_MB ? [MEM_MB] : [1024, 768, 512, 384];
  const errors = [];
  for (const mb of tries) {
    try {
      const mem = new WebAssembly.Memory({ initial: (WASM_INITIAL_MB * 1024 * 1024) / 65536, maximum: (mb * 1024 * 1024) / 65536, shared: true });
      MEM_MAX_MB = mb;
      console.log(`Memoria wasm: compartida, máximo ${mb} MB` + (errors.length ? ` (antes falló: ${errors.join(", ")})` : ""));
      return mem;
    } catch (e) {
      errors.push(`${mb} MB: ${e.message}`);
    }
  }
  throw new Error("Safari no pudo reservar memoria para el motor (" + errors.join(" · ") + ")");
}

// ---------- 3. OPFS ----------
async function opfsDir(path) {
  let dir = await navigator.storage.getDirectory();
  for (const p of path.split("/").filter(Boolean)) dir = await dir.getDirectoryHandle(p, { create: true });
  return dir;
}

async function opfsWrite(path, blob) {
  try {
    return await opfsWriteWorker(path, blob);
  } catch (e) {
    console.warn("OPFS desde Worker falló (" + e.message + "); pruebo createWritable");
    const parts = path.split("/").filter(Boolean);
    const dir = await opfsDir(parts.slice(0, -1).join("/"));
    const fh = await dir.getFileHandle(parts.at(-1), { create: true });
    const w = await fh.createWritable();
    await w.write(blob);
    await w.close();
    return (await fh.getFile()).size;
  }
}

async function opfsWriteWorker(path, blob) {
  const w = new Worker(new URL("./opfs-write-worker.js", import.meta.url), { type: "module" });
  try {
    const res = await new Promise((resolve, reject) => {
      w.onmessage = (e) => resolve(e.data);
      w.onerror = (e) => reject(new Error(e.message || "error en el worker de OPFS"));
      w.postMessage({ path, blob });
    });
    if (!res.ok) throw new Error(res.error);
    return res.size;
  } finally {
    w.terminate();
  }
}

// ---------- 4. Controles táctiles mínimos (los definitivos son la Etapa 4) ----------
function setupPad(nostalgist) {
  // Botones de acción y teclas de Añil: cada uno por separado (multitáctil). Un botón puede mandar
  // varios (data-b="r2 b": «Menú» = marca + BACK): se aprietan en orden y se sueltan al revés, así la
  // marca ya está apretada cuando el juego ve el BACK.
  for (const btn of document.querySelectorAll("#actions button, #keys button")) {
    const bs = btn.dataset.b.split(" ");
    let active = false;
    const down = (e) => {
      e.preventDefault();
      if (active) return;
      active = true;
      btn.classList.add("on");
      for (const b of bs) nostalgist.pressDown(b);
    };
    const up = (e) => {
      e.preventDefault();
      if (!active) return;
      active = false;
      btn.classList.remove("on");
      for (const b of [...bs].reverse()) nostalgist.pressUp(b);
    };
    btn.addEventListener("pointerdown", down);
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) btn.addEventListener(ev, up);
  }

  // Cruceta: una sola zona que sigue al dedo; al deslizar cambia de dirección sin levantar el dedo.
  const dpad = $("dpad");
  const buttons = Object.fromEntries([...dpad.querySelectorAll("button")].map((b) => [b.dataset.b, b]));
  let current = null;
  let pointer = null;
  const setDir = (dir) => {
    if (dir === current) return;
    if (current) {
      nostalgist.pressUp(current);
      buttons[current].classList.remove("on");
    }
    current = dir;
    if (dir) {
      nostalgist.pressDown(dir);
      buttons[dir].classList.add("on");
    }
  };
  const dirAt = (e) => {
    const r = dpad.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    if (Math.hypot(dx, dy) < r.width * 0.12) return null; // zona muerta en el centro
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
  };
  dpad.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    pointer = e.pointerId;
    dpad.setPointerCapture?.(e.pointerId);
    setDir(dirAt(e));
  });
  dpad.addEventListener("pointermove", (e) => {
    if (e.pointerId !== pointer) return;
    e.preventDefault();
    setDir(dirAt(e));
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) {
    dpad.addEventListener(ev, (e) => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      setDir(null);
    });
  }
  $("pad").hidden = false;
}

// Error del motor ya iniciado: mostrarlo en pantalla en vez de dejarla en negro.
function engineError(msg) {
  phase("error");
  console.error(msg);
  setStatus("❌ " + msg);
  $("progress").hidden = true;
  $("start").hidden = true;
  $("pad").hidden = true;
  $("overlay").hidden = false;
}

let engineLines = 0; // líneas que escribió el motor (para detectar si se quedó sin arrancar)

// ---------- 5. Cuadros de mensaje del juego (print / msgbox) ----------
// mkxp-z en libretro no muestra los cuadros de mensaje: solo los escribe en el log como
// "[mkxp-z msgbox] …" (ahí aparecen también los errores de los scripts). Los mostramos en pantalla.
let toastLines = [];
document.getElementById("toastclose").onclick = () => ($("toast").hidden = true);
let toastTimer = 0;
// Indicador de carga después de «Jugar»: en pantalla solo «Cargando.» → «Cargando..» → «Cargando...» (pedido del
// usuario); la fase (según lo que escribe el motor) y cuánto tardó cada una van al log.
const LOAD_STEPS = [
  [/Loading path cache/, "Armando el índice de archivos del juego…"],
  [/Path cache completed/, "Iniciando Ruby…"],
  [/\[anil-web\] compatibilidad/, "Cargando los scripts del juego…"],
  [/\[anil-web\] primer cuadro/, null],
];
let loadT0 = 0;
let loadLast = 0;
let loadTimer = 0;
let loadPhase = "";
function startLoading() {
  loadT0 = loadLast = Date.now();
  loadPhase = "Abriendo el juego…";
  let dots = 0;
  const tick = () => ($("loadingtext").textContent = "Cargando" + ".".repeat((dots++ % 3) + 1));
  tick();
  $("loading").hidden = false;
  loadTimer = setInterval(tick, 500);
}
function loadingStep(t) {
  if (!loadT0) return;
  for (const [re, text] of LOAD_STEPS) {
    if (!re.test(t)) continue;
    const now = Date.now();
    console.log(`Carga: «${loadPhase}» tardó ${((now - loadLast) / 1000).toFixed(1)} s (total ${((now - loadT0) / 1000).toFixed(1)} s)`);
    loadLast = now;
    if (text) loadPhase = text;
    else {
      clearInterval(loadTimer);
      $("loading").hidden = true;
      loadT0 = 0;
    }
  }
}

// Vigía del arranque: el montaje del disco del sitio (OPFS), que hace RetroArch antes de escribir
// «RetroArch 1.x», se trabó una vez en la prueba automática (pantalla negra para siempre).
// Si pasa, se avisa y se ofrece recargar (al recargar arranca bien).
const MOUNT_WATCH_MS = 15000;
let mountWatch = 0;
function watchMount(t) {
  if (/\[OPFS\] Mount OPFS/.test(t)) {
    clearTimeout(mountWatch);
    mountWatch = setTimeout(() => {
      console.warn(`⚠️ El motor se trabó al montar el disco del sitio (OPFS): ${MOUNT_WATCH_MS / 1000} s sin respuesta`);
      notice("El motor se trabó al arrancar (pasa pocas veces). Tocá «Recargar» y después «Jugar» otra vez.", [
        { label: "🔄 Recargar", onClick: () => location.reload() },
        { label: "📋 Log", onClick: openLog },
      ]);
    }, MOUNT_WATCH_MS);
  } else if (mountWatch && /RetroArch \d/.test(t)) {
    clearTimeout(mountWatch);
    mountWatch = 0;
  }
}

// Seguimiento de la carga (script de compatibilidad, sección 7): líneas "[anil-web] »s <script>" y
// "[anil-web] »f <archivo>" que NO van al log (serían cientos). Se muestra la última debajo del indicador
// de carga y, si el motor deja de escribir, se anota en el log dónde quedó.
let lastScript = "";
let lastFile = "";
let scriptCount = 0;
let lastEngineAt = Date.now();
function quietLine(t) {
  lastEngineAt = Date.now();
  const m = /\[anil-web\] »([sfp]) (.*)$/.exec(t);
  if (!m) return false;
  if (m[1] === "p") {
    showFps(m[2]);
    return true;
  }
  if (m[1] === "s") {
    lastScript = m[2];
    scriptCount++;
  } else lastFile = m[2];
  return true;
}
const STALL_MARKS = [20, 60, 180, 600]; // segundos sin novedades del motor en los que se anota
let stallNext = 0;
setInterval(() => {
  if (!loadT0) return;
  const quiet = (Date.now() - lastEngineAt) / 1000;
  if (quiet < 5) stallNext = 0;
  if (stallNext < STALL_MARKS.length && quiet >= STALL_MARKS[stallNext]) {
    console.warn(
      `⏳ El motor no escribe nada hace ${STALL_MARKS[stallNext]} s · último script: «${lastScript || "?"}» (${scriptCount} scripts) · último archivo: «${lastFile || "?"}»`,
    );
    stallNext++;
  }
}, 1000);

// El juego terminó (lo escribe mkxp-z): sin esto la pantalla queda negra y el indicador de carga sigue contando.
const GAME_END = /Game exited; terminating|Game threw an exception; terminating|Fatal error: |Ruby VM terminated/;
let gameEnded = false;
function onGameEnd(t) {
  if (gameEnded) return;
  gameEnded = true;
  const error = !/Game exited; terminating/.test(t) || toastLines.length > 0 || !$("toast").hidden;
  console.log(`Fase: el juego se cerró${error ? " con un error" : ""} (${((performance.now()) / 1000).toFixed(1)} s desde que se abrió la página)`);
  clearInterval(loadTimer);
  $("loading").hidden = true;
  loadT0 = 0;
  notice(
    error
      ? "El juego se cerró por un error (el mensaje está arriba).\nMandame el log: «📋 Log» → «Copiar log»."
      : "El juego se cerró.",
    [
      { label: "📋 Log", onClick: openLog },
      { label: "🔄 Recargar", onClick: () => location.reload() },
    ],
  );
}

function onEngineLine(t) {
  watchMount(t);
  if (GAME_END.test(t)) onGameEnd(t);
  loadingStep(t);
  const m = /\[mkxp-z msgbox\] ?(.*)$/.exec(t);
  if (!m) return;
  toastLines.push(m[1]);
  if (toastLines.length > 14) toastLines = toastLines.slice(-14);
  $("toasttext").textContent = toastLines.join("\n");
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastLines = []), 1500); // líneas seguidas = el mismo mensaje
}

// ---------- 6. Memoria (para medir cuánto usa el juego) ----------
let memTimer = 0;
// FPS del juego (los manda zz-anil-web.rb cada 1 s: "»p <fps> <objetivo>") y Hz de la pantalla
// (requestAnimationFrame de la página: en modo de bajo consumo Safari lo baja a 30).
let screenHz = 0;
function showFps(text) {
  const [fps, target] = text.split(" ").map(Number);
  if (!Number.isFinite(fps)) return;
  const el = $("fps");
  el.textContent = `${fps.toFixed(0)} FPS` + (target ? ` / ${target}` : "");
  // Color según qué tan cerca está del objetivo (pedido del usuario): verde cerca de 60, pasando por amarillo,
  // hasta rojo a la mitad o menos. Tono HSL: 140 = verde, 0 = rojo.
  const r = target ? fps / target : 1;
  const hue = Math.round(140 * Math.min(1, Math.max(0, (r - 0.5) / 0.45)));
  el.style.color = `hsl(${hue} 75% 62%)`;
  el.title = screenHz ? `pantalla ${screenHz} Hz` : "";
}
function startScreenHzReport() {
  let frames = 0;
  let t0 = performance.now();
  let logged = 0;
  const tick = (t) => {
    frames++;
    if (t - t0 >= 5000) {
      screenHz = Math.round((frames * 1000) / (t - t0));
      if (Math.abs(screenHz - logged) >= 5) {
        console.log(`Pantalla: ${screenHz} Hz (requestAnimationFrame de la página)`);
        logged = screenHz;
      }
      frames = 0;
      t0 = t;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function startMemoryReport(mem) {
  if (!mem || memTimer) return;
  let peak = 0;
  const report = () => {
    const mb = Math.round(mem.buffer.byteLength / 1048576);
    if (mb > peak) {
      peak = mb;
      console.log(`Memoria wasm: ${mb} MB (máximo permitido ${MEM_MAX_MB} MB)`);
    }
  };
  report();
  memTimer = setInterval(report, 5000);
}

// ---------- 7. Juego del usuario: elegir el .zip ----------
const fmtMB = (b) => `${(b / 1048576).toFixed(0)} MB`;

// Muestra el menú del juego instalado (o "elegí tu .zip") y resuelve cuando hay un juego instalado.
async function chooseGame() {
  phase("menú del juego");
  $("progress").hidden = true;
  let error = "";
  for (;;) {
    const game = await getInstalledGame();
    if (game) return game;
    phase("menú del juego");
    setStatus(
      (error ? "❌ " + error + "\n\nProbá de nuevo. Si vuelve a fallar, tocá «📋 Ver el log» y copiámelo.\n\n" : "Todavía no cargaste ningún juego.\n\n") +
        "Elegí el .zip del juego (por ejemplo, Pokémon Añil) desde la app Archivos.\n" +
        "Se descomprime una sola vez y queda guardado en el iPhone.",
    );
    $("pick").hidden = false;
    await new Promise((resolve) => ($("file").onchange = resolve));
    $("pick").hidden = true;
    const file = $("file").files?.[0];
    $("file").value = "";
    if (file) error = await runInstall(file);
  }
}

// Devuelve "" si salió bien, o el mensaje de error.
async function runInstall(file) {
  phase("descomprimiendo");
  $("progress").hidden = false;
  setProgress(0);
  setStatus(`Descomprimiendo ${file.name} (${fmtMB(file.size)})…\nNo bloquees la pantalla ni cambies de app hasta que termine.`);
  let wake = null;
  try {
    wake = await navigator.wakeLock?.request("screen");
  } catch {
    /* sin wake lock */
  }
  const t0 = Date.now();
  try {
    const info = await installGame(file, ({ done, total, name }) => {
      setProgress(total ? done / total : 0);
      const secs = (Date.now() - t0) / 1000;
      const eta = done > 0 && total > done ? Math.round(((total - done) * secs) / done) : 0;
      setStatus(
        `Descomprimiendo ${file.name}…\n${fmtMB(done)} de ${fmtMB(total)}` +
          (eta ? ` · faltan ~${eta} s` : "") +
          `\n${name ? name.slice(-60) : ""}\nNo bloquees la pantalla ni cambies de app hasta que termine.`,
      );
    });
    console.log(`Juego instalado: «${info.title}» · ${info.files} archivos · ${fmtMB(info.bytes)} · ${info.seconds.toFixed(1)} s`);
    try {
      const persisted = await navigator.storage.persist?.();
      const est = await navigator.storage.estimate?.();
      console.log(`Almacenamiento persistente: ${persisted} · usado ${est ? fmtMB(est.usage) : "?"} de ${est ? fmtMB(est.quota) : "?"}`);
    } catch {
      /* nada */
    }
    return "";
  } catch (e) {
    console.error("Falló la descompresión:", e?.message || e);
    $("progress").hidden = true;
    return String(e?.message || e);
  } finally {
    wake?.release?.().catch?.(() => {});
  }
}

// ---------- 8. Partidas: pasarlas a la app de la pantalla de inicio ----------
// En el iPhone la app de la pantalla de inicio tiene su propio almacenamiento, separado del de Safari: las
// partidas se llevan con un .zip. En Safari se guardan desde el Inicio («📲 Pantalla completa» →
// «📤 Guardar mis partidas en Archivos», index.js); en la app, mientras no tenga partidas, el menú del juego
// muestra «📥 Traer mis partidas de Safari». Durante el juego no hay botones de respaldo.
let currentTitle = "";

// Avisos de la página: un cartel con texto y botones opcionales.
function notice(text, buttons = [], ms = 0) {
  $("noticetext").textContent = text;
  const box = $("noticebtns");
  box.replaceChildren(
    ...[...buttons, { label: "Cerrar", onClick: () => ($("notice").hidden = true) }].map(({ label, onClick }) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = onClick;
      return b;
    }),
  );
  $("notice").hidden = false;
  clearTimeout(notice.timer);
  if (ms) notice.timer = setTimeout(() => ($("notice").hidden = true), ms);
}

// Pedir almacenamiento persistente: así Safari no borra solo los datos del sitio (juego y partidas).
// Safari decide por su cuenta (en la app de pantalla de inicio suele decir que sí); se vuelve a pedir en cada toque.
let persisted = null;
async function requestPersist(when) {
  try {
    if (!navigator.storage?.persist) return;
    const was = persisted;
    persisted = (await navigator.storage.persisted?.()) || (await navigator.storage.persist());
    if (persisted !== was) console.log(`Almacenamiento persistente (${when}): ${persisted ? "sí" : "no"}`);
  } catch (e) {
    console.warn("storage.persist falló:", e?.message || e);
  }
  updateSaveInfo();
}

function updateSaveInfo() {
  if (!USE_OPFS) return;
  $("saveinfo").textContent =
    !isStandalone() && persisted === false
      ? "Safari puede borrar el juego y las partidas si no abrís esta página durante 7 días.\n" +
        "Para que no pase, agregala a la pantalla de inicio: en el Inicio, «📲 Pantalla completa»."
      : "";
}

// Exportar partidas (menú del emulador): .zip con la carpeta saves/ → hoja de compartir de iOS (Archivos / iCloud).
async function doExport() {
  if (!USE_OPFS) return notice("Exportar partidas solo anda con el motor con hilos (las partidas de este motor están en IndexedDB).");
  requestPersist("exportar"); // sin await: share() tiene que llamarse enseguida después del toque
  let built;
  try {
    built = await buildBackup(currentTitle);
  } catch (e) {
    console.error("No se pudieron armar las partidas:", e);
    return notice("❌ No se pudieron exportar las partidas: " + (e?.message || e));
  }
  console.log(`Exportar partidas: ${built.file.name} · ${built.count} archivo(s) · ${built.bytes} B`);
  if (!built.count) return notice("Todavía no hay partidas guardadas.\nGuardá la partida desde el menú del juego y probá de nuevo.", [], 6000);
  const share = async () => {
    try {
      const how = await shareOrDownload(built.file);
      if (how === "cancel") return notice("Exportación cancelada.", [], 3000);
      rememberBackup({ name: built.file.name, files: built.count });
      notice(how === "share" ? `✅ Partidas exportadas: ${built.file.name}` : `✅ Partidas descargadas: ${built.file.name}`, [], 4000);
    } catch (e) {
      if (e.name === "NotAllowedError") {
        // Safari: se "venció" el toque mientras se armaba el .zip → un toque más.
        notice(`Partidas listas (${built.count} archivo(s)). Tocá «Compartir» para guardarlas en Archivos o iCloud Drive.`, [{ label: "📤 Compartir", onClick: share }]);
      } else {
        console.error("No se pudieron compartir las partidas:", e);
        notice("❌ No se pudieron exportar las partidas: " + (e?.message || e));
      }
    }
  };
  await share();
}

// Importar partidas (menú del emulador, con el juego andando) o «Traer mis partidas de Safari» (antes de jugar).
let engineStarted = false;
async function doImport(file) {
  if (!USE_OPFS) return notice("Importar partidas solo anda con el motor con hilos.");
  requestPersist("importar partidas");
  let backup;
  try {
    backup = await readBackup(file);
  } catch (e) {
    console.error(e);
    return notice("❌ " + (e?.message || e));
  }
  const when = backup.manifest?.created ? new Date(backup.manifest.created).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" }) : file.name;
  console.log(`Importar partidas: ${file.name} · ${backup.entries.length} archivo(s) · creado ${when}`);
  try {
    if (engineStarted) {
      // Con el motor andando sus archivos están bloqueados: se aplica al recargar, antes de abrir el motor.
      if (!confirm(`¿Reemplazar las partidas por las del .zip (${when})?\nEl juego se reinicia; lo que no guardaste se pierde.\nLas partidas actuales quedan en una copia (respaldo-previo.zip).`)) return;
      await savePendingImport(file, opfsWrite);
      notice("Importando las partidas… el juego se reinicia.");
      setTimeout(() => location.reload(), 600);
      return;
    }
    const n = await applyBackup(backup, opfsWrite);
    console.log(`Respaldo restaurado: ${n} archivo(s)`);
    $("bring").hidden = true;
    notice(`✅ Partidas traídas (guardadas en Safari el ${when}).`, [], 8000);
  } catch (e) {
    console.error("No se pudo restaurar:", e);
    notice("❌ No se pudieron traer las partidas: " + (e?.message || e));
  }
}

// En la app de la pantalla de inicio, mientras no tenga partidas: «📥 Traer mis partidas de Safari».
async function setupSavesUi() {
  if (!USE_OPFS) return; // las partidas del motor sin hilos están en IndexedDB
  console.log(`Modo: ${isStandalone() ? "app de la pantalla de inicio (pantalla completa)" : "Safari / navegador"}`);
  updateSaveInfo();
  requestPersist("al abrir");
  if (!USER_GAME || !isStandalone()) return;
  try {
    const saves = await listSaveFiles();
    if (saves.length) return;
  } catch {
    return;
  }
  $("bring").hidden = false;
  $("bringfile").onchange = () => {
    const f = $("bringfile").files?.[0];
    $("bringfile").value = "";
    if (f) doImport(f);
  };
}

// Importación pendiente: se importó con el juego andando (menú del emulador) → se aplica al recargar, antes del motor.
async function applyPendingImport() {
  if (!USE_OPFS) return;
  try {
    const file = await takePendingImport();
    if (!file) return;
    const backup = await readBackup(file);
    const n = await applyBackup(backup, opfsWrite);
    console.log(`Respaldo restaurado al recargar: ${n} archivo(s)`);
    notice(`✅ Partidas importadas (${n} archivo(s)). Tocá «Jugar».`, [], 8000);
  } catch (e) {
    console.error("No se pudo restaurar el respaldo pendiente:", e);
    notice("❌ No se pudieron importar las partidas: " + (e?.message || e));
  }
}

// ---------- Principal ----------
async function main() {
  if (!ensureIsolation()) return;

  console.log(`Variante: ${VARIANT} · juego: ${USER_GAME ? "del usuario" : "de prueba"} · crossOriginIsolated=${window.crossOriginIsolated} · UA: ${navigator.userAgent}`);
  const info = await getBuildInfo();
  if (!info) fail("No se encontró build-info.json (¿el sitio terminó de publicarse?).");
  console.log(`Sitio ${short(info.site_commit)} · mkxp-z ${short(info.mkxpz_commit)} · RetroArch ${short(info.retroarch_commit)}`);
  await applyPendingImport();
  await setupSavesUi();

  let game = null;
  if (USER_GAME) {
    try {
      game = await chooseGame();
    } catch (e) {
      fail("No se pudo usar el disco del navegador (OPFS): " + (e?.message || e), e);
    }
    currentTitle = game.title;
    console.log(`Juego: «${game.title}» (${game.zipName}, ${game.files} archivos, ${fmtMB(game.bytes)}, entrada ${game.entry})`);
  }

  const files = {
    js: `cores/${VARIANT}/mkxp-z_libretro.js`,
    wasm: `cores/${VARIANT}/mkxp-z_libretro.wasm`,
    ...(USER_GAME ? {} : { game: `games/${TEST_GAME_FILE}` }),
  };
  const total = Object.values(files).reduce((s, f) => s + (info.files?.[f]?.size || 0), 0);
  let loaded = 0;
  phase("descargando el motor");
  $("progress").hidden = false;
  setProgress(0);
  setStatus(`Descargando el motor (${(total / 1048576).toFixed(1)} MB)…`);
  const onBytes = (n) => {
    loaded += n;
    setProgress(total ? loaded / total : 0);
  };
  const url = (f) => `${f}?h=${(info.files?.[f]?.sha256 || info.site_commit || "").slice(0, 16)}`;
  let coreJs, coreWasm, testGame;
  try {
    [coreJs, coreWasm, testGame] = await Promise.all([
      fetchBlob(url(files.js), onBytes, "text/javascript"),
      fetchBlob(url(files.wasm), onBytes, "application/wasm"),
      files.game ? fetchBlob(url(files.game), onBytes, "application/octet-stream") : null,
    ]);
  } catch (e) {
    fail("Falló la descarga: " + e.message, e);
  }
  console.log(`Descargado: js ${coreJs.size} B, wasm ${coreWasm.size} B` + (testGame ? `, juego de prueba ${testGame.size} B` : ""));

  phase("descargas listas");
  if (USE_OPFS) {
    setStatus("Preparando el disco del navegador (OPFS)…");
    try {
      for (const d of [SAVE_DIR, STATE_DIR, SYSTEM_DIR]) await opfsDir(d.slice(PERSIST.length));
      // Script de compatibilidad: carpeta de precarga de mkxp-z dentro de la carpeta "system" de RetroArch
      await opfsWrite(SYSTEM_DIR.slice(PERSIST.length) + "/mkxp-z/Scripts/Preload/" + COMPAT_NAME, new Blob([compatRb]));
      if (testGame) {
        const size = await opfsWrite("games/" + TEST_GAME_FILE, testGame);
        console.log(`OPFS: games/${TEST_GAME_FILE} escrito (${size} B)`);
      }
    } catch (e) {
      fail("No se pudo usar OPFS: " + e.message, e);
    }
  }

  let wasmMemory;
  // ?wasmmem=0: que el core cree su memoria (máximo 2 GB), como antes. Solo para comparar.
  if (THREADED && params.get("wasmmem") !== "0") {
    try {
      wasmMemory = createSharedMemory();
    } catch (e) {
      fail(
        e.message +
          "\n\nCerrá esta pestaña (y otras de esta página), o cerrá Safari del todo, y volvé a abrirla." +
          "\nSi sigue pasando, probá «Motor sin hilos».",
        e,
      );
    }
  }

  setStatus("Preparando el motor…\n(la primera vez puede tardar: Safari compila ~40 MB de WebAssembly)");
  phase("Nostalgist.prepare");
  let nostalgist;
  try {
    nostalgist = await Nostalgist.prepare({
      element: "#canvas",
      core: { name: "mkxp-z", js: coreJs, wasm: coreWasm },
      rom: USE_OPFS ? undefined : { fileName: TEST_GAME_FILE, fileContent: testGame },
      emscriptenModule: {
        ...(wasmMemory ? { wasmMemory } : {}),
        preRun: [
          (m) => {
            phase("emscripten preRun");
            if (USE_OPFS) m.ENV.OPFS_MOUNT = PERSIST;
          },
        ],
        onRuntimeInitialized: () => phase("emscripten runtime inicializado"),
        setStatus: (t) => t && console.log("[emscripten] " + t),
        print: (t) => {
          engineLines++;
          if (quietLine(t)) return;
          console.log(t);
          onEngineLine(t);
        },
        // RetroArch escribe todo su log por stderr y cada línea ya dice [INFO]/[WARN]/[ERROR]:
        // se registra como línea normal (antes salía todo con un "WARN" delante).
        printErr: (t) => {
          engineLines++;
          if (quietLine(t)) return;
          console.log(t);
          onEngineLine(t);
          if (/Failed to initialize webgl/i.test(t)) {
            engineError(
              "El motor no pudo iniciar los gráficos (WebGL) desde su hilo.\n" +
                "Probá «Motor sin hilos» y mandame el log («📋 Ver el log»).",
            );
          }
        },
        onAbort: (what) => {
          console.error("El motor abortó:", what);
          setStatus("❌ El motor se detuvo: " + what + "\n\nTocá «📋 Ver el log» y copiámelo.");
          $("overlay").hidden = false;
        },
      },
      retroarchConfig: {
        savefile_directory: SAVE_DIR,
        savestate_directory: STATE_DIR,
        system_directory: SYSTEM_DIR,
        log_verbosity: true,
        libretro_log_level: 1,
        frontend_log_level: 1,
        fps_show: false, // (no se ve en la web y cuesta un poco por cuadro: los FPS los muestra la barra de arriba)
        // Teclas iguales a las que el motor ya entiende del teclado (A→Input::X, S→Input::Y, Shift→Input::A…),
        // así lo que el juego lea del teclado coincide con el botón.
        input_player1_a: "z", // Input::C = USE en Essentials (aceptar) → botón "A"
        input_player1_b: "x", // Input::B = BACK (cancelar) → botones "B" y "Menú"
        input_player1_x: "shift", // Input::A = ACTION (en Essentials, mantenido = correr; en la página corre B mantenido)
        input_player1_y: "a", // Input::X = JUMPUP → tecla [A] (Vial, INFO en combate)
        input_player1_l3: "s", // Input::Y = JUMPDOWN → tecla [S] (Volar, BALL en combate)
        input_player1_r3: "d", // Input::Z = SPECIAL → tecla [D] (Radar, menú rápido)
        input_player1_l: "q", // Input::L = AUX1: turbo de Añil → botón "⏩"
        input_player1_r: "w", // Input::R = AUX2 → tecla [W] (repelente, nombre de la caja)
        input_player1_l2: "ctrl",
        input_player1_r2: "rshift", // Input::SHIFT: marca del botón "Menú" (en el mapa abre el menú; B no)
        input_player1_start: "alt", // Input::ALT
        input_player1_select: "nul", // (RetroArch le pone "rshift", que acá es la marca de "Menú")
        input_menu_toggle: "f1",
        // Pausa del menú del emulador: tecla de RetroArch (se procesa en el hilo del motor, como los botones;
        // la orden directa de Nostalgist, pause(), en el motor con hilos choca con WebGL desde la página).
        input_pause_toggle: "pause",
      },
      retroarchCoreConfig: {
        "mkxp-z_saveStateSize": "256",
        [COMPAT_OPTION]: "enabled", // activa zz-anil-web.rb
        ...(params.get("debug") === "1" ? { "mkxp-z_debug": "enabled" } : {}),
      },
    });
  } catch (e) {
    fail("Falló la preparación del motor: " + (e?.message || e), e);
  }

  phase("Nostalgist.prepare terminó");
  if (USE_OPFS) {
    const module = nostalgist.getEmscripten().Module;
    module.arguments = [USER_GAME ? `${PERSIST}/${game.archive}` : `${PERSIST}/games/${TEST_GAME_FILE}`];
    console.log("Contenido: " + module.arguments[0]);
  } else {
    try {
      const fs = nostalgist.getEmscriptenFS();
      fs.mkdirTree(SYSTEM_DIR + "/mkxp-z/Scripts/Preload");
      fs.writeFile(SYSTEM_DIR + "/mkxp-z/Scripts/Preload/" + COMPAT_NAME, compatRb);
      fs.mkdirTree(SAVE_DIR);
      fs.mkdirTree(STATE_DIR);
      const n = await restoreSaves(fs, SAVE_DIR);
      console.log(`Partidas: ${n} archivo(s) restaurado(s) desde IndexedDB`);
      startSaveSync(fs, SAVE_DIR);
    } catch (e) {
      console.warn("Partidas en IndexedDB no disponibles (no se guardarán al recargar):", e);
    }
  }
  window.__nostalgist = nostalgist; // para la prueba automática del CI

  setProgress(1);
  $("progress").hidden = true;
  setStatus(USER_GAME ? `Listo: «${game.title}»` : "Listo.");
  phase("esperando toque");
  $("start").textContent = USER_GAME ? `▶ Jugar «${game.title}»` : "▶ Tocá para empezar";
  $("start").hidden = false;
  if (USER_GAME) {
    $("change").hidden = false;
    $("change").onclick = async () => {
      if (!confirm(`¿Borrar «${game.title}» del iPhone y elegir otro .zip?\nLas partidas guardadas NO se borran.`)) return;
      await forgetGame();
      location.reload();
    };
  }
  if (!USER_GAME) currentTitle = "Juego de prueba";
  $("start").onclick = async () => {
    requestPersist("al jugar");
    $("overlay").hidden = true;
    $("notice").hidden = true;
    startLoading();
    engineStarted = true;
    phase("Nostalgist.start");
    try {
      const before = engineLines;
      await nostalgist.start();
      emu = nostalgist;
      phase("jugando");
      startMemoryReport(wasmMemory);
      startScreenHzReport();
      setTimeout(() => {
        if (engineLines === before) console.warn("El motor no escribió nada 15 s después de empezar (¿hilo principal sin arrancar?)");
      }, 15000);
      setupPad(nostalgist);
    } catch (e) {
      $("overlay").hidden = false;
      $("start").hidden = true;
      fail("Falló al iniciar: " + (e?.message || e), e);
    }
  };
}

main().catch((e) => {
  if (!$("status").textContent.startsWith("❌")) fail(String(e?.message || e), e);
});
