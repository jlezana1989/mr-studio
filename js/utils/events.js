/* ==========================================
   MR Studio v2.0 — Event Bus
   ========================================== */

class EventBus {
  constructor() {
    this._handlers = new Map();
  }

  on(event, handler) {
    if (!this._handlers.has(event)) this._handlers.set(event, new Set());
    this._handlers.get(event).add(handler);
    return () => this._handlers.get(event)?.delete(handler);
  }

  once(event, handler) {
    const wrapper = (...args) => {
      this._handlers.get(event)?.delete(wrapper);
      handler(...args);
    };
    return this.on(event, wrapper);
  }

  emit(event, ...args) {
    if (this._handlers.has(event)) {
      for (const handler of this._handlers.get(event)) {
        try { handler(...args); } catch (e) { console.error(`Event "${event}" handler error:`, e); }
      }
    }
  }

  off(event, handler) {
    this._handlers.get(event)?.delete(handler);
  }

  clear(event) {
    if (event) {
      this._handlers.delete(event);
    } else {
      this._handlers.clear();
    }
  }
}

export const bus = new EventBus();

// Standard events
export const Events = {
  // Clip lifecycle
  CLIP_ADDED: 'clip:added',
  CLIP_REMOVED: 'clip:removed',
  CLIP_SELECTED: 'clip:selected',
  CLIP_UPDATED: 'clip:updated',

  // Timeline
  TIMELINE_CHANGED: 'timeline:changed',
  TIMELINE_SPLIT: 'timeline:split',
  TIMELINE_REORDER: 'timeline:reorder',
  PLAYHEAD_MOVED: 'playhead:moved',
  PLAYHEAD_SEEK: 'playhead:seek',

  // Playback
  PLAY: 'playback:play',
  PAUSE: 'playback:pause',
  STOP: 'playback:stop',

  // Preview
  PREVIEW_RENDER: 'preview:render',
  PREVIEW_RESIZE: 'preview:resize',

  // Export
  EXPORT_START: 'export:start',
  EXPORT_PROGRESS: 'export:progress',
  EXPORT_DONE: 'export:done',
  EXPORT_ERROR: 'export:error',
  EXPORT_CANCEL: 'export:cancel',

  // Undo
  UNDO: 'undo',
  REDO: 'redo',

  // UI
  TAB_SWITCH: 'ui:tab',
  TOAST: 'ui:toast',
  MODAL_OPEN: 'ui:modal:open',
  MODAL_CLOSE: 'ui:modal:close',

  // Project
  PROJECT_SAVE: 'project:save',
  PROJECT_LOAD: 'project:load',
  PROJECT_NEW: 'project:new',
};
