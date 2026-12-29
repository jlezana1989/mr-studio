/* ==========================================
   MR Studio v2.0 — Export Module
   Platform presets, real-time capture, MP4 fix
   ========================================== */

import { state } from '../utils/state.js';
import { bus, Events } from '../utils/events.js';
import { $, formatTime, formatSize, showToast, clamp } from '../utils/helpers.js';
import { getOutputDimensions, getExportMime, fixMp4Duration, PLATFORM_PRESETS, detectCapabilities } from '../utils/media.js';

let exportCanvas, exportCtx;
let isExporting = false;
let cancelRequested = false;
let mediaRecorder = null;

export function initExport() {
  const exportBtn = $('#btn-export');
  const cancelBtn = $('#btn-cancel-export');
  const downloadBtn = $('#btn-download');
  const shareBtn = $('#btn-share');
  const codecStatus = $('#codec-status');

  // Ratio buttons
  document.querySelectorAll('[data-ratio]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-ratio]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.set('aspect', btn.dataset.ratio);
      bus.emit(Events.PREVIEW_RESIZE);
    });
  });

  // Resolution buttons
  document.querySelectorAll('[data-res]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-res]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.set('resolution', btn.dataset.res === '720' ? '720p' : '1080p');
    });
  });

  // Platform preset buttons — add to export section
  addPlatformPresets();

  // Watermark controls
  const wmEnabled = $('#wm-enabled');
  const wmPosition = $('#wm-position');
  const wmSize = $('#wm-size');
  const wmOpacity = $('#wm-opacity');

  if (wmEnabled) {
    wmEnabled.addEventListener('change', () => {
      const wm = state.get('watermark');
      wm.enabled = wmEnabled.checked;
      state.set('watermark', wm);
      $('#wm-options').style.display = wmEnabled.checked ? 'block' : 'none';
    });
  }
  if (wmPosition) wmPosition.addEventListener('change', () => {
    const wm = state.get('watermark'); wm.position = wmPosition.value; state.set('watermark', wm);
    bus.emit(Events.PREVIEW_RENDER);
  });
  if (wmSize) wmSize.addEventListener('input', () => {
    const wm = state.get('watermark'); wm.size = parseInt(wmSize.value); state.set('watermark', wm);
    const label = $('#val-wm-size'); if (label) label.textContent = wmSize.value;
    bus.emit(Events.PREVIEW_RENDER);
  });
  if (wmOpacity) wmOpacity.addEventListener('input', () => {
    const wm = state.get('watermark'); wm.opacity = parseInt(wmOpacity.value); state.set('watermark', wm);
    const label = $('#val-wm-opacity'); if (label) label.textContent = wmOpacity.value;
    bus.emit(Events.PREVIEW_RENDER);
  });

  // Detect codec
  const caps = detectCapabilities();
  if (codecStatus) {
    if (caps.mp4Support) {
      codecStatus.textContent = 'MP4 (H.264) ✓';
    } else if (caps.webmSupport) {
      codecStatus.textContent = 'WebM (VP9) — MP4 no disponible';
    } else {
      codecStatus.textContent = '⚠ MediaRecorder no disponible';
    }
  }

  // Export button
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      if (isExporting) return;
      startExport();
    });
  }

  // Cancel
  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => {
      cancelRequested = true;
      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
      }
    });
  }

  // Share
  if (shareBtn && navigator.share) {
    shareBtn.style.display = 'inline-flex';
  }

  // Bus events
  bus.on(Events.EXPORT_CANCEL, () => { cancelRequested = true; });
}

function addPlatformPresets() {
  const exportSection = document.querySelector('#panel-export .export-section');
  if (!exportSection) return;

  // Insert platform presets before the format section
  const presetsDiv = document.createElement('div');
  presetsDiv.className = 'export-section';
  presetsDiv.innerHTML = `
    <h3 class="section-subtitle">Presets de plataforma</h3>
    <div class="platform-presets">
      <button class="btn btn-sm btn-outline preset-btn" data-platform="tiktok">TikTok</button>
      <button class="btn btn-sm btn-outline preset-btn" data-platform="ig_reels">IG Reels</button>
      <button class="btn btn-sm btn-outline preset-btn" data-platform="ig_feed">IG Feed</button>
      <button class="btn btn-sm btn-outline preset-btn" data-platform="ig_square">IG Square</button>
      <button class="btn btn-sm btn-outline preset-btn" data-platform="telegram">Telegram</button>
      <button class="btn btn-sm btn-outline preset-btn" data-platform="horizontal">Horizontal</button>
    </div>
  `;

  exportSection.parentNode.insertBefore(presetsDiv, exportSection);

  // Wire preset buttons
  presetsDiv.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = PLATFORM_PRESETS[btn.dataset.platform];
      if (!preset) return;

      // Apply preset
      state.set('aspect', preset.aspect);
      state.set('resolution', preset.resolution);
      state.set('fps', preset.fps);

      // Update UI
      document.querySelectorAll('[data-ratio]').forEach(b => {
        b.classList.toggle('active', b.dataset.ratio === preset.aspect);
      });
      document.querySelectorAll('[data-res]').forEach(b => {
        const res = preset.resolution === '720p' ? '720' : '1080';
        b.classList.toggle('active', b.dataset.res === res);
      });

      // Highlight active preset
      presetsDiv.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      bus.emit(Events.PREVIEW_RESIZE);
      showToast(`Preset: ${btn.textContent}`);
    });
  });
}

// --- Export ---

async function startExport() {
  const timeline = state.get('timeline');
  const clips = state.get('clips');

  if (timeline.length === 0) {
    showToast('No hay clips para exportar');
    return;
  }

  isExporting = true;
  cancelRequested = false;
  bus.emit(Events.EXPORT_START);

  const progressEl = $('#export-progress');
  const progressFill = $('#progress-fill');
  const progressText = $('#progress-text');
  const exportBtn = $('#btn-export');
  const resultEl = $('#export-result');

  if (progressEl) progressEl.style.display = 'flex';
  if (exportBtn) exportBtn.style.display = 'none';
  if (resultEl) resultEl.style.display = 'none';

  const aspect = state.get('aspect') || '9:16';
  const resolution = state.get('resolution') || '1080p';
  const fps = state.get('fps') || 30;
  const [width, height] = getOutputDimensions(aspect, resolution);

  // Create export canvas
  exportCanvas = document.createElement('canvas');
  exportCanvas.width = width;
  exportCanvas.height = height;
  exportCtx = exportCanvas.getContext('2d');

  const mime = getExportMime();
  const chunks = [];

  try {
    // Set up MediaRecorder
    const stream = exportCanvas.captureStream(fps);

    // Mix audio if music is loaded
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const dest = audioCtx.createMediaStreamDestination();

    // Add audio tracks to stream
    for (const track of dest.stream.getAudioTracks()) {
      stream.addTrack(track);
    }

    const options = { mimeType: mime };
    if (mime.includes('mp4')) {
      options.videoBitsPerSecond = resolution === '1080p' ? 8000000 : 4000000;
    } else {
      options.videoBitsPerSecond = resolution === '1080p' ? 6000000 : 3000000;
    }

    mediaRecorder = new MediaRecorder(stream, options);
    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const totalDuration = getTotalDuration(timeline, clips);
    const startTime = performance.now();
    let exportComplete = false;

    mediaRecorder.onstop = async () => {
      audioCtx.close();
      exportComplete = true;
    };

    mediaRecorder.start(100); // collect data every 100ms

    // Real-time playback capture
    await captureRealtime(timeline, clips, totalDuration, fps, width, height, (progress) => {
      if (progressFill) progressFill.style.width = (progress * 100) + '%';
      if (progressText) progressText.textContent = Math.round(progress * 100) + '%';
      bus.emit(Events.EXPORT_PROGRESS, progress);
    });

    // Stop recording
    mediaRecorder.stop();

    // Wait for onstop with timeout fallback (iOS Safari sometimes doesn't fire onstop)
    await new Promise(r => {
      let waited = 0;
      const check = setInterval(() => {
        waited += 50;
        if (exportComplete || waited > 3000) { clearInterval(check); r(); }
      }, 50);
    });

    if (cancelRequested) {
      showToast('Exportación cancelada');
      cleanupExport(progressEl, exportBtn);
      return;
    }

    // Create blob
    let blob = new Blob(chunks, { type: mime });

    // Fix MP4 duration on Safari
    if (mime.includes('mp4')) {
      blob = await fixMp4Duration(blob, totalDuration);
    }

    // Create blob — even if onstop didn't fire, chunks should have data
    if (chunks.length === 0) {
      showToast('Error: no se capturó vídeo');
      cleanupExport(progressEl, exportBtn);
      return;
    }

    // Show result
    if (progressEl) progressEl.style.display = 'none';
    if (resultEl) resultEl.style.display = 'block';

    const msgEl = $('#export-message');
    if (msgEl) {
      msgEl.textContent = `✓ ${formatSize(blob.size)} · ${formatTime(totalDuration)} · ${width}×${height}`;
    }

    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const name = state.get('projectName') || 'MR_Studio';
    const fileName = `${name.replace(/[^a-zA-Z0-9]/g, '_')}.${ext}`;
    const url = URL.createObjectURL(blob);

    // Download button
    const downloadBtn = $('#btn-download');
    if (downloadBtn) {
      downloadBtn.onclick = () => {
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      };
    }

    // Share button (iOS: use share instead of download)
    const shareBtn = $('#btn-share');
    if (shareBtn && navigator.share) {
      shareBtn.style.display = 'inline-flex';
      shareBtn.onclick = async () => {
        try {
          const file = new File([blob], fileName, { type: mime });
          await navigator.share({ files: [file], title: 'MR Studio' });
        } catch (e) {
          if (e.name !== 'AbortError') showToast('Error al compartir');
        }
      };
    }

    // Auto-trigger download on desktop, share on mobile
    if (navigator.share && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      try {
        const file = new File([blob], fileName, { type: mime });
        await navigator.share({ files: [file], title: 'MR Studio' });
      } catch (e) {
        // User cancelled share or not supported — download button is there
      }
    } else if (downloadBtn) {
      downloadBtn.click();
    }

    bus.emit(Events.EXPORT_DONE);
    showToast('Exportación completada');

  } catch (e) {
    console.error('Export error:', e);
    showToast('Error en la exportación: ' + e.message);
    bus.emit(Events.EXPORT_ERROR, e);
    cleanupExport(progressEl, exportBtn);
  }

  isExporting = false;
}

function cleanupExport(progressEl, exportBtn) {
  if (progressEl) progressEl.style.display = 'none';
  if (exportBtn) exportBtn.style.display = 'block';
  isExporting = false;
  mediaRecorder = null;
}

function getTotalDuration(timeline, clips) {
  let total = 0;
  for (const id of timeline) {
    const clip = clips.find(c => c.id === id);
    if (clip) total += getEffDur(clip);
  }
  return total;
}

function getEffDur(clip) {
  return Math.max(0.1, (clip.duration - clip.trimStart - clip.trimEnd) / (clip.speed || 1));
}

async function captureRealtime(timeline, clips, totalDuration, fps, width, height, onProgress) {
  // For each clip in order, play and capture frames
  let globalTime = 0;

  for (let i = 0; i < timeline.length; i++) {
    if (cancelRequested) return;

    const clipId = timeline[i];
    const clip = clips.find(c => c.id === clipId);
    if (!clip) continue;

    const effDur = getEffDur(clip);

    if (clip.type === 'video') {
      await captureVideoClip(clip, effDur, width, height, (clipProgress) => {
        const overall = (globalTime + clipProgress * effDur) / totalDuration;
        onProgress(overall);
      });
    } else {
      // Image: draw for duration
      await captureImageClip(clip, effDur, fps, width, height, (clipProgress) => {
        const overall = (globalTime + clipProgress * effDur) / totalDuration;
        onProgress(overall);
      });
    }

    globalTime += effDur;
  }

  onProgress(1);
}

function captureVideoClip(clip, duration, width, height, onProgress) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.playsInline = true;
    v.src = clip.url;

    v.onloadeddata = () => {
      v.currentTime = clip.trimStart;
      v.playbackRate = clip.speed || 1;

      const startTime = clip.trimStart;
      const endTime = clip.duration - clip.trimEnd;

      v.onseeked = () => {
        v.play().then(() => {
          const drawFrame = () => {
            if (cancelRequested) {
              v.pause();
              resolve();
              return;
            }

            const currentClipTime = v.currentTime;
            if (currentClipTime >= endTime || v.ended) {
              v.pause();
              v.removeAttribute('src');
              v.load();
              resolve();
              return;
            }

            if (v.readyState >= 2) {
              drawVideoToExportCanvas(v, width, height, clip);
            }

            const progress = (currentClipTime - startTime) / (endTime - startTime);
            onProgress(clamp(progress, 0, 1));

            requestAnimationFrame(drawFrame);
          };
          requestAnimationFrame(drawFrame);
        }).catch(() => resolve());
      };
    };

    v.onerror = () => resolve();

    // Timeout fallback
    setTimeout(() => {
      v.pause();
      resolve();
    }, (duration + 5) * 1000);
  });
}

function captureImageClip(clip, duration, fps, width, height, onProgress) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const totalFrames = Math.ceil(duration * fps);
      let frame = 0;

      const drawFrame = () => {
        if (cancelRequested || frame >= totalFrames) {
          resolve();
          return;
        }

        drawImageToExportCanvas(img, width, height, clip);
        onProgress(frame / totalFrames);
        frame++;

        // Use requestAnimationFrame to sync with canvas capture
        requestAnimationFrame(drawFrame);
      };
      requestAnimationFrame(drawFrame);
    };
    img.onerror = () => resolve();
    img.src = clip.url;
  });
}

function drawVideoToExportCanvas(video, width, height, clip) {
  const vw = video.videoWidth || width;
  const vh = video.videoHeight || height;

  // Cover fit
  const scale = Math.max(width / vw, height / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = (width - dw) / 2;
  const dy = (height - dh) / 2;

  exportCtx.fillStyle = '#0e0b0c';
  exportCtx.fillRect(0, 0, width, height);
  exportCtx.drawImage(video, dx, dy, dw, dh);

  applyExportFilters(width, height);
  drawExportWatermark(width, height);
  drawExportTextOverlays(width, height);
}

function drawImageToExportCanvas(img, width, height, clip) {
  const scale = Math.max(width / img.width, height / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  const dx = (width - dw) / 2;
  const dy = (height - dh) / 2;

  exportCtx.fillStyle = '#0e0b0c';
  exportCtx.fillRect(0, 0, width, height);
  exportCtx.drawImage(img, dx, dy, dw, dh);

  applyExportFilters(width, height);
  drawExportWatermark(width, height);
  drawExportTextOverlays(width, height);
}

function applyExportFilters(width, height) {
  const adj = state.get('adjustments');
  if (!adj) return;

  const brightness = 100 + (adj.brightness || 0);
  const contrast = 100 + (adj.contrast || 0);
  const saturate = 100 + (adj.saturate || 0);

  const filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`;
  if (filter !== 'brightness(100%) contrast(100%) saturate(100%)') {
    exportCtx.filter = filter;
    exportCtx.drawImage(exportCanvas, 0, 0);
    exportCtx.filter = 'none';
  }
}

function drawExportWatermark(width, height) {
  const wm = state.get('watermark');
  if (!wm || !wm.enabled) return;

  const size = wm.size || 60;
  const opacity = (wm.opacity || 50) / 100;
  const pos = wm.position || 'bottom-right';
  const margin = 24;

  let x, y;
  switch (pos) {
    case 'top-left':     x = margin; y = margin; break;
    case 'top-right':    x = width - size - margin; y = margin; break;
    case 'bottom-left':  x = margin; y = height - size - margin; break;
    case 'center':       x = (width - size) / 2; y = (height - size) / 2; break;
    default:             x = width - size - margin; y = height - size - margin;
  }

  exportCtx.save();
  exportCtx.globalAlpha = opacity;

  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = size / 2;

  exportCtx.strokeStyle = '#d4849a';
  exportCtx.lineWidth = 1.5;
  exportCtx.beginPath();
  exportCtx.arc(cx, cy, r * 0.93, 0, Math.PI * 2);
  exportCtx.stroke();

  exportCtx.strokeStyle = '#b0566e';
  exportCtx.lineWidth = 1;
  exportCtx.beginPath();
  exportCtx.arc(cx, cy, r * 0.83, 0, Math.PI * 2);
  exportCtx.stroke();

  exportCtx.fillStyle = '#d4849a';
  exportCtx.font = `600 ${size * 0.44}px "Cormorant Garamond", serif`;
  exportCtx.textAlign = 'center';
  exportCtx.textBaseline = 'middle';
  exportCtx.fillText('MR', cx, cy + size * 0.03);

  exportCtx.restore();
}

function drawExportTextOverlays(width, height) {
  // TODO: sync with global export time for text timing
  const textOverlays = state.get('textOverlays') || [];
  // For now, draw overlays that cover the whole video
  for (const overlay of textOverlays) {
    exportCtx.save();
    const fontSize = overlay.size === 'large' ? 48 : overlay.size === 'small' ? 24 : 36;
    exportCtx.font = `600 ${fontSize}px "Cormorant Garamond", serif`;
    exportCtx.fillStyle = overlay.color || '#ffffff';
    exportCtx.textAlign = 'center';

    let yPos;
    switch (overlay.position) {
      case 'top': yPos = fontSize * 2; break;
      case 'bottom': yPos = height - fontSize * 2; break;
      default: yPos = height / 2;
    }

    if (overlay.bg === 'dark') {
      const metrics = exportCtx.measureText(overlay.text);
      exportCtx.fillStyle = 'rgba(14, 11, 12, 0.7)';
      exportCtx.fillRect(width / 2 - metrics.width / 2 - 20, yPos - fontSize * 0.6, metrics.width + 40, fontSize * 1.2);
      exportCtx.fillStyle = overlay.color || '#ffffff';
    }

    exportCtx.fillText(overlay.text, width / 2, yPos);
    exportCtx.restore();
  }
}
