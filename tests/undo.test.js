import { describe, it, expect, beforeEach, vi } from 'vitest';
import { state } from '../js/utils/state.js';
import { bus } from '../js/utils/events.js';
import { saveUndo, undo, redo, canUndo, canRedo } from '../js/utils/undo.js';

// Mock showToast since it needs DOM
vi.mock('../js/utils/helpers.js', async () => {
  const actual = await vi.importActual('../js/utils/helpers.js');
  return { ...actual, showToast: vi.fn(), $: () => null };
});

describe('Undo/Redo Manager', () => {
  beforeEach(() => {
    state.reset();
    bus.clear();
  });

  it('starts with empty undo/redo stacks', () => {
    expect(canUndo()).toBe(false);
    expect(canRedo()).toBe(false);
  });

  it('saveUndo pushes current snapshot to undo stack', () => {
    state.set('clips', [{ id: 1, name: 'a.mp4' }]);
    state.set('timeline', [1]);
    saveUndo();
    expect(canUndo()).toBe(true);
    expect(state.get('dirty')).toBe(true);
  });

  it('saveUndo clears redo stack', () => {
    // Build up some undo history
    saveUndo();
    state.set('clips', [{ id: 1 }]);
    saveUndo();

    // Undo to create redo entries
    undo();
    expect(canRedo()).toBe(true);

    // New action clears redo
    saveUndo();
    expect(canRedo()).toBe(false);
  });

  it('undo restores previous state', () => {
    state.set('clips', [{ id: 1, name: 'first' }]);
    state.set('timeline', [1]);
    saveUndo();

    // Change state
    state.set('clips', [{ id: 2, name: 'second' }]);
    state.set('timeline', [2]);

    undo();

    expect(state.get('clips')).toEqual([{ id: 1, name: 'first' }]);
    expect(state.get('timeline')).toEqual([1]);
  });

  it('redo restores undone state', () => {
    // saveUndo captures the CURRENT state before the change
    state.set('clips', [{ id: 1, name: 'first' }]);
    state.set('timeline', [1]);
    saveUndo(); // saves snapshot with 'first'

    // Now change state
    state.set('clips', [{ id: 2, name: 'second' }]);
    state.set('timeline', [2]);

    // Undo: saves current ('second') to redo, restores 'first'
    undo();
    expect(state.get('clips')[0].name).toBe('first');

    // Redo: saves current ('first') to undo, restores 'second'
    redo();
    expect(state.get('clips')[0].name).toBe('second');
  });

  it('undo does nothing when stack is empty', () => {
    state.set('clips', [{ id: 1, name: 'orig' }]);
    undo();
    expect(state.get('clips')[0].name).toBe('orig');
  });

  it('redo does nothing when stack is empty', () => {
    state.set('clips', [{ id: 1, name: 'orig' }]);
    redo();
    expect(state.get('clips')[0].name).toBe('orig');
  });

  it('limits undo stack to 30 entries', () => {
    for (let i = 0; i < 35; i++) {
      state.set('clips', [{ id: i }]);
      saveUndo();
    }
    expect(state.get('undoStack').length).toBeLessThanOrEqual(30);
  });

  it('emits TIMELINE_CHANGED on undo', () => {
    const handler = vi.fn();
    bus.on('timeline:changed', handler);

    saveUndo();
    state.set('clips', [{ id: 1 }]);
    undo();

    expect(handler).toHaveBeenCalled();
  });

  it('emits TIMELINE_CHANGED on redo', () => {
    const handler = vi.fn();
    bus.on('timeline:changed', handler);

    saveUndo();
    state.set('clips', [{ id: 1 }]);
    undo();
    handler.mockClear();

    redo();
    expect(handler).toHaveBeenCalled();
  });
});
