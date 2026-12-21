// Prueba automática del motor en el CI: sirve dist/ con cabeceras COOP/COEP reales, abre
// play.html en Chromium y WebKit (el motor de Safari), toca "empezar", espera y revisa que se
// dibuje la pantalla del juego de prueba. Imprime el log completo para depurar sin el iPhone.
// Uso: node scripts/smoke.mjs dist [juego-para-subir.zip]   (requiere el paquete "playwright" y sus navegadores)
// Con el .zip, prueba también "Elegir el .zip del juego" (descompresión a OPFS y arranque desde la carpeta).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { inflateSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { chromium, webkit } from "playwright";

const root = process.argv[2] || "dist";
const UPLOAD_ZIP = process.argv[3] || "";
const BIG_ZIP = process.argv[4] || ""; // el mismo juego con 26 000 archivos de relleno (como Añil)
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json", ".png": "image/png" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  try {
    const body = await readFile(join(root, p));
    res.writeHead(200, {
      "content-type": TYPES[extname(p)] || "application/octet-stream",
      "cross-origin-opener-policy": "same-origin",
      "cross-origin-embedder-policy": "require-corp",
    });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(8123, r));

// Decodificador PNG mínimo (RGBA/RGB 8 bits) para contar colores de la captura.
function decodePng(buf) {
  let pos = 8, w, h, ct, idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; }
    if (type === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const bpp = ct === 6 ? 4 : 3, stride = w * bpp, raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0, b = y ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[y * stride + x] = v & 255;
    }
  }
  return { w, h, bpp, px: out };
}

function colorStats(png) {
  const { w, h, bpp, px } = decodePng(png);
  let blue = 0, yellow = 0, black = 0;
  for (let i = 0; i < w * h; i++) {
    const r = px[i * bpp], g = px[i * bpp + 1], b = px[i * bpp + 2];
    if (Math.abs(r - 20) < 12 && Math.abs(g - 30) < 12 && Math.abs(b - 70) < 12) blue++;
    else if (r > 230 && g > 190 && b < 80) yellow++;
    else if (r < 8 && g < 8 && b < 8) black++;
  }
  const pct = (n) => ((100 * n) / (w * h)).toFixed(1) + "%";
  return { fondoAzul: pct(blue), amarillo: pct(yellow), negro: pct(black), blueFraction: blue / (w * h) };
}

// Una "sesión": abre play.html, toca empezar, prueba el menú (Menú → Guardar partida) y la cruceta,
// y devuelve los colores de la captura + todo el texto de consola.
async function session(context, query, t0, label, upload) {
  const page = await context.newPage();
  const logs = [];
  const log = (t) => {
    logs.push(t);
    console.log(`[${label} ${((Date.now() - t0) / 1000).toFixed(1)}s] ${t}`);
  };
  page.on("console", (m) => log(`${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => log(`[pageerror] ${e.message}`));
  page.on("worker", (w) => w.on("console", (m) => log(`[worker] ${m.type()}: ${m.text()}`)));
  try {
    await page.goto(`http://localhost:8123/play.html?${query}`);
    if (upload) {
      // 1ª vez: no hay juego → "Elegir el .zip del juego". 2ª vez (recarga): ya está instalado.
      await page.waitForFunction(
        () => !document.getElementById("pick").hidden || !document.getElementById("start").hidden || document.getElementById("status").textContent.startsWith("❌"),
        null,
        { timeout: 120000, polling: 250 },
      );
      if (!(await page.isHidden("#pick"))) await page.setInputFiles("#file", upload);
    }
    await page.waitForFunction(
      () => !document.getElementById("start").hidden || document.getElementById("status").textContent.startsWith("❌"),
      null,
      { timeout: 240000, polling: 500 },
    );
    const status = await page.textContent("#status");
    if (status.startsWith("❌")) throw new Error(status);
    // Etapa 5: el indicador de carga solo muestra «Cargando.» → «Cargando..» → «Cargando...»; se anota todo lo que
    // muestra (el observador se instala antes del toque: en el CI la carga del juego de prueba dura ~3 s).
    const watchLoading = () =>
      page.evaluate(() => {
        const el = document.getElementById("loading");
        const seen = (window.__loadingSeen = []);
        const note = () => !el.hidden && seen[seen.length - 1] !== el.innerText.trim() && seen.push(el.innerText.trim());
        new MutationObserver(note).observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
      });
    await watchLoading();
    await page.click("#start");
    const stop = (l) => l.includes("[juego] FPS") || /Failed to initialize webgl|El motor no pudo|❌|se trabó al montar/.test(l);
    for (let i = 0; i < 240 && !logs.some(stop); i++) await page.waitForTimeout(500);
    // Vigía de la página: si el montaje de OPFS se trabó, avisa; se recarga una vez (como haría el usuario)
    // y queda anotado como ⚠️ en el resultado.
    let mountStall = null;
    if (!logs.some((l) => l.includes("[juego] FPS")) && logs.some((l) => /se trabó al montar/.test(l))) {
      mountStall = "⚠️ el montaje de OPFS se trabó: el vigía avisó y al recargar arrancó";
      const from = logs.length;
      const after = () => logs.slice(from);
      await page.reload();
      await page.waitForFunction(() => !document.getElementById("start").hidden, null, { timeout: 240000, polling: 500 });
      await watchLoading(); // la recarga borró lo anotado
      await page.click("#start");
      for (let i = 0; i < 240 && !after().some(stop); i++) await page.waitForTimeout(500);
      if (!after().some((l) => l.includes("[juego] FPS"))) mountStall = null;
    }
    if (!logs.some((l) => l.includes("[juego] FPS"))) throw new Error("el juego no arrancó: " + (logs.find((l) => /Failed to initialize webgl|❌|se trabó al montar/.test(l)) || "sin FPS en 2 min"));
    await page.waitForTimeout(8000);
    const press = async (b, ms = 150) => {
      await page.evaluate((b) => window.__nostalgist.pressDown(b), b);
      await page.waitForTimeout(ms);
      await page.evaluate((b) => window.__nostalgist.pressUp(b), b);
      await page.waitForTimeout(400);
    };
    // Tocar un botón de la página (como el dedo: pointerdown … pointerup), para probar también lo que
    // mandan ("Menú" = marca + BACK)
    const tap = async (sel, ms = 150) => {
      await page.dispatchEvent(sel, "pointerdown");
      await page.waitForTimeout(ms);
      await page.dispatchEvent(sel, "pointerup");
      await page.waitForTimeout(400);
    };
    await press("right", 1000); // mover el cuadrado
    await tap("#actions .turbo"); // «⏩» (turbo de Añil)
    for (const k of ["kw", "ka", "ks", "kd"]) await tap(`#keys .${k}`); // teclas [W] [A] [S] [D]
    await tap("#actions .b"); // B solo en el mapa: no abre el menú (como en Game Boy)
    await page.dispatchEvent("#actions .b", "pointerdown"); // B mantenido + derecha: corre
    await press("right", 700);
    await page.dispatchEvent("#actions .b", "pointerup");
    await page.waitForTimeout(400);
    await tap("#actions .menu"); // «Menú»: abre el menú
    await press("a"); // "Guardar partida"
    await page.waitForTimeout(5000); // dejar que se sincronicen las partidas
    const st = colorStats(await page.screenshot());
    // Botones de la página: sin «Correr» (corre B mantenido) ni respaldo/importar arriba; A y B de 68 px.
    // En el navegador (no en la app de la pantalla de inicio) no aparece «Traer mis partidas».
    const ui = await page.evaluate(() => {
      const size = (sel) => Math.round(document.querySelector(sel)?.getBoundingClientRect().width || 0);
      return {
        extra: ["#actions .run", "#backup", "#importbtn"].filter((sel) => document.querySelector(sel)),
        // Etapa 5: la barra de arriba solo tiene «Emulador» y los FPS (sin ✕, variante, memoria ni botón «Log»)
        topbar: ["#variant", "#mem", "#logbtn", '#topbar a[href="./"]'].filter((sel) => document.querySelector(sel)),
        topText: document.getElementById("topbar").innerText.replace(/\s+/g, " ").trim(),
        a: size("#actions .a"),
        b: size("#actions .b"),
        bring: !document.getElementById("bring").hidden,
      };
    });
    // Llevar las partidas a la app (juego del usuario): en Safari, el Inicio («📲 Pantalla completa» →
    // «📤 Guardar mis partidas en Archivos») arma el .zip; sin hoja de compartir en el CI → se descarga.
    let backup = null;
    if (upload && label === "1ª") {
      const home = await context.newPage();
      try {
        await home.goto("http://localhost:8123/index.html");
        await home.waitForFunction(() => /archivo\(s\) de partidas|❌/.test(document.getElementById("exportmsg")?.textContent || ""), null, { timeout: 30000 });
        const dl = home.waitForEvent("download", { timeout: 30000 });
        await home.click("#export");
        const d = await dl;
        const path = join(tmpdir(), d.suggestedFilename());
        await d.saveAs(path);
        backup = { name: d.suggestedFilename(), path, list: execFileSync("unzip", ["-l", path]).toString() };
        log("respaldo para la app: " + backup.name + "\n" + backup.list);
      } catch (e) {
        backup = { error: e.message.split("\n")[0] };
      } finally {
        await home.close();
      }
    }
    // Panel de Log: "Copiar log" tiene que confirmar la copia (el usuario manda el log desde el iPhone).
    // Etapa 5: el menú del emulador está escondido: se abre manteniendo apretado el contador de FPS ~2 s (un toque
    // corto no); ahí «📋 Log» abre el log.
    let copy = "?";
    let hidden = "?";
    try {
      await page.dispatchEvent("#fps", "pointerdown");
      await page.waitForTimeout(300);
      await page.dispatchEvent("#fps", "pointerup");
      await page.waitForTimeout(2200);
      const afterTap = await page.isHidden("#emumenu");
      await page.dispatchEvent("#fps", "pointerdown");
      await page.waitForTimeout(1200);
      const at1s = await page.isHidden("#emumenu");
      await page.waitForTimeout(1300);
      const at2s = await page.isVisible("#emumenu");
      await page.dispatchEvent("#fps", "pointerup");
      await page.click("#emuclose");
      await page.click("#emubtn"); // el botón «Emulador» también lo abre
      const byBtn = await page.isVisible("#emumenu");
      const items = (await page.innerText("#emumenu")).replace(/\s+/g, " ").trim() + (byBtn ? "" : " · «Emulador» NO ABRE");
      await page.click("#emulog");
      const logOpen = (await page.isVisible("#log")) && (await page.isHidden("#emumenu"));
      hidden = afterTap && at1s && at2s && logOpen && byBtn && items.includes("Salir del juego") ? `OK · «${items}»` : `toque corto ${afterTap ? "no abre" : "ABRE"} · 1,2 s ${at1s ? "cerrado" : "ABIERTO"} · 2,5 s ${at2s ? "abierto" : "CERRADO"} · Log ${logOpen ? "abre" : "NO ABRE"} · «${items}»`;
      await page.click("#logcopy");
      await page.waitForTimeout(500);
      copy = (await page.textContent("#logcopy")).trim();
    } catch (e) {
      copy = "error: " + e.message.split("\n")[0];
    }
    // Menú del emulador = pausa: la imagen queda quieta (la pelota del juego de prueba no se mueve) y al cerrarlo
    // el juego sigue, sin que el reloj del juego salte lo que duró la pausa.
    let pause = "?";
    try {
      await page.click("#logclose").catch(() => {});
      const shot = () => page.locator("canvas").screenshot();
      const moving0 = !(await shot()).equals((await page.waitForTimeout(700), await shot()));
      await page.click("#emubtn");
      await page.waitForTimeout(800);
      const p1 = await shot();
      await page.waitForTimeout(4000); // la pausa dura ~5 s: si el reloj saltara, saltaría más de 1 s
      const still = p1.equals(await shot());
      const from = logs.length;
      await page.click("#emuclose");
      await page.waitForTimeout(1500);
      const moving1 = !(await shot()).equals((await page.waitForTimeout(700), await shot()));
      const jump = logs.slice(from).find((l) => l.includes("Salto del reloj"));
      const paused = logs.some((l) => l.includes("Menú del emulador: juego en pausa"));
      pause = moving0 && still && moving1 && !jump && paused ? "OK" : `antes ${moving0 ? "se mueve" : "QUIETO"} · en pausa ${still ? "quieto" : "SE MUEVE"} · después ${moving1 ? "se mueve" : "QUIETO"}${jump ? " · " + jump.replace(/^.*\] /, "") : ""}${paused ? "" : " · sin línea de pausa"}`;
    } catch (e) {
      pause = "error: " + e.message.split("\n")[0];
    }
    const fps = ((await page.textContent("#fps")) || "").trim(); // FPS en la barra de arriba
    const loadingSeen = await page.evaluate(() => window.__loadingSeen || []);
    return { st, copy, hidden, pause, loadingSeen, backup, mountStall, fps, ui, logs: logs.join("\n") };
  } finally {
    await page.close();
  }
}

// Juego "del tamaño de Añil": subir, copiar a game.mkxpz y medir cuánto tarda en abrir (índice de archivos, etc.)
async function bigSession(context, t0) {
  const page = await context.newPage();
  const logs = [];
  page.on("console", (m) => {
    const t = m.text();
    logs.push(t);
    if (/\[zip\]|Carga:|Juego instalado|primer cuadro|❌|⚠️|⏳|Path cache|\[juego\] FPS|Mount OPFS|RetroArch 1/.test(t)) console.log(`[grande ${((Date.now() - t0) / 1000).toFixed(1)}s] ${t}`);
  });
  try {
    await page.goto("http://localhost:8123/play.html?v=threaded");
    await page.waitForSelector("#pick:not([hidden])", { timeout: 120000 });
    await page.setInputFiles("#file", BIG_ZIP);
    await page.waitForFunction(() => !document.getElementById("start").hidden || document.getElementById("status").textContent.startsWith("❌"), null, { timeout: 900000, polling: 1000 });
    await page.click("#start");
    const done = (l) => l.includes("[juego] FPS") || /se trabó al montar/.test(l);
    for (let i = 0; i < 360 && !logs.some(done); i++) await page.waitForTimeout(500);
    let stall = "";
    if (!logs.some((l) => l.includes("[juego] FPS")) && logs.some((l) => /se trabó al montar/.test(l))) {
      stall = " · ⚠️ el montaje de OPFS se trabó (recargó)";
      await page.reload();
      await page.waitForFunction(() => !document.getElementById("start").hidden, null, { timeout: 240000, polling: 500 });
      await page.click("#start");
      for (let i = 0; i < 360 && !logs.some((l) => l.includes("[juego] FPS")); i++) await page.waitForTimeout(500);
    }
    if (!logs.some((l) => l.includes("[juego] FPS"))) console.log("[grande] últimas líneas:\n" + logs.slice(-30).join("\n"));
    const copy = (logs.join("\n").match(/\[zip\] Copiado en ([\d.]+) s/) || [])[1];
    const cache = (logs.join("\n").match(/Carga: «Armando el índice[^»]*» tardó ([\d.]+) s/) || [])[1];
    const total = (logs.join("\n").match(/Carga: [^\n]*total ([\d.]+) s\)/g) || []).pop();
    const ok = logs.some((l) => l.includes("[juego] FPS"));
    return `${ok ? "✅" : "❌"} juego con 26 000 archivos: copia ${copy ?? "?"} s · índice de archivos ${cache ?? "?"} s · ${total ?? "sin primer cuadro"}${stall}`;
  } catch (e) {
    return "❌ juego con 26 000 archivos: " + String(e.message || e).split("\n")[0];
  } finally {
    await page.close();
  }
}

// La app de la pantalla de inicio en un navegador "limpio" (su almacenamiento empieza vacío, como en el iPhone):
// el Inicio no muestra la guía, el menú del juego ofrece «📥 Traer mis partidas de Safari» y, con el respaldo
// hecho después del 1er arranque, el juego tiene que decir "Arranques: 2".
async function appSession(context, query, t0, upload, backupPath) {
  const page = await context.newPage();
  const logs = [];
  const log = (t) => {
    logs.push(t);
    console.log(`[app ${((Date.now() - t0) / 1000).toFixed(1)}s] ${t}`);
  };
  page.on("console", (m) => log(`${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => log(`[pageerror] ${e.message}`));
  const checks = [];
  const waitStart = () => page.waitForFunction(() => !document.getElementById("start").hidden || document.getElementById("status").textContent.startsWith("❌"), null, { timeout: 240000, polling: 500 });
  // Si el montaje de OPFS se trabó (el vigía de la página avisa), se recarga una vez como haría el usuario
  // y queda anotado como ⚠️ en el resultado.
  const waitBoots = async (from) => {
    let reloaded = false;
    for (let i = 0; i < 240; i++) {
      const since = logs.slice(from).join("\n");
      const m = since.match(/\[juego\] Arranques: (\d+)/);
      if (m) return m[1];
      if (!reloaded && /se trabó al montar/.test(since)) {
        reloaded = true;
        checks.push("⚠️ app: el montaje de OPFS se trabó: el vigía avisó y al recargar arrancó");
        await page.reload();
        await waitStart();
        await page.click("#start");
      }
      await page.waitForTimeout(500);
    }
    return "?";
  };
  try {
    await page.goto("http://localhost:8123/index.html");
    await page.waitForTimeout(1500);
    const home = await page.evaluate(() => ({ install: !document.getElementById("install").hidden, inapp: !document.getElementById("inapp").hidden }));
    checks.push(`${!home.install && home.inapp ? "✅" : "❌"} app: el Inicio no muestra la guía de pantalla completa`);
    await page.goto(`http://localhost:8123/play.html?${query}`);
    await page.waitForSelector("#pick:not([hidden])", { timeout: 120000 });
    const bring0 = !(await page.isHidden("#bring"));
    await page.setInputFiles("#file", upload);
    await waitStart();
    await page.setInputFiles("#bringfile", backupPath);
    await page.waitForFunction(() => /Partidas traídas|❌/.test(document.getElementById("noticetext").textContent), null, { timeout: 30000 });
    const n1 = (await page.textContent("#noticetext")).trim();
    const bring1 = !(await page.isHidden("#bring"));
    const from = logs.length;
    await page.click("#start");
    const b1 = await waitBoots(from);
    const mode = logs.some((l) => l.includes("Modo: app de la pantalla de inicio"));
    checks.push(`${bring0 && !bring1 && mode && n1.startsWith("✅") && b1 === "2" ? "✅" : "❌"} app: «Traer mis partidas de Safari» (botón ${bring0 ? "sí" : "no"} → ${bring1 ? "sigue" : "se va"} · Arranques: ${b1})`);
    // Menú del emulador con el juego andando: «📤 Exportar partidas» (sin hoja de compartir en el CI → se descarga) e
    // «📥 Importar partidas» (pide confirmación, recarga y aplica el .zip antes del motor → vuelve a "Arranques: 2").
    await page.waitForTimeout(3000);
    const openMenu = async () => {
      await page.click("#emubtn");
      await page.waitForSelector("#emumenu:not([hidden])", { timeout: 5000 });
    };
    let exp = "?";
    try {
      await openMenu();
      const dl = page.waitForEvent("download", { timeout: 30000 });
      await page.click("#emuexport");
      const d = await dl;
      const path = join(tmpdir(), "menu-" + d.suggestedFilename());
      await d.saveAs(path);
      const list = execFileSync("unzip", ["-l", path]).toString();
      exp = /saves\/.*\.rxdata/.test(list) && /anil-respaldo\.json/.test(list) ? "OK " + d.suggestedFilename() : "sin partidas en el .zip";
    } catch (e) {
      exp = "error: " + e.message.split("\n")[0];
    }
    checks.push(`${exp.startsWith("OK") ? "✅" : "❌"} menú del emulador: «Exportar partidas» (${exp})`);
    let dialog = "";
    page.once("dialog", (d) => {
      dialog = d.message().split("\n")[0];
      d.accept();
    });
    await openMenu();
    const from2 = logs.length;
    const nav = page.waitForEvent("load", { timeout: 60000 });
    await page.setInputFiles("#emuimportfile", backupPath);
    await nav;
    await waitStart();
    const restored = logs.slice(from2).some((l) => l.includes("Respaldo restaurado al recargar"));
    await page.click("#start");
    const b2 = await waitBoots(from2);
    checks.push(`${dialog && restored && b2 === "2" ? "✅" : "❌"} menú del emulador: «Importar partidas» con el juego andando (${dialog ? "pidió confirmación" : "SIN confirmación"} · ${restored ? "aplicado al recargar" : "NO aplicado"} · Arranques: ${b2})`);
  } catch (e) {
    checks.push("❌ app: " + String(e.message || e).split("\n")[0]);
  } finally {
    await page.close();
  }
  return checks;
}

// Manifest e íconos de la app de la pantalla de inicio (servidos y bien armados)
async function manifestCheck() {
  try {
    const base = "http://localhost:8123/";
    const m = await (await fetch(base + "manifest.webmanifest")).json();
    const icons = await Promise.all(
      (m.icons || []).map(async (i) => {
        const r = await fetch(base + i.src);
        return r.ok && r.headers.get("content-type") === "image/png" && (await r.arrayBuffer()).byteLength > 1000;
      }),
    );
    const apple = await fetch(base + "icons/apple-touch-icon.png");
    const html = await (await fetch(base + "play.html")).text();
    const ok = m.display === "standalone" && m.start_url && icons.length >= 2 && icons.every(Boolean) && apple.ok && /rel="manifest"/.test(html) && /apple-touch-icon/.test(html);
    return `${ok ? "✅" : "❌"} app de la pantalla de inicio: manifest («${m.short_name}», ${m.display}, ${m.start_url}) e íconos (${icons.filter(Boolean).length}/${icons.length} + apple-touch-icon ${apple.status})`;
  } catch (e) {
    return "❌ app de la pantalla de inicio: " + String(e.message || e).split("\n")[0];
  }
}

const CASES = [
  ["chromium", chromium, "v=threaded", UPLOAD_ZIP], // juego del usuario: sube el .zip y arranca desde OPFS
  ["chromium", chromium, "v=threaded&game=prueba"],
  ["chromium", chromium, "v=threaded&game=prueba&wasmmem=0"], // memoria del core (2 GB), para comparar si vuelve el cuelgue ocasional
  ["chromium", chromium, "v=unthreaded"],
  ["webkit", webkit, "v=threaded&opfs=0"], // el WebKit de Playwright en Linux no deja usar OPFS
  ["webkit", webkit, "v=unthreaded"],
].filter((c) => c.length < 4 || c[3]);
const results = [];
results.push(await manifestCheck());
for (const [bname, btype] of [["chromium", chromium], ["webkit", webkit]]) {
  const browser = await btype.launch();
  try {
    const page = await browser.newPage();
    await page.goto("http://localhost:8123/diag.html");
    await page.waitForSelector("#copy:not([disabled])", { timeout: 60000 });
    const rows = await page.evaluate(() => [...document.querySelectorAll("#results tr")].map((r) => r.innerText.replace(/\s+/g, " ")));
    console.log(`\n==================== diagnóstico ${bname} ====================\n` + rows.join("\n"));
    results.push(`diagnóstico ${bname}: ` + rows.filter((r) => /WebGL|OPFS|crossOrigin/.test(r)).join(" | "));
  } catch (e) {
    console.log(`diagnóstico ${bname} falló: ${e.message}`);
  } finally {
    await browser.close();
  }
}
for (const [bname, btype, query, upload] of CASES) {
  const name = `${bname} ${query}` + (upload ? " (subir .zip)" : "");
  console.log(`\n==================== ${name} ====================`);
  const t0 = Date.now();
  const browser = await btype.launch();
  const context = await browser.newContext({ viewport: { width: 926, height: 428 } });
  const checks = [];
  try {
    const a = await session(context, query, t0, "1ª", upload);
    checks.push(`${a.st.blueFraction > 0.2 ? "✅" : "❌"} dibuja (azul ${a.st.fondoAzul})`);
    checks.push(`${/\[juego\] Ruby 3\./.test(a.logs) ? "✅" : "❌"} Ruby 3`);
    checks.push(`${/\[juego\] FPS (5\d|6\d)/.test(a.logs) ? "✅" : "❌"} FPS≥50 (${(a.logs.match(/\[juego\] FPS [\d.]+/g) || ["?"]).pop()})`);
    checks.push(`${/Guardar partida: OK/.test(a.logs) ? "✅" : "❌"} menú → Guardar partida`);
    const loadBad = a.loadingSeen.filter((t) => !/^Cargando\.{1,3}$/.test(t));
    const loadOrder = a.loadingSeen.every((t, i) => !i || t.length === (a.loadingSeen[i - 1].length === 11 ? 9 : a.loadingSeen[i - 1].length + 1));
    checks.push(`${a.loadingSeen.length && !loadBad.length && loadOrder ? "✅" : "❌"} pantalla de carga: solo «Cargando.» «Cargando..» «Cargando...» en orden (${a.loadingSeen.length} cambios${loadBad.length ? " · otros textos: " + loadBad.slice(0, 3).join(" | ") : ""}${loadOrder ? "" : " · fuera de orden"})`);
    checks.push(`${a.hidden.startsWith("OK") ? "✅" : "❌"} menú del emulador: se abre con «Emulador» y manteniendo apretados los FPS 2 s, con «Salir del juego», y «Log» abre el log (${a.hidden})`);
    checks.push(`${a.pause === "OK" ? "✅" : "❌"} menú del emulador: el juego queda en pausa y sigue al cerrarlo (${a.pause})`);
    checks.push(`${a.copy.startsWith("✅") ? "✅" : "❌"} copiar log (${a.copy})`);
    checks.push(`${!a.ui.topbar.length && /^Emulador \d+ FPS/.test(a.ui.topText) ? "✅" : "❌"} barra de arriba: solo «Emulador» y FPS («${a.ui.topText}»${a.ui.topbar.length ? " · sobran " + a.ui.topbar.join(" ") : ""})`);
    checks.push(`${/\[anil-web\] compatibilidad v\d+ cargada/.test(a.logs) ? "✅" : "❌"} precarga zz-anil-web.rb`);
    checks.push(`${/Game\.ini vía Win32API: OK "Anil Web Prueba"/.test(a.logs) ? "✅" : "❌"} Win32API GetPrivateProfileString`);
    checks.push(`${/HTTPLite \(sin red\): ERROR AnilWeb::NoNetworkError/.test(a.logs) && /HTTPLite con rescue MKXPError: OK atrapado/.test(a.logs) ? "✅" : "❌"} HTTPLite falso (también lo atrapa \`rescue MKXPError\`)`);
    checks.push(`${/HTTPLite::JSON \(mkxp\.json con comentarios\): OK vsync=true/.test(a.logs) ? "✅" : "❌"} HTTPLite::JSON (${(a.logs.match(/HTTPLite::JSON \([^\n]*/) || ["?"])[0]})`);
    checks.push(`${/Datos grandes \(load_data\): OK/.test(a.logs) ? "✅" : "❌"} load_data grande, leído de una vez (${(a.logs.match(/Datos grandes[^\n]*/) || ["?"])[0]})`);
    checks.push(`${/Plugin online \(socket falso\): OK sin conexión como se esperaba/.test(a.logs) ? "✅" : "❌"} plugin con socket (falso, sin red)`);
    checks.push(`${/primer cuadro \([\d.]+ s desde la precarga; [1-9]\d* scripts/.test(a.logs) && !/\[anil-web\] »/.test(a.logs) ? "✅" : "❌"} seguimiento de la carga (${(a.logs.match(/primer cuadro \([^)]*\)/) || ["?"])[0]})`);
    checks.push(`${/caller con argumentos: OK da online\.rb/.test(a.logs) ? "✅" : "❌"} caller con argumentos (${(a.logs.match(/caller con argumentos: [^\n]*/) || ["?"])[0]})`);
    checks.push(`${/Espera sin cuadros \(System\.uptime\): OK/.test(a.logs) ? "✅" : "❌"} espera activa sin cuadros (${(a.logs.match(/Espera sin cuadros[^\n]*/) || ["?"])[0]})`);
    checks.push(`${/Hilo con sleep \(como Box Auto-Sort\): terminó/.test(a.logs) ? "✅" : "❌"} hilo con sleep (${(a.logs.match(/Hilo con sleep[^\n]*/) || ["?"])[0]})`);
    checks.push(`${/Cuadros por segundo \(syncToRefreshrate\): OK 60/.test(a.logs) && /\[anil-web\] cuadros por segundo: 60/.test(a.logs) ? "✅" : "❌"} 60 FPS como en escritorio (${(a.logs.match(/Cuadros por segundo \(sync[^\n]*/) || ["?"])[0]})`);
    checks.push(`${/Ruby 3\.1 \(File\.exists\?, Fixnum\): OK sí/.test(a.logs) && /Ruby 3\.1 en los scripts \(en la web se imita\): File\/Dir\.exists\? ← [^\n]*\[Prueba Online\]/.test(a.logs) ? "✅" : "❌"} funciones de Ruby 3.1 (File.exists?…)`);
    checks.push(`${/Botón ⏩ \(Input::L, turbo de Añil\): OK/.test(a.logs) ? "✅" : "❌"} botón ⏩ (turbo)`);
    checks.push(`${!a.ui.extra.length && a.ui.a === 68 && a.ui.b === 68 && !a.ui.bring ? "✅" : "❌"} botones: sin Correr ni respaldo arriba, A y B de 68 px (${a.ui.extra.length ? "sobran " + a.ui.extra.join(" ") + " · " : ""}A ${a.ui.a} · B ${a.ui.b}${a.ui.bring ? " · «Traer partidas» en el navegador" : ""})`);
    const teclas = ["A (Input::X)", "S (Input::Y)", "D (Input::Z)", "W (Input::R)"].filter((t) => !a.logs.includes(`Tecla ${t}: OK`));
    checks.push(`${teclas.length ? "❌" : "✅"} teclas [W] [A] [S] [D]${teclas.length ? " (faltan: " + teclas.join(", ") + ")" : ""}`);
    const mapa = [["B solo no abre el menú", /Mapa: B solo no abre el menú: OK/], ["«Menú» abre el menú", /Mapa: «Menú» abre el menú: OK/], ["B mantenido corre", /Mapa: B mantenido corre: OK/]];
    const mapaMal = mapa.filter(([, re]) => !re.test(a.logs)).map(([n]) => n);
    checks.push(`${mapaMal.length ? "❌" : "✅"} mapa: B solo no abre el menú, «Menú» sí, B mantenido corre${mapaMal.length ? " (falla: " + mapaMal.join(", ") + ")" : ""}`);
    checks.push(`${/Modo ahorro \(opción de la web\): OK 30 → 60/.test(a.logs) ? "✅" : "❌"} modo ahorro (${(a.logs.match(/Modo ahorro \(opción de la web\): [^\n]*/) || ["sin línea"])[0].slice(30, 90)})`);
    const perfil = a.logs.match(/\[anil-web\] mapa \(ms de Ruby por cuadro\)[^\n]*/);
    checks.push(`${perfil ? "✅" : "❌"} perfil del mapa${perfil ? " (" + perfil[0].slice(41, 150) + ")" : ""}`);
    // Tiles rápidos (sección 13): el .zip subido trae el TilemapRenderer oficial (lo baja el CI) y compara
    // el dibujo original con el rápido; el juego publicado no lo trae (no se publica nada de Essentials).
    const tiles = (a.logs.match(/Tiles rápidos: [^\n]*/) || ["Tiles rápidos: sin línea"])[0];
    const tilesOk = upload ? /Tiles rápidos: OK/.test(tiles) && /tiles: dibujo rápido activado/.test(a.logs) : /sin TilemapRenderer/.test(tiles);
    checks.push(`${tilesOk ? "✅" : "❌"} tiles rápidos (${tiles.slice(15, 230)})`);
    // Tirones (sección 14): el juego de prueba provoca uno con un load_data adentro y tiene que quedar anotado
    checks.push(`${/Tirones anotados: OK/.test(a.logs) && /tirón de \d+ ms en [^\n]*load_data 1 \(\d+ ms, último Data\/PluginScripts\.rxdata\)/.test(a.logs) ? "✅" : "❌"} tirones anotados (${(a.logs.match(/tirón de \d+ ms en [^\n]*PluginScripts[^\n]*/) || a.logs.match(/Tirones anotados: [^\n]*/) || ["?"])[0].slice(0, 200)})`);
    // Acompañante con turbo (sección 15): un paso que empieza y termina en un solo cuadro igual da la orden de seguir
    checks.push(`${/Acompañante con turbo: OK 1 orden por paso/.test(a.logs) && /acompañante: el jugador dio un paso entero en un solo cuadro/.test(a.logs) ? "✅" : "❌"} acompañante con turbo (${(a.logs.match(/Acompañante con turbo: [^\n]*/) || ["sin línea"])[0].slice(22, 100)})`);
    checks.push(`${/Graphics\.scale sin efecto: OK/.test(a.logs) ? "✅" : "❌"} Graphics.scale sin efecto (${(a.logs.match(/Graphics\.scale sin efecto: [^\n]*/) || ["?"])[0]})`);
    checks.push(`${/^\d+ FPS \/ 60$/.test(a.fps) && /\[anil-web\] FPS [\d.]+ \(objetivo 60\) · Ruby [\d.]+ ms/.test(a.logs) ? "✅" : "❌"} FPS en la barra («${a.fps}») y en el log (${(a.logs.match(/\[anil-web\] FPS [^\n]*/g) || ["?"]).pop().slice(10, 170)})`);
    checks.push(`${/require en los scripts: .*socket \(falsa\) ← \[Prueba Online\]/.test(a.logs) && /Win32API sin imitar: winmm\/midiOutGetNumDevs/.test(a.logs) ? "✅" : "❌"} revisión de scripts y plugins (${(a.logs.match(/scripts del juego: [^\n]*/) || ["?"])[0]})`);
    if (upload) checks.push(`${a.backup?.list && /anil-respaldo\.json/.test(a.backup.list) && /PruebaAnil\.rxdata/.test(a.backup.list) && /^anil-partida-\d{4}-\d\d-\d\d-\d{4}\.zip$/.test(a.backup.name) ? "✅" : "❌"} guardar partidas para la app, desde el Inicio (${a.backup?.name || a.backup?.error})`);
    if (upload) checks.push(`${/\[zip\] Copiado en/.test(a.logs) && /Contenido: \/anil\/opfs\/game\.mkxpz/.test(a.logs) ? "✅" : "❌"} .zip copiado a game.mkxpz y abierto desde OPFS`);
    if (upload) checks.push(`${/primer cuadro/.test(a.logs) ? "✅" : "❌"} indicador de carga (${(a.logs.match(/Carga: [^\n]*total [\d.]+ s\)/g) || ["?"]).pop()})`);
    if (a.mountStall) checks.push(a.mountStall);
    const b = await session(context, query, t0, "2ª", upload);
    if (b.mountStall) checks.push(b.mountStall + " (2ª)");
    checks.push(`${/\[juego\] Arranques: 2/.test(b.logs) ? "✅" : "❌"} persiste al recargar (${(b.logs.match(/\[juego\] Arranques: \d+/) || ["?"])[0]})`);
    checks.push(`${/Cargar partida|\[juego\] Leer: OK \(leído\)/.test(b.logs) ? "✅" : "❌"} lee la partida guardada`);
    if (upload && a.backup?.path) {
      const fresh = await browser.newContext({ viewport: { width: 926, height: 428 } });
      // Como la app de la pantalla de inicio del iPhone (navigator.standalone)
      await fresh.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true, configurable: true }));
      try {
        checks.push(...(await appSession(fresh, query, t0, upload, a.backup.path)));
      } finally {
        await fresh.close();
      }
    }
  } catch (e) {
    checks.push("❌ " + String(e.message || e).split("\n")[0]);
  } finally {
    await browser.close();
  }
  const line = `${checks.every((c) => c.startsWith("✅") || c.startsWith("⚠️")) ? "✅" : "❌"} ${name}: ${checks.join(" · ")}`;
  console.log("RESULTADO " + line);
  results.push(line);
}
if (BIG_ZIP) {
  console.log("\n==================== chromium v=threaded (juego grande) ====================");
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 926, height: 428 } });
  try {
    const line = await bigSession(context, Date.now());
    console.log("RESULTADO " + line);
    results.push(line);
  } finally {
    await browser.close();
  }
}
server.close();
console.log("\n==================== RESUMEN ====================\n" + results.join("\n"));
