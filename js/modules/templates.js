/* ==========================================
   MR Studio v2.0 — MR Templates Module
   8 reusable templates with presets
   ========================================== */

import { state } from '../utils/state.js';
import { bus, Events } from '../utils/events.js';
import { $, showToast } from '../utils/helpers.js';
import { saveUndo } from '../utils/undo.js';

const TEMPLATES = [
  {
    id: 'daily-vlog',
    name: 'Daily Vlog',
    emoji: '📱',
    desc: 'Casual, luminoso, perfecto para contenido diario',
    adjustments: { brightness: 10, contrast: 5, saturate: 15, temperature: 10, shadows: 0, highlights: 5, sharpness: 5, exposure: 5 },
    watermark: { enabled: true, position: 'bottom-right', size: 50, opacity: 40 },
    textOverlays: [
      { text: '', position: 'bottom', size: 'medium', color: '#ffffff', bg: 'dark', startTime: 0, duration: 3 },
    ],
    aspect: '9:16',
  },
  {
    id: 'travel',
    name: 'Travel',
    emoji: '✈️',
    desc: 'Colores vivos, cinemático, para contenido de viaje',
    adjustments: { brightness: 5, contrast: 15, saturate: 25, temperature: 5, shadows: -5, highlights: 5, sharpness: 10, exposure: 5 },
    watermark: { enabled: true, position: 'bottom-right', size: 60, opacity: 50 },
    textOverlays: [
      { text: '', position: 'center', size: 'large', color: '#ffffff', bg: 'none', startTime: 0, duration: 4 },
    ],
    aspect: '9:16',
  },
  {
    id: 'foodie',
    name: 'Foodie',
    emoji: '🍽️',
    desc: 'Tonos cálidos, apetecibles, para contenido gastronómico',
    adjustments: { brightness: 10, contrast: 10, saturate: 30, temperature: 20, shadows: 5, highlights: 10, sharpness: 5, exposure: 5 },
    watermark: { enabled: true, position: 'top-right', size: 45, opacity: 35 },
    textOverlays: [],
    aspect: '1:1',
  },
  {
    id: 'lifestyle',
    name: 'Lifestyle',
    emoji: '🌸',
    desc: 'Suave, elegante, tonos rosados',
    adjustments: { brightness: 8, contrast: 5, saturate: 10, temperature: 12, shadows: 5, highlights: 8, sharpness: 0, exposure: 5 },
    watermark: { enabled: true, position: 'bottom-right', size: 55, opacity: 45 },
    textOverlays: [
      { text: '', position: 'bottom', size: 'medium', color: '#d4849a', bg: 'dark', startTime: 0, duration: 3 },
    ],
    aspect: '9:16',
  },
  {
    id: 'glamour',
    name: 'Glamour',
    emoji: '💎',
    desc: 'Alto contraste, satinado, contenido premium',
    adjustments: { brightness: 5, contrast: 20, saturate: 20, temperature: 5, shadows: -10, highlights: 15, sharpness: 15, exposure: 0 },
    watermark: { enabled: true, position: 'bottom-right', size: 65, opacity: 55 },
    textOverlays: [
      { text: '', position: 'center', size: 'large', color: '#d4849a', bg: 'none', startTime: 0, duration: 3 },
    ],
    aspect: '9:16',
  },
  {
    id: 'minimal',
    name: 'Minimal',
    emoji: '◻️',
    desc: 'Limpio, neutro, sin distracciones',
    adjustments: { brightness: 0, contrast: 5, saturate: -10, temperature: -5, shadows: 0, highlights: 0, sharpness: 5, exposure: 0 },
    watermark: { enabled: false, position: 'bottom-right', size: 40, opacity: 30 },
    textOverlays: [],
    aspect: '9:16',
  },
  {
    id: 'announcement',
    name: 'Announcement',
    emoji: '📢',
    desc: 'Texto grande, perfecto para anuncios y noticias',
    adjustments: { brightness: -5, contrast: 15, saturate: -15, temperature: 0, shadows: -5, highlights: 0, sharpness: 5, exposure: -5 },
    watermark: { enabled: true, position: 'bottom-right', size: 60, opacity: 50 },
    textOverlays: [
      { text: '', position: 'center', size: 'large', color: '#ffffff', bg: 'dark', startTime: 0, duration: 5 },
      { text: '', position: 'bottom', size: 'small', color: '#d4849a', bg: 'none', startTime: 0, duration: 5 },
    ],
    aspect: '9:16',
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    emoji: '🎬',
    desc: 'Tono de película, ideal para contenido dramatizado',
    adjustments: { brightness: -5, contrast: 25, saturate: -15, temperature: -5, shadows: -10, highlights: -5, sharpness: 10, exposure: -5 },
    watermark: { enabled: true, position: 'bottom-right', size: 60, opacity: 40 },
    textOverlays: [],
    aspect: '16:9',
  },
];

export function initTemplates() {
  buildTemplateUI();
}

function buildTemplateUI() {
  // Find or create template section in adjust panel (or its own panel if it exists)
  const panelAdjust = $('#panel-adjust');
  if (!panelAdjust) return;

  const section = document.createElement('div');
  section.className = 'edit-section';
  section.innerHTML = `
    <h3 class="section-subtitle">MR Templates</h3>
    <div class="template-grid">
      ${TEMPLATES.map(t => `
        <button class="template-card" data-template="${t.id}">
          <span class="template-emoji">${t.emoji}</span>
          <span class="template-name">${t.name}</span>
        </button>
      `).join('')}
    </div>
  `;

  // Insert at top of adjust panel
  panelAdjust.insertBefore(section, panelAdjust.children[1] || null);

  // Wire buttons
  section.querySelectorAll('.template-card').forEach(card => {
    card.addEventListener('click', () => {
      const template = TEMPLATES.find(t => t.id === card.dataset.template);
      if (!template) return;
      applyTemplate(template);

      // Highlight
      section.querySelectorAll('.template-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
    });
  });
}

function applyTemplate(template) {
  saveUndo();

  // Apply adjustments
  state.set('adjustments', { ...template.adjustments });

  // Apply watermark
  state.set('watermark', { ...template.watermark });

  // Apply aspect ratio
  state.set('aspect', template.aspect);
  document.querySelectorAll('[data-ratio]').forEach(b => {
    b.classList.toggle('active', b.dataset.ratio === template.aspect);
  });

  // Apply text overlays if template has them and user has no custom ones
  if (template.textOverlays.length > 0) {
    const existing = state.get('textOverlays') || [];
    if (existing.length === 0) {
      // Only add template overlays if user hasn't set any
      state.set('textOverlays', template.textOverlays.map((t, i) => ({
        ...t, id: `tpl-${i}`,
      })));
    }
  }

  // Update slider UIs
  const sliderKeys = ['exposure', 'brightness', 'contrast', 'saturate', 'temperature', 'shadows', 'highlights', 'sharpness'];
  sliderKeys.forEach(key => {
    const slider = $(`#adj-${key}`);
    if (slider) slider.value = template.adjustments[key] || 0;
    const valEl = $(`#val-${key}`);
    if (valEl) valEl.textContent = template.adjustments[key] || 0;
  });

  // Update watermark UI
  const wmEnabled = $('#wm-enabled');
  if (wmEnabled) wmEnabled.checked = template.watermark.enabled;
  const wmOptions = $('#wm-options');
  if (wmOptions) wmOptions.style.display = template.watermark.enabled ? 'block' : 'none';
  const wmPos = $('#wm-position');
  if (wmPos) wmPos.value = template.watermark.position;
  const wmSize = $('#wm-size');
  if (wmSize) wmSize.value = template.watermark.size;
  const wmSizeVal = $('#val-wm-size');
  if (wmSizeVal) wmSizeVal.textContent = template.watermark.size;
  const wmOpacity = $('#wm-opacity');
  if (wmOpacity) wmOpacity.value = template.watermark.opacity;
  const wmOpacityVal = $('#val-wm-opacity');
  if (wmOpacityVal) wmOpacityVal.textContent = template.watermark.opacity;

  bus.emit(Events.PREVIEW_RENDER);
  bus.emit(Events.PREVIEW_RESIZE);
  showToast(`Template: ${template.name}`);
}
