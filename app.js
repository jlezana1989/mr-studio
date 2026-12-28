/* ==========================================
   MR Studio v1.0 — Video Editor
   100% client-side processing
   ========================================== */

(function() {
  'use strict';

  // ============ STATE ============
  const state = {
    clips: [],           // { id, file, type, name, duration, thumb, objectUrl }
    timeline: [],        // ordered clip ids
    selectedClip: null,
    playing: false,
    currentTime: 0,
    totalDuration: 0,

    // Adjustments
    adjustments: { brightness: 0, contrast: 0, saturate: 0, temperature: 0, sharpen: 0 },
    activePreset: 'none',

    // Text overlays
    textOverlays: [],    // { id, text, position, color, size, start, duration, type }

    // Audio
    musicFile: null,
    musicUrl: null,
    musicVolume: 0.7,
    originalVolume: 1.0,
    audioFade: true,

    // Export settings
    aspectRatio: '9:16',
    resolution: 1080,
    watermark: { enabled: true, position: 'bottom-right', size: 60, opacity: 0.5 },
    codec: null,

    // Export state
    exporting: false,
    exportCancel: false,

    // Undo
    undoStack: [],
  };

  let clipIdCounter = 0;
  let textIdCounter = 0;

  // ============ DOM REFS ============
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const dom = {
    splash: $('#splash'),
    app: $('#app'),
    tabs: $$('.tab'),
    panels: $$('.panel'),
    previewVideo: $('#preview-video'),
    previewCanvas: $('#preview-canvas'),
    previewWrapper: $('#preview-wrapper'),
    watermarkOverlay: $('#watermark-overlay'),
    playBtn: $('#btn-play'),
    seekBar: $('#seek-bar'),
    timeDisplay: $('#time-display'),
    dropZone: $('#drop-zone'),
    fileInput: $('#file-input'),
    // browseBtn removed — using native label
    importList: $('#import-list'),
    timelineClips: $('#timeline-clips'),
    timelineActions: $('#timeline-actions'),
    exportBtn: $('#btn-export'),
    exportProgress: $('#export-progress'),
    progressFill: $('#progress-fill'),
    progressText: $('#progress-text'),
    exportResult: $('#export-result'),
    exportMessage: $('#export-message'),
    downloadBtn: $('#btn-download'),
    shareBtn: $('#btn-share'),
    cancelExportBtn: $('#btn-cancel-export'),
    settingsBtn: $('#btn-settings'),
    settingsModal: $('#settings-modal'),
    closeSettingsBtn: $('#btn-close-settings'),
    undoBtn: $('#btn-undo'),
    toast: $('#toast'),
    clearAllBtn: $('#btn-clear-all'),
    codecStatus: $('#codec-status'),
    browserCaps: $('#browser-caps'),
    memoryInfo: $('#memory-info'),
    musicInput: $('#music-input'),
    addMusicBtn: $('#btn-add-music'),
    musicInfo: $('#music-info'),
    musicName: $('#music-name'),
    removeMusicBtn: $('#btn-remove-music'),
    textList: $('#text-list'),
    wmEnabled: $('#wm-enabled'),
    wmOptions: $('#wm-options'),
  };

  // ============ INIT ============
  function init() {
    // Splash fade
    setTimeout(() => {
      dom.splash.classList.add('fade-out');
      setTimeout(() => {
        dom.splash.style.display = 'none';
        dom.app.classList.remove('hidden');
        detectCapabilities();
      }, 600);
    }, 1500);

    bindEvents();
    updateWatermarkPreview();
  }

  // ============ EVENTS ============
  function bindEvents() {
    // Tabs
    dom.tabs.forEach(tab => {
      tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });

    // File input change handler
    dom.fileInput.addEventListener('change', handleFileSelect);

    // Drag & drop — desktop only (touch devices don't support HTML5 drag)
    if (!('ontouchstart' in window)) {
      dom.dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dom.dropZone.classList.add('drag-over');
      });
      dom.dropZone.addEventListener('dragleave', () => {
        dom.dropZone.classList.remove('drag-over');
      });
      dom.dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dom.dropZone.classList.remove('drag-over');
        handleFiles(e.dataTransfer.files);
      });
    }

    // Playback
    dom.playBtn.addEventListener('click', togglePlay);
    dom.seekBar.addEventListener('input', seekTo);
    dom.previewVideo.addEventListener('timeupdate', onTimeUpdate);
    dom.previewVideo.addEventListener('ended', onVideoEnded);
    dom.previewVideo.addEventListener('loadedmetadata', onMetadataLoaded);

    // Adjustments
    ['brightness', 'contrast', 'saturate', 'temperature', 'sharpen'].forEach(adj => {
      const slider = $(`#adj-${adj}`);
      if (slider) {
        slider.addEventListener('input', () => {
          state.adjustments[adj] = parseInt(slider.value);
          $(`#val-${adj}`).textContent = slider.value;
          applyFilters();
        });
      }
    });

    // Presets
    $('#btn-preset-none')?.addEventListener('click', () => applyPreset('none'));
    $('#btn-preset-mr')?.addEventListener('click', () => applyPreset('mr'));
    $('#btn-preset-warm')?.addEventListener('click', () => applyPreset('warm'));
    $('#btn-preset-cool')?.addEventListener('click', () => applyPreset('cool'));

    // Aspect ratio
    $$('[data-ratio]').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('[data-ratio]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.aspectRatio = btn.dataset.ratio;
        updatePreviewRatio();
      });
    });

    // Resolution
    $$('[data-res]').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('[data-res]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.resolution = parseInt(btn.dataset.res);
      });
    });

    // Watermark
    dom.wmEnabled.addEventListener('change', () => {
      state.watermark.enabled = dom.wmEnabled.checked;
      dom.wmOptions.style.display = dom.wmEnabled.checked ? 'block' : 'none';
      updateWatermarkPreview();
    });

    $('#wm-position')?.addEventListener('change', (e) => {
      state.watermark.position = e.target.value;
      updateWatermarkPreview();
    });
    $('#wm-size')?.addEventListener('input', (e) => {
      state.watermark.size = parseInt(e.target.value);
      $('#val-wm-size').textContent = e.target.value;
      updateWatermarkPreview();
    });
    $('#wm-opacity')?.addEventListener('input', (e) => {
      state.watermark.opacity = parseInt(e.target.value) / 100;
      $('#val-wm-opacity').textContent = e.target.value;
      updateWatermarkPreview();
    });

    // Music
    dom.addMusicBtn.addEventListener('click', () => dom.musicInput.click());
    dom.musicInput.addEventListener('change', handleMusicSelect);
    dom.removeMusicBtn?.addEventListener('click', removeMusic);

    $('#music-volume')?.addEventListener('input', (e) => {
      state.musicVolume = parseInt(e.target.value) / 100;
      $('#val-music-vol').textContent = e.target.value;
    });
    $('#original-volume')?.addEventListener('input', (e) => {
      state.originalVolume = parseInt(e.target.value) / 100;
      $('#val-orig-vol').textContent = e.target.value;
      dom.previewVideo.volume = state.originalVolume;
    });
    $('#audio-fade')?.addEventListener('change', (e) => {
      state.audioFade = e.target.checked;
    });

    // Text
    $('#btn-add-title')?.addEventListener('click', addTitleOverlay);
    $('#btn-add-end')?.addEventListener('click', addEndTextOverlay);

    // Export
    dom.exportBtn.addEventListener('click', startExport);
    dom.cancelExportBtn?.addEventListener('click', cancelExport);

    // Settings
    dom.settingsBtn.addEventListener('click', openSettings);
    dom.closeSettingsBtn?.addEventListener('click', closeSettings);
    dom.settingsModal?.addEventListener('click', (e) => {
      if (e.target === dom.settingsModal) closeSettings();
    });

    // Undo
    dom.undoBtn.addEventListener('click', undo);

    // Clear all
    dom.clearAllBtn?.addEventListener('click', clearTimeline);
  }

  // ============ TABS ============
  function switchTab(tabName) {
    dom.tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === tabName));
    dom.panels.forEach(p => p.classList.toggle('active', p.id === `panel-${tabName}`));
  }

  // ============ FILE HANDLING ============
  function handleFileSelect(e) {
    const files = e.target.files;
    if (!files || files.length === 0) {
      showToast('No se seleccionaron archivos');
      return;
    }
    showToast(`Procesando ${files.length} archivo(s)...`);
    handleFiles(files).then(() => {
      e.target.value = '';
    }).catch(err => {
      console.error('handleFiles error:', err);
      showToast('Error al procesar archivos');
      e.target.value = '';
    });
  }

  function getFileCategory(file) {
    // Check MIME type first
    if (file.type.startsWith('video/')) return 'video';
    if (file.type.startsWith('image/')) return 'image';
    // Fallback to extension (iOS Safari sometimes sends empty type)
    const ext = file.name.split('.').pop().toLowerCase();
    const videoExts = ['mp4', 'mov', 'webm', 'm4v', 'avi', 'mkv', '3gp'];
    const imageExts = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'];
    if (videoExts.includes(ext)) return 'video';
    if (imageExts.includes(ext)) return 'image';
    return null;
  }

  async function handleFiles(files) {
    for (const file of files) {
      const category = getFileCategory(file);
      if (category) {
        await addClip(file, category);
      } else {
        showToast(`Formato no soportado: ${file.name}`);
      }
    }
  }

  async function addClip(file, category) {
    const id = ++clipIdCounter;
    const type = category || getFileCategory(file) || 'video';
    let objectUrl;
    try {
      objectUrl = URL.createObjectURL(file);
    } catch (err) {
      console.error('createObjectURL failed:', err);
      showToast(`Error con: ${file.name}`);
      return;
    }

    const clip = {
      id,
      file,
      type,
      name: file.name,
      duration: type === 'image' ? 5 : 10,
      thumb: null,
      objectUrl,
    };

    if (type === 'video') {
      try {
        clip.duration = await getVideoDuration(objectUrl);
      } catch (err) {
        console.warn('Duration fallback for', file.name, err);
        clip.duration = 10;
      }
      try {
        clip.thumb = await getVideoThumbnail(objectUrl);
      } catch (err) {
        console.warn('Thumbnail fallback for', file.name, err);
        clip.thumb = null;
      }
    } else {
      clip.thumb = objectUrl;
    }

    state.clips.push(clip);
    state.timeline.push(id);
    updateTotalDuration();
    renderImportList();
    renderTimeline();
    dom.timelineActions.style.display = 'block';

    // Load first clip into preview
    if (state.timeline.length === 1) {
      loadClipIntoPreview(clip);
    }

    showToast(`Añadido: ${clip.name}`);
  }

  function getVideoDuration(url) {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.playsInline = true;
      v.muted = true;
      const timeout = setTimeout(() => resolve(10), 5000); // fallback 10s after 5s
      v.onloadedmetadata = () => {
        clearTimeout(timeout);
        resolve(v.duration || 10);
      };
      v.onerror = () => { clearTimeout(timeout); resolve(10); };
      v.src = url;
    });
  }

  function getVideoThumbnail(url) {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.preload = 'auto';
      v.muted = true;
      v.playsInline = true;
      const timeout = setTimeout(() => resolve(null), 5000);
      v.onloadeddata = () => {
        v.currentTime = Math.min(0.5, (v.duration || 1) * 0.1);
      };
      v.onseeked = () => {
        clearTimeout(timeout);
        try {
          const c = document.createElement('canvas');
          c.width = 96;
          c.height = 96;
          const ctx = c.getContext('2d');
          ctx.drawImage(v, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.6));
        } catch(e) {
          resolve(null);
        }
      };
      v.onerror = () => { clearTimeout(timeout); resolve(null); };
      v.src = url;
    });
  }

  // ============ IMPORT LIST ============
  function renderImportList() {
    dom.importList.innerHTML = state.clips.map(clip => `
      <div class="clip-item ${state.selectedClip === clip.id ? 'selected' : ''}" data-id="${clip.id}">
        ${clip.thumb ? `<img class="clip-thumb" src="${clip.thumb}" alt="">` : '<div class="clip-thumb"></div>'}
        <div class="clip-info">
          <div class="clip-name">${escHtml(clip.name)}</div>
          <div class="clip-meta">${clip.type === 'video' ? formatTime(clip.duration) : 'Imagen'} · ${formatSize(clip.file.size)}</div>
        </div>
        <div class="clip-actions">
          <button class="btn btn-danger btn-xs" onclick="MRStudio.removeClip(${clip.id})">✕</button>
        </div>
      </div>
    `).join('');

    dom.importList.querySelectorAll('.clip-item').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.btn')) return;
        const id = parseInt(el.dataset.id);
        state.selectedClip = id;
        const clip = state.clips.find(c => c.id === id);
        if (clip) loadClipIntoPreview(clip);
        renderImportList();
      });
    });
  }

  // ============ TIMELINE ============
  function renderTimeline() {
    const clips = state.timeline.map(id => state.clips.find(c => c.id === id)).filter(Boolean);
    dom.timelineClips.innerHTML = clips.map((clip, idx) => `
      <div class="timeline-clip ${state.selectedClip === clip.id ? 'active' : ''}" data-id="${clip.id}" draggable="true">
        <span class="timeline-clip-handle">⠿</span>
        <span class="timeline-clip-name">${idx + 1}. ${escHtml(clip.name)}</span>
        <span class="timeline-clip-dur">${clip.type === 'video' ? formatTime(clip.duration) : '5s img'}</span>
        <button class="btn btn-danger btn-xs" onclick="MRStudio.removeFromTimeline(${clip.id})">✕</button>
      </div>
    `).join('');

    // Drag & drop reorder
    const items = dom.timelineClips.querySelectorAll('.timeline-clip');
    items.forEach(el => {
      el.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', el.dataset.id);
        el.style.opacity = '0.5';
      });
      el.addEventListener('dragend', () => { el.style.opacity = '1'; });
      el.addEventListener('dragover', (e) => { e.preventDefault(); });
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        const fromId = parseInt(e.dataTransfer.getData('text/plain'));
        const toId = parseInt(el.dataset.id);
        reorderTimeline(fromId, toId);
      });
      el.addEventListener('click', (e) => {
        if (e.target.closest('.btn')) return;
        const id = parseInt(el.dataset.id);
        state.selectedClip = id;
        const clip = state.clips.find(c => c.id === id);
        if (clip) loadClipIntoPreview(clip);
        renderTimeline();
        renderImportList();
      });
    });

    dom.timelineActions.style.display = state.timeline.length > 0 ? 'block' : 'none';
  }

  function reorderTimeline(fromId, toId) {
    const fromIdx = state.timeline.indexOf(fromId);
    const toIdx = state.timeline.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    state.timeline.splice(fromIdx, 1);
    state.timeline.splice(toIdx, 0, fromId);
    updateTotalDuration();
    renderTimeline();
  }

  function clearTimeline() {
    saveUndo();
    state.timeline = [];
    state.clips.forEach(c => {
      if (c.objectUrl) URL.revokeObjectURL(c.objectUrl);
    });
    state.clips = [];
    state.selectedClip = null;
    dom.previewVideo.src = '';
    dom.previewVideo.load();
    updateTotalDuration();
    renderImportList();
    renderTimeline();
    showToast('Timeline limpiada');
  }

  // ============ PREVIEW ============
  function loadClipIntoPreview(clip) {
    if (clip.type === 'video') {
      dom.previewVideo.src = clip.objectUrl;
      dom.previewVideo.load();
      dom.previewVideo.volume = state.originalVolume;
    } else {
      // For images, draw on canvas
      dom.previewVideo.pause();
      dom.previewVideo.src = '';
      const ctx = dom.previewCanvas.getContext('2d');
      const img = new Image();
      img.onload = () => {
        dom.previewCanvas.width = img.width;
        dom.previewCanvas.height = img.height;
        ctx.drawImage(img, 0, 0);
      };
      img.src = clip.objectUrl;
    }
    applyFilters();
  }

  function togglePlay() {
    if (!dom.previewVideo.src && state.timeline.length === 0) {
      showToast('Importa un vídeo primero');
      return;
    }
    if (state.playing) {
      dom.previewVideo.pause();
      state.playing = false;
      dom.playBtn.textContent = '▶';
    } else {
      dom.previewVideo.play().catch(() => {});
      state.playing = true;
      dom.playBtn.textContent = '⏸';
    }
  }

  function seekTo() {
    if (!dom.previewVideo.duration) return;
    const t = (dom.seekBar.value / 100) * dom.previewVideo.duration;
    dom.previewVideo.currentTime = t;
  }

  function onTimeUpdate() {
    if (!dom.previewVideo.duration) return;
    // Calculate elapsed time including previous clips
    let elapsed = 0;
    if (state.selectedClip != null) {
      const idx = state.timeline.indexOf(state.selectedClip);
      for (let i = 0; i < idx; i++) {
        const c = state.clips.find(cl => cl.id === state.timeline[i]);
        if (c) elapsed += c.type === 'video' ? c.duration : 5;
      }
    }
    elapsed += dom.previewVideo.currentTime;
    const totalDur = state.totalDuration || dom.previewVideo.duration;
    const pct = (elapsed / totalDur) * 100;
    dom.seekBar.value = Math.min(pct, 100);
    dom.timeDisplay.textContent = `${formatTime(elapsed)} / ${formatTime(totalDur)}`;
  }

  function onVideoEnded() {
    // Advance to next clip in timeline
    if (state.timeline.length > 1 && state.selectedClip != null) {
      const idx = state.timeline.indexOf(state.selectedClip);
      if (idx >= 0 && idx < state.timeline.length - 1) {
        const nextId = state.timeline[idx + 1];
        const nextClip = state.clips.find(c => c.id === nextId);
        if (nextClip) {
          state.selectedClip = nextId;
          loadClipIntoPreview(nextClip);
          renderTimeline();
          renderImportList();
          if (nextClip.type === 'video') {
            dom.previewVideo.play().catch(() => {});
          } else {
            // Image clip: show for 5s then advance
            setTimeout(() => onVideoEnded(), (nextClip.duration || 5) * 1000);
          }
          return;
        }
      }
    }
    // End of timeline
    state.playing = false;
    dom.playBtn.textContent = '▶';
  }

  function onMetadataLoaded() {
    const totalDur = state.totalDuration || dom.previewVideo.duration;
    dom.timeDisplay.textContent = `0:00 / ${formatTime(totalDur)}`;
  }

  // ============ FILTERS & PRESETS ============
  function applyFilters() {
    const { brightness, contrast, saturate } = state.adjustments;
    const b = 100 + brightness;
    const c = 100 + contrast;
    const s = 100 + saturate;
    const filterStr = `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;

    dom.previewVideo.style.filter = filterStr;
    dom.previewCanvas.style.filter = filterStr;

    // Temperature via overlay
    const temp = state.adjustments.temperature;
    const overlay = $('#preview-overlay');
    if (temp > 0) {
      overlay.style.background = `rgba(255, 160, 50, ${temp / 500})`;
    } else if (temp < 0) {
      overlay.style.background = `rgba(50, 100, 255, ${Math.abs(temp) / 500})`;
    } else {
      overlay.style.background = 'transparent';
    }
  }

  function applyPreset(name) {
    const presets = {
      none: { brightness: 0, contrast: 0, saturate: 0, temperature: 0, sharpen: 0 },
      mr: { brightness: -5, contrast: 15, saturate: -10, temperature: -10, sharpen: 20 },
      warm: { brightness: 5, contrast: 10, saturate: 15, temperature: 30, sharpen: 0 },
      cool: { brightness: 0, contrast: 10, saturate: -5, temperature: -25, sharpen: 10 },
    };

    const preset = presets[name];
    if (!preset) return;

    state.activePreset = name;
    Object.assign(state.adjustments, preset);

    // Update sliders
    Object.keys(preset).forEach(key => {
      const slider = $(`#adj-${key}`);
      const valEl = $(`#val-${key}`);
      if (slider) slider.value = preset[key];
      if (valEl) valEl.textContent = preset[key];
    });

    // Update preset buttons
    $$('.preset-row .btn').forEach(b => b.classList.remove('active'));
    $(`#btn-preset-${name}`)?.classList.add('active');

    applyFilters();
    showToast(`Preset: ${name === 'none' ? 'Original' : name === 'mr' ? 'MR Dark Luxury' : name}`);
  }

  // ============ TEXT OVERLAYS ============
  function addTitleOverlay() {
    const text = $('#title-text').value.trim();
    if (!text) { showToast('Escribe un título'); return; }

    state.textOverlays.push({
      id: ++textIdCounter,
      text,
      position: $('#title-position').value,
      color: $('#title-color').value,
      size: $('#title-size').value,
      start: parseFloat($('#title-start').value) || 0,
      duration: parseFloat($('#title-duration').value) || 3,
      type: 'title',
    });

    $('#title-text').value = '';
    renderTextList();
    showToast('Título añadido');
  }

  function addEndTextOverlay() {
    const text = $('#end-text').value.trim();
    if (!text) { showToast('Escribe un texto'); return; }

    state.textOverlays.push({
      id: ++textIdCounter,
      text,
      position: 'center',
      color: $('#end-color').value,
      size: 'medium',
      start: -1, // -1 means at the end
      duration: parseFloat($('#end-duration').value) || 4,
      type: 'end',
      bg: $('#end-bg').value,
    });

    renderTextList();
    showToast('Texto final añadido');
  }

  function renderTextList() {
    dom.textList.innerHTML = state.textOverlays.map(t => `
      <div class="text-item">
        <span>${escHtml(t.text.substring(0, 30))}${t.text.length > 30 ? '...' : ''}</span>
        <button class="btn btn-danger btn-xs" onclick="MRStudio.removeText(${t.id})">✕</button>
      </div>
    `).join('');
  }

  // ============ MUSIC ============
  function handleMusicSelect(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (state.musicUrl) URL.revokeObjectURL(state.musicUrl);
    state.musicFile = file;
    state.musicUrl = URL.createObjectURL(file);
    dom.musicName.textContent = file.name;
    dom.musicInfo.style.display = 'flex';
    showToast(`Música: ${file.name}`);
    e.target.value = '';
  }

  function removeMusic() {
    if (state.musicUrl) URL.revokeObjectURL(state.musicUrl);
    state.musicFile = null;
    state.musicUrl = null;
    dom.musicInfo.style.display = 'none';
    showToast('Música eliminada');
  }

  // ============ WATERMARK ============
  function updateWatermarkPreview() {
    const wm = dom.watermarkOverlay;
    if (!state.watermark.enabled) {
      wm.style.display = 'none';
      return;
    }
    wm.style.display = 'block';
    wm.style.opacity = state.watermark.opacity;

    const svg = wm.querySelector('svg');
    if (svg) {
      svg.setAttribute('width', state.watermark.size);
      svg.setAttribute('height', state.watermark.size);
    }

    // Position
    const pos = state.watermark.position;
    wm.style.top = pos.includes('top') ? '8px' : '';
    wm.style.bottom = pos.includes('bottom') ? '8px' : '';
    wm.style.left = pos.includes('left') ? '8px' : '';
    wm.style.right = pos.includes('right') ? '8px' : '';

    if (pos === 'center') {
      wm.style.top = '50%';
      wm.style.left = '50%';
      wm.style.transform = 'translate(-50%, -50%)';
      wm.style.bottom = '';
      wm.style.right = '';
    } else {
      wm.style.transform = '';
    }
  }

  // ============ ASPECT RATIO ============
  function updatePreviewRatio() {
    const wrapper = dom.previewWrapper;
    wrapper.className = 'preview-wrapper';
    const ratioMap = { '9:16': 'ratio-9-16', '1:1': 'ratio-1-1', '4:5': 'ratio-4-5', '16:9': 'ratio-16-9' };
    wrapper.classList.add(ratioMap[state.aspectRatio] || 'ratio-9-16');
  }

  // ============ EXPORT ============
  async function startExport() {
    if (state.timeline.length === 0) {
      showToast('Añade clips al timeline primero');
      return;
    }

    state.exporting = true;
    state.exportCancel = false;
    dom.exportBtn.disabled = true;
    dom.exportProgress.style.display = 'flex';
    dom.exportResult.style.display = 'none';
    updateProgress(0);

    try {
      const blob = await renderVideo();
      if (state.exportCancel) {
        showToast('Exportación cancelada');
        return;
      }
      if (blob) {
        const url = URL.createObjectURL(blob);
        dom.exportResult.style.display = 'block';
        dom.exportMessage.textContent = `Vídeo listo (${formatSize(blob.size)})`;
        dom.downloadBtn.onclick = () => {
          const a = document.createElement('a');
          a.href = url;
          a.download = `MR_Studio_${Date.now()}.${blob.type.includes('webm') ? 'webm' : 'mp4'}`;
          a.click();
        };

        // Share API
        if (navigator.share && navigator.canShare) {
          const file = new File([blob], `MR_Studio_${Date.now()}.mp4`, { type: blob.type });
          if (navigator.canShare({ files: [file] })) {
            dom.shareBtn.style.display = 'inline-flex';
            dom.shareBtn.onclick = () => {
              navigator.share({ files: [file], title: 'MR Studio' }).catch(() => {});
            };
          }
        }
        showToast('¡Exportación completada!');
      }
    } catch (err) {
      console.error('Export error:', err);
      showToast('Error al exportar: ' + err.message);
    } finally {
      state.exporting = false;
      dom.exportBtn.disabled = false;
      dom.exportProgress.style.display = 'none';
    }
  }

  function cancelExport() {
    state.exportCancel = true;
  }

  function updateProgress(pct) {
    dom.progressFill.style.width = pct + '%';
    dom.progressText.textContent = Math.round(pct) + '%';
  }

  async function renderVideo() {
    const dims = getOutputDimensions();
    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');

    // Check codec support
    const mimeType = getExportMime();
    const finalMime = MediaRecorder.isTypeSupported(mimeType) ? mimeType
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9'
      : 'video/webm';

    const stream = canvas.captureStream(30);

    // Audio handling
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const destination = audioCtx.createMediaStreamDestination();
    let musicSource = null;

    if (state.musicFile) {
      try {
        const musicBuffer = await state.musicFile.arrayBuffer();
        const decoded = await audioCtx.decodeAudioData(musicBuffer);
        musicSource = audioCtx.createBufferSource();
        musicSource.buffer = decoded;
        const musicGain = audioCtx.createGain();
        musicGain.gain.value = state.musicVolume;
        musicSource.connect(musicGain);
        musicGain.connect(destination);
        musicSource.loop = true;
      } catch (e) {
        console.warn('Music decode failed:', e);
      }
    }

    destination.stream.getAudioTracks().forEach(t => stream.addTrack(t));

    const recorder = new MediaRecorder(stream, {
      mimeType: finalMime,
      videoBitsPerSecond: state.resolution >= 1080 ? 8000000 : 4000000,
    });

    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    // Pre-calculate total duration for MP4 fix
    const timelineClips = state.timeline.map(id => state.clips.find(c => c.id === id)).filter(Boolean);
    const totalExportDuration = timelineClips.reduce((s, c) => s + (c.type === 'video' ? c.duration : 5), 0);

    return new Promise(async (resolve, reject) => {
      let resolved = false;

      function finalize() {
        if (resolved) return;
        resolved = true;
        audioCtx.close().catch(() => {});
        let blob = new Blob(chunks, { type: finalMime });
        if (blob.size === 0) {
          reject(new Error('Export produced empty video'));
          return;
        }
        // Fix MP4 duration metadata (Safari doesn't write it correctly)
        if (finalMime.includes('mp4')) {
          // Timeout the fix for large files on mobile
          const fixPromise = fixMp4Duration(blob, totalExportDuration);
          const timeoutPromise = new Promise(r => setTimeout(() => r(null), 10000));
          Promise.race([fixPromise, timeoutPromise]).then(fixed => {
            resolve(fixed || blob);
          }).catch(() => {
            resolve(blob); // Use unfixed blob if fix fails
          });
        } else {
          resolve(blob);
        }
      }

      recorder.onstop = () => { finalize(); };
      recorder.onerror = (e) => {
        if (resolved) return;
        resolved = true;
        audioCtx.close().catch(() => {});
        reject(new Error('MediaRecorder error: ' + (e.error?.message || 'unknown')));
      };

      recorder.start(500); // collect data every 500ms for better Safari compat
      if (musicSource) musicSource.start();

      // Real-time rendering: play each clip and draw frames via requestAnimationFrame
      const clips = state.timeline.map(id => state.clips.find(c => c.id === id)).filter(Boolean);
      const totalDuration = clips.reduce((s, c) => s + (c.type === 'video' ? c.duration : 5), 0);
      let elapsedTotal = 0;

      for (let ci = 0; ci < clips.length; ci++) {
        if (state.exportCancel) break;
        const clip = clips[ci];

        if (clip.type === 'image') {
          const img = new Image();
          await new Promise((r, rj) => { img.onload = r; img.onerror = rj; img.src = clip.objectUrl; }).catch(() => {});
          const dur = clip.duration || 5;
          const startTime = performance.now();
          while ((performance.now() - startTime) < dur * 1000) {
            if (state.exportCancel) break;
            drawFrame(ctx, img, dims);
            drawOverlays(ctx, dims, elapsedTotal + (performance.now() - startTime) / 1000);
            updateProgress(((elapsedTotal + (performance.now() - startTime) / 1000) / totalDuration) * 100);
            await waitFrame();
          }
          elapsedTotal += dur;
        } else {
          // Play the video in real-time and capture frames
          const video = document.createElement('video');
          video.muted = true;
          video.playsInline = true;
          video.preload = 'auto';
          video.src = clip.objectUrl;

          await new Promise((r) => {
            video.oncanplaythrough = r;
            video.onerror = r;
            video.load();
            setTimeout(r, 5000);
          });

          const clipDur = clip.duration || video.duration || 10;

          // Play and draw frames in real time
          // NOTE: Do NOT use createMediaElementSource — it taints the canvas on Safari
          try { await video.play(); } catch(e) { console.warn('play() failed:', e); }

          // Wait for first real frame
          await waitFrame();
          await waitFrame();

          const startTime = performance.now();

          while (!video.ended && (performance.now() - startTime) < (clipDur + 0.5) * 1000) {
            if (state.exportCancel) break;
            if (video.readyState >= 2) {
              drawFrame(ctx, video, dims);
              const clipTime = (performance.now() - startTime) / 1000;
              drawOverlays(ctx, dims, elapsedTotal + clipTime);
            }
            const clipTime = (performance.now() - startTime) / 1000;
            updateProgress(((elapsedTotal + clipTime) / totalDuration) * 100);
            await waitFrame();
          }

          video.pause();
          video.removeAttribute('src');
          video.load();
          elapsedTotal += clipDur;
        }

        updateProgress((elapsedTotal / totalDuration) * 100);
      }

      // End text overlays
      const endTexts = state.textOverlays.filter(t => t.type === 'end');
      if (endTexts.length > 0 && !state.exportCancel) {
        for (const txt of endTexts) {
          const dur = txt.duration || 3;
          const startTime = performance.now();
          while ((performance.now() - startTime) < dur * 1000) {
            if (state.exportCancel) break;
            ctx.fillStyle = '#0e0b0c';
            ctx.fillRect(0, 0, dims.width, dims.height);
            drawTextOverlay(ctx, txt, dims);
            drawWatermark(ctx, dims);
            await waitFrame();
          }
        }
      }

      if (musicSource) {
        try { musicSource.stop(); } catch(e) {}
      }
      updateProgress(100);

      // Flush remaining data before stopping
      try { recorder.requestData(); } catch(e) {}
      // Small delay to ensure last chunk is collected
      await new Promise(r => setTimeout(r, 300));

      // Stop the recorder — onstop callback will finalize
      try {
        if (recorder.state === 'recording' || recorder.state === 'paused') {
          recorder.stop();
        } else {
          // Recorder already stopped somehow — finalize directly
          finalize();
        }
      } catch(e) {
        console.warn('recorder.stop() failed:', e);
        finalize(); // Fallback: finalize with whatever chunks we have
      }

      // Safety timeout: if onstop never fires (iOS Safari bug), finalize after 5s
      setTimeout(() => {
        if (!resolved) {
          console.warn('recorder.onstop timeout — finalizing manually');
          finalize();
        }
      }, 5000);
    });
  }

  function drawFrame(ctx, source, dims) {
    // Cover-fit: fill the canvas while maintaining aspect ratio
    const sw = source.videoWidth || source.naturalWidth || source.width;
    const sh = source.videoHeight || source.naturalHeight || source.height;
    const scale = Math.max(dims.width / sw, dims.height / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = (dims.width - dw) / 2;
    const dy = (dims.height - dh) / 2;

    // Apply adjustments via filter
    const { brightness, contrast, saturate } = state.adjustments;
    ctx.filter = `brightness(${100 + brightness}%) contrast(${100 + contrast}%) saturate(${100 + saturate}%)`;
    ctx.drawImage(source, dx, dy, dw, dh);
    ctx.filter = 'none';

    // Temperature
    if (state.adjustments.temperature !== 0) {
      const temp = state.adjustments.temperature;
      ctx.globalCompositeOperation = 'overlay';
      if (temp > 0) {
        ctx.fillStyle = `rgba(255, 160, 50, ${temp / 500})`;
      } else {
        ctx.fillStyle = `rgba(50, 100, 255, ${Math.abs(temp) / 500})`;
      }
      ctx.fillRect(0, 0, dims.width, dims.height);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  function drawOverlays(ctx, dims, currentTime) {
    // Title overlays
    state.textOverlays.filter(t => t.type === 'title').forEach(t => {
      if (currentTime >= t.start && currentTime <= t.start + t.duration) {
        drawTextOverlay(ctx, t, dims);
      }
    });

    // Watermark
    drawWatermark(ctx, dims);
  }

  function drawTextOverlay(ctx, overlay, dims) {
    const sizes = { small: dims.width * 0.04, medium: dims.width * 0.06, large: dims.width * 0.08 };
    const fontSize = sizes[overlay.size] || sizes.medium;

    ctx.save();
    ctx.font = `600 ${fontSize}px Cormorant Garamond, serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = overlay.color || '#ffffff';

    // Background for end text
    if (overlay.bg === 'dark') {
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = '#0e0b0c';
      const lines = overlay.text.split('\n');
      const lineH = fontSize * 1.4;
      const totalH = lines.length * lineH + 40;
      ctx.fillRect(0, dims.height / 2 - totalH / 2, dims.width, totalH);
      ctx.globalAlpha = 1;
      ctx.fillStyle = overlay.color || '#d4849a';
    }

    // Position
    let y;
    if (overlay.position === 'top') y = dims.height * 0.12;
    else if (overlay.position === 'bottom') y = dims.height * 0.85;
    else y = dims.height * 0.5;

    // Multi-line
    const lines = overlay.text.split('\n');
    const lineH = fontSize * 1.4;
    const startY = y - ((lines.length - 1) * lineH) / 2;

    // Shadow
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 8;

    lines.forEach((line, i) => {
      ctx.fillText(line, dims.width / 2, startY + i * lineH);
    });

    ctx.restore();
  }

  function drawWatermark(ctx, dims) {
    if (!state.watermark.enabled) return;

    const size = state.watermark.size * (dims.width / 400);
    ctx.save();
    ctx.globalAlpha = state.watermark.opacity;

    let x, y;
    const pos = state.watermark.position;
    const margin = size * 0.5;

    if (pos.includes('left')) x = margin;
    else if (pos.includes('right')) x = dims.width - size - margin;
    else x = (dims.width - size) / 2;

    if (pos.includes('top')) y = margin;
    else if (pos.includes('bottom')) y = dims.height - size - margin;
    else y = (dims.height - size) / 2;

    // Draw MR circle logo
    const cx = x + size / 2;
    const cy = y + size / 2;
    const r = size / 2;

    ctx.strokeStyle = '#d4849a';
    ctx.lineWidth = size * 0.03;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.93, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = size * 0.02;
    ctx.strokeStyle = '#b0566e';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.83, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = `600 ${size * 0.5}px Cormorant Garamond, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#d4849a';
    ctx.fillText('MR', cx, cy + size * 0.03);

    ctx.restore();
  }

  function getOutputDimensions() {
    const res = state.resolution;
    const ratios = {
      '9:16': { width: Math.round(res * 9 / 16), height: res },
      '1:1': { width: res, height: res },
      '4:5': { width: Math.round(res * 4 / 5), height: res },
      '16:9': { width: res, height: Math.round(res * 9 / 16) },
    };
    return ratios[state.aspectRatio] || ratios['9:16'];
  }

  function getExportMime() {
    // Prefer MP4 (H.264) if supported, fallback to WebM
    if (MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E01E,mp4a.40.2')) {
      return 'video/mp4;codecs=avc1.42E01E,mp4a.40.2';
    }
    if (MediaRecorder.isTypeSupported('video/mp4')) {
      return 'video/mp4';
    }
    if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')) {
      return 'video/webm;codecs=vp9,opus';
    }
    if (MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')) {
      return 'video/webm;codecs=vp8,opus';
    }
    return 'video/webm';
  }

  function waitFrame() {
    return new Promise(r => {
      // Use rAF with setTimeout fallback — rAF stops when tab is backgrounded on iOS Safari
      let done = false;
      requestAnimationFrame(() => { if (!done) { done = true; r(); } });
      setTimeout(() => { if (!done) { done = true; r(); } }, 50);
    });
  }

  // Fix MP4 duration metadata — Safari writes 0 or garbage duration
  async function fixMp4Duration(blob, durationSecs) {
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    // Find 'mvhd' atom in the MP4
    const mvhdOffset = findAtom(bytes, 'mvhd');
    if (mvhdOffset === -1) return blob;

    const dataStart = mvhdOffset + 8; // skip size(4) + type(4)
    const version = bytes[dataStart];

    let timescaleOffset, durationOffset, durationSize;
    if (version === 0) {
      timescaleOffset = dataStart + 4 + 4 + 4; // version+flags(4) + creation(4) + modification(4)
      durationOffset = timescaleOffset + 4;
      durationSize = 4;
    } else {
      timescaleOffset = dataStart + 4 + 8 + 8; // version+flags(4) + creation(8) + modification(8)
      durationOffset = timescaleOffset + 4;
      durationSize = 8;
    }

    const view = new DataView(buffer);
    const timescale = view.getUint32(timescaleOffset);
    if (timescale === 0) return blob;

    const newDuration = Math.round(durationSecs * timescale);

    if (durationSize === 4) {
      view.setUint32(durationOffset, newDuration);
    } else {
      // 8-byte duration: set high 4 bytes to 0, low 4 bytes to value
      view.setUint32(durationOffset, 0);
      view.setUint32(durationOffset + 4, newDuration);
    }

    // Also fix 'mdhd' atoms (media header) in each track
    let searchFrom = 0;
    while (true) {
      const mdhdOff = findAtom(bytes, 'mdhd', searchFrom);
      if (mdhdOff === -1) break;
      const mdDataStart = mdhdOff + 8;
      const mdVersion = bytes[mdDataStart];
      let mdTimescaleOff, mdDurOff, mdDurSize;
      if (mdVersion === 0) {
        mdTimescaleOff = mdDataStart + 4 + 4 + 4;
        mdDurOff = mdTimescaleOff + 4;
        mdDurSize = 4;
      } else {
        mdTimescaleOff = mdDataStart + 4 + 8 + 8;
        mdDurOff = mdTimescaleOff + 4;
        mdDurSize = 8;
      }
      const mdTimescale = view.getUint32(mdTimescaleOff);
      if (mdTimescale > 0) {
        const mdNewDur = Math.round(durationSecs * mdTimescale);
        if (mdDurSize === 4) {
          view.setUint32(mdDurOff, mdNewDur);
        } else {
          view.setUint32(mdDurOff, 0);
          view.setUint32(mdDurOff + 4, mdNewDur);
        }
      }
      searchFrom = mdhdOff + 8;
    }

    return new Blob([buffer], { type: blob.type });
  }

  function findAtom(bytes, name, startFrom) {
    const target = [name.charCodeAt(0), name.charCodeAt(1), name.charCodeAt(2), name.charCodeAt(3)];
    const start = startFrom || 0;
    for (let i = start; i < bytes.length - 7; i++) {
      if (bytes[i+4] === target[0] && bytes[i+5] === target[1] &&
          bytes[i+6] === target[2] && bytes[i+7] === target[3]) {
        return i;
      }
    }
    return -1;
  }

  // ============ CAPABILITIES ============
  function detectCapabilities() {
    const caps = [];

    // MediaRecorder
    caps.push({ name: 'MediaRecorder', ok: typeof MediaRecorder !== 'undefined' });

    // Canvas captureStream
    const c = document.createElement('canvas');
    caps.push({ name: 'Canvas captureStream', ok: typeof c.captureStream === 'function' });

    // MP4 recording
    if (typeof MediaRecorder !== 'undefined') {
      caps.push({ name: 'MP4 (H.264)', ok: MediaRecorder.isTypeSupported('video/mp4') });
      caps.push({ name: 'WebM (VP9)', ok: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') });
      caps.push({ name: 'WebM (VP8)', ok: MediaRecorder.isTypeSupported('video/webm;codecs=vp8') });
    }

    // Web Share
    caps.push({ name: 'Web Share API', ok: !!navigator.share });

    // SharedArrayBuffer
    caps.push({ name: 'SharedArrayBuffer', ok: typeof SharedArrayBuffer !== 'undefined' });

    // WebCodecs
    caps.push({ name: 'WebCodecs', ok: typeof VideoEncoder !== 'undefined' });

    // Codec status text
    const supportedCodec = getExportMime();
    dom.codecStatus.textContent = `Formato: ${supportedCodec.split(';')[0]}`;

    // Browser caps in settings
    dom.browserCaps.innerHTML = caps.map(c =>
      `<div>${c.name}: <span class="${c.ok ? 'cap-yes' : 'cap-no'}">${c.ok ? '✓' : '✕'}</span></div>`
    ).join('');

    // Memory
    if (navigator.deviceMemory) {
      dom.memoryInfo.innerHTML = `<div>Memoria del dispositivo: ~${navigator.deviceMemory} GB</div>`;
    } else {
      dom.memoryInfo.innerHTML = `<div>Memoria: no disponible</div>`;
    }
  }

  // ============ SETTINGS ============
  function openSettings() {
    dom.settingsModal.style.display = 'flex';
  }

  function closeSettings() {
    dom.settingsModal.style.display = 'none';
  }

  // ============ UNDO ============
  function saveUndo() {
    state.undoStack.push({
      timeline: [...state.timeline],
      textOverlays: JSON.parse(JSON.stringify(state.textOverlays)),
    });
    if (state.undoStack.length > 20) state.undoStack.shift();
    dom.undoBtn.disabled = false;
  }

  function undo() {
    if (state.undoStack.length === 0) return;
    const prev = state.undoStack.pop();
    state.timeline = prev.timeline;
    state.textOverlays = prev.textOverlays;
    updateTotalDuration();
    renderTimeline();
    renderTextList();
    if (state.undoStack.length === 0) dom.undoBtn.disabled = true;
    showToast('Deshacer');
  }

  // ============ UTILITIES ============
  function updateTotalDuration() {
    state.totalDuration = state.timeline.reduce((sum, id) => {
      const c = state.clips.find(cl => cl.id === id);
      return sum + (c ? (c.type === 'video' ? c.duration : 5) : 0);
    }, 0);
  }

  function formatTime(s) {
    if (!s || isNaN(s)) return '0:00';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  }

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  }

  function escHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  let toastTimer;
  function showToast(msg) {
    clearTimeout(toastTimer);
    dom.toast.textContent = msg;
    dom.toast.classList.add('show');
    toastTimer = setTimeout(() => dom.toast.classList.remove('show'), 2500);
  }

  // ============ PUBLIC API ============
  window.MRStudio = {
    removeClip(id) {
      saveUndo();
      state.clips = state.clips.filter(c => {
        if (c.id === id && c.objectUrl) URL.revokeObjectURL(c.objectUrl);
        return c.id !== id;
      });
      state.timeline = state.timeline.filter(tid => tid !== id);
      if (state.selectedClip === id) state.selectedClip = null;
      updateTotalDuration();
      renderImportList();
      renderTimeline();
    },
    removeFromTimeline(id) {
      saveUndo();
      state.timeline = state.timeline.filter(tid => tid !== id);
      updateTotalDuration();
      renderTimeline();
    },
    removeText(id) {
      saveUndo();
      state.textOverlays = state.textOverlays.filter(t => t.id !== id);
      renderTextList();
    },
  };

  // ============ START ============
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
