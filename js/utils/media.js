/* ==========================================
   MR Studio v2.0 — Media Utilities
   ========================================== */

/**
 * Output dimensions by aspect ratio and resolution.
 */
const DIMENSIONS = {
  '9:16':  { '720p': [720, 1280],  '1080p': [1080, 1920], '4k': [2160, 3840] },
  '1:1':   { '720p': [720, 720],   '1080p': [1080, 1080], '4k': [2160, 2160] },
  '4:5':   { '720p': [720, 900],   '1080p': [1080, 1350], '4k': [2160, 2700] },
  '16:9':  { '720p': [1280, 720],  '1080p': [1920, 1080], '4k': [3840, 2160] },
};

/**
 * Platform presets
 */
export const PLATFORM_PRESETS = {
  tiktok:       { aspect: '9:16', resolution: '1080p', fps: 30 },
  ig_reels:     { aspect: '9:16', resolution: '1080p', fps: 30 },
  ig_feed:      { aspect: '4:5',  resolution: '1080p', fps: 30 },
  ig_square:    { aspect: '1:1',  resolution: '1080p', fps: 30 },
  telegram:     { aspect: '9:16', resolution: '1080p', fps: 30 },
  horizontal:   { aspect: '16:9', resolution: '1080p', fps: 30 },
};

export function getOutputDimensions(aspect, resolution) {
  const r = DIMENSIONS[aspect];
  if (!r) return [1080, 1920];
  return r[resolution] || r['1080p'];
}

/**
 * Best export MIME type for the browser.
 */
export function getExportMime() {
  if (typeof MediaRecorder === 'undefined') return 'video/mp4';
  if (MediaRecorder.isTypeSupported('video/mp4; codecs="avc1.42E01E, mp4a.40.2"')) return 'video/mp4';
  if (MediaRecorder.isTypeSupported('video/mp4')) return 'video/mp4';
  if (MediaRecorder.isTypeSupported('video/webm; codecs=vp9')) return 'video/webm';
  if (MediaRecorder.isTypeSupported('video/webm')) return 'video/webm';
  return 'video/mp4';
}

/**
 * Fix MP4 duration on Safari.
 * Safari's MediaRecorder writes 0 or garbage in mvhd/mdhd duration atoms.
 * This patches the binary to set the correct duration.
 */
export function fixMp4Duration(blob, durationSec) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const buf = new Uint8Array(reader.result);
        let patched = false;

        for (let i = 0; i < buf.length - 20; i++) {
          // Look for 'mvhd' atom
          if (buf[i] === 0x6D && buf[i+1] === 0x76 && buf[i+2] === 0x68 && buf[i+3] === 0x64) {
            const version = buf[i + 4];
            if (version === 0) {
              // Version 0: timescale at offset +12 (4 bytes), duration at +16 (4 bytes)
              const tsOff = i + 16;
              const durOff = i + 20;
              const timescale = (buf[tsOff] << 24) | (buf[tsOff+1] << 16) | (buf[tsOff+2] << 8) | buf[tsOff+3];
              if (timescale > 0) {
                const dur = Math.round(durationSec * timescale);
                buf[durOff]   = (dur >> 24) & 0xFF;
                buf[durOff+1] = (dur >> 16) & 0xFF;
                buf[durOff+2] = (dur >> 8)  & 0xFF;
                buf[durOff+3] = dur & 0xFF;
                patched = true;
              }
            }
          }

          // Look for 'mdhd' atom
          if (buf[i] === 0x6D && buf[i+1] === 0x64 && buf[i+2] === 0x68 && buf[i+3] === 0x64) {
            const version = buf[i + 4];
            if (version === 0) {
              const tsOff = i + 16;
              const durOff = i + 20;
              const timescale = (buf[tsOff] << 24) | (buf[tsOff+1] << 16) | (buf[tsOff+2] << 8) | buf[tsOff+3];
              if (timescale > 0) {
                const dur = Math.round(durationSec * timescale);
                buf[durOff]   = (dur >> 24) & 0xFF;
                buf[durOff+1] = (dur >> 16) & 0xFF;
                buf[durOff+2] = (dur >> 8)  & 0xFF;
                buf[durOff+3] = dur & 0xFF;
                patched = true;
              }
            }
          }
        }

        if (patched) {
          resolve(new Blob([buf], { type: blob.type }));
        } else {
          resolve(blob);
        }
      } catch (e) {
        resolve(blob);
      }
    };
    reader.onerror = () => resolve(blob);
    reader.readAsArrayBuffer(blob);
  });
}

/**
 * Detect browser capabilities for export.
 */
export function detectCapabilities() {
  const caps = {
    mediaRecorder: typeof MediaRecorder !== 'undefined',
    canvas: !!document.createElement('canvas').getContext,
    offscreen: typeof OffscreenCanvas !== 'undefined',
    webAudio: typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined',
    indexedDB: typeof indexedDB !== 'undefined',
    webShare: !!navigator.share,
    serviceWorker: 'serviceWorker' in navigator,
    isSafari: /^((?!chrome|android).)*safari/i.test(navigator.userAgent),
    isIOS: /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
    isMobile: 'ontouchstart' in window || navigator.maxTouchPoints > 0,
  };
  caps.mp4Support = caps.mediaRecorder && MediaRecorder.isTypeSupported('video/mp4');
  caps.webmSupport = caps.mediaRecorder && MediaRecorder.isTypeSupported('video/webm');
  return caps;
}

/**
 * Load audio file into AudioBuffer for mixing.
 */
export async function loadAudioBuffer(url) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    const ctx = new AudioCtx();
    const resp = await fetch(url);
    const arrayBuf = await resp.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arrayBuf);
    ctx.close();
    return buffer;
  } catch (e) {
    return null;
  }
}
