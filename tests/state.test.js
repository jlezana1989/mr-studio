import { describe, it, expect, beforeEach, vi } from 'vitest';
import { state, defaultState, STATE_VERSION } from '../js/utils/state.js';

describe('StateManager', () => {
  beforeEach(() => {
    state.reset();
  });

  it('has correct version', () => {
    expect(STATE_VERSION).toBe('2.0.0');
  });

  it('initializes with default values', () => {
    expect(state.get('clips')).toEqual([]);
    expect(state.get('timeline')).toEqual([]);
    expect(state.get('selectedClipId')).toBeNull();
    expect(state.get('playing')).toBe(false);
    expect(state.get('aspectRatio')).toBe('9:16');
    expect(state.get('resolution')).toBe(1080);
    expect(state.get('fps')).toBe(30);
    expect(state.get('projectName')).toBe('Sin título');
  });

  describe('get/set', () => {
    it('sets and gets a value', () => {
      state.set('resolution', 720);
      expect(state.get('resolution')).toBe(720);
    });

    it('sets complex values', () => {
      const clips = [{ id: 1, name: 'test.mp4', type: 'video' }];
      state.set('clips', clips);
      expect(state.get('clips')).toEqual(clips);
    });
  });

  describe('update', () => {
    it('updates multiple keys at once', () => {
      state.update({ resolution: 720, fps: 60, aspectRatio: '16:9' });
      expect(state.get('resolution')).toBe(720);
      expect(state.get('fps')).toBe(60);
      expect(state.get('aspectRatio')).toBe('16:9');
    });
  });

  describe('listeners', () => {
    it('notifies key-specific listeners on set', () => {
      const cb = vi.fn();
      state.on('resolution', cb);
      state.set('resolution', 720);
      expect(cb).toHaveBeenCalledWith(720, 1080, 'resolution');
    });

    it('notifies global listeners on set', () => {
      const cb = vi.fn();
      state.onAny(cb);
      state.set('fps', 60);
      expect(cb).toHaveBeenCalledWith('fps', 60, 30);
    });

    it('unsubscribes correctly', () => {
      const cb = vi.fn();
      const unsub = state.on('resolution', cb);
      unsub();
      state.set('resolution', 720);
      expect(cb).not.toHaveBeenCalled();
    });

    it('notifies per key on update()', () => {
      const resCb = vi.fn();
      const fpsCb = vi.fn();
      state.on('resolution', resCb);
      state.on('fps', fpsCb);
      state.update({ resolution: 720, fps: 60 });
      expect(resCb).toHaveBeenCalledOnce();
      expect(fpsCb).toHaveBeenCalledOnce();
    });

    it('handles errors in listeners gracefully', () => {
      const errorCb = vi.fn(() => { throw new Error('boom'); });
      const goodCb = vi.fn();
      state.on('resolution', errorCb);
      state.on('resolution', goodCb);
      state.set('resolution', 720);
      expect(errorCb).toHaveBeenCalled();
      expect(goodCb).toHaveBeenCalled(); // should still fire
    });
  });

  describe('snapshot/restore', () => {
    it('creates a snapshot of key state', () => {
      state.set('clips', [{ id: 1, name: 'a.mp4' }]);
      state.set('timeline', [1]);
      const snap = state.snapshot();
      expect(snap.clips).toEqual([{ id: 1, name: 'a.mp4' }]);
      expect(snap.timeline).toEqual([1]);
    });

    it('snapshot is a deep copy (mutations dont affect state)', () => {
      state.set('clips', [{ id: 1, name: 'a.mp4' }]);
      const snap = state.snapshot();
      snap.clips[0].name = 'modified';
      expect(state.get('clips')[0].name).toBe('a.mp4');
    });

    it('restores from snapshot', () => {
      state.set('clips', [{ id: 1, name: 'a.mp4' }]);
      state.set('timeline', [1]);
      const snap = state.snapshot();
      state.set('clips', []);
      state.set('timeline', []);
      state.restore(snap);
      expect(state.get('clips')).toEqual([{ id: 1, name: 'a.mp4' }]);
      expect(state.get('timeline')).toEqual([1]);
    });
  });

  describe('reset', () => {
    it('resets to default state', () => {
      state.set('resolution', 720);
      state.set('fps', 60);
      state.set('clips', [{ id: 1 }]);
      state.reset();
      expect(state.get('resolution')).toBe(1080);
      expect(state.get('fps')).toBe(30);
      expect(state.get('clips')).toEqual([]);
    });
  });

  describe('toJSON', () => {
    it('strips non-serializable fields', () => {
      state.set('exporting', true);
      state.set('exportCancel', true);
      state.set('musicFile', new Blob(['fake']));
      const json = state.toJSON();
      expect(json.exporting).toBeUndefined();
      expect(json.exportCancel).toBeUndefined();
      expect(json.musicFile).toBeUndefined();
    });

    it('strips file and objectUrl from clips', () => {
      state.set('clips', [{
        id: 1, name: 'test.mp4', type: 'video',
        file: new File([], 'test.mp4'),
        objectUrl: 'blob:http://localhost/abc',
        duration: 10
      }]);
      const json = state.toJSON();
      expect(json.clips[0].file).toBeUndefined();
      expect(json.clips[0].objectUrl).toBeUndefined();
      expect(json.clips[0].name).toBe('test.mp4');
      expect(json.clips[0].duration).toBe(10);
    });
  });

  describe('getAll', () => {
    it('returns the full state object', () => {
      const all = state.getAll();
      expect(all).toHaveProperty('clips');
      expect(all).toHaveProperty('timeline');
      expect(all).toHaveProperty('resolution');
    });
  });
});
