/* ==========================================
   MR Studio v2.0 — Reactive State Manager
   ========================================== */

const STATE_VERSION = '2.0.0';

const defaultState = {
  // Clips & Timeline
  clips: [],           // { id, file, type, name, duration, thumb, objectUrl, trimStart, trimEnd, speed }
  timeline: [],        // Track 0: ordered clip ids  (future: multi-track array of arrays)
  selectedClipId: null,
  playheadTime: 0,
  totalDuration: 0,
  timelineZoom: 1,     // 1 = default, 0.5 = zoomed out, 2 = zoomed in

  // Playback
  playing: false,

  // Adjustments (per-clip in future, global for now)
  adjustments: { brightness: 0, contrast: 0, saturate: 0, temperature: 0, sharpen: 0 },
  activePreset: 'none',

  // Text overlays
  textOverlays: [],

  // Audio
  musicFile: null,
  musicUrl: null,
  musicVolume: 0.7,
  originalVolume: 1.0,
  audioFade: true,

  // Export settings
  aspectRatio: '9:16',
  resolution: 1080,
  fps: 30,
  quality: 'high',
  watermark: { enabled: true, position: 'bottom-right', size: 60, opacity: 0.5 },

  // Export state
  exporting: false,
  exportCancel: false,

  // Undo/Redo
  undoStack: [],
  redoStack: [],

  // Project
  projectName: 'Sin título',
  projectId: null,
  lastSaved: null,
  dirty: false,
};

// Simple reactive state with listeners
class StateManager {
  constructor() {
    this._state = JSON.parse(JSON.stringify(defaultState));
    this._listeners = new Map(); // key -> Set of callbacks
    this._globalListeners = new Set();
  }

  get(key) {
    return this._state[key];
  }

  getAll() {
    return this._state;
  }

  set(key, value) {
    const old = this._state[key];
    this._state[key] = value;
    this._notify(key, value, old);
  }

  update(partial) {
    const changed = {};
    for (const [key, value] of Object.entries(partial)) {
      const old = this._state[key];
      this._state[key] = value;
      changed[key] = { value, old };
    }
    for (const [key, { value, old }] of Object.entries(changed)) {
      this._notify(key, value, old);
    }
  }

  // Subscribe to specific key changes
  on(key, callback) {
    if (!this._listeners.has(key)) this._listeners.set(key, new Set());
    this._listeners.get(key).add(callback);
    return () => this._listeners.get(key)?.delete(callback);
  }

  // Subscribe to all changes
  onAny(callback) {
    this._globalListeners.add(callback);
    return () => this._globalListeners.delete(callback);
  }

  _notify(key, value, old) {
    if (this._listeners.has(key)) {
      for (const cb of this._listeners.get(key)) {
        try { cb(value, old, key); } catch (e) { console.error('State listener error:', e); }
      }
    }
    for (const cb of this._globalListeners) {
      try { cb(key, value, old); } catch (e) { console.error('Global listener error:', e); }
    }
  }

  // Snapshot for undo
  snapshot() {
    return {
      clips: this._state.clips.map(c => ({ ...c })),
      timeline: [...this._state.timeline],
      textOverlays: JSON.parse(JSON.stringify(this._state.textOverlays)),
      adjustments: { ...this._state.adjustments },
      activePreset: this._state.activePreset,
    };
  }

  restore(snap) {
    this.update({
      clips: snap.clips,
      timeline: snap.timeline,
      textOverlays: snap.textOverlays,
      adjustments: snap.adjustments,
      activePreset: snap.activePreset,
    });
  }

  // Reset to defaults
  reset() {
    const fresh = JSON.parse(JSON.stringify(defaultState));
    for (const key of Object.keys(fresh)) {
      this.set(key, fresh[key]);
    }
  }

  // Serializable state for IndexedDB
  toJSON() {
    const s = { ...this._state };
    // Strip non-serializable
    delete s.musicFile;
    delete s.exporting;
    delete s.exportCancel;
    s.clips = s.clips.map(c => {
      const { file, objectUrl, ...rest } = c;
      return rest;
    });
    return s;
  }
}

export const state = new StateManager();
export { defaultState, STATE_VERSION };
