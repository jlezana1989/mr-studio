import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  formatTime,
  formatTimePrecise,
  formatSize,
  clamp,
  debounce,
  throttle,
  getFileCategory,
  nextClipId,
  nextTextId,
} from '../js/utils/helpers.js';

describe('formatTime', () => {
  it('formats seconds to m:ss', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(5)).toBe('0:05');
    expect(formatTime(60)).toBe('1:00');
    expect(formatTime(90)).toBe('1:30');
    expect(formatTime(125)).toBe('2:05');
    expect(formatTime(3661)).toBe('61:01');
  });

  it('handles edge cases', () => {
    expect(formatTime(null)).toBe('0:00');
    expect(formatTime(undefined)).toBe('0:00');
    expect(formatTime(NaN)).toBe('0:00');
    expect(formatTime(-5)).toBe('0:00');
  });
});

describe('formatTimePrecise', () => {
  it('formats with decimal precision', () => {
    expect(formatTimePrecise(0)).toBe('0:00.0');
    expect(formatTimePrecise(5.5)).toBe('0:05.5');
    expect(formatTimePrecise(90.3)).toBe('1:30.3');
  });

  it('handles edge cases', () => {
    expect(formatTimePrecise(null)).toBe('0:00.0');
    expect(formatTimePrecise(NaN)).toBe('0:00.0');
    expect(formatTimePrecise(-1)).toBe('0:00.0');
  });
});

describe('formatSize', () => {
  it('formats bytes correctly', () => {
    expect(formatSize(500)).toBe('500 B');
    expect(formatSize(1024)).toBe('1.0 KB');
    expect(formatSize(1536)).toBe('1.5 KB');
    expect(formatSize(1048576)).toBe('1.0 MB');
    expect(formatSize(2621440)).toBe('2.5 MB');
  });
});

describe('clamp', () => {
  it('clamps values within range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(0, 0, 10)).toBe(0);
    expect(clamp(10, 0, 10)).toBe(10);
  });
});

describe('debounce', () => {
  it('debounces function calls', async () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const debounced = debounce(fn, 100);

    debounced('a');
    debounced('b');
    debounced('c');

    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledOnce();
    expect(fn).toHaveBeenCalledWith('c');
    vi.useRealTimers();
  });
});

describe('throttle', () => {
  it('throttles function calls', () => {
    const fn = vi.fn();
    const throttled = throttle(fn, 100);

    // First call goes through immediately
    throttled('a');
    expect(fn).toHaveBeenCalledWith('a');

    // Calls within throttle window are dropped
    throttled('b');
    throttled('c');
    expect(fn).toHaveBeenCalledOnce();
  });
});

describe('getFileCategory', () => {
  it('detects video files by MIME type', () => {
    expect(getFileCategory({ type: 'video/mp4', name: 'clip.mp4' })).toBe('video');
    expect(getFileCategory({ type: 'video/webm', name: 'clip.webm' })).toBe('video');
  });

  it('detects image files by MIME type', () => {
    expect(getFileCategory({ type: 'image/jpeg', name: 'photo.jpg' })).toBe('image');
    expect(getFileCategory({ type: 'image/png', name: 'photo.png' })).toBe('image');
  });

  it('detects by extension when MIME is empty', () => {
    expect(getFileCategory({ type: '', name: 'clip.mp4' })).toBe('video');
    expect(getFileCategory({ type: '', name: 'clip.mov' })).toBe('video');
    expect(getFileCategory({ type: '', name: 'photo.jpg' })).toBe('image');
    expect(getFileCategory({ type: '', name: 'photo.heic' })).toBe('image');
  });

  it('returns null for unsupported types', () => {
    expect(getFileCategory({ type: 'application/pdf', name: 'doc.pdf' })).toBeNull();
    expect(getFileCategory({ type: '', name: 'file.txt' })).toBeNull();
  });
});

describe('nextClipId / nextTextId', () => {
  it('returns incrementing IDs', () => {
    const a = nextClipId();
    const b = nextClipId();
    expect(b).toBe(a + 1);
  });

  it('text IDs are independent from clip IDs', () => {
    const t1 = nextTextId();
    const t2 = nextTextId();
    expect(t2).toBe(t1 + 1);
  });
});
