/*
 * sam.animation
 * ---------------
 * Turns a photo or video into ASCII characters on a <canvas> and brings it to life
 * in a cinematic full-window scene: a camera pull-back reveal, breathing, swaying
 * hair, blinking eyes that follow your cursor (on photos or calibrated videos),
 * a drifting ASCII backdrop with a beam of light, film grain, a soft spotlight
 * under the cursor, click ripples, and live WebM export for videos.
 *
 * Plain JavaScript, no libraries, no build step. MIT licensed.
 * Copyright (c) 2026 Samarth Belkar (sam.animation)
 * Copyright (c) 2026 Animated ASCII Portrait contributors
 */
(() => {
  "use strict";

  // ---------- Settings you can tweak ----------
  // Light → dense. Plain keyboard characters, sorted by how much "ink" they use.
  const RAMP = "  .:-~=+*?!7%8@0";   // a space means "leave this spot black"
  const BG_RAMP = " .,:;~-";           // characters for the drifting backdrop
  const SCRAMBLE = "!<>-_\\/[]{}=+*^?#%@$&01";
  const FONT = "'Courier New', ui-monospace, Menlo, monospace";
  const CHAR_ASPECT = 0.6;             // monospace glyph width ÷ height
  const CHAR_SIZE = 9.5;               // character height in px: smaller = more detail
  const VIDEO_MAX_CELLS = 16500;       // caps grid density in video mode for smooth playback
  const REVEAL_SECONDS = 3.4;
  const VIDEO_REVEAL_SECONDS = 1.6;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const canvas = document.getElementById("portrait");
  const ctx = canvas.getContext("2d", { alpha: false });

  let settings = window.PORTRAIT_SETTINGS || {};
  let theme = localStorage.getItem("ascii-theme") || "dark"; // "dark" | "paper"
  const VIBES = ["original", "cyber", "matrix", "sunset", "mono"];
  const VIBE_LABELS = { original: "OG", cyber: "Cyber", matrix: "Matrix", sunset: "Sunset", mono: "Mono" };
  let vibe = VIBES.includes(localStorage.getItem("ascii-vibe")) ? localStorage.getItem("ascii-vibe") : "original";
  const SVG_MUTE = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
  const SVG_SOUND = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
  const SVG_FULL_ENTER = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>`;
  const SVG_FULL_EXIT = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>`;
  document.body.dataset.theme = theme;
  document.body.dataset.vibe = vibe;
  let mode = "none";       // "none" | "photo" | "video"
  let portraitMode = localStorage.getItem("ascii-portrait-mode") === "1";
  let rotation = 0;        // 0 | 90 | 180 | 270 degrees clockwise
  let srcCrop = { sx: 0, sy: 0, sw: 1, sh: 1, aspect: 1 };
  let image = null;
  let video = null;
  let currentObjectUrl = null;
  let videoCalibrated = false;
  let bgMode = "auto";     // "auto" (remove white/transparent backdrop) | "none" (full frame)
  let bgAutoDetected = false;
  let lastVideoTime = -1;
  let videoFrameDirty = false;
  let rvfcHandle = 0;

  let cells = [];          // every visible character of the portrait (photo) or pool (video)
  let grid = [];           // grid[row][col] -> cell or null
  let eyes = [];
  let cols = 0, rows = 0, cellW = 0, cellH = 0, offsetX = 0, offsetY = 0;
  let stage = { x: 0, y: 0, w: 0, h: 0 };   // the scene area (the whole window)
  let bg = { cols: 0, rows: 0, w: 0, h: 0, skip: null };
  let mouseRadius = 180;
  let grain = null;
  let cachedVig = null;
  let cachedVigKey = "";
  let startTime = performance.now();
  let lastFrameNow = startTime;
  let debug = false;
  const colorCache = new Map();
  let toastTimer = 0;
  let idleTimer = 0;
  let lastShownTime = "";
  let lastSeekVal = -1;

  // Smooth class-based visibility helper (replaces abrupt hidden toggles)
  const setShown = (el, show) => {
    if (!el) return;
    el.classList.toggle("is-hidden", !show);
    el.setAttribute("aria-hidden", show ? "false" : "true");
  };
  const isShown = (el) => Boolean(el && !el.classList.contains("is-hidden"));
  const smoothStepRate = (rate, dt) => 1 - Math.exp(-rate * dt);

  // Reusable offscreen buffer and typed arrays for fast per-frame video processing.
  const off = document.createElement("canvas");
  const octx = off.getContext("2d", { willReadFrequently: true });
  let lumBuf = new Float32Array(0);
  let satBuf = new Float32Array(0);
  let bgMask = new Uint8Array(0);
  let distBuf = new Float32Array(0);
  let edgeFadeBuf = new Float32Array(0);
  let bfsQueue = new Int32Array(0);
  let fillStack = new Int32Array(0);
  const hist = new Int32Array(256);
  let toneLo = 0, toneHi = 1, toneInitialized = false;
  let featherCells = 6;

  // Mouse: raw position, a smoothed position that glides after it, and a 0..1
  // "presence" that fades in and out so the effect never pops.
  const mouse = { x: 0, y: 0, sx: 0, sy: 0, active: false, presence: 0 };
  const gaze = { x: 0, y: 0 };
  const ripples = [];
  const dust = Array.from({ length: 90 }, () => ({
    x: Math.random(), y: Math.random(), s: 0.2 + Math.random() * 0.8, p: Math.random() * 6.28,
  }));

  // Video recording & audio state
  let recorder = null;
  let recChunks = [];
  let isSeeking = false;
  const savedVol = parseFloat(localStorage.getItem("ascii-volume"));
  let lastVolume = Number.isFinite(savedVol) ? Math.max(0.05, Math.min(1, savedVol)) : 1;

  // ---------- Helpers ----------
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const hash = (a, b, c = 0) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const formatTime = (sec) => {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, "0")}`;
  };
  const isVideoSrc = (src) =>
    /^data:video\//i.test(src) || /\.(mp4|webm|mov|m4v|ogv|ogg)(\?|#|$)/i.test(src);
  const isVideoFile = (file) =>
    Boolean(file && (file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(file.name || "")));
  const isImageFile = (file) =>
    Boolean(file && (file.type.startsWith("image/") || /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i.test(file.name || "")));

  const getSource = () => (mode === "video" ? video : mode === "photo" ? image : null);
  const getRawSourceSize = () => {
    if (mode === "video" && video && video.videoWidth > 0 && video.videoHeight > 0) {
      return { w: video.videoWidth, h: video.videoHeight };
    }
    if (mode === "photo" && image) return { w: image.width, h: image.height };
    return null;
  };
  const getSourceSize = () => {
    const raw = getRawSourceSize();
    if (!raw) return null;
    return rotation === 90 || rotation === 270 ? { w: raw.h, h: raw.w } : raw;
  };
  const rotateNorm = (x, y) => {
    if (rotation === 90) return [1 - y, x];
    if (rotation === 180) return [1 - x, 1 - y];
    if (rotation === 270) return [y, 1 - x];
    return [x, y];
  };
  const unrotateNorm = (x, y) => {
    if (rotation === 90) return [y, 1 - x];
    if (rotation === 180) return [1 - x, 1 - y];
    if (rotation === 270) return [1 - y, x];
    return [x, y];
  };
  // Draw region [sx,sy,sw,sh] of the rotated source into [dx,dy,dw,dh] on targetCtx.
  function drawSourceRegion(targetCtx, src, sx, sy, sw, sh, dx, dy, dw, dh) {
    const raw = getRawSourceSize();
    if (!raw || !src) return;
    if (rotation === 0) {
      targetCtx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
      return;
    }
    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.rect(dx, dy, dw, dh);
    targetCtx.clip();
    const scaleX = dw / sw, scaleY = dh / sh;
    targetCtx.translate(dx - sx * scaleX, dy - sy * scaleY);
    targetCtx.scale(scaleX, scaleY);
    if (rotation === 90) {
      targetCtx.translate(raw.h, 0);
      targetCtx.rotate(Math.PI / 2);
    } else if (rotation === 180) {
      targetCtx.translate(raw.w, raw.h);
      targetCtx.rotate(Math.PI);
    } else if (rotation === 270) {
      targetCtx.translate(0, raw.w);
      targetCtx.rotate(-Math.PI / 2);
    }
    targetCtx.drawImage(src, 0, 0, raw.w, raw.h);
    targetCtx.restore();
  }

  // Is point (x, y) inside the polygon [[x, y], ...]?
  const pointInPoly = (x, y, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };

  function ensureBuffers(count) {
    if (lumBuf.length < count) {
      lumBuf = new Float32Array(count);
      bgMask = new Uint8Array(count);
      distBuf = new Float32Array(count);
      edgeFadeBuf = new Float32Array(count);
      bfsQueue = new Int32Array(count);
      fillStack = new Int32Array(count * 2);
    }
    const satSize = (rows + 1) * (cols + 1);
    if (satBuf.length < satSize) satBuf = new Float32Array(satSize);
  }

  function makeGrain() {
    grain = document.createElement("canvas");
    grain.width = grain.height = 160;
    const g = grain.getContext("2d");
    const img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    grain = ctx.createPattern(grain, "repeat");
  }

  // Convert luminance + RGB into the cell's character & display color for the active theme.
  function styleCell(cell) {
    const { lum, R, G, B } = cell;
    const dark = theme === "dark";
    const n = clamp(((dark ? lum : 1 - lum) - 0.04) / 0.92, 0, 1);
    const focusScale = portraitMode && cell.focus !== undefined ? (0.36 + 0.64 * cell.focus) : 1;
    const ink = (0.2 + 0.8 * Math.pow(n, 0.85)) * (0.45 + 0.55 * cell.fade) * focusScale;
    cell.ink = ink;
    cell.ch = cell.wisp || RAMP[clamp(Math.round(ink * (RAMP.length - 1)), 0, RAMP.length - 1)];

    let r, g, b;
    if (vibe === "original") {
      const grey = (R + G + B) / 3, sat = 1.35;
      r = grey + (R - grey) * sat; g = grey + (G - grey) * sat; b = grey + (B - grey) * sat;
      const m = Math.max(r, g, b, 1);
      const value = dark ? 120 + ink * 135 : 110 - ink * 100;
      r = clamp((r / m) * value, 0, 255) | 0;
      g = clamp((g / m) * value, 0, 255) | 0;
      b = clamp((b / m) * value, 0, 255) | 0;
    } else if (vibe === "cyber") {
      // Electric magenta shadows -> indigo mid -> neon cyan highlights
      const t = dark ? ink : 1 - ink;
      if (dark) {
        r = 225 - t * 185; g = 60 + t * 175; b = 170 + t * 82;
      } else {
        r = 190 - t * 175; g = 25 + t * 120; b = 140 + t * 35;
      }
      r = clamp(r, 0, 255) | 0; g = clamp(g, 0, 255) | 0; b = clamp(b, 0, 255) | 0;
    } else if (vibe === "matrix") {
      // Iconic phosphor green
      const t = ink;
      if (dark) {
        r = t > 0.72 ? (t - 0.72) * 480 : 12;
        g = 85 + t * 170;
        b = t > 0.78 ? (t - 0.78) * 420 : 38 + t * 40;
      } else {
        r = 10 + (1 - t) * 40;
        g = 110 + (1 - t) * 65;
        b = 45 + (1 - t) * 35;
      }
      r = clamp(r, 0, 255) | 0; g = clamp(g, 0, 255) | 0; b = clamp(b, 0, 255) | 0;
    } else if (vibe === "sunset") {
      // Vaporwave plum -> coral -> warm gold
      const t = dark ? ink : 1 - ink;
      if (dark) {
        r = 140 + t * 115;
        g = 45 + t * t * 185;
        b = 210 - t * 135;
      } else {
        r = 115 + t * 115;
        g = 22 + t * 72;
        b = 145 - t * 115;
      }
      r = clamp(r, 0, 255) | 0; g = clamp(g, 0, 255) | 0; b = clamp(b, 0, 255) | 0;
    } else {
      // Editorial monochrome
      const v = dark ? (115 + ink * 140) | 0 : (115 - ink * 102) | 0;
      r = g = b = clamp(v, 0, 255);
    }
    const vIdx = VIBES.indexOf(vibe) + 1;
    const key = (vIdx << 18) | ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let col = colorCache.get(key);
    if (!col) {
      col = `rgb(${r & 252},${g & 252},${b & 252})`;
      if (colorCache.size < 16384) colorCache.set(key, col);
    }
    cell.color = col;
  }

  // Compute summed-area table over lumBuf for O(1) localMean queries.
  function buildSat() {
    const sw = cols + 1;
    satBuf.fill(0, 0, (rows + 1) * sw);
    for (let r = 0; r < rows; r++) {
      let rowSum = 0;
      const rOff = r * cols;
      const curRow = (r + 1) * sw;
      const prevRow = r * sw;
      for (let c = 0; c < cols; c++) {
        rowSum += lumBuf[rOff + c];
        satBuf[curRow + c + 1] = satBuf[prevRow + c + 1] + rowSum;
      }
    }
  }

  function localMeanSat(c, r) {
    const sw = cols + 1;
    const x0 = Math.max(0, c - 4), x1 = Math.min(cols - 1, c + 4);
    const y0 = Math.max(0, r - 2), y1 = Math.min(rows - 1, r + 2);
    const sum =
      satBuf[(y1 + 1) * sw + (x1 + 1)] -
      satBuf[y0 * sw + (x1 + 1)] -
      satBuf[(y1 + 1) * sw + x0] +
      satBuf[y0 * sw + x0];
    return sum / ((x1 - x0 + 1) * (y1 - y0 + 1));
  }

  // Flood-fill transparent or near-white backdrop pixels connected to the border.
  function computeBgMask(px) {
    const total = cols * rows;
    bgMask.fill(0, 0, total);
    const isBackdrop = (idx) => {
      const j = idx * 4;
      if (px[j + 3] < 200) return true;
      const r = px[j], g = px[j + 1], b = px[j + 2];
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      return lumBuf[idx] > 0.8 && maxC - minC < 30;
    };
    let sp = 0;
    for (let c = 0; c < cols; c++) {
      fillStack[sp++] = c;
      fillStack[sp++] = (rows - 1) * cols + c;
    }
    for (let r = 1; r < rows - 1; r++) {
      fillStack[sp++] = r * cols;
      fillStack[sp++] = r * cols + (cols - 1);
    }
    while (sp > 0) {
      const idx = fillStack[--sp];
      if (bgMask[idx] || !isBackdrop(idx)) continue;
      bgMask[idx] = 1;
      const c = idx % cols, r = (idx / cols) | 0;
      if (c > 0 && !bgMask[idx - 1]) fillStack[sp++] = idx - 1;
      if (c < cols - 1 && !bgMask[idx + 1]) fillStack[sp++] = idx + 1;
      if (r > 0 && !bgMask[idx - cols]) fillStack[sp++] = idx - cols;
      if (r < rows - 1 && !bgMask[idx + cols]) fillStack[sp++] = idx + cols;
    }
  }

  function detectVideoBorderIsBackdrop(px) {
    let total = 0, bgHits = 0;
    const check = (idx) => {
      total++;
      const j = idx * 4;
      if (px[j + 3] < 200) { bgHits++; return; }
      const r = px[j], g = px[j + 1], b = px[j + 2];
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      if (lumBuf[idx] > 0.8 && maxC - minC < 30) bgHits++;
    };
    for (let c = 0; c < cols; c++) { check(c); check((rows - 1) * cols + c); }
    for (let r = 1; r < rows - 1; r++) { check(r * cols); check(r * cols + cols - 1); }
    return total > 0 && bgHits / total > 0.65;
  }

  // BFS distance from background/border for soft feathering.
  function computeFeatherDist(useBgMask) {
    const total = cols * rows;
    if (!useBgMask) return;
    distBuf.fill(featherCells, 0, total);
    let qHead = 0, qTail = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (bgMask[i]) { distBuf[i] = 0; bfsQueue[qTail++] = i; }
        else {
          const edge = Math.min(c + 1, cols - c, r + 1, rows - r);
          if (edge < featherCells) { distBuf[i] = edge; bfsQueue[qTail++] = i; }
        }
      }
    }
    while (qHead < qTail) {
      const i = bfsQueue[qHead++];
      const d = distBuf[i] + 1;
      if (d >= featherCells) continue;
      const c = i % cols, r = (i / cols) | 0;
      if (c > 0 && distBuf[i - 1] > d) { distBuf[i - 1] = d; bfsQueue[qTail++] = i - 1; }
      if (c < cols - 1 && distBuf[i + 1] > d) { distBuf[i + 1] = d; bfsQueue[qTail++] = i + 1; }
      if (r > 0 && distBuf[i - cols] > d) { distBuf[i - cols] = d; bfsQueue[qTail++] = i - cols; }
      if (r < rows - 1 && distBuf[i + cols] > d) { distBuf[i + cols] = d; bfsQueue[qTail++] = i + cols; }
    }
  }

  function updateBackdropSkip() {
    if (!bg.cols || !bg.rows) return;
    if (!bg.skip || bg.skip.length !== bg.cols * bg.rows) {
      bg.skip = new Uint8Array(bg.cols * bg.rows);
    } else {
      bg.skip.fill(0);
    }
    for (let r = 0; r < bg.rows; r++) {
      for (let c = 0; c < bg.cols; c++) {
        const gc = Math.floor((stage.x + (c + 0.5) * bg.w - offsetX) / cellW);
        const gr = Math.floor((stage.y + (r + 0.5) * bg.h - offsetY) / cellH);
        const cell = grid[gr]?.[gc];
        if (cell && cell.visible !== false) bg.skip[r * bg.cols + c] = 1;
      }
    }
  }

  // Compute 9:16 vertical crop when Portrait mode is active, or full source otherwise.
  function computeCrop(size) {
    if (!portraitMode) {
      return { sx: 0, sy: 0, sw: size.w, sh: size.h, aspect: size.w / size.h };
    }
    const targetAspect = 9 / 16;
    const fullAspect = size.w / size.h;
    const hasFaceFocus = settings.face && (mode === "photo" || videoCalibrated);
    const [rfx, rfy] = hasFaceFocus ? rotateNorm(settings.face.x, settings.face.y) : [0.5, 0.44];
    const fx = clamp(rfx, 0, 1);
    const fy = clamp(rfy, 0, 1);
    if (fullAspect > targetAspect) {
      const sh = size.h;
      const sw = Math.max(1, Math.round(sh * targetAspect));
      const sx = clamp(Math.round(fx * size.w - sw / 2), 0, Math.max(0, size.w - sw));
      return { sx, sy: 0, sw, sh, aspect: sw / sh };
    }
    const sw = size.w;
    const sh = Math.max(1, Math.round(sw / targetAspect));
    const sy = clamp(Math.round(fy * size.h - sh / 2), 0, Math.max(0, size.h - sh));
    return { sx: 0, sy, sw, sh, aspect: sw / sh };
  }
  const toCropCoord = (nx, ny, size) => {
    const [rx, ry] = rotateNorm(nx, ny);
    return [
      (rx * size.w - srcCrop.sx) / srcCrop.sw,
      (ry * size.h - srcCrop.sy) / srcCrop.sh,
    ];
  };
  const fromCropCoord = (cx, cy, size) => {
    const rx = (srcCrop.sx + cx * srcCrop.sw) / size.w;
    const ry = (srcCrop.sy + cy * srcCrop.sh) / size.h;
    return unrotateNorm(rx, ry);
  };
  const cropFaceSettings = (size) => {
    const f = settings.face || { x: 0.5, y: 0.35, w: 0.22, h: 0.28 };
    const [fx, fy] = toCropCoord(f.x, f.y, size);
    const quarter = rotation === 90 || rotation === 270;
    const fw = quarter ? f.h : f.w;
    const fh = quarter ? f.w : f.h;
    return {
      x: fx,
      y: fy,
      w: (fw * size.w) / srcCrop.sw,
      h: (fh * size.h) / srcCrop.sh,
    };
  };
  const subjectFocus = (u, v, fcx, fcy, rw, rh) =>
    1 - smooth(0.62, 1.38, Math.hypot((u - fcx) / rw, (v - fcy) / rh));

  // ---------- Layout: the portrait/video framed inside the window ----------
  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stage = { x: 0, y: 0, w: W, h: H };

    const size = getSourceSize();
    if (!size) return;

    srcCrop = computeCrop(size);
    const imgAspect = srcCrop.aspect;
    const isVideo = mode === "video";
    let portraitH;
    if (portraitMode) {
      const availH = Math.max(220, stage.h - (isVideo ? 130 : 90));
      portraitH = Math.min(availH, (stage.w * 0.9) / imgAspect);
      rows = clamp(Math.round(portraitH / CHAR_SIZE), 40, isVideo ? 108 : 130);
      cols = Math.max(30, Math.round((rows * imgAspect) / CHAR_ASPECT));
    } else if (isVideo) {
      const availH = Math.max(200, stage.h - 24);
      portraitH = Math.min(availH * 0.94, (stage.w * 0.96) / imgAspect);
      rows = clamp(Math.round(portraitH / CHAR_SIZE), 32, 110);
      cols = Math.round((rows * imgAspect) / CHAR_ASPECT);
      if (rows * cols > VIDEO_MAX_CELLS) {
        const scale = Math.sqrt(VIDEO_MAX_CELLS / (rows * cols));
        rows = Math.max(28, Math.round(rows * scale));
        cols = Math.max(40, Math.round((rows * imgAspect) / CHAR_ASPECT));
      }
    } else {
      portraitH = W >= H
        ? Math.min(stage.h * (imgAspect > 1 ? 1.0 : 1.1), (stage.w * 0.98) / imgAspect)
        : Math.min(stage.h * 0.9, (stage.w * 0.96) / imgAspect);
      rows = clamp(Math.round(portraitH / CHAR_SIZE), 40, 130);
      cols = Math.round((rows * imgAspect) / CHAR_ASPECT);
    }

    cellH = portraitH / rows;
    cellW = cellH * CHAR_ASPECT;
    offsetX = stage.x + (stage.w - cols * cellW) / 2;
    offsetY = portraitMode
      ? stage.y + (stage.h - rows * cellH) / 2 + (isVideo ? -6 : 6)
      : isVideo
        ? stage.y + (stage.h - rows * cellH) / 2 - 12
        : (W >= H ? stage.y + stage.h * 0.04 : stage.y + (stage.h - rows * cellH) / 2);
    mouseRadius = Math.max(100, stage.h * 0.16);

    off.width = cols;
    off.height = rows;
    octx.imageSmoothingQuality = isVideo ? "medium" : "high";

    ensureBuffers(cols * rows);
    featherCells = Math.max(2, Math.round((isVideo ? 36 : 60) / cellH));

    // Precompute edge fade for full-frame video mode.
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const edge = Math.min(c + 1, cols - c, r + 1, rows - r);
        edgeFadeBuf[r * cols + c] = smooth(0, featherCells, edge);
      }
    }

    // Backdrop grid dimensions
    bg.h = cellH * 2;
    bg.w = bg.h * CHAR_ASPECT;
    bg.cols = Math.ceil(stage.w / bg.w);
    bg.rows = Math.ceil(stage.h / bg.h);

    if (isVideo) {
      buildVideoPool();
      toneInitialized = false;
      lastVideoTime = -1;
      videoFrameDirty = true;
      processVideoFrame(true);
      if (!grain) makeGrain();
    } else {
      buildPhoto();
    }
  }

  function buildPhoto() {
    const size = getSourceSize();
    octx.clearRect(0, 0, cols, rows);
    drawSourceRegion(octx, image, srcCrop.sx, srcCrop.sy, srcCrop.sw, srcCrop.sh, 0, 0, cols, rows);
    const px = octx.getImageData(0, 0, cols, rows).data;
    const total = cols * rows;
    for (let i = 0; i < total; i++) {
      const j = i * 4;
      lumBuf[i] = (0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]) / 255;
    }
    buildSat();
    computeBgMask(px);
    const bgAt = (c, r) => c < 0 || r < 0 || c >= cols || r >= rows ? r < rows : bgMask[r * cols + c];

    const hand = settings.hand && settings.hand.length > 2
      ? settings.hand.map(([x, y]) => toCropCoord(x, y, size))
      : null;
    const bodyPolys = (settings.body || []).map((poly) => poly.map(([x, y]) => toCropCoord(x, y, size)));
    const fingers = (settings.fingers || []).map((line) => line.map(([x, y]) => {
      const [cx, cy] = toCropCoord(x, y, size);
      return [cx * cols, cy * rows];
    }));
    const distToLine = (c, r, pts) => {
      let best = 1e9, bestU = 0, totalLen = 0, run = 0;
      for (let i = 1; i < pts.length; i++) totalLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy, len = Math.sqrt(len2);
        const k = clamp(((c - ax) * dx + (r - ay) * dy) / len2, 0, 1);
        const d = Math.hypot((ax + dx * k - c) * CHAR_ASPECT, ay + dy * k - r);
        if (d < best) { best = d; bestU = (run + k * len) / totalLen; }
        run += len;
      }
      return [best, bestU];
    };

    const face = cropFaceSettings(size);
    const fcx = face.x * cols, fcy = face.y * rows;
    const focX = settings.eyes?.length ? face.x : 0.5;
    const focY = settings.eyes?.length ? face.y + 0.06 : 0.45;
    cells = [];
    grid = Array.from({ length: rows }, () => new Array(cols).fill(null));

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const i = idx * 4;
        if (bgAt(c, r) || bgAt(c - 1, r) || bgAt(c + 1, r) || bgAt(c, r - 1) || bgAt(c, r + 1)) continue;
        const R = px[i], G = px[i + 1], B = px[i + 2];
        const base = lumBuf[idx];
        const detail = base - localMeanSat(c, r);
        const u = c / cols, v = r / rows;
        const inHand = hand && pointInPoly(u, v, hand);
        const lum = clamp(base + detail * 1.6, 0, 1);

        const cell = { c, r, R, G, B, lum, visible: true, focus: subjectFocus(u, v, focX, focY, 0.46, 0.58) };
        const fd = Math.hypot((c - fcx) / Math.max(1, face.w * cols), (r - fcy) / Math.max(1, face.h * rows));
        const onBody = bodyPolys.some((poly) => pointInPoly(u, v, poly));
        cell.hair = fd > 1 && lum < 0.33 && !onBody ? clamp((fd - 1) * 1.4, 0, 1) * smooth(fcy - face.h * rows, rows * 0.7, r) : 0;
        cell.body = v;
        cell.delay = 0.4 + clamp(fd / 3.2, 0, 1) * (REVEAL_SECONDS - 1.2) + hash(c, r) * 0.6;
        cell.seed = hash(r, c, 7);
        if (inHand && fingers.length) {
          let d1 = 1e9, d2 = 1e9, best = -1, along = 0;
          fingers.forEach((line, fi) => {
            const [d, u] = distToLine(c, r, line);
            if (d < d1) { d2 = d1; d1 = d; best = fi; along = u; } else if (d < d2) d2 = d;
          });
          if (d1 < 2.2) {
            cell.finger = best;
            cell.along = along;
            cell.crease = d2 - d1 < 0.6;
            cell.core = d1 < 0.7;
          }
        }
        if (cell.hair) {
          const strand = Math.floor((c + Math.sin(r * 0.08) * 2.5) / 1.5);
          cell.sPhase = hash(strand, 1) * 6.283;
          cell.sSpeed = 0.6 + hash(strand, 2) * 0.8;
          cell.strand = strand;
          cell.windSide = smooth(face.x - 0.05, face.x + 0.3, c / cols);
        }
        cells.push(cell);
        grid[r][c] = cell;
      }
    }

    updateBackdropSkip();

    // Stretch tones using a fast 256-bin histogram (3rd to 97th percentile).
    hist.fill(0);
    for (const k of cells) hist[clamp(Math.round(k.lum * 255), 0, 255)]++;
    const [lo, hi] = histPercentiles(cells.length);
    for (const k of cells) if (!k.hand) k.lum = clamp((k.lum - lo) / (hi - lo || 1), 0, 1);

    computeFeatherDist(true);
    for (const k of cells) {
      const f = smooth(0, featherCells, distBuf[k.r * cols + k.c]);
      k.fade = f;
      if (k.hair) {
        const loose = f < 0.9;
        const active = hash(k.strand, 4) > 0.75 || (loose && hash(k.strand, 5) > 0.4);
        k.sAmp = active ? (0.6 + hash(k.strand, 3) * 0.9) * (0.3 + 0.7 * k.windSide) : 0.08;
      }
    }

    addFlyaways();
    applyTheme();
    buildEyes();
  }

  function histPercentiles(count) {
    if (count <= 0) return [0, 1];
    const loTarget = Math.floor(count * 0.03);
    const hiTarget = Math.floor(count * 0.97);
    let acc = 0, lo = 0, hi = 255, gotLo = false;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (!gotLo && acc >= loTarget) { lo = i; gotLo = true; }
      if (acc >= hiTarget) { hi = i; break; }
    }
    return [lo / 255, hi / 255];
  }

  function buildVideoPool() {
    const size = getSourceSize();
    const face = cropFaceSettings(size);
    const fcx = face.x * cols, fcy = face.y * rows;
    const focX = videoCalibrated ? face.x : 0.5;
    const focY = videoCalibrated ? face.y + 0.06 : 0.45;
    const bodyPolys = (settings.body || []).map((poly) => poly.map(([x, y]) => toCropCoord(x, y, size)));
    const cx = cols * 0.5, cy = rows * 0.5;
    cells = [];
    grid = Array.from({ length: rows }, () => new Array(cols).fill(null));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u = c / cols, v = r / rows;
        const fd = Math.hypot((c - fcx) / Math.max(1, face.w * cols), (r - fcy) / Math.max(1, face.h * rows));
        const cd = Math.hypot((c - cx) / (cols * 0.5), (r - cy) / (rows * 0.5));
        const strand = Math.floor((c + Math.sin(r * 0.08) * 2.5) / 1.5);
        const windSide = smooth(face.x - 0.05, face.x + 0.3, u);
        const cell = {
          c, r, R: 0, G: 0, B: 0, lum: 0, fade: 1, ink: 0, ch: " ", color: "#000",
          visible: false,
          focus: subjectFocus(u, v, focX, focY, 0.46, 0.58),
          body: v,
          fd,
          onBody: bodyPolys.some((poly) => pointInPoly(u, v, poly)),
          hair: 0,
          strand,
          sPhase: hash(strand, 1) * 6.283,
          sSpeed: 0.6 + hash(strand, 2) * 0.8,
          sAmp: 0,
          windSide,
          delay: 0.15 + clamp((videoCalibrated ? fd / 3.2 : cd / 1.4), 0, 1) * (VIDEO_REVEAL_SECONDS - 0.45) + hash(c, r) * 0.3,
          seed: hash(r, c, 7),
        };
        cells.push(cell);
        grid[r][c] = cell;
      }
    }
    buildEyes();
    updateBackdropSkip();
  }

  function processVideoFrame(force = false) {
    if (mode !== "video" || !video || video.readyState < 2 || video.videoWidth === 0 || !cells.length) return;
    if (!force && !videoFrameDirty && video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    videoFrameDirty = false;

    octx.clearRect(0, 0, cols, rows);
    drawSourceRegion(octx, video, srcCrop.sx, srcCrop.sy, srcCrop.sw, srcCrop.sh, 0, 0, cols, rows);
    const px = octx.getImageData(0, 0, cols, rows).data;
    const total = cols * rows;

    for (let i = 0; i < total; i++) {
      const j = i * 4;
      lumBuf[i] = (0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]) / 255;
    }

    if (!bgAutoDetected) {
      bgAutoDetected = true;
      bgMode = detectVideoBorderIsBackdrop(px) ? "auto" : "none";
      updateBgButton();
    }

    const useCutout = bgMode === "auto";
    if (useCutout) {
      computeBgMask(px);
      computeFeatherDist(true);
    }
    buildSat();
    hist.fill(0);

    const bgAt = (c, r) => c < 0 || r < 0 || c >= cols || r >= rows ? r < rows : bgMask[r * cols + c];
    let visibleCount = 0;

    for (let r = 0; r < rows; r++) {
      const rOff = r * cols;
      for (let c = 0; c < cols; c++) {
        const idx = rOff + c;
        const cell = cells[idx];
        if (useCutout && (bgAt(c, r) || bgAt(c - 1, r) || bgAt(c + 1, r) || bgAt(c, r - 1) || bgAt(c, r + 1))) {
          cell.visible = false;
          continue;
        }
        const j = idx * 4;
        const base = lumBuf[idx];
        const detail = base - localMeanSat(c, r);
        const lum = clamp(base + detail * 1.4, 0, 1);
        cell.visible = true;
        cell.R = px[j];
        cell.G = px[j + 1];
        cell.B = px[j + 2];
        cell.lum = lum;
        cell.fade = useCutout ? smooth(0, featherCells, distBuf[idx]) : edgeFadeBuf[idx];
        hist[clamp(Math.round(lum * 255), 0, 255)]++;
        visibleCount++;
      }
    }

    const [lo, hi] = histPercentiles(visibleCount);
    if (!toneInitialized) {
      toneLo = lo;
      toneHi = hi;
      toneInitialized = true;
    } else {
      toneLo += (lo - toneLo) * 0.18;
      toneHi += (hi - toneHi) * 0.18;
    }
    const span = Math.max(0.18, toneHi - toneLo);
    const face = settings.face || { x: 0.5, y: 0.45, w: 0.22, h: 0.28 };
    const fcy = face.y * rows;

    for (let i = 0; i < total; i++) {
      const cell = cells[i];
      if (!cell.visible) continue;
      cell.lum = clamp((cell.lum - toneLo) / span, 0, 1);
      if (videoCalibrated) {
        const h = cell.fd > 1 && cell.lum < 0.33 && !cell.onBody
          ? clamp((cell.fd - 1) * 1.4, 0, 1) * smooth(fcy - face.h * rows, rows * 0.7, cell.r)
          : 0;
        cell.hair = h;
        if (h) {
          const loose = cell.fade < 0.9;
          const active = hash(cell.strand, 4) > 0.75 || (loose && hash(cell.strand, 5) > 0.4);
          cell.sAmp = active ? (0.6 + hash(cell.strand, 3) * 0.9) * (0.3 + 0.7 * cell.windSide) : 0.08;
        }
      } else {
        cell.hair = 0;
      }
      styleCell(cell);
    }

    if (useCutout) updateBackdropSkip();
    else if (force) updateBackdropSkip();
  }

  // Flyaway hairs (photo mode): thin strands that reach out over the white background.
  function addFlyaways() {
    const SUB = 4, w = cols * SUB, h = rows * SUB;
    const hi = document.createElement("canvas");
    hi.width = w; hi.height = h;
    const hctx = hi.getContext("2d", { willReadFrequently: true });
    drawSourceRegion(hctx, image, srcCrop.sx, srcCrop.sy, srcCrop.sw, srcCrop.sh, 0, 0, w, h);
    const d = hctx.getImageData(0, 0, w, h).data;
    const dark = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const j = i * 4;
      if (d[j + 3] < 128) continue;
      if ((0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]) / 255 < 0.8) dark[i] = 1;
    }
    const face = settings.face || { x: 0.5 };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c]) continue;
        let touching = false;
        for (let y = r - 1; y <= r + 1 && !touching; y++) {
          for (let x = c - 1; x <= c + 1; x++) {
            if (grid[y]?.[x]) { touching = true; break; }
          }
        }
        if (touching) continue;
        let n = 0, R = 0, G = 0, B = 0;
        for (let y = r * SUB; y < (r + 1) * SUB; y++) {
          for (let x = c * SUB; x < (c + 1) * SUB; x++) {
            const i = y * w + x;
            if (dark[i]) { n++; R += d[i * 4]; G += d[i * 4 + 1]; B += d[i * 4 + 2]; }
          }
        }
        const cover = n / (SUB * SUB);
        if (cover < 0.06 || cover > 0.55) continue;
        let m = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
        for (let y = (r - 1) * SUB; y < (r + 2) * SUB; y++) {
          for (let x = (c - 1) * SUB; x < (c + 2) * SUB; x++) {
            if (x < 0 || y < 0 || x >= w || y >= h || !dark[y * w + x]) continue;
            const X = x * CHAR_ASPECT, Y = y;
            m++; sx += X; sy += Y; sxx += X * X; syy += Y * Y; sxy += X * Y;
          }
        }
        const mx = sx / m, my = sy / m;
        const cxx = sxx / m - mx * mx, cyy = syy / m - my * my, cxy = sxy / m - mx * my;
        const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
        const spread = Math.sqrt((cxx - cyy) ** 2 + 4 * cxy * cxy) / (cxx + cyy + 1e-6);
        let ch = "~";
        if (spread > 0.35) {
          const a = ((angle % Math.PI) + Math.PI) % Math.PI;
          ch = a < Math.PI / 8 || a > (7 * Math.PI) / 8 ? "-" : a < (3 * Math.PI) / 8 ? "\\" : a < (5 * Math.PI) / 8 ? "|" : "/";
        }
        const strand = Math.floor((c + Math.sin(r * 0.08) * 2.5) / 1.5);
        cells.push({
          c, r, R: R / n, G: G / n, B: B / n, lum: 0.3, wisp: ch, visible: true,
          fade: clamp(cover * 2.2, 0.25, 0.85),
          hair: 1, strand, body: r / rows,
          sPhase: hash(strand, 1) * 6.283, sSpeed: 0.6 + hash(strand, 2) * 0.8,
          sAmp: (0.7 + hash(strand, 3) * 0.8) * (0.4 + 0.6 * smooth(face.x - 0.05, face.x + 0.3, c / cols)),
          delay: 0.4 + (REVEAL_SECONDS - 1.2) + hash(c, r) * 0.6, seed: hash(r, c, 7),
        });
      }
    }
  }

  // Character + colour for every cell depend on the theme & vibe preset.
  function applyTheme() {
    document.body.dataset.theme = theme;
    document.body.dataset.vibe = vibe;
    const themeLbl = document.getElementById("hud-theme-label");
    if (themeLbl) themeLbl.textContent = theme === "dark" ? "dark" : "paper";
    for (const cell of cells) {
      if (cell.visible === false) continue;
      styleCell(cell);
    }
    makeGrain();
    if (typeof isShown === "function" && typeof codeModal !== "undefined" && isShown(codeModal)) {
      renderCodeModal();
    }
  }

  // Collect the cells inside each eye so we can blink and move the pupils.
  function buildEyes() {
    const size = getSourceSize();
    if (!size) { eyes = []; return; }
    const quarter = rotation === 90 || rotation === 270;
    eyes = (settings.eyes || []).map((e) => {
      const [nx, ny] = toCropCoord(e.x, e.y, size);
      const cx = nx * cols, cy = ny * rows;
      const ew = quarter ? e.h : e.w;
      const eh = quarter ? e.w : e.h;
      const rx = ((ew * size.w) / srcCrop.sw) * cols / 2;
      const ry = Math.max(((eh * size.h) / srcCrop.sh) * rows / 2, 1.5);
      const list = [];
      for (let r = Math.floor(cy - ry); r <= Math.ceil(cy + ry); r++) {
        for (let c = Math.floor(cx - rx); c <= Math.ceil(cx + rx); c++) {
          const cell = grid[r] && grid[r][c];
          if (!cell) continue;
          const u = (c - cx) / rx, v = (r - cy) / ry;
          if (u * u + v * v <= 1) { cell.eye = { u, v }; list.push(cell); }
        }
      }
      const lid = grid[Math.round(cy - ry - 1.5)]?.[Math.round(cx)] || list[0];
      for (const cell of list) cell.eye.lid = lid;
      return { cells: list, cx, cy, rx, ry };
    });
  }

  // 0 = open, 1 = closed. Blinks every few seconds, sometimes twice.
  function blinkAmount(t) {
    const period = 4.2;
    const n = Math.floor(t / period);
    const local = t - n * period - hash(n, 3) * 1.5;
    const one = (x) => (x > 0 && x < 0.22 ? Math.sin((x / 0.22) * Math.PI) : 0);
    return Math.max(one(local), hash(n, 9) > 0.7 ? one(local - 0.3) : 0);
  }

  // ---------- Draw one frame ----------
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = clamp((now - lastFrameNow) / 1000, 0.001, 0.05);
    lastFrameNow = now;
    const W = window.innerWidth, H = window.innerHeight;
    const t = (now - startTime) / 1000;
    const motion = calib && !calib.done ? 0 : reduceMotion ? 0.2 : 1;
    const dark = theme === "dark";
    const S = stage;
    const isVideo = mode === "video";
    const usePortraitRig = mode === "photo" || (isVideo && videoCalibrated);

    if (isVideo) {
      processVideoFrame(false);
      updateVideoTimeline();
    }

    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.rect(S.x, S.y, S.w, S.h); ctx.clip();
    ctx.fillStyle = dark ? "#050505" : "#f2f2f2";
    ctx.fillRect(S.x, S.y, S.w, S.h);
    if (!cells.length) { ctx.restore(); return; }

    const mouseLerp = smoothStepRate(10, dt);
    const presLerp = smoothStepRate(5, dt);
    mouse.sx += (mouse.x - mouse.sx) * mouseLerp;
    mouse.sy += (mouse.y - mouse.sy) * mouseLerp;
    mouse.presence += ((mouse.active ? 1 : 0) - mouse.presence) * presLerp;

    drawBackdrop(t, motion, dark);

    // Camera: pull-back reveal, then gentle drift.
    const revealDur = isVideo ? VIDEO_REVEAL_SECONDS : REVEAL_SECONDS;
    const face = settings.face || { x: 0.5, y: 0.35 };
    const focusX = usePortraitRig ? face.x : 0.5;
    const focusY = usePortraitRig ? face.y : 0.5;
    const eyeY = usePortraitRig && eyes.length ? eyes[0].cy / rows : focusY;
    const intro = easeOut(t / (revealDur + (isVideo ? 0.9 : 1.6)));
    const fx = offsetX + focusX * cols * cellW;
    const fy = offsetY + (eyeY + (focusY - eyeY) * intro) * rows * cellH;
    const zoomAmount = isVideo ? 0.38 : 0.9;
    const driftScale = isVideo ? 0.35 : 1;
    const zoom = (1 + (1 - intro) * zoomAmount * motion) *
                 (1 + motion * (isVideo ? 0.02 : 0.05) * smooth(revealDur, revealDur + 5, t) * (0.5 - 0.5 * Math.cos(t * 0.14)));
    const driftX = Math.sin(t * 0.21) * 8 * driftScale * motion;
    const driftY = Math.cos(t * 0.17) * 5 * driftScale * motion;
    const breathe = usePortraitRig ? Math.sin(t * 1.25) * motion : 0;

    ctx.save();
    ctx.translate(fx + driftX, fy + driftY);
    ctx.scale(zoom, zoom);
    ctx.translate(-fx, -fy);

    const toWorld = (sx, sy) => [(sx - fx - driftX) / zoom + fx, (sy - fy - driftY) / zoom + fy];
    const [mx, my] = toWorld(mouse.sx, mouse.sy);
    const R = mouseRadius / zoom, pres = mouse.presence;

    if (pres > 0.01) {
      const spot = ctx.createRadialGradient(mx, my, 0, mx, my, R * 1.3);
      spot.addColorStop(0, dark ? `rgba(255,255,255,${0.12 * pres})` : `rgba(255,255,255,${0.5 * pres})`);
      spot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = spot;
      ctx.fillRect(mx - R * 1.3, my - R * 1.3, R * 2.6, R * 2.6);
    }

    const eyeMidX = offsetX + (eyes.length ? eyes.reduce((s, e) => s + e.cx, 0) / eyes.length : 0) * cellW;
    const eyeMidY = offsetY + (eyes.length ? eyes[0].cy : 0) * cellH;
    const wanderX = Math.sin(t * 0.4) * 0.4, wanderY = Math.sin(t * 0.3) * 0.2;
    const targetX = wanderX + (clamp((mx - eyeMidX) / 300, -1, 1) - wanderX) * pres;
    const targetY = wanderY + (clamp((my - eyeMidY) / 300, -1, 1) - wanderY) * pres;
    const gazeLerp = smoothStepRate(6, dt);
    gaze.x += (targetX - gaze.x) * gazeLerp; gaze.y += (targetY - gaze.y) * gazeLerp;
    const blink = usePortraitRig ? blinkAmount(t) : 0;
    const wind = settings.wind || { x: 1, y: 0 };
    const chestX = offsetX + cols * cellW * 0.5;

    for (let i = ripples.length - 1; i >= 0; i--) if (t - ripples[i].t > 2.5) ripples.splice(i, 1);
    const rippleWorld = ripples.map((rp) => { const [x, y] = toWorld(rp.x, rp.y); return { x, y, age: t - rp.t }; });

    ctx.font = `bold ${cellH * 1.1}px ${FONT}`;
    ctx.textBaseline = "top";
    let lastColor = "", lastAlpha = -1;
    const glowing = [];
    const revealSpan = isVideo ? 0.5 : 0.7;

    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (cell.visible === false) continue;

      const p = (t - cell.delay) / revealSpan;
      if (p <= 0) continue;
      let ch = cell.ch, color = cell.color, alpha = cell.fade;
      if (portraitMode && cell.focus !== undefined) alpha *= (0.34 + 0.66 * cell.focus);
      if (p < 1) {
        alpha *= p;
        ch = SCRAMBLE[(Math.floor(t * 30 + cell.seed * 100)) % SCRAMBLE.length];
      }

      let x = offsetX + cell.c * cellW;
      let y = offsetY + cell.r * cellH;
      let glow = 0;

      if (usePortraitRig) {
        const lower = smooth(0.45, 1, cell.body);
        y -= breathe * 3.2 * lower;
        x += (x - chestX) * 0.006 * breathe * lower + Math.sin(t * 0.55) * 1.6 * lower * motion;

        if (cell.hair) {
          const w = cell.hair * motion * cell.sAmp;
          const sp = cell.sSpeed, ph = cell.sPhase;
          const gust = Math.pow(0.5 + 0.5 * Math.sin(t * sp + ph - cell.r * 0.09), 2);
          const flutter = Math.sin(t * sp * 3.1 + cell.r * 0.35 + ph * 2) * 0.25;
          x += (wind.x * gust * 2.4 + flutter) * w * cellW;
          y += (wind.y * gust * 2.4) * w * cellH * 0.6;
        }

        if (cell.finger !== undefined && p >= 1) {
          if (cell.crease) { ch = ":"; alpha *= 0.5; }
          else {
            if (cell.core) ch = "@";
            const wave = (t * 0.7 - cell.finger * 0.18) % 2.5;
            const glint = 1 - Math.abs(wave * 1.6 - cell.along) * 4;
            glow = Math.max(glow, cell.core ? 0.25 : 0.1, glint > 0 ? glint * 0.9 : 0);
          }
        }

        if (cell.eye && p >= 1) {
          const src = grid[cell.r - Math.round(gaze.y)]?.[cell.c - Math.round(gaze.x * 2)];
          if (src && src.eye && src.visible !== false && Math.abs(cell.eye.u) < 0.85) {
            ch = src.ch; color = src.color;
          }
          const lidLine = -1 + 2.2 * blink;
          if (cell.eye.v < lidLine - 0.35 && cell.eye.lid) {
            ch = cell.eye.lid.ch; color = cell.eye.lid.color;
          } else if (cell.eye.v < lidLine + 0.35 && blink > 0.05) {
            ch = "-"; color = dark ? "#2a2a2a" : "#111";
          }
        }
      }

      if (pres > 0.01) {
        const dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) || 1;
          const f = Math.pow(1 - d2 / (R * R), 2) * pres;
          const wave = Math.sin(d * 0.09 - t * 6);
          const push = wave * f * 4.5 * motion;
          x += (dx / d) * push; y += (dy / d) * push;
          glow = Math.max(0, wave) * f * 0.6;
        }
      }

      for (let ri = 0; ri < rippleWorld.length; ri++) {
        const rp = rippleWorld[ri];
        const radius = rp.age * 420;
        const rdx = x - rp.x, rdy = y - rp.y, rd = Math.hypot(rdx, rdy);
        const band = 1 - Math.abs(rd - radius) / 50;
        if (band > 0) {
          const k = band * band * (1 - rp.age / 2.5);
          x += (rdx / (rd || 1)) * k * 10; y += (rdy / (rd || 1)) * k * 10;
          glow = Math.max(glow, k);
        }
      }

      if (p >= 1 && hash(cell.c, cell.r, Math.floor(t * 4)) > 0.996) glow = Math.max(glow, 0.6);

      if (ch === " " || alpha <= 0.01) continue;
      if (color !== lastColor) { ctx.fillStyle = color; lastColor = color; }
      if (alpha !== lastAlpha) { ctx.globalAlpha = alpha; lastAlpha = alpha; }
      ctx.fillText(ch, x, y);
      if (glow > 0.03) glowing.push(ch, x, y, glow * cell.fade);
    }

    ctx.fillStyle = dark ? "#ffffff" : "#000000";
    for (let i = 0; i < glowing.length; i += 4) {
      ctx.globalAlpha = Math.min(1, glowing[i + 3] * 0.8);
      ctx.fillText(glowing[i], glowing[i + 1], glowing[i + 2]);
    }
    ctx.globalAlpha = 1;

    if (portraitMode && cols && rows) {
      const fx0 = offsetX - 8, fy0 = offsetY - 8;
      const fw = cols * cellW + 16, fh = rows * cellH + 16;
      const arm = Math.min(24, fw * 0.09);
      ctx.save();
      ctx.strokeStyle = dark ? "rgba(255,255,255,0.22)" : "rgba(20,20,28,0.22)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(fx0, fy0, fw, fh, 6);
      ctx.stroke();
      ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue("--accent").trim() || (dark ? "#fff" : "#111");
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      // Top-left, top-right, bottom-left, bottom-right reticle ticks
      ctx.moveTo(fx0, fy0 + arm); ctx.lineTo(fx0, fy0 + 4); ctx.quadraticCurveTo(fx0, fy0, fx0 + 4, fy0); ctx.lineTo(fx0 + arm, fy0);
      ctx.moveTo(fx0 + fw - arm, fy0); ctx.lineTo(fx0 + fw - 4, fy0); ctx.quadraticCurveTo(fx0 + fw, fy0, fx0 + fw, fy0 + 4); ctx.lineTo(fx0 + fw, fy0 + arm);
      ctx.moveTo(fx0, fy0 + fh - arm); ctx.lineTo(fx0, fy0 + fh - 4); ctx.quadraticCurveTo(fx0, fy0 + fh, fx0 + 4, fy0 + fh); ctx.lineTo(fx0 + arm, fy0 + fh);
      ctx.moveTo(fx0 + fw - arm, fy0 + fh); ctx.lineTo(fx0 + fw - 4, fy0 + fh); ctx.quadraticCurveTo(fx0 + fw, fy0 + fh, fx0 + fw, fy0 + fh - 4); ctx.lineTo(fx0 + fw, fy0 + fh - arm);
      ctx.stroke();
      ctx.restore();
    }

    if (debug) {
      const src = getSource();
      const size = getSourceSize();
      if (src) {
        ctx.globalAlpha = 0.4;
        drawSourceRegion(ctx, src, srcCrop.sx, srcCrop.sy, srcCrop.sw, srcCrop.sh, offsetX, offsetY, cols * cellW, rows * cellH);
        ctx.globalAlpha = 1;
      }
      if (size) {
        ctx.strokeStyle = "lime"; ctx.lineWidth = 1;
        const f = cropFaceSettings(size);
        ctx.beginPath();
        ctx.ellipse(offsetX + f.x * cols * cellW, offsetY + f.y * rows * cellH, f.w * cols * cellW, f.h * rows * cellH, 0, 0, 6.29);
        for (const e of eyes) {
          ctx.moveTo(offsetX + (e.cx + e.rx) * cellW, offsetY + e.cy * cellH);
          ctx.ellipse(offsetX + e.cx * cellW, offsetY + e.cy * cellH, e.rx * cellW, e.ry * cellH, 0, 0, 6.29);
        }
        const mapPt = (hx, hy) => {
          const [cx, cy] = toCropCoord(hx, hy, size);
          return [offsetX + cx * cols * cellW, offsetY + cy * rows * cellH];
        };
        for (const poly of settings.body || []) {
          poly.forEach(([hx, hy], i) => { const [px, py] = mapPt(hx, hy); ctx[i ? "lineTo" : "moveTo"](px, py); });
          ctx.closePath();
        }
        for (const line of settings.fingers || []) {
          line.forEach(([hx, hy], i) => { const [px, py] = mapPt(hx, hy); ctx[i ? "lineTo" : "moveTo"](px, py); });
        }
        if (settings.hand && settings.hand.length) {
          settings.hand.forEach(([hx, hy], i) => { const [px, py] = mapPt(hx, hy); ctx[i ? "lineTo" : "moveTo"](px, py); });
          ctx.closePath();
        }
        ctx.stroke();
      }
    }
    ctx.restore();

    if (dark) drawBloom(W, H);
    drawLens(t, dark);
    ctx.restore();
  }

  // Faint drifting ASCII "fog" behind the portrait/video, brighter inside a beam of light.
  function drawBackdrop(t, motion, dark) {
    const S = stage;
    const fade = smooth(0, 1.5, t);
    if (fade > 0.01) {
      ctx.font = `${bg.h * 0.95}px ${FONT}`;
      ctx.textBaseline = "top";
      ctx.fillStyle = dark ? "rgb(200,200,200)" : "rgb(90,90,90)";
      const tm = t * motion;
      let lastA = -1;
      for (let r = 0; r < bg.rows; r++) {
        for (let c = 0; c < bg.cols; c++) {
          if (bg.skip && bg.skip[r * bg.cols + c]) continue;
          const n = Math.sin(c * 0.09 + tm * 0.35) + Math.sin(r * 0.15 - tm * 0.25 + c * 0.03) +
                    Math.sin((c + r) * 0.05 + tm * 0.2);
          const v = (n + 3) / 6;
          const u = c / bg.cols, w = r / bg.rows;
          const beam = Math.exp(-Math.pow((u - 0.15 - w * 0.55) * 4.2, 2)) * (1 - w * 0.5);
          const level = v * (0.35 + beam * 0.9);
          if (level < 0.26) continue;
          const a = Math.round(fade * clamp((level - 0.26) * (dark ? 0.9 : 0.6), 0, 0.45) * 20) / 20;
          if (a <= 0) continue;
          if (a !== lastA) { ctx.globalAlpha = a; lastA = a; }
          ctx.fillText(BG_RAMP[clamp(Math.floor(level * BG_RAMP.length), 1, BG_RAMP.length - 1)], S.x + c * bg.w, S.y + r * bg.h);
        }
      }
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = dark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.2)";
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i];
      const x = S.x + ((d.x + t * 0.004 * d.s) % 1) * S.w;
      const y = S.y + ((d.y - t * 0.006 * d.s + 1) % 1) * S.h + Math.sin(t * 0.5 + d.p) * 8;
      ctx.fillRect(x, y, d.s * 1.8, d.s * 1.8);
    }
  }

  // Fast GPU-friendly glow: two-stage bilinear downscale (1/4 -> 1/8) and upscale,
  // avoiding slow per-frame ctx.filter="blur(...)" stalls across browsers.
  const bloom = document.createElement("canvas");
  const bctx = bloom.getContext("2d");
  const bloom2 = document.createElement("canvas");
  const bctx2 = bloom2.getContext("2d");
  function drawBloom(W, H) {
    const bw = Math.max(2, Math.ceil(W / 4)), bh = Math.max(2, Math.ceil(H / 4));
    const b2w = Math.max(2, Math.ceil(bw / 2)), b2h = Math.max(2, Math.ceil(bh / 2));
    if (bloom.width !== bw || bloom.height !== bh) { bloom.width = bw; bloom.height = bh; }
    if (bloom2.width !== b2w || bloom2.height !== b2h) { bloom2.width = b2w; bloom2.height = b2h; }
    bctx.imageSmoothingEnabled = true;
    bctx.drawImage(canvas, 0, 0, bw, bh);
    bctx2.imageSmoothingEnabled = true;
    bctx2.drawImage(bloom, 0, 0, b2w, b2h);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 0.28;
    ctx.drawImage(bloom, 0, 0, W, H);
    ctx.globalAlpha = 0.34;
    ctx.drawImage(bloom2, 0, 0, W, H);
    ctx.restore();
  }

  // Finishing touches over the whole frame: cached vignette, film grain, fade from black.
  function drawLens(t, dark) {
    const S = stage, cx = S.x + S.w / 2, cy = S.y + S.h / 2;
    const vigKey = `${S.w}x${S.h}:${dark ? 1 : 0}`;
    if (cachedVigKey !== vigKey) {
      cachedVigKey = vigKey;
      const vig = ctx.createRadialGradient(cx, cy, S.h * 0.45, cx, cy, S.w * 0.66);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, dark ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.25)");
      cachedVig = vig;
    }
    ctx.fillStyle = cachedVig;
    ctx.fillRect(S.x, S.y, S.w, S.h);

    if (grain) {
      ctx.save();
      ctx.globalAlpha = dark ? 0.05 : 0.06;
      ctx.globalCompositeOperation = "overlay";
      ctx.translate(Math.random() * 160, Math.random() * 160);
      ctx.fillStyle = grain;
      ctx.fillRect(S.x - 160, S.y - 160, S.w + 160, S.h + 160);
      ctx.restore();
    }

    const fadeIn = 1 - smooth(0, 1.0, t);
    if (fadeIn > 0) { ctx.fillStyle = `rgba(0,0,0,${fadeIn})`; ctx.fillRect(S.x, S.y, S.w, S.h); }
  }

  // ---------- Cleanup helper when switching media ----------
  function resetMedia() {
    stopRecording();
    if (typeof stopCodeCapture === "function") stopCodeCapture(false);
    if (video) {
      if (rvfcHandle && typeof video.cancelVideoFrameCallback === "function") {
        video.cancelVideoFrameCallback(rvfcHandle);
        rvfcHandle = 0;
      }
      video.pause();
      video.removeAttribute("src");
      video.load();
      video = null;
    }
    if (currentObjectUrl) {
      URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = null;
    }
    image = null;
    cells = [];
    grid = [];
    eyes = [];
    calib = null;
    videoCalibrated = false;
    rotation = 0;
    bgAutoDetected = false;
    toneInitialized = false;
    capturedFrames = [];
    clearTimeout(idleTimer);
    if (vcBar) { setShown(vcBar, false); vcBar.classList.remove("is-idle"); }
    if (topHud) { setShown(topHud, false); topHud.classList.remove("is-idle"); }
    setShown(photoCodeBtn, false);
    if (typeof updateRotateButton === "function") updateRotateButton();
    lastShownTime = "";
    lastSeekVal = -1;
  }

  // ---------- Loading photos ----------
  function loadPhoto(src, newSettings) {
    resetMedia();
    const img = new Image();
    img.onload = () => {
      mode = "photo";
      document.body.dataset.mode = "photo";
      image = img;
      if (newSettings) settings = newSettings;
      startTime = performance.now();
      build();
      setShown(aurora, false);
      setShown(topHud, true);
      updateModeBadge();
      setShown(photoCodeBtn, true);
    };
    img.onerror = () => {
      showToast("Could not load that image file.", 5000);
    };
    img.src = src;
  }

  // ---------- Loading videos ----------
  function scheduleVideoFrameCallback() {
    if (!video || typeof video.requestVideoFrameCallback !== "function") return;
    rvfcHandle = video.requestVideoFrameCallback(() => {
      videoFrameDirty = true;
      scheduleVideoFrameCallback();
    });
  }

  function loadVideo(src, newSettings, isObjectUrl = false) {
    resetMedia();
    if (isObjectUrl) currentObjectUrl = src;

    const v = document.createElement("video");
    v.src = src;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.loop = true;
    v.muted = false;
    v.volume = lastVolume;
    v.preload = "auto";
    if (!isObjectUrl && /^https?:/i.test(src)) v.crossOrigin = "anonymous";

    v.addEventListener("loadeddata", () => {
      if (video !== v) return;
      mode = "video";
      document.body.dataset.mode = "video";
      if (newSettings) settings = newSettings;
      startTime = performance.now();
      build();
      setShown(aurora, false);
      setShown(topHud, true);
      updateModeBadge();
      setShown(vcBar, true);
      updateVideoButtons();
      pokeControls();
      scheduleVideoFrameCallback();
      v.play().catch(() => {
        // Browser blocked unmuted autoplay (e.g. auto-loaded embedded video): retry muted cleanly.
        v.muted = true;
        updateVideoButtons();
        v.play().then(() => {
          showToast("Audio muted by browser · click sound icon or press <b>M</b> to listen.", 5000);
        }).catch(() => {
          showToast("Video loaded. Click <b>▶</b> or press <b>Space</b> to play.", 6000);
          updateVideoButtons();
        });
      });
    }, { once: true });

    v.addEventListener("play", () => { updateVideoButtons(); pokeControls(); });
    v.addEventListener("pause", () => { updateVideoButtons(); pokeControls(); });
    v.addEventListener("volumechange", updateVideoButtons);
    v.addEventListener("seeked", () => {
      toneInitialized = false;
      videoFrameDirty = true;
      processVideoFrame(true);
    });
    v.addEventListener("ended", () => {
      updateVideoButtons();
      if (recorder && recorder.state === "recording") stopRecording();
    });
    v.addEventListener("error", () => {
      showToast("Could not play that video format in this browser. Try MP4 (H.264) or WebM.", 6000);
    });

    video = v;
  }

  function load(src, newSettings) {
    if (isVideoSrc(src)) loadVideo(src, newSettings, false);
    else loadPhoto(src, newSettings);
  }

  // ---------- Choosing a photo or video in the browser ----------
  const welcome = document.getElementById("welcome");
  const aurora = document.getElementById("aurora");
  const topHud = document.getElementById("top-hud");
  const hudMode = document.getElementById("hud-mode");
  const hudRotate = document.getElementById("hud-rotate");
  const hudRotateLabel = document.getElementById("hud-rotate-label");
  const hudPortrait = document.getElementById("hud-portrait");
  const hudTheme = document.getElementById("hud-theme");
  const hudFullscreen = document.getElementById("hud-fullscreen");
  const hudPicker = document.getElementById("hud-picker");
  const vibeChips = Array.from(document.querySelectorAll(".vibe-chip"));
  const dropOverlay = document.getElementById("drop-overlay");

  function updateRotateButton() {
    if (hudRotate) {
      hudRotate.classList.toggle("active", rotation !== 0);
      hudRotate.title = `Rotate 90° clockwise ( ] / [ ) · now ${rotation}°`;
    }
    if (hudRotateLabel) {
      hudRotateLabel.textContent = `${rotation}°`;
      hudRotateLabel.hidden = rotation === 0;
    }
  }
  function rotateBy(delta) {
    if (!getRawSourceSize()) return;
    rotation = (((rotation + delta) % 360) + 360) % 360;
    updateRotateButton();
    build();
    if (isShown(codeModal)) renderCodeModal();
    showToast(`Rotated <b>${rotation}°</b>`, 1500);
  }
  if (hudRotate) hudRotate.addEventListener("click", () => rotateBy(90));
  updateRotateButton();

  function updateFullscreenButton() {
    const isFull = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (hudFullscreen) {
      hudFullscreen.innerHTML = isFull ? SVG_FULL_EXIT : SVG_FULL_ENTER;
      hudFullscreen.classList.toggle("active", isFull);
      hudFullscreen.setAttribute("aria-pressed", isFull ? "true" : "false");
      hudFullscreen.title = isFull ? "Exit fullscreen (F / Esc)" : "Enter fullscreen (F)";
    }
  }
  function toggleFullscreen() {
    const docEl = document.documentElement;
    const isFull = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (!isFull) {
      const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
      if (req) req.call(docEl).catch(() => showToast("Fullscreen was blocked by this browser.", 2500));
      else showToast("Fullscreen is not supported in this browser.", 2500);
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) exit.call(document).catch(() => {});
    }
  }
  if (hudFullscreen) hudFullscreen.addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", () => { updateFullscreenButton(); setTimeout(build, 80); });
  document.addEventListener("webkitfullscreenchange", () => { updateFullscreenButton(); setTimeout(build, 80); });
  updateFullscreenButton();

  function updateModeBadge() {
    if (hudMode) {
      const base = mode === "video" ? "VIDEO" : "PHOTO";
      hudMode.textContent = portraitMode ? `${base} · 9:16` : base;
    }
    if (hudPortrait) {
      hudPortrait.classList.toggle("active", portraitMode);
      hudPortrait.setAttribute("aria-pressed", portraitMode ? "true" : "false");
    }
    document.body.dataset.portrait = portraitMode ? "on" : "off";
  }
  function togglePortraitMode() {
    portraitMode = !portraitMode;
    localStorage.setItem("ascii-portrait-mode", portraitMode ? "1" : "0");
    updateModeBadge();
    if (getSourceSize()) {
      build();
      if (isShown(codeModal)) renderCodeModal();
    }
    showToast(portraitMode ? "<b>Portrait mode</b> on · 9:16 + depth focus" : "<b>Portrait mode</b> off · full frame", 2000);
  }
  if (hudPortrait) hudPortrait.addEventListener("click", togglePortraitMode);
  updateModeBadge();
  const toast = document.getElementById("toast");
  const showToast = (html, autoHideMs = 0) => {
    clearTimeout(toastTimer);
    if (!toast) return;
    if (html) {
      toast.innerHTML = html;
      setShown(toast, true);
      if (autoHideMs > 0) {
        toastTimer = setTimeout(() => { if (!calib) showToast(""); }, autoHideMs);
      }
    } else {
      setShown(toast, false);
    }
  };

  function syncVibeChips() {
    vibeChips.forEach((chip) => {
      const on = chip.dataset.vibe === vibe;
      chip.classList.toggle("active", on);
      chip.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  function setVibe(next, announce = false) {
    if (!VIBES.includes(next)) return;
    vibe = next;
    localStorage.setItem("ascii-vibe", vibe);
    document.body.dataset.vibe = vibe;
    syncVibeChips();
    applyTheme();
    if (announce) showToast(`Vibe: <b>${VIBE_LABELS[vibe]}</b>`, 1800);
  }
  function cycleVibe() {
    const idx = (VIBES.indexOf(vibe) + 1) % VIBES.length;
    setVibe(VIBES[idx], true);
  }
  vibeChips.forEach((chip) => chip.addEventListener("click", () => setVibe(chip.dataset.vibe, false)));
  syncVibeChips();

  if (hudTheme) hudTheme.addEventListener("click", () => {
    theme = theme === "dark" ? "paper" : "dark";
    localStorage.setItem("ascii-theme", theme);
    applyTheme();
  });
  if (hudPicker) hudPicker.addEventListener("change", () => { loadFile(hudPicker.files[0]); hudPicker.value = ""; });

  function loadFile(file) {
    if (!file) return;
    if (isVideoFile(file)) {
      const base = window.PORTRAIT_SETTINGS || {};
      const url = URL.createObjectURL(file);
      loadVideo(url, { face: base.face || { x: 0.5, y: 0.45, w: 0.22, h: 0.28 }, wind: base.wind }, true);
      setShown(welcome, false);
      showToast("Video loaded. <b>Space</b> play · <b>V</b> vibe · <b>E</b> rec · <b>K</b> code.", 5500);
      return;
    }
    if (isImageFile(file)) {
      const reader = new FileReader();
      reader.onload = () => {
        const base = window.PORTRAIT_SETTINGS || {};
        loadPhoto(reader.result, { face: base.face || { x: 0.5, y: 0.42, w: 0.18, h: 0.28 }, wind: base.wind });
        setShown(welcome, false);
        showToast("Photo loaded. Try a <b>Vibe</b> above, press <b>C</b> for eyes, or click <b>Code</b>.", 6500);
      };
      reader.readAsDataURL(file);
      return;
    }
    showToast("Please choose an image or video file.", 4000);
  }

  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes("Files")) return;
    e.preventDefault();
    dragDepth++;
    setShown(dropOverlay, true);
  });
  window.addEventListener("dragover", (e) => { e.preventDefault(); });
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) setShown(dropOverlay, false);
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    setShown(dropOverlay, false);
    loadFile(e.dataTransfer.files[0]);
  });
  const picker = document.getElementById("picker");
  if (picker) picker.addEventListener("change", () => { loadFile(picker.files[0]); picker.value = ""; });
  const vcPicker = document.getElementById("vc-picker");
  if (vcPicker) vcPicker.addEventListener("change", () => { loadFile(vcPicker.files[0]); vcPicker.value = ""; });

  // ---------- Video control bar wiring ----------
  const vcBar = document.getElementById("video-controls");
  const vcPlay = document.getElementById("vc-play");
  const vcTime = document.getElementById("vc-time");
  const vcSeek = document.getElementById("vc-seek");
  const vcMute = document.getElementById("vc-mute");
  const vcVolume = document.getElementById("vc-volume");
  const vcLoop = document.getElementById("vc-loop");
  const vcSpeed = document.getElementById("vc-speed");
  const vcBg = document.getElementById("vc-bg");
  const vcRecord = document.getElementById("vc-record");

  function syncVolumeSlider() {
    if (!vcVolume || !video) return;
    const pct = video.muted ? 0 : Math.round(video.volume * 100);
    vcVolume.value = String(pct);
    vcVolume.style.setProperty("--vol-pct", `${pct}%`);
  }

  function setVolume(vol) {
    if (!video) return;
    const v = clamp(vol, 0, 1);
    video.volume = v;
    if (v > 0) {
      lastVolume = v;
      localStorage.setItem("ascii-volume", String(v));
      video.muted = false;
    } else {
      video.muted = true;
    }
    syncVolumeSlider();
  }

  function pokeControls() {
    if (mode !== "video") return;
    if (vcBar) vcBar.classList.remove("is-idle");
    if (topHud) topHud.classList.remove("is-idle");
    clearTimeout(idleTimer);
    if (video && !video.paused && !isSeeking && !isShown(codeModal) && !(recorder && recorder.state === "recording")) {
      idleTimer = setTimeout(() => {
        if (mode === "video" && video && !video.paused && !isSeeking && !isShown(codeModal) && !(recorder && recorder.state === "recording")) {
          if (vcBar) vcBar.classList.add("is-idle");
          if (topHud) topHud.classList.add("is-idle");
        }
      }, 2800);
    }
  }

  function savePngFrame() {
    if (!getSourceSize()) return;
    const dpr = canvas.width / window.innerWidth;
    const out = document.createElement("canvas");
    out.width = Math.round(stage.w * dpr); out.height = Math.round(stage.h * dpr);
    out.getContext("2d").drawImage(canvas, stage.x * dpr, stage.y * dpr, out.width, out.height, 0, 0, out.width, out.height);
    const a = document.createElement("a");
    a.download = "sam.animation.png"; a.href = out.toDataURL("image/png"); a.click();
    showToast("Saved <b>sam.animation.png</b>", 2000);
  }
  const hudSave = document.getElementById("hud-save");
  if (hudSave) hudSave.addEventListener("click", savePngFrame);

  function updateBgButton() {
    if (!vcBg) return;
    vcBg.textContent = bgMode === "auto" ? "bg: cutout" : "bg: full";
    vcBg.classList.toggle("active", bgMode === "auto");
  }

  function updateVideoButtons() {
    if (!video) return;
    if (vcPlay) vcPlay.textContent = video.paused ? "▶" : "❚❚";
    if (vcMute) {
      const isMuted = video.muted || video.volume === 0;
      vcMute.innerHTML = isMuted ? SVG_MUTE : SVG_SOUND;
      vcMute.setAttribute("aria-pressed", isMuted ? "true" : "false");
      vcMute.title = isMuted ? "Unmute (M)" : "Mute (M)";
      vcMute.classList.toggle("active", !isMuted);
    }
    syncVolumeSlider();
    if (vcLoop) vcLoop.classList.toggle("active", video.loop);
    if (vcSpeed) vcSpeed.value = String(video.playbackRate);
    updateBgButton();
  }

  function updateVideoTimeline() {
    if (!video || !vcTime || !vcSeek) return;
    const dur = video.duration;
    const text = `${formatTime(video.currentTime)} / ${formatTime(dur)}`;
    if (text !== lastShownTime) {
      lastShownTime = text;
      vcTime.textContent = text;
    }
    if (!isSeeking && Number.isFinite(dur) && dur > 0) {
      const val = Math.round((video.currentTime / dur) * 1000);
      if (val !== lastSeekVal) {
        lastSeekVal = val;
        vcSeek.value = String(val);
        vcSeek.style.setProperty("--seek-pct", `${val / 10}%`);
      }
    }
  }

  function togglePlay() {
    if (mode !== "video" || !video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }
  function toggleMute() {
    if (mode !== "video" || !video) return;
    if (video.muted || video.volume === 0) {
      video.muted = false;
      if (video.volume === 0) video.volume = lastVolume || 0.8;
      showToast(`Sound on · ${Math.round(video.volume * 100)}%`, 1200);
    } else {
      video.muted = true;
      showToast("Muted", 1200);
    }
    updateVideoButtons();
  }
  function toggleBgMode() {
    if (mode !== "video" || !video) return;
    bgMode = bgMode === "auto" ? "none" : "auto";
    toneInitialized = false;
    updateBgButton();
    processVideoFrame(true);
  }

  if (vcPlay) vcPlay.addEventListener("click", togglePlay);
  if (vcMute) vcMute.addEventListener("click", toggleMute);
  if (vcVolume) vcVolume.addEventListener("input", () => setVolume(Number(vcVolume.value) / 100));
  if (vcLoop) vcLoop.addEventListener("click", () => {
    if (!video) return;
    video.loop = !video.loop;
    updateVideoButtons();
  });
  if (vcSpeed) vcSpeed.addEventListener("change", () => {
    if (!video) return;
    video.playbackRate = parseFloat(vcSpeed.value) || 1;
  });
  if (vcBg) vcBg.addEventListener("click", toggleBgMode);
  if (vcSeek) {
    vcSeek.addEventListener("pointerdown", () => { isSeeking = true; pokeControls(); });
    vcSeek.addEventListener("input", () => {
      if (!video || !Number.isFinite(video.duration)) return;
      const val = Number(vcSeek.value);
      vcSeek.style.setProperty("--seek-pct", `${val / 10}%`);
      lastSeekVal = val;
      video.currentTime = (val / 1000) * video.duration;
      updateVideoTimeline();
    });
    const finishSeek = () => { isSeeking = false; pokeControls(); };
    vcSeek.addEventListener("pointerup", finishSeek);
    vcSeek.addEventListener("change", finishSeek);
  }

  // ---------- WebM Export (Record canvas) ----------
  function pickRecorderMime() {
    if (typeof MediaRecorder === "undefined") return "";
    const candidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    return candidates.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  }

  function startRecording() {
    if (mode !== "video" || !video) return;
    if (typeof canvas.captureStream !== "function" || typeof MediaRecorder === "undefined") {
      showToast("Recording is not supported in this browser. Try Chrome, Edge, or Firefox.");
      setTimeout(() => showToast(""), 5000);
      return;
    }
    const stream = canvas.captureStream(30);
    // Attach audio track from the video when available and unmuted.
    try {
      const cap = video.captureStream || video.mozCaptureStream;
      if (!video.muted && typeof cap === "function") {
        const audioTracks = cap.call(video).getAudioTracks();
        if (audioTracks.length) stream.addTrack(audioTracks[0]);
      }
    } catch { /* fall back to video-only recording */ }

    const mimeType = pickRecorderMime();
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      recorder = new MediaRecorder(stream);
    }
    recChunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) recChunks.push(e.data); };
    recorder.onstop = () => {
      if (recChunks.length) {
        const blob = new Blob(recChunks, { type: recorder.mimeType || "video/webm" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.download = "sam.animation.webm";
        a.href = url;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        showToast("Saved <b>sam.animation.webm</b>.", 4000);
      }
      recChunks = [];
      recorder = null;
      if (vcRecord) { vcRecord.classList.remove("recording"); vcRecord.innerHTML = `<span class="rec-dot"></span><span>rec</span>`; }
      pokeControls();
    };
    recorder.start(250);
    if (video.paused) video.play().catch(() => {});
    if (vcRecord) { vcRecord.classList.add("recording"); vcRecord.innerHTML = `<span class="rec-dot"></span><span>stop</span>`; }
    pokeControls();
    showToast("Recording ASCII video… click <b>■ Stop</b> (or press <b>E</b>) to save WebM.");
  }

  function stopRecording() {
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  function toggleRecord() {
    if (recorder && recorder.state === "recording") stopRecording();
    else startRecording();
  }
  if (vcRecord) vcRecord.addEventListener("click", toggleRecord);

  // ---------- Code Export Modal (ASCII Text / Colored HTML / Live Code) ----------
  const photoCodeBtn = document.getElementById("photo-code-btn");
  const vcCode = document.getElementById("vc-code");
  const codeModal = document.getElementById("code-modal");
  const codeOutput = document.getElementById("code-output");
  const codeMeta = document.getElementById("code-meta");
  const codeClose = document.getElementById("code-close");
  const codeCopy = document.getElementById("code-copy");
  const codeDownload = document.getElementById("code-download");
  const codeVideoOpts = document.getElementById("code-video-options");
  const codeCaptureBtn = document.getElementById("code-capture-btn");
  const codeCaptureStatus = document.getElementById("code-capture-status");
  const codeColorChk = document.getElementById("code-color");
  const codeColsSel = document.getElementById("code-cols");
  const codeTabs = Array.from(document.querySelectorAll(".code-tab"));

  let activeCodeTab = "txt";
  let currentExportName = "sam.animation-ascii.txt";
  let currentExportMime = "text/plain;charset=utf-8";
  let capturedFrames = [];
  let captureTimer = 0;
  let captureFps = 10;
  const MAX_CAPTURE_FRAMES = 120; // 12 seconds @ 10 fps

  const escHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const rgbToHex3 = (rgb) => {
    const m = rgb.match(/\d+/g);
    if (!m) return "#eee";
    const h = (v) => Math.max(0, Math.min(15, Math.round(Number(v) / 17))).toString(16);
    return `#${h(m[0])}${h(m[1])}${h(m[2])}`;
  };
  const fmtBytes = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`;

  // Snapshot the current ASCII grid (photo or current video frame) downsampled to maxCols.
  function sampleCurrentAscii(maxCols = 120, includeColor = true) {
    if (!cols || !rows || !grid.length) return { cols: 0, rows: 0, lines: [], htmlLines: [] };
    const outCols = Math.min(cols, maxCols);
    const outRows = Math.max(10, Math.round((rows / cols) * outCols));
    const lines = [];
    const htmlLines = [];
    for (let r = 0; r < outRows; r++) {
      const sr = Math.min(rows - 1, Math.floor((r + 0.5) * rows / outRows));
      let line = "";
      let html = "";
      let runColor = "", runBuf = "";
      const flush = () => {
        if (!runBuf) return;
        html += runColor ? `<span style="color:${runColor}">${escHtml(runBuf)}</span>` : escHtml(runBuf);
        runBuf = "";
      };
      for (let c = 0; c < outCols; c++) {
        const sc = Math.min(cols - 1, Math.floor((c + 0.5) * cols / outCols));
        const cell = grid[sr]?.[sc];
        const visible = cell && cell.visible !== false && cell.ch && cell.ch !== " " && (cell.fade === undefined || cell.fade > 0.04);
        const ch = visible ? cell.ch : " ";
        line += ch;
        if (includeColor) {
          const hex = ch === " " ? "" : rgbToHex3(cell.color || "");
          if (hex !== runColor) { flush(); runColor = hex; }
          runBuf += ch;
        }
      }
      if (includeColor) { flush(); htmlLines.push(html); }
      lines.push(line);
    }
    return { cols: outCols, rows: outRows, lines, htmlLines };
  }

  function buildAsciiTextCode() {
    const snap = sampleCurrentAscii(140, false);
    currentExportName = "sam.animation-ascii.txt";
    currentExportMime = "text/plain;charset=utf-8";
    return snap.lines.join("\n");
  }

  function buildColoredHtmlCode() {
    const snap = sampleCurrentAscii(128, true);
    const dark = theme === "dark";
    const bgHex = dark ? "#050506" : "#f2f2f2";
    const fgHex = dark ? "#eeeeee" : "#191919";
    currentExportName = "sam.animation-ascii.html";
    currentExportMime = "text/html;charset=utf-8";
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>sam.animation ASCII</title>
<style>
  html, body { margin: 0; min-height: 100%; background: ${bgHex}; color: ${fgHex}; display: grid; place-items: center; overflow: auto; }
  pre { margin: 16px; font: bold clamp(4px, 0.95vw, 10px)/1.0 'Courier New', ui-monospace, Menlo, monospace; letter-spacing: 0.04em; white-space: pre; }
</style>
</head>
<body>
<pre>${snap.htmlLines.join("\n")}</pre>
</body>
</html>`;
  }

  // Build compact JSON payload for a standalone animated HTML player of the current photo.
  function buildLivePhotoHtml() {
    const dark = theme === "dark";
    const bgHex = dark ? "#050506" : "#f2f2f2";
    const fgHex = dark ? "#eeeeee" : "#191919";
    const snap = sampleCurrentAscii(120, true);
    // Keep exact cell characters + hex colors + basic fade for living shimmer/ripple replay.
    const palette = [];
    const palMap = new Map();
    const colorIdx = (hex) => {
      if (!palMap.has(hex)) { palMap.set(hex, palette.length); palette.push(hex); }
      return palMap.get(hex);
    };
    const data = [];
    for (let r = 0; r < snap.rows; r++) {
      const sr = Math.min(rows - 1, Math.floor((r + 0.5) * rows / snap.rows));
      for (let c = 0; c < snap.cols; c++) {
        const sc = Math.min(cols - 1, Math.floor((c + 0.5) * cols / snap.cols));
        const cell = grid[sr]?.[sc];
        if (!cell || cell.visible === false || !cell.ch || cell.ch === " " || cell.fade <= 0.04) continue;
        data.push([c, r, cell.ch, colorIdx(rgbToHex3(cell.color)), Math.round(cell.fade * 100) / 100]);
      }
    }
    const payload = JSON.stringify({ w: snap.cols, h: snap.rows, dark, p: palette, d: data });
    currentExportName = "sam.animation-photo.html";
    currentExportMime = "text/html;charset=utf-8";
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>sam.animation — Live ASCII Portrait</title>
<style>
  html, body { margin: 0; height: 100%; background: ${bgHex}; color: ${fgHex}; overflow: hidden; }
  canvas { display: block; width: 100vw; height: 100vh; cursor: crosshair; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
const DATA = ${payload};
const canvas = document.getElementById("c"), ctx = canvas.getContext("2d");
const SCR = "!<>-_\\\\/[]{}=+*^?#%@$&01";
const mouse = { x: 0, y: 0, active: false }, ripples = [];
const t0 = performance.now();
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener("resize", resize); resize();
addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; });
addEventListener("pointerleave", () => { mouse.active = false; });
addEventListener("pointerdown", (e) => { ripples.push({ x: e.clientX, y: e.clientY, t: (performance.now() - t0) / 1000 }); });
function draw(now) {
  requestAnimationFrame(draw);
  const t = (now - t0) / 1000, W = innerWidth, H = innerHeight;
  ctx.fillStyle = DATA.dark ? "#050506" : "#f2f2f2"; ctx.fillRect(0, 0, W, H);
  const cellH = Math.min((H * 0.94) / DATA.h, (W * 0.94) / (DATA.w * 0.6));
  const cellW = cellH * 0.6;
  const ox = (W - DATA.w * cellW) / 2, oy = (H - DATA.h * cellH) / 2;
  ctx.font = "bold " + (cellH * 1.1) + "px 'Courier New', ui-monospace, monospace";
  ctx.textBaseline = "top";
  const breath = Math.sin(t * 1.25);
  for (let i = ripples.length - 1; i >= 0; i--) if (t - ripples[i].t > 2.2) ripples.splice(i, 1);
  for (const [c, r, ch, ci, fade] of DATA.d) {
    const delay = (Math.hypot(c / DATA.w - 0.5, r / DATA.h - 0.45) * 2.1) + ((c * 13 + r * 7) % 10) * 0.04;
    const p = Math.min(1, Math.max(0, (t - delay) / 0.6));
    if (p <= 0) continue;
    let x = ox + c * cellW, y = oy + r * cellH;
    const lower = Math.max(0, (r / DATA.h - 0.45) / 0.55);
    y -= breath * 3 * lower * lower;
    if (mouse.active) {
      const dx = x - mouse.x, dy = y - mouse.y, d = Math.hypot(dx, dy);
      if (d < 150 && d > 0) { const f = (1 - d / 150) ** 2; const w = Math.sin(d * 0.09 - t * 6) * f * 5; x += (dx / d) * w; y += (dy / d) * w; }
    }
    for (const rp of ripples) {
      const d = Math.hypot(x - rp.x, y - rp.y), band = 1 - Math.abs(d - (t - rp.t) * 380) / 48;
      if (band > 0) { const k = band * band * (1 - (t - rp.t) / 2.2); x += ((x - rp.x) / (d || 1)) * k * 9; y += ((y - rp.y) / (d || 1)) * k * 9; }
    }
    ctx.globalAlpha = fade * p;
    ctx.fillStyle = DATA.p[ci];
    ctx.fillText(p < 1 ? SCR[(Math.floor(t * 28 + c + r)) % SCR.length] : ch, x, y);
  }
  ctx.globalAlpha = 1;
}
requestAnimationFrame(draw);
</script>
</body>
</html>`;
  }

  // Build a pure-code standalone HTML player for captured ASCII video frames (no video file needed).
  function buildLiveVideoHtml(frames, useColor) {
    const dark = theme === "dark";
    const bgHex = dark ? "#050506" : "#f2f2f2";
    const fgHex = dark ? "#eeeeee" : "#191919";
    currentExportName = "sam.animation-video.html";
    currentExportMime = "text/html;charset=utf-8";
    const encoded = JSON.stringify(frames);
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>sam.animation — Live ASCII Video</title>
<style>
  html, body { margin: 0; height: 100%; background: ${bgHex}; color: ${fgHex}; display: flex; flex-direction: column; align-items: center; justify-content: center; overflow: hidden; font: 12px ui-monospace, Menlo, monospace; }
  pre { margin: 0; font: bold clamp(4px, 1.05vw, 11px)/1.0 'Courier New', ui-monospace, Menlo, monospace; letter-spacing: 0.04em; white-space: pre; }
  .bar { position: fixed; bottom: 16px; display: flex; gap: 10px; align-items: center; padding: 6px 12px; border-radius: 999px; background: rgba(128,128,128,0.16); border: 1px solid rgba(128,128,128,0.28); }
  button { background: transparent; color: inherit; border: 1px solid currentColor; border-radius: 999px; padding: 3px 10px; font: inherit; cursor: pointer; }
  input[type=range] { width: 160px; }
</style>
</head>
<body>
<pre id="screen"></pre>
<div class="bar">
  <button id="pp" type="button">❚❚</button>
  <input id="seek" type="range" min="0" max="${Math.max(0, frames.length - 1)}" value="0" />
  <span id="info">1 / ${frames.length}</span>
</div>
<script>
const FPS = ${captureFps};
const IS_HTML = ${useColor ? "true" : "false"};
const FRAMES = ${encoded};
const screen = document.getElementById("screen");
const pp = document.getElementById("pp"), seek = document.getElementById("seek"), info = document.getElementById("info");
let idx = 0, playing = true, last = 0;
function render(i) {
  idx = ((i % FRAMES.length) + FRAMES.length) % FRAMES.length;
  if (IS_HTML) screen.innerHTML = FRAMES[idx];
  else screen.textContent = FRAMES[idx];
  seek.value = idx;
  info.textContent = (idx + 1) + " / " + FRAMES.length;
}
pp.onclick = () => { playing = !playing; pp.textContent = playing ? "❚❚" : "▶"; };
seek.oninput = () => { render(Number(seek.value)); };
function loop(now) {
  requestAnimationFrame(loop);
  if (playing && FRAMES.length > 1 && now - last >= 1000 / FPS) { last = now; render(idx + 1); }
}
render(0);
requestAnimationFrame(loop);
</script>
</body>
</html>`;
  }

  function renderCodeModal() {
    if (!isShown(codeModal)) return;
    if (codeVideoOpts) codeVideoOpts.hidden = !(mode === "video" && activeCodeTab === "live");
    codeTabs.forEach((btn) => {
      const active = btn.dataset.tab === activeCodeTab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    let code = "";
    if (!getSourceSize()) {
      code = "// Load a photo or video first to generate code.";
    } else if (activeCodeTab === "txt") {
      code = buildAsciiTextCode();
    } else if (activeCodeTab === "html") {
      code = buildColoredHtmlCode();
    } else if (mode === "photo") {
      code = buildLivePhotoHtml();
    } else {
      const useColor = codeColorChk ? codeColorChk.checked : true;
      if (capturedFrames.length) {
        code = buildLiveVideoHtml(capturedFrames, useColor);
      } else {
        const w = codeColsSel ? Number(codeColsSel.value) || 88 : 88;
        const snap = sampleCurrentAscii(w, useColor);
        const preview = useColor ? snap.htmlLines.join("\n") : snap.lines.join("\n");
        code = buildLiveVideoHtml([preview], useColor);
      }
      if (codeCaptureStatus && !captureTimer) {
        codeCaptureStatus.textContent = capturedFrames.length
          ? `${capturedFrames.length} frames (${(capturedFrames.length / captureFps).toFixed(1)}s)`
          : "1 frame preview — click Capture clip code for animation";
      }
    }

    if (codeOutput) codeOutput.value = code;
    if (codeMeta) {
      const bytes = new Blob([code]).size;
      codeMeta.textContent = `${currentExportName} · ${fmtBytes(bytes)}`;
    }
  }

  function stopCodeCapture(updateView = true) {
    if (captureTimer) {
      clearInterval(captureTimer);
      captureTimer = 0;
    }
    if (codeCaptureBtn) {
      codeCaptureBtn.classList.remove("capturing");
      codeCaptureBtn.innerHTML = `<span class="rec-dot"></span><span>capture clip</span>`;
    }
    if (updateView && isShown(codeModal)) renderCodeModal();
  }

  function toggleCodeCapture() {
    if (captureTimer) { stopCodeCapture(true); return; }
    if (mode !== "video" || !video) return;
    capturedFrames = [];
    const useColor = codeColorChk ? codeColorChk.checked : true;
    const w = codeColsSel ? Number(codeColsSel.value) || 88 : 88;
    if (video.paused) video.play().catch(() => {});
    if (codeCaptureBtn) {
      codeCaptureBtn.classList.add("capturing");
      codeCaptureBtn.innerHTML = `<span class="rec-dot"></span><span>stop capture</span>`;
    }
    const grab = () => {
      if (mode !== "video" || !video) { stopCodeCapture(false); return; }
      processVideoFrame(false);
      const snap = sampleCurrentAscii(w, useColor);
      capturedFrames.push(useColor ? snap.htmlLines.join("\n") : snap.lines.join("\n"));
      if (codeCaptureStatus) {
        codeCaptureStatus.textContent = `Capturing… ${capturedFrames.length}/${MAX_CAPTURE_FRAMES} (${(capturedFrames.length / captureFps).toFixed(1)}s)`;
      }
      if (capturedFrames.length >= MAX_CAPTURE_FRAMES) stopCodeCapture(true);
    };
    grab();
    captureTimer = setInterval(grab, Math.round(1000 / captureFps));
  }

  function openCodeModal(tab) {
    if (!getSourceSize() || !codeModal) return;
    if (tab) activeCodeTab = tab;
    else if (activeCodeTab !== "txt" && activeCodeTab !== "html" && activeCodeTab !== "live") activeCodeTab = "txt";
    setShown(codeModal, true);
    pokeControls();
    renderCodeModal();
  }

  function closeCodeModal() {
    stopCodeCapture(false);
    setShown(codeModal, false);
    pokeControls();
  }

  if (photoCodeBtn) photoCodeBtn.addEventListener("click", () => openCodeModal());
  if (vcCode) vcCode.addEventListener("click", () => openCodeModal());
  if (codeClose) codeClose.addEventListener("click", closeCodeModal);
  if (codeModal) codeModal.addEventListener("click", (e) => { if (e.target === codeModal) closeCodeModal(); });
  codeTabs.forEach((btn) => btn.addEventListener("click", () => {
    stopCodeCapture(false);
    activeCodeTab = btn.dataset.tab;
    renderCodeModal();
  }));
  if (codeCaptureBtn) codeCaptureBtn.addEventListener("click", toggleCodeCapture);
  if (codeColorChk) codeColorChk.addEventListener("change", () => { capturedFrames = []; renderCodeModal(); });
  if (codeColsSel) codeColsSel.addEventListener("change", () => { capturedFrames = []; renderCodeModal(); });
  if (codeCopy) codeCopy.addEventListener("click", async () => {
    if (!codeOutput) return;
    try {
      await navigator.clipboard.writeText(codeOutput.value);
    } catch {
      codeOutput.select();
      document.execCommand("copy");
    }
    codeCopy.textContent = "copied";
    codeCopy.classList.add("copied");
    setTimeout(() => {
      codeCopy.textContent = "copy";
      codeCopy.classList.remove("copied");
    }, 1600);
  });
  if (codeDownload) codeDownload.addEventListener("click", () => {
    if (!codeOutput) return;
    const blob = new Blob([codeOutput.value], { type: currentExportMime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.download = currentExportName;
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });

  // ---------- Set-up mode (press C): click left eye, right eye, chin ----------
  let calib = null;
  const CALIB_STEPS = [
    "the centre of the eye on the <b>left</b> of the screen",
    "the centre of the eye on the <b>right</b> of the screen",
    "the <b>bottom of the chin</b>",
  ];
  function startCalib() {
    if (!getSourceSize()) return;
    calib = { pts: [] };
    startTime = performance.now() - 60000;
    showToast(`Set-up 1/3: click ${CALIB_STEPS[0]}. <i>(Esc to cancel)</i>`);
  }
  function calibClick(x, y) {
    const size = getSourceSize();
    if (!size) return;
    const [nx, ny] = fromCropCoord((x - offsetX) / (cols * cellW), (y - offsetY) / (rows * cellH), size);
    calib.pts.push([nx, ny]);
    const n = calib.pts.length;
    if (n < 3) { showToast(`Set-up ${n + 1}/3: click ${CALIB_STEPS[n]}.`); return; }
    const [[lx, ly], [rx, ry], [, chinY]] = calib.pts;
    const dx = Math.abs(rx - lx), eyeY = (ly + ry) / 2, aspect = size.w / size.h;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const ew = r3(dx * 0.45), eh = r3(dx * 0.45 * aspect * 0.42);
    const eyesSet = [{ x: r3(lx), y: r3(ly), w: ew, h: eh }, { x: r3(rx), y: r3(ry), w: ew, h: eh }];
    const faceSet = { x: r3((lx + rx) / 2), y: r3(eyeY + (chinY - eyeY) * 0.25), w: r3(dx), h: r3((chinY - eyeY) * 0.83) };
    settings = Object.assign({}, settings, { eyes: eyesSet, face: faceSet });
    if (mode === "video") videoCalibrated = true;
    calib = null;
    build();
    const code = `eyes: [\n    ${JSON.stringify(eyesSet[0])},\n    ${JSON.stringify(eyesSet[1])}\n  ],\n  face: ${JSON.stringify(faceSet)},`
      .replace(/"(\w+)":/g, "$1: ").replace(/,(?=\w)/g, ", ");
    if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
    showToast(`Done! Blinking and eye-tracking are on. To keep these, paste into the settings in
      <b>my-portrait.js</b> (or portrait.js), replacing the eyes/face lines:<pre>${code}</pre>
      <i>Press D to check the green shapes. Click anywhere to close.</i>`);
    calib = { done: true };
  }

  // ---------- Interaction ----------
  const setMouse = (x, y) => {
    if (!mouse.active && mouse.presence < 0.05) { mouse.sx = x; mouse.sy = y; }
    mouse.x = x; mouse.y = y; mouse.active = true;
  };
  window.addEventListener("pointermove", (e) => { setMouse(e.clientX, e.clientY); pokeControls(); });
  document.addEventListener("pointerleave", () => { mouse.active = false; });
  window.addEventListener("blur", () => { mouse.active = false; });
  window.addEventListener("pointerdown", (e) => {
    pokeControls();
    if (e.target.closest && e.target.closest("#welcome, #toast pre, #video-controls, #top-hud, #photo-code-btn, #code-modal")) return;
    if (calib && calib.done) { calib = null; showToast(""); return; }
    if (calib) { calibClick(e.clientX, e.clientY); return; }
    setMouse(e.clientX, e.clientY);
    ripples.push({ x: e.clientX, y: e.clientY, t: (performance.now() - startTime) / 1000 });
  });
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (isShown(codeModal)) {
      if (k === "escape") closeCodeModal();
      return;
    }
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA")) return;
    pokeControls();
    if (k === "t") { theme = theme === "dark" ? "paper" : "dark"; localStorage.setItem("ascii-theme", theme); applyTheme(); }
    if (k === "v") cycleVibe();
    if (k === "p") togglePortraitMode();
    if (k === "f") toggleFullscreen();
    if (e.key === "]") rotateBy(90);
    if (e.key === "[") rotateBy(-90);
    if (k === "s") savePngFrame();
    if (k === "r") {
      startTime = performance.now();
      if (mode === "video" && video) { video.currentTime = 0; video.play().catch(() => {}); }
    }
    if (k === "d") debug = !debug;
    if (k === "c") startCalib();
    if (k === "k") openCodeModal();
    if (k === " " && mode === "video") { e.preventDefault(); togglePlay(); }
    if (k === "m" && mode === "video") toggleMute();
    if (k === "b" && mode === "video") toggleBgMode();
    if (k === "e" && mode === "video") toggleRecord();
    if (e.key === "ArrowLeft" && mode === "video" && video) {
      video.currentTime = Math.max(0, video.currentTime - 5);
    }
    if (e.key === "ArrowRight" && mode === "video" && video && Number.isFinite(video.duration)) {
      video.currentTime = Math.min(video.duration, video.currentTime + 5);
    }
    if (e.key === "ArrowUp" && mode === "video" && video) {
      e.preventDefault();
      setVolume((video.muted ? 0 : video.volume) + 0.1);
      showToast(`Volume · ${Math.round(video.volume * 100)}%`, 1000);
    }
    if (e.key === "ArrowDown" && mode === "video" && video) {
      e.preventDefault();
      setVolume((video.muted ? 0 : video.volume) - 0.1);
      showToast(video.muted ? "Muted" : `Volume · ${Math.round(video.volume * 100)}%`, 1000);
    }
    if (k === "escape" && calib) { calib = null; showToast(""); }
  });
  let resizeTimer;
  window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(build, 150); });

  const initThemeLbl = document.getElementById("hud-theme-label");
  if (initThemeLbl) initThemeLbl.textContent = theme === "dark" ? "dark" : "paper";
  build();
  if (window.PORTRAIT_SRC) load(window.PORTRAIT_SRC);
  else setShown(welcome, true);
  requestAnimationFrame(frame);
})();
