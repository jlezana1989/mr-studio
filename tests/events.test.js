import { describe, it, expect, beforeEach, vi } from 'vitest';
import { bus, Events } from '../js/utils/events.js';

describe('EventBus', () => {
  beforeEach(() => {
    bus.clear();
  });

  it('exports standard event constants', () => {
    expect(Events.CLIP_ADDED).toBe('clip:added');
    expect(Events.TIMELINE_CHANGED).toBe('timeline:changed');
    expect(Events.EXPORT_START).toBe('export:start');
    expect(Events.UNDO).toBe('undo');
    expect(Events.PROJECT_SAVE).toBe('project:save');
  });

  describe('on/emit', () => {
    it('calls handler when event is emitted', () => {
      const handler = vi.fn();
      bus.on('test', handler);
      bus.emit('test', 'data1', 'data2');
      expect(handler).toHaveBeenCalledWith('data1', 'data2');
    });

    it('supports multiple handlers per event', () => {
      const h1 = vi.fn();
      const h2 = vi.fn();
      bus.on('test', h1);
      bus.on('test', h2);
      bus.emit('test');
      expect(h1).toHaveBeenCalledOnce();
      expect(h2).toHaveBeenCalledOnce();
    });

    it('does nothing for events with no handlers', () => {
      expect(() => bus.emit('nonexistent')).not.toThrow();
    });

    it('handles errors in handlers gracefully', () => {
      const errorHandler = vi.fn(() => { throw new Error('boom'); });
      const goodHandler = vi.fn();
      bus.on('test', errorHandler);
      bus.on('test', goodHandler);
      bus.emit('test');
      expect(goodHandler).toHaveBeenCalled();
    });
  });

  describe('once', () => {
    it('fires handler only once', () => {
      const handler = vi.fn();
      bus.once('test', handler);
      bus.emit('test', 'a');
      bus.emit('test', 'b');
      expect(handler).toHaveBeenCalledOnce();
      expect(handler).toHaveBeenCalledWith('a');
    });
  });

  describe('off', () => {
    it('removes a specific handler', () => {
      const handler = vi.fn();
      bus.on('test', handler);
      bus.off('test', handler);
      bus.emit('test');
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('unsubscribe (return value)', () => {
    it('on() returns an unsubscribe function', () => {
      const handler = vi.fn();
      const unsub = bus.on('test', handler);
      unsub();
      bus.emit('test');
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('clear', () => {
    it('clears all handlers for a specific event', () => {
      const h1 = vi.fn();
      const h2 = vi.fn();
      bus.on('a', h1);
      bus.on('b', h2);
      bus.clear('a');
      bus.emit('a');
      bus.emit('b');
      expect(h1).not.toHaveBeenCalled();
      expect(h2).toHaveBeenCalled();
    });

    it('clears all handlers when called without args', () => {
      const h1 = vi.fn();
      const h2 = vi.fn();
      bus.on('a', h1);
      bus.on('b', h2);
      bus.clear();
      bus.emit('a');
      bus.emit('b');
      expect(h1).not.toHaveBeenCalled();
      expect(h2).not.toHaveBeenCalled();
    });
  });
});
