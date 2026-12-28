/* ==========================================
   MR Studio v2.0 — Adjustments Module
   Color correction, speed, crop, rotate, mirror
   ========================================== */

import { state } from '../utils/state.js';
import { bus, Events } from '../utils/events.js';
import { $, showToast } from '../utils/helpers.js';
import { saveUndo } from '../utils/undo.js';

export function initAdjustments() {
  // --- Sliders ---
  const sliders = [
    { id: 'adj-brightness', key: 'brightness', label: 'val-brightness' },
    { id: 'adj-contrast',   key: 'contrast',   label: 'val-contrast' },
    { id: 'adj-saturate',   key: 'saturate',    label: 'val-saturate' },
    { id: 'adj-temperature',key: 'temperature', label: 'val-temperature' },
    { id: 'adj-shadows',    key: 'shadows',     label: 'val-shadows' },
    { id: 'adj-highlights', key: 'highlights',  label: 'val-highlights' },
    { id: 'adj-sharpness',  key: 'sharpness',   label: 'val-sharpness' },
    { id: 'adj-exposure',   key: 'exposure',    label: 'val-exposure' },
  ];

  sliders.forEach(({ id, key, label }) => {
    const slider = $(`#${id}`);
    const valEl = $(`#${label}`);
    if (!slider) return;

    slider.addEventListener('input', () => {
      const adj = { ...state.get('adjustments') };
      adj[key] = parseInt(slider.value);
      state.set('adjustments', adj);
      if (valEl) valEl.textContent = slider.value;
      bus.emit(Events.PREVIEW_RENDER);
    });

    slider.addEventListener('change', () => {
      saveUndo();
    });
  });

  // --- Reset adjustments ---
  const resetBtn = $('#btn-reset-adjustments');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      saveUndo();
      state.set('adjustments', {
        brightness: 0, contrast: 0, saturate: 0,
        temperature: 0, shadows: 0, highlights: 0,
        sharpness: 0, exposure: 0,
      });
      sliders.forEach(({ id, key }) => {
        const slider = $(`#${id}`);
        if (slider) slider.value = 0;
        const valEl = $(`#val-${key}`);
        if (valEl) valEl.textContent = '0';
      });
      bus.emit(Events.PREVIEW_RENDER);
      showToast('Ajustes restablecidos');
    });
  }

  // --- Speed control ---
  const speedSlider = $('#adj-speed');
  const speedVal = $('#val-speed');
  if (speedSlider) {
    speedSlider.addEventListener('input', () => {
      const speed = parseFloat(speedSlider.value);
      if (speedVal) speedVal.textContent = speed.toFixed(1) + 'x';

      const selectedId = state.get('selectedClip');
      if (!selectedId) {
        showToast('Selecciona un clip primero');
        return;
      }

      const clips = state.get('clips').map(c =>
        c.id === selectedId ? { ...c, speed } : c
      );
      state.set('clips', clips);
      bus.emit(Events.CLIP_UPDATED, selectedId);
      bus.emit(Events.TIMELINE_CHANGED);
    });

    speedSlider.addEventListener('change', () => saveUndo());
  }

  // --- Rotate ---
  const rotateBtn = $('#btn-rotate');
  if (rotateBtn) {
    rotateBtn.addEventListener('click', () => {
      const selectedId = state.get('selectedClip');
      if (!selectedId) { showToast('Selecciona un clip'); return; }
      saveUndo();

      const clips = state.get('clips').map(c => {
        if (c.id !== selectedId) return c;
        const rotation = ((c.rotation || 0) + 90) % 360;
        return { ...c, rotation };
      });
      state.set('clips', clips);
      bus.emit(Events.CLIP_UPDATED, selectedId);
      bus.emit(Events.PREVIEW_RENDER);
      showToast('Rotado 90°');
    });
  }

  // --- Mirror ---
  const mirrorHBtn = $('#btn-mirror-h');
  const mirrorVBtn = $('#btn-mirror-v');

  if (mirrorHBtn) {
    mirrorHBtn.addEventListener('click', () => {
      const selectedId = state.get('selectedClip');
      if (!selectedId) { showToast('Selecciona un clip'); return; }
      saveUndo();

      const clips = state.get('clips').map(c => {
        if (c.id !== selectedId) return c;
        return { ...c, mirrorH: !c.mirrorH };
      });
      state.set('clips', clips);
      bus.emit(Events.CLIP_UPDATED, selectedId);
      bus.emit(Events.PREVIEW_RENDER);
      showToast('Espejo horizontal');
    });
  }

  if (mirrorVBtn) {
    mirrorVBtn.addEventListener('click', () => {
      const selectedId = state.get('selectedClip');
      if (!selectedId) { showToast('Selecciona un clip'); return; }
      saveUndo();

      const clips = state.get('clips').map(c => {
        if (c.id !== selectedId) return c;
        return { ...c, mirrorV: !c.mirrorV };
      });
      state.set('clips', clips);
      bus.emit(Events.CLIP_UPDATED, selectedId);
      bus.emit(Events.PREVIEW_RENDER);
      showToast('Espejo vertical');
    });
  }

  // --- Filters (presets) ---
  document.querySelectorAll('[data-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      saveUndo();
      const f = btn.dataset.filter;
      const presets = getFilterPresets();
      const preset = presets[f];
      if (preset) {
        state.set('adjustments', { ...preset });
        // Update slider UI
        sliders.forEach(({ id, key }) => {
          const slider = $(`#${id}`);
          if (slider) slider.value = preset[key] || 0;
          const valEl = $(`#val-${key}`);
          if (valEl) valEl.textContent = preset[key] || 0;
        });
        bus.emit(Events.PREVIEW_RENDER);
        showToast(`Filtro: ${f}`);
      }

      // Highlight active
      document.querySelectorAll('[data-filter]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // --- Blur / Pixelate for privacy ---
  const blurBtn = $('#btn-blur');
  if (blurBtn) {
    blurBtn.addEventListener('click', () => {
      const selectedId = state.get('selectedClip');
      if (!selectedId) { showToast('Selecciona un clip'); return; }
      saveUndo();

      const clips = state.get('clips').map(c => {
        if (c.id !== selectedId) return c;
        const blurLevel = (c.blurLevel || 0) === 0 ? 10 : 0;
        return { ...c, blurLevel };
      });
      state.set('clips', clips);
      bus.emit(Events.CLIP_UPDATED, selectedId);
      bus.emit(Events.PREVIEW_RENDER);
    });
  }

  // --- Update UI when clip selection changes ---
  bus.on(Events.CLIP_SELECTED, (clipId) => {
    const clip = state.get('clips').find(c => c.id === clipId);
    if (!clip) return;

    // Update speed slider
    if (speedSlider) {
      speedSlider.value = clip.speed || 1;
      if (speedVal) speedVal.textContent = (clip.speed || 1).toFixed(1) + 'x';
    }
  });
}

function getFilterPresets() {
  return {
    'Original': {
      brightness: 0, contrast: 0, saturate: 0,
      temperature: 0, shadows: 0, highlights: 0,
      sharpness: 0, exposure: 0,
    },
    'Warm': {
      brightness: 5, contrast: 10, saturate: 15,
      temperature: 20, shadows: 0, highlights: 5,
      sharpness: 0, exposure: 5,
    },
    'Cool': {
      brightness: 0, contrast: 5, saturate: -10,
      temperature: -20, shadows: 5, highlights: 0,
      sharpness: 0, exposure: 0,
    },
    'Cinematic': {
      brightness: -5, contrast: 25, saturate: -15,
      temperature: -5, shadows: -10, highlights: -5,
      sharpness: 10, exposure: -5,
    },
    'Glamour': {
      brightness: 10, contrast: 5, saturate: 20,
      temperature: 10, shadows: 5, highlights: 10,
      sharpness: 5, exposure: 5,
    },
    'B&W': {
      brightness: 5, contrast: 20, saturate: -100,
      temperature: 0, shadows: 0, highlights: 10,
      sharpness: 10, exposure: 0,
    },
    'Vintage': {
      brightness: -5, contrast: -10, saturate: -20,
      temperature: 15, shadows: 10, highlights: -10,
      sharpness: -5, exposure: -5,
    },
    'Vivid': {
      brightness: 5, contrast: 15, saturate: 40,
      temperature: 5, shadows: 0, highlights: 5,
      sharpness: 5, exposure: 5,
    },
  };
}
