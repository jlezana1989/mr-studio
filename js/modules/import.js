/* ==========================================
   MR Studio v2.0 — Import Module
   Handles file selection, drag-drop, clip creation
   ========================================== */

import { state } from '../utils/state.js';
import { bus, Events } from '../utils/events.js';
import { saveUndo } from '../utils/undo.js';
import { $, nextClipId, formatTime, formatSize, getFileCategory, getVideoDuration, getVideoThumbnail, showToast, escHtml } from '../utils/helpers.js';

export function initImport() {
  const fileInput = $('#file-input');
  const dropZone = $('#drop-zone');
  const importList = $('#import-list');

  if (!fileInput || !dropZone) return;

  // File input change
  fileInput.addEventListener('change', (e) => {
    handleFiles(e.target.files);
    fileInput.value = '';
  });

  // Drop zone — only desktop (touch drag is for reordering on mobile)
  if (!('ontouchstart' in window)) {
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });
    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('drag-over');
    });
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
      handleFiles(e.dataTransfer.files);
    });
  }

  // Listen for clip removal
  bus.on(Events.CLIP_REMOVED, (clipId) => {
    renderImportList();
  });

  // Re-render on timeline changes
  bus.on(Events.TIMELINE_CHANGED, () => {
    renderImportList();
  });

  async function handleFiles(fileList) {
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    let added = 0;

    for (const file of files) {
      const category = getFileCategory(file);
      if (!category) {
        showToast(`${file.name}: formato no soportado`);
        continue;
      }

      const id = nextClipId();
      const url = URL.createObjectURL(file);

      const clip = {
        id,
        file,
        url,
        name: file.name,
        type: category,
        duration: category === 'image' ? 5 : 0,
        trimStart: 0,
        trimEnd: 0,
        speed: 1,
        thumbnail: null,
        thumbnails: [],
        volume: 100,
        muted: false,
      };

      if (category === 'video') {
        clip.duration = await getVideoDuration(url);
        clip.thumbnail = await getVideoThumbnail(url);
      }

      saveUndo();

      const clips = state.get('clips');
      clips.push(clip);
      state.set('clips', clips);

      // Also add to timeline
      const timeline = state.get('timeline');
      timeline.push(id);
      state.set('timeline', timeline);

      bus.emit(Events.CLIP_ADDED, clip);
      added++;
    }

    if (added > 0) {
      showToast(`${added} clip${added > 1 ? 's' : ''} importado${added > 1 ? 's' : ''}`);
      bus.emit(Events.TIMELINE_CHANGED);
    }

    renderImportList();
  }

  function renderImportList() {
    if (!importList) return;
    const clips = state.get('clips');

    if (clips.length === 0) {
      importList.innerHTML = '';
      return;
    }

    importList.innerHTML = clips.map(clip => `
      <div class="clip-item" data-id="${clip.id}">
        <div class="clip-thumb">
          ${clip.thumbnail
            ? `<img src="${clip.thumbnail}" alt="" loading="lazy">`
            : `<div class="clip-thumb-placeholder">${clip.type === 'video' ? '🎬' : '🖼'}</div>`
          }
        </div>
        <div class="clip-info">
          <span class="clip-name">${escHtml(clip.name)}</span>
          <span class="clip-meta">${clip.type === 'video' ? formatTime(clip.duration) : 'Imagen'} · ${formatSize(clip.file.size)}</span>
        </div>
        <button class="clip-remove" data-remove="${clip.id}" title="Eliminar">✕</button>
      </div>
    `).join('');

    // Remove buttons
    importList.querySelectorAll('.clip-remove').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const clipId = parseInt(btn.dataset.remove);
        removeClip(clipId);
      });
    });

    // Click to select
    importList.querySelectorAll('.clip-item').forEach(el => {
      el.addEventListener('click', () => {
        const clipId = parseInt(el.dataset.id);
        state.set('selectedClip', clipId);
        bus.emit(Events.CLIP_SELECTED, clipId);
      });
    });
  }

  function removeClip(clipId) {
    saveUndo();

    // Remove from clips array
    const clips = state.get('clips').filter(c => c.id !== clipId);
    state.set('clips', clips);

    // Remove from timeline
    const timeline = state.get('timeline').filter(id => id !== clipId);
    state.set('timeline', timeline);

    // Revoke URL
    const clip = state.get('clips').find(c => c.id === clipId);
    if (clip) URL.revokeObjectURL(clip.url);

    bus.emit(Events.CLIP_REMOVED, clipId);
    bus.emit(Events.TIMELINE_CHANGED);
    renderImportList();
  }
}
