/* ==========================================
   MR Studio v2.0 PRO — Main Application
   ========================================== */

import { state } from './utils/state.js';
import { bus, Events } from './utils/events.js';
import { $, showToast, debounce } from './utils/helpers.js';
import { detectCapabilities } from './utils/media.js';
import { undo, redo } from './utils/undo.js';

// Module imports (will be added as modules are built)
// import { initTimeline } from './modules/timeline.js';
// import { initPreview } from './modules/preview.js';
// import { initImport } from './modules/import.js';
// import { initExport } from './modules/export.js';
// import { initAudio } from './modules/audio.js';
// import { initText } from './modules/text.js';
// import { initAdjustments } from './modules/adjustments.js';
// import { initProjects } from './modules/projects.js';

class MRStudioApp {
  constructor() {
    this.caps = detectCapabilities();
    this.initialized = false;
  }

  async init() {
    if (this.initialized) return;

    // Show splash
    this._showSplash();

    // Set up global keyboard shortcuts
    this._initKeyboard();

    // Set up tab navigation
    this._initTabs();

    // Set up responsive preview
    this._initPreviewResize();

    // Initialize modules (added as they're built)
    // await initImport();
    // await initTimeline();
    // await initPreview();
    // await initAdjustments();
    // await initText();
    // await initAudio();
    // await initExport();
    // await initProjects();

    // Log capabilities
    console.log('MR Studio v2.0 PRO');
    console.log('Capabilities:', this.caps);

    this.initialized = true;

    // Hide splash after a short delay
    setTimeout(() => this._hideSplash(), 1800);
  }

  _showSplash() {
    const splash = $('#splash');
    if (splash) splash.style.display = 'flex';
  }

  _hideSplash() {
    const splash = $('#splash');
    if (!splash) return;
    splash.style.opacity = '0';
    splash.style.transition = 'opacity 0.6s ease';
    setTimeout(() => {
      splash.style.display = 'none';
      splash.style.opacity = '1';
    }, 600);
  }

  _initKeyboard() {
    document.addEventListener('keydown', (e) => {
      // Ctrl/Cmd + Z = undo
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'z') {
        e.preventDefault();
        undo();
        bus.emit(Events.UNDO);
      }
      // Ctrl/Cmd + Shift + Z = redo
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'z') {
        e.preventDefault();
        redo();
        bus.emit(Events.REDO);
      }
      // Ctrl/Cmd + Y = redo (alternative)
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        redo();
        bus.emit(Events.REDO);
      }
      // Space = play/pause (when not in input)
      if (e.key === ' ' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
        e.preventDefault();
        bus.emit(state.get('playing') ? Events.PAUSE : Events.PLAY);
      }
    });
  }

  _initTabs() {
    const tabBtns = document.querySelectorAll('.tabs .tab');
    const panels = document.querySelectorAll('.panel');

    tabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        tabBtns.forEach(b => b.classList.remove('active'));
        panels.forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const panel = document.getElementById(`panel-${tab}`);
        if (panel) panel.classList.add('active');
        bus.emit(Events.TAB_SWITCH, tab);
      });
    });
  }

  _initPreviewResize() {
    const resizePreview = debounce(() => {
      bus.emit(Events.PREVIEW_RESIZE);
    }, 200);
    window.addEventListener('resize', resizePreview);
  }
}

// Boot
const app = new MRStudioApp();
document.addEventListener('DOMContentLoaded', () => app.init());

// Public API
window.MRStudio = {
  state,
  bus,
  Events,
  get caps() { return app.caps; },
};
