import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PLATFORM_PRESETS, getOutputDimensions, getExportMime } from '../js/utils/media.js';

describe('PLATFORM_PRESETS', () => {
  it('has all required platforms', () => {
    expect(PLATFORM_PRESETS).toHaveProperty('tiktok');
    expect(PLATFORM_PRESETS).toHaveProperty('ig_reels');
    expect(PLATFORM_PRESETS).toHaveProperty('ig_feed');
    expect(PLATFORM_PRESETS).toHaveProperty('ig_square');
    expect(PLATFORM_PRESETS).toHaveProperty('telegram');
    expect(PLATFORM_PRESETS).toHaveProperty('horizontal');
  });

  it('TikTok is 9:16 1080p 30fps', () => {
    expect(PLATFORM_PRESETS.tiktok).toEqual({ aspect: '9:16', resolution: '1080p', fps: 30 });
  });

  it('IG Feed is 4:5 1080p', () => {
    expect(PLATFORM_PRESETS.ig_feed).toEqual({ aspect: '4:5', resolution: '1080p', fps: 30 });
  });

  it('IG Square is 1:1 1080p', () => {
    expect(PLATFORM_PRESETS.ig_square).toEqual({ aspect: '1:1', resolution: '1080p', fps: 30 });
  });

  it('Horizontal is 16:9 1080p', () => {
    expect(PLATFORM_PRESETS.horizontal).toEqual({ aspect: '16:9', resolution: '1080p', fps: 30 });
  });
});

describe('getOutputDimensions', () => {
  it('returns correct 9:16 dimensions', () => {
    expect(getOutputDimensions('9:16', '720p')).toEqual([720, 1280]);
    expect(getOutputDimensions('9:16', '1080p')).toEqual([1080, 1920]);
    expect(getOutputDimensions('9:16', '4k')).toEqual([2160, 3840]);
  });

  it('returns correct 16:9 dimensions', () => {
    expect(getOutputDimensions('16:9', '720p')).toEqual([1280, 720]);
    expect(getOutputDimensions('16:9', '1080p')).toEqual([1920, 1080]);
    expect(getOutputDimensions('16:9', '4k')).toEqual([3840, 2160]);
  });

  it('returns correct 1:1 dimensions', () => {
    expect(getOutputDimensions('1:1', '1080p')).toEqual([1080, 1080]);
  });

  it('returns correct 4:5 dimensions', () => {
    expect(getOutputDimensions('4:5', '1080p')).toEqual([1080, 1350]);
  });

  it('defaults to 1080p for unknown resolution', () => {
    expect(getOutputDimensions('9:16', 'unknown')).toEqual([1080, 1920]);
  });

  it('defaults to [1080, 1920] for unknown aspect ratio', () => {
    expect(getOutputDimensions('3:2', '1080p')).toEqual([1080, 1920]);
  });
});

describe('getExportMime', () => {
  it('returns a valid MIME type string', () => {
    const mime = getExportMime();
    expect(mime).toMatch(/^video\/(mp4|webm)/);
  });
});
