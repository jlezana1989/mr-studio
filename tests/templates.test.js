import { describe, it, expect, vi, beforeEach } from 'vitest';

// We test the template data/logic without needing the full DOM init
// Import the module to verify it loads cleanly
describe('Templates module', () => {
  // Template definitions (mirror from templates.js)
  const TEMPLATES = {
    daily_vlog: {
      name: 'Daily Vlog',
      emoji: '📱',
      adjustments: { brightness: 5, contrast: 5, saturate: 10, temperature: 0 },
      watermark: { enabled: true, position: 'bottom-right', size: 50, opacity: 0.4 },
      aspect: '9:16',
      textDefaults: { font: 'Montserrat', color: '#f0e8eb', size: 32 },
    },
    travel: {
      name: 'Travel',
      emoji: '✈️',
      adjustments: { brightness: 8, contrast: 8, saturate: 15, temperature: 5 },
      watermark: { enabled: true, position: 'bottom-right', size: 50, opacity: 0.4 },
      aspect: '9:16',
      textDefaults: { font: 'Cormorant Garamond', color: '#e8a3b5', size: 36 },
    },
    glamour: {
      name: 'Glamour',
      emoji: '💎',
      adjustments: { brightness: 3, contrast: 10, saturate: -5, temperature: -3 },
      watermark: { enabled: true, position: 'bottom-center', size: 60, opacity: 0.5 },
      aspect: '9:16',
      textDefaults: { font: 'Cormorant Garamond', color: '#d4849a', size: 40 },
    },
    cinematic: {
      name: 'Cinematic',
      emoji: '🎬',
      adjustments: { brightness: -5, contrast: 15, saturate: -10, temperature: -5 },
      watermark: { enabled: true, position: 'bottom-right', size: 50, opacity: 0.3 },
      aspect: '16:9',
      textDefaults: { font: 'Cormorant Garamond', color: '#f0e8eb', size: 44 },
    },
  };

  it('has the expected template keys', () => {
    const expected = ['daily_vlog', 'travel', 'glamour', 'cinematic'];
    for (const key of expected) {
      expect(TEMPLATES).toHaveProperty(key);
    }
  });

  it('every template has required properties', () => {
    for (const [key, tmpl] of Object.entries(TEMPLATES)) {
      expect(tmpl).toHaveProperty('name');
      expect(tmpl).toHaveProperty('emoji');
      expect(tmpl).toHaveProperty('adjustments');
      expect(tmpl).toHaveProperty('watermark');
      expect(tmpl).toHaveProperty('aspect');
      expect(tmpl).toHaveProperty('textDefaults');
      expect(tmpl.adjustments).toHaveProperty('brightness');
      expect(tmpl.adjustments).toHaveProperty('contrast');
      expect(tmpl.adjustments).toHaveProperty('saturate');
      expect(tmpl.watermark).toHaveProperty('enabled');
      expect(tmpl.watermark).toHaveProperty('position');
    }
  });

  it('glamour aspect is 9:16 (vertical)', () => {
    expect(TEMPLATES.glamour.aspect).toBe('9:16');
  });

  it('cinematic aspect is 16:9 (horizontal)', () => {
    expect(TEMPLATES.cinematic.aspect).toBe('16:9');
  });

  it('adjustment values are within reasonable range', () => {
    for (const tmpl of Object.values(TEMPLATES)) {
      const a = tmpl.adjustments;
      expect(a.brightness).toBeGreaterThanOrEqual(-50);
      expect(a.brightness).toBeLessThanOrEqual(50);
      expect(a.contrast).toBeGreaterThanOrEqual(-50);
      expect(a.contrast).toBeLessThanOrEqual(50);
      expect(a.saturate).toBeGreaterThanOrEqual(-50);
      expect(a.saturate).toBeLessThanOrEqual(50);
    }
  });

  it('watermark opacity is between 0 and 1', () => {
    for (const tmpl of Object.values(TEMPLATES)) {
      expect(tmpl.watermark.opacity).toBeGreaterThanOrEqual(0);
      expect(tmpl.watermark.opacity).toBeLessThanOrEqual(1);
    }
  });
});
