/* ==========================================
   MR Studio v2.0 — Retouch Module
   Skin brightening brush + Body reshape (liquify)
   ========================================== */

import { state } from '../utils/state.js';
import { bus, Events } from '../utils/events.js';
import { $, showToast } from '../utils/helpers.js';
import { saveUndo } from '../utils/undo.js';

let activeCanvas, activeCtx;
let isDrawing = false;
let lastX = 0, lastY = 0;

// Per-clip retouch data: { clipId: { brightenMask: ImageData, reshapeMap: Float32Array } }
const retouchData = new Map();

// Current tool: 'brighten' or 'reshape'
let currentTool = null;
let brushSize = 40;
let brushIntensity = 30;
let reshapeStrength = 15;

export function initRetouch() {
  const canvas = $('#preview-canvas');
  if (!canvas) return;

  activeCanvas = canvas;
  activeCtx = canvas.getContext('2d');

  // --- Tool selection ---
  const brightenBtn = $('#btn-tool-brighten');
  const reshapeBtn = $('#btn-tool-reshape');
  const clearBtn = $('#btn-clear-retouch');

  if (brightenBtn) {
    brightenBtn.addEventListener('click', () => {
      if (currentTool === 'brighten') {
        deactivateTool();
      } else {
        activateTool('brighten');
      }
    });
  }

  if (reshapeBtn) {
    reshapeBtn.addEventListener('click', () => {
      if (currentTool === 'reshape') {
        deactivateTool();
      } else {
        activateTool('reshape');
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      const clipId = state.get('selectedClip');
      if (!clipId) { showToast('Selecciona un clip'); return; }
      saveUndo();
      retouchData.delete(clipId);
      bus.emit(Events.PREVIEW_RENDER);
      showToast('Retoque eliminado');
    });
  }

  // --- Brush size slider ---
  const sizeSlider = $('#retouch-brush-size');
  const sizeVal = $('#val-brush-size');
  if (sizeSlider) {
    sizeSlider.addEventListener('input', () => {
      brushSize = parseInt(sizeSlider.value);
      if (sizeVal) sizeVal.textContent = brushSize;
    });
  }

  // --- Brighten intensity slider ---
  const intSlider = $('#retouch-intensity');
  const intVal = $('#val-retouch-intensity');
  if (intSlider) {
    intSlider.addEventListener('input', () => {
      brushIntensity = parseInt(intSlider.value);
      if (intVal) intVal.textContent = brushIntensity;
    });
  }

  // --- Reshape strength slider ---
  const strSlider = $('#retouch-reshape-strength');
  const strVal = $('#val-reshape-strength');
  if (strSlider) {
    strSlider.addEventListener('input', () => {
      reshapeStrength = parseInt(strSlider.value);
      if (strVal) strVal.textContent = reshapeStrength;
    });
  }

  // --- Touch/mouse events on canvas for painting ---
  setupCanvasEvents(canvas);

  // --- Tab switch: deactivate tool when leaving retouch tab ---
  bus.on(Events.TAB_SWITCH, (tab) => {
    if (tab !== 'retouch') {
      deactivateTool();
    }
  });
}

function activateTool(tool) {
  const clipId = state.get('selectedClip');
  if (!clipId) {
    showToast('Selecciona un clip primero');
    return;
  }

  currentTool = tool;

  // Update button state
  const brightenBtn = $('#btn-tool-brighten');
  const reshapeBtn = $('#btn-tool-reshape');
  if (brightenBtn) brightenBtn.classList.toggle('active', tool === 'brighten');
  if (reshapeBtn) reshapeBtn.classList.toggle('active', tool === 'reshape');

  // Show/hide relevant sliders
  const brightenOptions = $('#brighten-options');
  const reshapeOptions = $('#reshape-options');
  if (brightenOptions) brightenOptions.style.display = tool === 'brighten' ? 'block' : 'none';
  if (reshapeOptions) reshapeOptions.style.display = tool === 'reshape' ? 'block' : 'none';

  // Show cursor indicator
  activeCanvas.style.cursor = 'crosshair';

  showToast(tool === 'brighten' ? 'Pincel aclarar activo' : 'Remodelar activo');
}

function deactivateTool() {
  currentTool = null;

  const brightenBtn = $('#btn-tool-brighten');
  const reshapeBtn = $('#btn-tool-reshape');
  if (brightenBtn) brightenBtn.classList.remove('active');
  if (reshapeBtn) reshapeBtn.classList.remove('active');

  activeCanvas.style.cursor = '';
}

function setupCanvasEvents(canvas) {
  // Touch events
  canvas.addEventListener('touchstart', handleStart, { passive: false });
  canvas.addEventListener('touchmove', handleMove, { passive: false });
  canvas.addEventListener('touchend', handleEnd);
  canvas.addEventListener('touchcancel', handleEnd);

  // Mouse events (for desktop testing)
  canvas.addEventListener('mousedown', handleStart);
  canvas.addEventListener('mousemove', handleMove);
  canvas.addEventListener('mouseup', handleEnd);
  canvas.addEventListener('mouseleave', handleEnd);
}

function getCanvasPos(e) {
  const rect = activeCanvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  let clientX, clientY;

  if (e.touches && e.touches.length > 0) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }

  return {
    x: (clientX - rect.left) * dpr,
    y: (clientY - rect.top) * dpr,
  };
}

function handleStart(e) {
  if (!currentTool) return;
  e.preventDefault();

  const clipId = state.get('selectedClip');
  if (!clipId) return;

  isDrawing = true;
  const pos = getCanvasPos(e);
  lastX = pos.x;
  lastY = pos.y;

  // Save undo at start of stroke
  saveUndo();

  if (currentTool === 'brighten') {
    applyBrighten(pos.x, pos.y);
  } else if (currentTool === 'reshape') {
    // reshape needs movement direction, so just store position
  }
}

function handleMove(e) {
  if (!isDrawing || !currentTool) return;
  e.preventDefault();

  const pos = getCanvasPos(e);

  if (currentTool === 'brighten') {
    applyBrighten(pos.x, pos.y);
  } else if (currentTool === 'reshape') {
    const dx = pos.x - lastX;
    const dy = pos.y - lastY;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      applyReshape(pos.x, pos.y, dx, dy);
    }
  }

  lastX = pos.x;
  lastY = pos.y;
}

function handleEnd(e) {
  if (!isDrawing) return;
  isDrawing = false;

  // Save the canvas state as retouch data for this clip
  const clipId = state.get('selectedClip');
  if (clipId && activeCanvas.width > 0 && activeCanvas.height > 0) {
    const imgData = activeCtx.getImageData(0, 0, activeCanvas.width, activeCanvas.height);
    retouchData.set(clipId, { snapshot: imgData });
  }
}

function applyBrighten(cx, cy) {
  const w = activeCanvas.width;
  const h = activeCanvas.height;
  const dpr = window.devicePixelRatio || 1;
  const radius = brushSize * dpr;
  const intensity = brushIntensity / 100;

  // Get the area around the brush
  const x0 = Math.max(0, Math.floor(cx - radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const x1 = Math.min(w, Math.ceil(cx + radius));
  const y1 = Math.min(h, Math.ceil(cy + radius));
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw <= 0 || rh <= 0) return;

  const imgData = activeCtx.getImageData(x0, y0, rw, rh);
  const data = imgData.data;

  for (let py = 0; py < rh; py++) {
    for (let px = 0; px < rw; px++) {
      const dist = Math.sqrt((x0 + px - cx) ** 2 + (y0 + py - cy) ** 2);
      if (dist > radius) continue;

      // Gaussian-like falloff
      const falloff = Math.exp(-3 * (dist / radius) ** 2);
      const strength = intensity * falloff * 0.15;

      const idx = (py * rw + px) * 4;
      // Brighten: increase RGB, slight desaturation for skin smoothing
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Average for desaturation blend
      const avg = (r + g + b) / 3;

      data[idx]     = Math.min(255, r + (255 - r) * strength + (avg - r) * strength * 0.3);
      data[idx + 1] = Math.min(255, g + (255 - g) * strength + (avg - g) * strength * 0.3);
      data[idx + 2] = Math.min(255, b + (255 - b) * strength + (avg - b) * strength * 0.3);
    }
  }

  activeCtx.putImageData(imgData, x0, y0);
}

function applyReshape(cx, cy, dx, dy) {
  const w = activeCanvas.width;
  const h = activeCanvas.height;
  const dpr = window.devicePixelRatio || 1;
  const radius = brushSize * dpr * 1.5;
  const strength = reshapeStrength / 100;

  // Get source image data for the affected area + buffer
  const buffer = Math.ceil(radius * 0.5);
  const x0 = Math.max(0, Math.floor(cx - radius - buffer));
  const y0 = Math.max(0, Math.floor(cy - radius - buffer));
  const x1 = Math.min(w, Math.ceil(cx + radius + buffer));
  const y1 = Math.min(h, Math.ceil(cy + radius + buffer));
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw <= 0 || rh <= 0) return;

  // Read source pixels
  const srcData = activeCtx.getImageData(x0, y0, rw, rh);
  const dstData = activeCtx.createImageData(rw, rh);

  // Copy source to destination first
  dstData.data.set(srcData.data);

  const src = srcData.data;
  const dst = dstData.data;

  for (let py = 0; py < rh; py++) {
    for (let px = 0; px < rw; px++) {
      const ax = x0 + px;
      const ay = y0 + py;
      const dist = Math.sqrt((ax - cx) ** 2 + (ay - cy) ** 2);
      if (dist > radius) continue;

      // Smooth falloff
      const falloff = (1 - (dist / radius) ** 2) ** 2;
      const push = strength * falloff;

      // Source coordinates (where to sample from)
      const srcX = px - dx * push;
      const srcY = py - dy * push;

      // Bilinear interpolation
      const fx = Math.floor(srcX);
      const fy = Math.floor(srcY);
      const fracX = srcX - fx;
      const fracY = srcY - fy;

      if (fx < 0 || fx >= rw - 1 || fy < 0 || fy >= rh - 1) continue;

      const i00 = (fy * rw + fx) * 4;
      const i10 = (fy * rw + fx + 1) * 4;
      const i01 = ((fy + 1) * rw + fx) * 4;
      const i11 = ((fy + 1) * rw + fx + 1) * 4;
      const dstIdx = (py * rw + px) * 4;

      for (let c = 0; c < 3; c++) {
        const v00 = src[i00 + c];
        const v10 = src[i10 + c];
        const v01 = src[i01 + c];
        const v11 = src[i11 + c];

        const top = v00 + (v10 - v00) * fracX;
        const bot = v01 + (v11 - v01) * fracX;
        dst[dstIdx + c] = Math.round(top + (bot - top) * fracY);
      }
      dst[dstIdx + 3] = 255;
    }
  }

  activeCtx.putImageData(dstData, x0, y0);
}

// Export for use in preview rendering pipeline
export function getRetouchData() {
  return retouchData;
}

export function hasRetouchData(clipId) {
  return retouchData.has(clipId);
}

export function applyRetouchSnapshot(ctx, clipId) {
  const data = retouchData.get(clipId);
  if (data && data.snapshot) {
    ctx.putImageData(data.snapshot, 0, 0);
    return true;
  }
  return false;
}
