/* ==========================================
   MR Studio v2.0 — Undo/Redo Manager
   ========================================== */

import { state } from './state.js';
import { bus, Events } from './events.js';
import { showToast } from './helpers.js';

const MAX_UNDO = 30;

export function saveUndo() {
  const snap = state.snapshot();
  const stack = state.get('undoStack');
  stack.push(snap);
  if (stack.length > MAX_UNDO) stack.shift();
  state.set('undoStack', stack);
  state.set('redoStack', []);
  state.set('dirty', true);
}

export function undo() {
  const undoStack = state.get('undoStack');
  if (undoStack.length === 0) return;

  // Save current for redo
  const current = state.snapshot();
  const redoStack = state.get('redoStack');
  redoStack.push(current);
  state.set('redoStack', redoStack);

  // Restore previous
  const prev = undoStack.pop();
  state.set('undoStack', undoStack);
  state.restore(prev);

  bus.emit(Events.TIMELINE_CHANGED);
  showToast('Deshacer');
}

export function redo() {
  const redoStack = state.get('redoStack');
  if (redoStack.length === 0) return;

  // Save current for undo
  const current = state.snapshot();
  const undoStack = state.get('undoStack');
  undoStack.push(current);
  state.set('undoStack', undoStack);

  // Restore next
  const next = redoStack.pop();
  state.set('redoStack', redoStack);
  state.restore(next);

  bus.emit(Events.TIMELINE_CHANGED);
  showToast('Rehacer');
}

export function canUndo() {
  return state.get('undoStack').length > 0;
}

export function canRedo() {
  return state.get('redoStack').length > 0;
}
