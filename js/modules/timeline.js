/* ==========================================
   MR Studio v2.0 — Professional Timeline Module
   Thumbnails, drag-drop, split, trim, playhead, zoom
   ========================================== */

import { state } from '../utils/state.js';
import { bus, Events } from '../utils/events.js';
import { saveUndo } from '../utils/undo.js';
import { $, formatTime, formatTimePrecise, clamp, throttle, getVideoThumbnails, showToast } from '../utils/helpers.js';

const MIN_ZOOM = 20;    // px per second at minimum zoom
const MAX_ZOOM = 200;   // px per second at maximum zoom
const TRIM_HANDLE_W = 12; // px width of trim handles

let dragState = null;
let trimState = null;
let thumbnailCache = new Map();

export function initTimeline() {
  const container = $('#timeline-container');
  if (!container) return;

  // Create timeline structure
  container.innerHTML = `
    <div class="tl-toolbar">
      <div class="tl-toolbar-left">
        <button id="tl-split" class="btn btn-sm btn-outline" title="Dividir en playhead">✂ Dividir</button>
        <button id="tl-delete" class="btn btn-sm btn-outline btn-danger" title="Eliminar seleccionado">🗑</button>
      </div>
      <div class="tl-toolbar-center">
        <span id="tl-playhead-time" class="tl-time">0:00.0</span>
        <span class="tl-time-sep">/</span>
        <span id="tl-total-time" class="tl-time">0:00.0</span>
      </div>
      <div class="tl-toolbar-right">
        <button id="tl-zoom-out" class="btn btn-xs btn-outline">−</button>
        <span id="tl-zoom-label" class="tl-zoom-label">100%</span>
        <button id="tl-zoom-in" class="btn btn-xs btn-outline">+</button>
      </div>
    </div>
    <div class="tl-scroll" id="tl-scroll">
      <div class="tl-ruler" id="tl-ruler"></div>
      <div class="tl-track" id="tl-track"></div>
      <div class="tl-playhead" id="tl-playhead">
        <div class="tl-playhead-head"></div>
        <div class="tl-playhead-line"></div>
      </div>
    </div>
  `;

  const scrollEl = $('#tl-scroll');
  const track = $('#tl-track');
  const ruler = $('#tl-ruler');
  const playhead = $('#tl-playhead');
  const splitBtn = $('#tl-split');
  const deleteBtn = $('#tl-delete');
  const zoomInBtn = $('#tl-zoom-in');
  const zoomOutBtn = $('#tl-zoom-out');
  const zoomLabel = $('#tl-zoom-label');
  const playheadTimeEl = $('#tl-playhead-time');
  const totalTimeEl = $('#tl-total-time');

  let pxPerSec = 60; // default zoom

  // --- Render ---

  function render() {
    renderRuler();
    renderTrack();
    updatePlayhead();
    updateTimes();
  }

  function getTotalDuration() {
    const timeline = state.get('timeline');
    const clips = state.get('clips');
    let total = 0;
    for (const id of timeline) {
      const clip = clips.find(c => c.id === id);
      if (clip) {
        const effDur = getEffectiveDuration(clip);
        total += effDur;
      }
    }
    return total;
  }

  function getEffectiveDuration(clip) {
    const raw = clip.duration - clip.trimStart - clip.trimEnd;
    return Math.max(0.1, raw / (clip.speed || 1));
  }

  function renderRuler() {
    const totalDur = Math.max(getTotalDuration(), 5);
    const totalW = totalDur * pxPerSec;
    ruler.style.width = totalW + 'px';

    // Determine tick interval based on zoom
    let interval = 1;
    if (pxPerSec < 30) interval = 5;
    else if (pxPerSec < 60) interval = 2;
    else if (pxPerSec > 150) interval = 0.5;

    let html = '';
    for (let t = 0; t <= totalDur; t += interval) {
      const x = t * pxPerSec;
      const isMajor = t % (interval >= 1 ? Math.max(1, Math.round(interval)) : 1) === 0;
      html += `<div class="tl-tick${isMajor ? ' major' : ''}" style="left:${x}px">`;
      if (isMajor) html += `<span>${formatTime(t)}</span>`;
      html += '</div>';
    }
    ruler.innerHTML = html;
  }

  function renderTrack() {
    const timeline = state.get('timeline');
    const clips = state.get('clips');
    const selected = state.get('selectedClip');

    let html = '';
    let xPos = 0;

    for (let i = 0; i < timeline.length; i++) {
      const clipId = timeline[i];
      const clip = clips.find(c => c.id === clipId);
      if (!clip) continue;

      const effDur = getEffectiveDuration(clip);
      const w = effDur * pxPerSec;
      const isSelected = clipId === selected;

      html += `
        <div class="tl-clip${isSelected ? ' selected' : ''}"
             data-id="${clipId}" data-index="${i}"
             style="left:${xPos}px; width:${w}px">
          <div class="tl-trim-handle tl-trim-left" data-id="${clipId}" data-side="left"></div>
          <div class="tl-clip-body">
            <div class="tl-clip-thumbs" id="tl-thumbs-${clipId}"></div>
            <div class="tl-clip-label">${clip.name.length > 20 ? clip.name.slice(0, 18) + '…' : clip.name}</div>
            ${clip.speed !== 1 ? `<div class="tl-clip-speed">${clip.speed}×</div>` : ''}
          </div>
          <div class="tl-trim-handle tl-trim-right" data-id="${clipId}" data-side="right"></div>
        </div>
      `;

      xPos += w;
    }

    track.style.width = Math.max(xPos, 100) + 'px';
    track.innerHTML = html;

    // Load thumbnails for each clip
    for (const clipId of timeline) {
      const clip = clips.find(c => c.id === clipId);
      if (clip && clip.type === 'video') {
        loadThumbnails(clip);
      }
    }

    // Set up drag-drop and trim listeners
    setupDragDrop();
    setupTrimHandles();
    setupClipSelection();
  }

  async function loadThumbnails(clip) {
    const el = $(`#tl-thumbs-${clip.id}`);
    if (!el) return;

    const cacheKey = `${clip.id}-${clip.url}`;
    let thumbs = thumbnailCache.get(cacheKey);

    if (!thumbs) {
      thumbs = await getVideoThumbnails(clip.url, 6);
      thumbnailCache.set(cacheKey, thumbs);
    }

    if (thumbs.length > 0) {
      el.innerHTML = thumbs
        .filter(t => t)
        .map(t => `<img src="${t}" class="tl-thumb-img" alt="">`)
        .join('');
    }
  }

  // --- Drag & Drop Reorder ---

  function setupDragDrop() {
    const clipEls = track.querySelectorAll('.tl-clip');

    clipEls.forEach(el => {
      el.addEventListener('pointerdown', onDragStart);
    });
  }

  function onDragStart(e) {
    // Don't drag if on trim handle
    if (e.target.classList.contains('tl-trim-handle')) return;

    const el = e.target.closest('.tl-clip');
    if (!el) return;

    const clipId = parseInt(el.dataset.id);
    const idx = parseInt(el.dataset.index);
    const rect = el.getBoundingClientRect();
    const scrollRect = scrollEl.getBoundingClientRect();

    dragState = {
      clipId,
      startIdx: idx,
      currentIdx: idx,
      offsetX: e.clientX - rect.left,
      startX: e.clientX,
      scrollLeft: scrollEl.scrollLeft,
      active: false,
      el,
    };

    document.addEventListener('pointermove', onDragMove);
    document.addEventListener('pointerup', onDragEnd);
  }

  const onDragMove = throttle((e) => {
    if (!dragState) return;

    // Start drag after 5px movement
    if (!dragState.active) {
      if (Math.abs(e.clientX - dragState.startX) < 5) return;
      dragState.active = true;
      dragState.el.classList.add('dragging');
    }

    // Calculate new position in timeline
    const scrollRect = scrollEl.getBoundingClientRect();
    const relX = e.clientX - scrollRect.left + scrollEl.scrollLeft - dragState.offsetX;

    // Determine which position it should drop at
    const timeline = state.get('timeline');
    const clips = state.get('clips');
    let xAcc = 0;
    let newIdx = timeline.length;

    for (let i = 0; i < timeline.length; i++) {
      const clip = clips.find(c => c.id === timeline[i]);
      if (!clip) continue;
      const w = getEffectiveDuration(clip) * pxPerSec;
      if (relX < xAcc + w / 2) {
        newIdx = i;
        break;
      }
      xAcc += w;
    }

    dragState.currentIdx = newIdx;

    // Visual feedback: move the element
    dragState.el.style.transform = `translateX(${e.clientX - dragState.startX}px)`;
    dragState.el.style.zIndex = '100';
    dragState.el.style.opacity = '0.8';
  }, 16);

  function onDragEnd(e) {
    document.removeEventListener('pointermove', onDragMove);
    document.removeEventListener('pointerup', onDragEnd);

    if (!dragState) return;

    if (dragState.active && dragState.startIdx !== dragState.currentIdx) {
      saveUndo();
      const timeline = [...state.get('timeline')];
      const [moved] = timeline.splice(dragState.startIdx, 1);
      const insertIdx = dragState.currentIdx > dragState.startIdx
        ? dragState.currentIdx - 1
        : dragState.currentIdx;
      timeline.splice(insertIdx, 0, moved);
      state.set('timeline', timeline);
      bus.emit(Events.TIMELINE_REORDER);
      bus.emit(Events.TIMELINE_CHANGED);
    }

    dragState.el.classList.remove('dragging');
    dragState.el.style.transform = '';
    dragState.el.style.zIndex = '';
    dragState.el.style.opacity = '';
    dragState = null;

    render();
  }

  // --- Trim Handles ---

  function setupTrimHandles() {
    track.querySelectorAll('.tl-trim-handle').forEach(handle => {
      handle.addEventListener('pointerdown', onTrimStart);
    });
  }

  function onTrimStart(e) {
    e.stopPropagation();
    e.preventDefault();

    const clipId = parseInt(e.target.dataset.id);
    const side = e.target.dataset.side;
    const clip = state.get('clips').find(c => c.id === clipId);
    if (!clip) return;

    trimState = {
      clipId,
      side,
      startX: e.clientX,
      origTrimStart: clip.trimStart,
      origTrimEnd: clip.trimEnd,
      maxTrim: clip.duration - 0.2, // keep at least 0.2s
    };

    document.addEventListener('pointermove', onTrimMove);
    document.addEventListener('pointerup', onTrimEnd);
  }

  const onTrimMove = throttle((e) => {
    if (!trimState) return;

    const dx = e.clientX - trimState.startX;
    const dtSec = dx / pxPerSec;

    const clips = state.get('clips');
    const clip = clips.find(c => c.id === trimState.clipId);
    if (!clip) return;

    if (trimState.side === 'left') {
      clip.trimStart = clamp(trimState.origTrimStart + dtSec, 0, trimState.maxTrim - clip.trimEnd);
    } else {
      clip.trimEnd = clamp(trimState.origTrimEnd - dtSec, 0, trimState.maxTrim - clip.trimStart);
    }

    state.set('clips', clips);
    render();
  }, 16);

  function onTrimEnd() {
    document.removeEventListener('pointermove', onTrimMove);
    document.removeEventListener('pointerup', onTrimEnd);

    if (trimState) {
      saveUndo();
      bus.emit(Events.CLIP_UPDATED, trimState.clipId);
      bus.emit(Events.TIMELINE_CHANGED);
      trimState = null;
    }
  }

  // --- Clip Selection ---

  function setupClipSelection() {
    track.querySelectorAll('.tl-clip').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.classList.contains('tl-trim-handle')) return;
        const clipId = parseInt(el.dataset.id);
        state.set('selectedClip', clipId);
        bus.emit(Events.CLIP_SELECTED, clipId);
        render();
      });
    });
  }

  // --- Split ---

  function splitAtPlayhead() {
    const timeline = state.get('timeline');
    const clips = state.get('clips');
    const currentTime = state.get('currentTime');

    // Find which clip the playhead is on
    let acc = 0;
    for (let i = 0; i < timeline.length; i++) {
      const clip = clips.find(c => c.id === timeline[i]);
      if (!clip) continue;
      const effDur = getEffectiveDuration(clip);
      if (currentTime >= acc && currentTime < acc + effDur) {
        const splitPoint = (currentTime - acc) * (clip.speed || 1) + clip.trimStart;

        // Don't split if too close to edges
        if (splitPoint - clip.trimStart < 0.3 || clip.duration - clip.trimEnd - splitPoint < 0.3) {
          showToast('Punto de corte muy cerca del borde');
          return;
        }

        saveUndo();

        // Create two clips from one
        const clipA = { ...clip, id: clip.id, trimEnd: clip.duration - splitPoint };
        const clipB = {
          ...clip,
          id: Date.now(), // new unique id
          trimStart: splitPoint,
          thumbnail: clip.thumbnail,
        };

        // Update clips array
        const clipIdx = clips.findIndex(c => c.id === clip.id);
        clips[clipIdx] = clipA;
        clips.push(clipB);
        state.set('clips', clips);

        // Update timeline
        timeline.splice(i + 1, 0, clipB.id);
        state.set('timeline', timeline);

        bus.emit(Events.TIMELINE_SPLIT, { clipA, clipB });
        bus.emit(Events.TIMELINE_CHANGED);
        showToast('Clip dividido');
        render();
        return;
      }
      acc += effDur;
    }
    showToast('Posiciona el playhead sobre un clip');
  }

  // --- Delete Selected ---

  function deleteSelected() {
    const selected = state.get('selectedClip');
    if (!selected) {
      showToast('Ningún clip seleccionado');
      return;
    }

    saveUndo();

    const clips = state.get('clips').filter(c => c.id !== selected);
    const timeline = state.get('timeline').filter(id => id !== selected);
    state.set('clips', clips);
    state.set('timeline', timeline);
    state.set('selectedClip', null);

    bus.emit(Events.CLIP_REMOVED, selected);
    bus.emit(Events.TIMELINE_CHANGED);
    showToast('Clip eliminado');
    render();
  }

  // --- Playhead ---

  function updatePlayhead() {
    const currentTime = state.get('currentTime') || 0;
    const x = currentTime * pxPerSec;
    playhead.style.left = x + 'px';
  }

  function updateTimes() {
    const currentTime = state.get('currentTime') || 0;
    const total = getTotalDuration();
    playheadTimeEl.textContent = formatTimePrecise(currentTime);
    totalTimeEl.textContent = formatTimePrecise(total);
  }

  // Click on ruler/track background to seek
  scrollEl.addEventListener('click', (e) => {
    if (e.target.closest('.tl-clip')) return;
    if (e.target.closest('.tl-trim-handle')) return;

    const scrollRect = scrollEl.getBoundingClientRect();
    const relX = e.clientX - scrollRect.left + scrollEl.scrollLeft;
    const time = clamp(relX / pxPerSec, 0, getTotalDuration());
    state.set('currentTime', time);
    bus.emit(Events.PLAYHEAD_SEEK, time);
    updatePlayhead();
    updateTimes();
  });

  // Playhead drag
  playhead.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const startX = e.clientX;
    const startTime = state.get('currentTime') || 0;

    const onMove = throttle((me) => {
      const dx = me.clientX - startX;
      const dt = dx / pxPerSec;
      const newTime = clamp(startTime + dt, 0, getTotalDuration());
      state.set('currentTime', newTime);
      bus.emit(Events.PLAYHEAD_MOVED, newTime);
      updatePlayhead();
      updateTimes();
    }, 16);

    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      bus.emit(Events.PLAYHEAD_SEEK, state.get('currentTime'));
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  });

  // --- Zoom ---

  function setZoom(newPxPerSec) {
    pxPerSec = clamp(newPxPerSec, MIN_ZOOM, MAX_ZOOM);
    const pct = Math.round(((pxPerSec - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM)) * 100);
    zoomLabel.textContent = pct + '%';
    state.set('timelineZoom', pxPerSec);
    render();
  }

  zoomInBtn.addEventListener('click', () => setZoom(pxPerSec + 20));
  zoomOutBtn.addEventListener('click', () => setZoom(pxPerSec - 20));

  // Pinch-to-zoom on touch
  let lastPinchDist = 0;
  scrollEl.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      lastPinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  }, { passive: true });
  scrollEl.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const delta = dist - lastPinchDist;
      if (Math.abs(delta) > 5) {
        setZoom(pxPerSec + delta * 0.5);
        lastPinchDist = dist;
      }
    }
  }, { passive: true });

  // --- Buttons ---
  splitBtn.addEventListener('click', splitAtPlayhead);
  deleteBtn.addEventListener('click', deleteSelected);

  // --- Event listeners ---
  bus.on(Events.TIMELINE_CHANGED, render);
  bus.on(Events.CLIP_ADDED, render);
  bus.on(Events.PLAYHEAD_MOVED, () => {
    updatePlayhead();
    updateTimes();
  });

  // Update playhead during playback
  bus.on(Events.PREVIEW_RENDER, (time) => {
    state.set('currentTime', time);
    updatePlayhead();
    updateTimes();
  });

  // Initial render
  pxPerSec = state.get('timelineZoom') || 60;
  render();
}
