/* ==========================================
   MR Studio v2.0 — Preview Module
   Canvas-based preview with clip playback
   ========================================== */

import { state } from '../utils/state.js';
import { bus, Events } from '../utils/events.js';
import { $, clamp } from '../utils/helpers.js';

let canvas, ctx, video, previewWrapper;
let animFrame = null;
let currentClipIndex = -1;
let clipStartTimeGlobal = 0;

export function initPreview() {
  canvas = $('#preview-canvas');
  video = $('#preview-video');
  previewWrapper = $('#preview-wrapper');

  if (!canvas || !video) return;
  ctx = canvas.getContext('2d');

  const playBtn = $('#btn-play');
  const seekBar = $('#seek-bar');

  // Play/Pause
  if (playBtn) {
    playBtn.addEventListener('click', togglePlay);
  }

  bus.on(Events.PLAY, () => play());
  bus.on(Events.PAUSE, () => pause());
  bus.on(Events.STOP, () => stop());
  bus.on(Events.PLAYHEAD_SEEK, (time) => seekTo(time));
  bus.on(Events.TIMELINE_CHANGED, () => {
    if (!state.get('playing')) {
      seekTo(state.get('currentTime') || 0);
    }
  });

  // Aspect ratio
  bus.on(Events.PREVIEW_RESIZE, () => updateAspectRatio());

  // Redraw on watermark/filter changes
  bus.on(Events.PREVIEW_RENDER, () => {
    if (!state.get('playing')) {
      seekTo(state.get('currentTime') || 0);
    }
  });

  // Seek bar
  if (seekBar) {
    seekBar.addEventListener('input', () => {
      const total = getTotalDuration();
      const time = (seekBar.value / 100) * total;
      seekTo(time);
    });
  }

  updateAspectRatio();

  function updateAspectRatio() {
    const aspect = state.get('aspect') || '9:16';
    if (!previewWrapper) return;

    previewWrapper.className = 'preview-wrapper';
    const classMap = {
      '9:16': 'ratio-9-16',
      '1:1':  'ratio-1-1',
      '4:5':  'ratio-4-5',
      '16:9': 'ratio-16-9',
    };
    previewWrapper.classList.add(classMap[aspect] || 'ratio-9-16');

    // Set canvas size
    const rect = previewWrapper.getBoundingClientRect();
    canvas.width = rect.width * (window.devicePixelRatio || 1);
    canvas.height = rect.height * (window.devicePixelRatio || 1);
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';

    // Redraw current frame
    if (!state.get('playing')) {
      drawCurrentFrame();
    }
  }

  function getTotalDuration() {
    const timeline = state.get('timeline');
    const clips = state.get('clips');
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

  function findClipAtTime(time) {
    const timeline = state.get('timeline');
    const clips = state.get('clips');
    let acc = 0;
    for (let i = 0; i < timeline.length; i++) {
      const clip = clips.find(c => c.id === timeline[i]);
      if (!clip) continue;
      const dur = getEffDur(clip);
      if (time < acc + dur) {
        return { clip, index: i, localTime: (time - acc) * (clip.speed || 1) + clip.trimStart };
      }
      acc += dur;
    }
    return null;
  }

  function drawCurrentFrame() {
    const time = state.get('currentTime') || 0;
    const result = findClipAtTime(time);
    if (!result) {
      // Clear canvas - black
      ctx.fillStyle = '#0e0b0c';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const { clip, localTime } = result;

    if (clip.type === 'video') {
      if (video.src !== clip.url) {
        video.src = clip.url;
        video.load();
      }

      const doSeekAndDraw = () => {
        video.currentTime = localTime;
        video.onseeked = () => {
          drawVideoFrame();
          video.onseeked = null;
        };
      };

      if (video.readyState >= 2) {
        doSeekAndDraw();
      } else {
        video.onloadeddata = () => {
          doSeekAndDraw();
          video.onloadeddata = null;
        };
      }
    } else {
      // Image clip
      const img = new Image();
      img.onload = () => drawImageFrame(img);
      img.src = clip.url;
    }
  }

  function applyClipTransform(clip, drawFn) {
    const cw = canvas.width;
    const ch = canvas.height;
    const rotation = clip?.rotation || 0;
    const mirrorH = clip?.mirrorH || false;
    const mirrorV = clip?.mirrorV || false;
    const blurLevel = clip?.blurLevel || 0;

    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    if (rotation) ctx.rotate(rotation * Math.PI / 180);
    ctx.scale(mirrorH ? -1 : 1, mirrorV ? -1 : 1);
    ctx.translate(-cw / 2, -ch / 2);

    if (blurLevel > 0) ctx.filter = `blur(${blurLevel}px)`;

    drawFn();

    ctx.filter = 'none';
    ctx.restore();
  }

  function drawVideoFrame() {
    if (video.readyState < 2) return;

    const clip = getCurrentClip();
    const vw = video.videoWidth || canvas.width;
    const vh = video.videoHeight || canvas.height;
    const cw = canvas.width;
    const ch = canvas.height;

    ctx.fillStyle = '#0e0b0c';
    ctx.fillRect(0, 0, cw, ch);

    applyClipTransform(clip, () => {
      const scale = Math.max(cw / vw, ch / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      const dx = (cw - dw) / 2;
      const dy = (ch - dh) / 2;
      ctx.drawImage(video, dx, dy, dw, dh);
    });

    applyFilters();
    drawWatermark();
    drawTextOverlays();
  }

  function drawImageFrame(img) {
    const clip = getCurrentClip();
    const cw = canvas.width;
    const ch = canvas.height;

    ctx.fillStyle = '#0e0b0c';
    ctx.fillRect(0, 0, cw, ch);

    applyClipTransform(clip, () => {
      const scale = Math.max(cw / img.width, ch / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = (cw - dw) / 2;
      const dy = (ch - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
    });

    applyFilters();
    drawWatermark();
    drawTextOverlays();
  }

  function getCurrentClip() {
    const timeline = state.get('timeline');
    const clips = state.get('clips');
    if (currentClipIndex >= 0 && currentClipIndex < timeline.length) {
      return clips.find(c => c.id === timeline[currentClipIndex]);
    }
    return null;
  }

  function applyFilters() {
    const adj = state.get('adjustments');
    if (!adj) return;

    const brightness = 100 + (adj.brightness || 0);
    const contrast = 100 + (adj.contrast || 0);
    const saturate = 100 + (adj.saturate || 0);

    const filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`;
    if (filter !== 'brightness(100%) contrast(100%) saturate(100%)') {
      ctx.filter = filter;
      ctx.drawImage(canvas, 0, 0);
      ctx.filter = 'none';
    }
  }

  function drawWatermark() {
    const wm = state.get('watermark');
    if (!wm || !wm.enabled) return;

    const size = (wm.size || 60) * (window.devicePixelRatio || 1);
    const opacity = (wm.opacity || 50) / 100;
    const pos = wm.position || 'bottom-right';
    const margin = 20 * (window.devicePixelRatio || 1);

    let x, y;
    switch (pos) {
      case 'top-left':     x = margin; y = margin; break;
      case 'top-right':    x = canvas.width - size - margin; y = margin; break;
      case 'bottom-left':  x = margin; y = canvas.height - size - margin; break;
      case 'center':       x = (canvas.width - size) / 2; y = (canvas.height - size) / 2; break;
      default:             x = canvas.width - size - margin; y = canvas.height - size - margin;
    }

    ctx.save();
    ctx.globalAlpha = opacity;

    // Draw MR circle logo
    const cx = x + size / 2;
    const cy = y + size / 2;
    const r = size / 2;

    ctx.strokeStyle = '#d4849a';
    ctx.lineWidth = 1.5 * (window.devicePixelRatio || 1);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.93, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#b0566e';
    ctx.lineWidth = 1 * (window.devicePixelRatio || 1);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.83, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#d4849a';
    ctx.font = `600 ${size * 0.44}px "Cormorant Garamond", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MR', cx, cy + size * 0.03);

    ctx.restore();
  }

  function drawTextOverlays() {
    const currentTime = state.get('currentTime') || 0;
    const textOverlays = state.get('textOverlays') || [];

    for (const overlay of textOverlays) {
      if (currentTime >= overlay.start && currentTime < overlay.start + overlay.duration) {
        ctx.save();

        const fontSize = overlay.size === 'large' ? 48 : overlay.size === 'small' ? 24 : 36;
        const scaledFont = fontSize * (window.devicePixelRatio || 1);

        ctx.font = `600 ${scaledFont}px "Cormorant Garamond", serif`;
        ctx.fillStyle = overlay.color || '#ffffff';
        ctx.textAlign = 'center';

        let yPos;
        switch (overlay.position) {
          case 'top': yPos = scaledFont * 2; break;
          case 'bottom': yPos = canvas.height - scaledFont * 2; break;
          default: yPos = canvas.height / 2;
        }

        // Background
        if (overlay.bg === 'dark') {
          const metrics = ctx.measureText(overlay.text);
          ctx.fillStyle = 'rgba(14, 11, 12, 0.7)';
          ctx.fillRect(
            canvas.width / 2 - metrics.width / 2 - 20,
            yPos - scaledFont * 0.6,
            metrics.width + 40,
            scaledFont * 1.2
          );
          ctx.fillStyle = overlay.color || '#ffffff';
        }

        ctx.fillText(overlay.text, canvas.width / 2, yPos);
        ctx.restore();
      }
    }
  }

  // --- Playback ---

  function togglePlay() {
    if (state.get('playing')) {
      pause();
    } else {
      play();
    }
  }

  function play() {
    if (state.get('timeline').length === 0) return;

    const time = state.get('currentTime') || 0;
    if (time >= getTotalDuration()) {
      state.set('currentTime', 0);
    }

    state.set('playing', true);
    updatePlayBtn(true);

    const result = findClipAtTime(state.get('currentTime'));
    if (result && result.clip.type === 'video') {
      loadAndPlayClip(result.clip, result.localTime);
    }

    startPlaybackLoop();
  }

  function pause() {
    state.set('playing', false);
    updatePlayBtn(false);
    video.pause();
    if (animFrame) {
      cancelAnimationFrame(animFrame);
      animFrame = null;
    }
  }

  function stop() {
    pause();
    state.set('currentTime', 0);
    bus.emit(Events.PLAYHEAD_MOVED, 0);
    drawCurrentFrame();
  }

  function updatePlayBtn(playing) {
    const btn = $('#btn-play');
    if (btn) btn.textContent = playing ? '⏸' : '▶';
  }

  function loadAndPlayClip(clip, startTime) {
    if (clip.type !== 'video') return;
    if (video.src !== clip.url) {
      video.src = clip.url;
    }
    video.currentTime = startTime;
    video.playbackRate = clip.speed || 1;
    video.muted = clip.muted || false;
    video.volume = (clip.volume || 100) / 100;
    video.play().catch(() => {});
  }

  function startPlaybackLoop() {
    let lastTimestamp = performance.now();

    function frame(timestamp) {
      if (!state.get('playing')) return;

      const dt = (timestamp - lastTimestamp) / 1000;
      lastTimestamp = timestamp;

      let currentTime = (state.get('currentTime') || 0) + dt;
      const totalDur = getTotalDuration();

      if (currentTime >= totalDur) {
        currentTime = totalDur;
        state.set('currentTime', currentTime);
        bus.emit(Events.PREVIEW_RENDER, currentTime);
        pause();
        return;
      }

      state.set('currentTime', currentTime);

      // Find current clip
      const result = findClipAtTime(currentTime);
      if (result) {
        if (result.clip.type === 'video') {
          // Switch video source if needed
          if (video.src !== result.clip.url || video.paused) {
            loadAndPlayClip(result.clip, result.localTime);
          }
          if (video.readyState >= 2) {
            drawVideoFrame();
          }
        } else {
          video.pause();
          const img = new Image();
          img.onload = () => drawImageFrame(img);
          img.src = result.clip.url;
        }
      }

      bus.emit(Events.PREVIEW_RENDER, currentTime);

      // Update seek bar
      const seekBar = $('#seek-bar');
      if (seekBar) seekBar.value = (currentTime / totalDur) * 100;

      animFrame = requestAnimationFrame(frame);
    }

    animFrame = requestAnimationFrame(frame);
  }

  function seekTo(time) {
    const total = getTotalDuration();
    time = clamp(time, 0, total);
    state.set('currentTime', time);

    if (!state.get('playing')) {
      drawCurrentFrame();
    }

    const seekBar = $('#seek-bar');
    if (seekBar && total > 0) seekBar.value = (time / total) * 100;

    bus.emit(Events.PLAYHEAD_MOVED, time);
  }

  // Initial draw
  updateAspectRatio();
}
