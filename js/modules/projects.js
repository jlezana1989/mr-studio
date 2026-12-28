/* ==========================================
   MR Studio v2.0 — Projects Module
   IndexedDB save/load, autosave, preferences
   ========================================== */

import { state } from '../utils/state.js';
import { bus, Events } from '../utils/events.js';
import { $, showToast, debounce } from '../utils/helpers.js';

const DB_NAME = 'MRStudio';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_PREFS = 'preferences';
const AUTOSAVE_DELAY = 30000; // 30s

let db = null;

export async function initProjects() {
  try {
    db = await openDB();
  } catch (e) {
    console.warn('IndexedDB not available:', e);
  }

  // Load saved preferences
  if (db) {
    await loadPreferences();
  }

  // Autosave on changes
  const autoSave = debounce(() => {
    if (db && state.get('dirty') && state.get('projectName')) {
      saveProject().catch(() => {});
    }
  }, AUTOSAVE_DELAY);

  bus.on(Events.TIMELINE_CHANGED, autoSave);
  bus.on(Events.CLIP_UPDATED, autoSave);

  // Set up project menu (settings modal extension)
  setupProjectUI();
}

// --- IndexedDB ---

function openDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('IndexedDB not supported'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        store.createIndex('name', 'name', { unique: false });
        store.createIndex('updated', 'updated', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PREFS)) {
        db.createObjectStore(STORE_PREFS, { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dbPut(storeName, data) {
  return new Promise((resolve, reject) => {
    if (!db) { reject(new Error('No DB')); return; }
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(data);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dbGet(storeName, key) {
  return new Promise((resolve, reject) => {
    if (!db) { reject(new Error('No DB')); return; }
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dbGetAll(storeName) {
  return new Promise((resolve, reject) => {
    if (!db) { reject(new Error('No DB')); return; }
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function dbDelete(storeName, key) {
  return new Promise((resolve, reject) => {
    if (!db) { reject(new Error('No DB')); return; }
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// --- Save / Load ---

export async function saveProject(name) {
  if (!db) { showToast('Almacenamiento no disponible'); return; }

  const projectName = name || state.get('projectName') || 'Sin nombre';
  const projectId = state.get('projectId') || `proj_${Date.now()}`;

  // Serialize state (excluding non-serializable fields like File objects)
  const serialized = state.toJSON();

  // Convert clip File blobs to ArrayBuffers for storage
  const clipsWithData = [];
  for (const clip of serialized.clips) {
    const stored = { ...clip };
    if (clip.file) {
      try {
        // Store raw file data
        const resp = await fetch(clip.url);
        stored.fileData = await resp.arrayBuffer();
        stored.fileName = clip.file.name || clip.name;
        stored.fileType = clip.file.type || 'video/mp4';
        stored.fileSize = clip.file.size || stored.fileData.byteLength;
      } catch (e) {
        // If blob URL expired, skip file data
        stored.fileData = null;
      }
    }
    // Don't store blob URLs
    delete stored.url;
    delete stored.file;
    clipsWithData.push(stored);
  }

  const project = {
    id: projectId,
    name: projectName,
    created: state.get('projectCreated') || new Date().toISOString(),
    updated: new Date().toISOString(),
    state: {
      ...serialized,
      clips: clipsWithData,
    },
  };

  try {
    await dbPut(STORE_PROJECTS, project);
    state.set('projectId', projectId);
    state.set('projectName', projectName);
    state.set('lastSaved', project.updated);
    state.set('dirty', false);
    showToast(`Proyecto guardado: ${projectName}`);
    bus.emit(Events.PROJECT_SAVE, projectId);
  } catch (e) {
    showToast('Error al guardar');
    console.error('Save error:', e);
  }
}

export async function loadProject(projectId) {
  if (!db) return;

  try {
    const project = await dbGet(STORE_PROJECTS, projectId);
    if (!project) {
      showToast('Proyecto no encontrado');
      return;
    }

    // Restore clips with blob URLs
    const restoredClips = [];
    for (const clip of project.state.clips) {
      const restored = { ...clip };
      if (clip.fileData) {
        const blob = new Blob([clip.fileData], { type: clip.fileType });
        restored.file = new File([blob], clip.fileName, { type: clip.fileType });
        restored.url = URL.createObjectURL(blob);
      }
      delete restored.fileData;
      delete restored.fileName;
      delete restored.fileType;
      delete restored.fileSize;
      restoredClips.push(restored);
    }

    // Restore state
    const restoredState = {
      ...project.state,
      clips: restoredClips,
      undoStack: [],
      redoStack: [],
    };

    // Apply to state
    for (const [key, value] of Object.entries(restoredState)) {
      state.set(key, value);
    }

    state.set('projectId', project.id);
    state.set('projectName', project.name);
    state.set('projectCreated', project.created);
    state.set('lastSaved', project.updated);
    state.set('dirty', false);

    bus.emit(Events.PROJECT_LOAD, project.id);
    bus.emit(Events.TIMELINE_CHANGED);
    showToast(`Proyecto cargado: ${project.name}`);
  } catch (e) {
    showToast('Error al cargar proyecto');
    console.error('Load error:', e);
  }
}

export async function listProjects() {
  if (!db) return [];
  try {
    const projects = await dbGetAll(STORE_PROJECTS);
    return projects.sort((a, b) => new Date(b.updated) - new Date(a.updated));
  } catch (e) {
    return [];
  }
}

export async function deleteProject(projectId) {
  if (!db) return;
  try {
    await dbDelete(STORE_PROJECTS, projectId);
    showToast('Proyecto eliminado');
  } catch (e) {
    showToast('Error al eliminar');
  }
}

export function newProject() {
  // Revoke existing blob URLs
  for (const clip of state.get('clips')) {
    if (clip.url) URL.revokeObjectURL(clip.url);
  }

  // Reset state to defaults
  const defaults = state.snapshot();
  for (const key of Object.keys(defaults)) {
    if (['clips', 'timeline', 'textOverlays', 'undoStack', 'redoStack'].includes(key)) {
      state.set(key, []);
    }
  }

  state.set('projectId', null);
  state.set('projectName', '');
  state.set('lastSaved', null);
  state.set('dirty', false);
  state.set('selectedClip', null);
  state.set('currentTime', 0);
  state.set('playing', false);

  bus.emit(Events.PROJECT_NEW);
  bus.emit(Events.TIMELINE_CHANGED);
  showToast('Nuevo proyecto');
}

// --- Preferences ---

async function loadPreferences() {
  try {
    const prefs = await dbGet(STORE_PREFS, 'userPrefs');
    if (prefs && prefs.data) {
      // Apply saved preferences
      if (prefs.data.aspect) state.set('aspect', prefs.data.aspect);
      if (prefs.data.resolution) state.set('resolution', prefs.data.resolution);
      if (prefs.data.fps) state.set('fps', prefs.data.fps);
      if (prefs.data.watermark) state.set('watermark', prefs.data.watermark);
      if (prefs.data.timelineZoom) state.set('timelineZoom', prefs.data.timelineZoom);
    }
  } catch (e) {
    // No prefs saved yet, use defaults
  }
}

export async function savePreferences() {
  if (!db) return;
  try {
    await dbPut(STORE_PREFS, {
      key: 'userPrefs',
      data: {
        aspect: state.get('aspect'),
        resolution: state.get('resolution'),
        fps: state.get('fps'),
        watermark: state.get('watermark'),
        timelineZoom: state.get('timelineZoom'),
      },
    });
  } catch (e) {
    console.warn('Could not save preferences:', e);
  }
}

// --- Import / Export Projects ---

export async function exportProject() {
  const projectId = state.get('projectId');
  if (!projectId || !db) {
    showToast('Guarda el proyecto primero');
    return;
  }

  const project = await dbGet(STORE_PROJECTS, projectId);
  if (!project) return;

  // Convert ArrayBuffer to base64 for JSON export
  const exportData = { ...project };
  exportData.state.clips = exportData.state.clips.map(clip => {
    if (clip.fileData) {
      const bytes = new Uint8Array(clip.fileData);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      return { ...clip, fileData: btoa(binary) };
    }
    return clip;
  });

  const json = JSON.stringify(exportData, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.name.replace(/[^a-zA-Z0-9]/g, '_')}.mrstudio`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Proyecto exportado');
}

export async function importProject(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);

    // Convert base64 back to ArrayBuffer
    if (data.state && data.state.clips) {
      data.state.clips = data.state.clips.map(clip => {
        if (clip.fileData && typeof clip.fileData === 'string') {
          const binary = atob(clip.fileData);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          return { ...clip, fileData: bytes.buffer };
        }
        return clip;
      });
    }

    // Give it a new ID to avoid overwriting
    data.id = `proj_${Date.now()}`;

    if (db) {
      await dbPut(STORE_PROJECTS, data);
      await loadProject(data.id);
    }
  } catch (e) {
    showToast('Error al importar proyecto');
    console.error('Import error:', e);
  }
}

// --- UI ---

function setupProjectUI() {
  // This extends the settings modal with project management
  // For now, hook into the settings button
  const settingsBtn = $('#btn-settings');
  if (settingsBtn) {
    // Keep original click, add long-press for project menu
    let pressTimer = null;
    settingsBtn.addEventListener('pointerdown', () => {
      pressTimer = setTimeout(() => {
        showProjectMenu();
      }, 800);
    });
    settingsBtn.addEventListener('pointerup', () => clearTimeout(pressTimer));
    settingsBtn.addEventListener('pointercancel', () => clearTimeout(pressTimer));
  }
}

async function showProjectMenu() {
  const projects = await listProjects();
  const html = `
    <div class="project-menu">
      <h3>Proyectos</h3>
      <button class="btn btn-primary btn-sm" id="pm-new">+ Nuevo proyecto</button>
      <button class="btn btn-outline btn-sm" id="pm-save">💾 Guardar</button>
      <button class="btn btn-outline btn-sm" id="pm-export">📤 Exportar</button>
      <input type="file" id="pm-import-input" accept=".mrstudio,.json" hidden>
      <button class="btn btn-outline btn-sm" id="pm-import">📥 Importar</button>
      ${projects.length > 0 ? `
        <h4>Proyectos guardados</h4>
        <div class="project-list">
          ${projects.map(p => `
            <div class="project-item" data-id="${p.id}">
              <span>${p.name}</span>
              <small>${new Date(p.updated).toLocaleDateString()}</small>
            </div>
          `).join('')}
        </div>
      ` : '<p class="text-muted">Sin proyectos guardados</p>'}
    </div>
  `;

  // Show in settings modal body
  const modalBody = document.querySelector('#settings-modal .modal-body');
  if (modalBody) {
    const originalContent = modalBody.innerHTML;
    modalBody.innerHTML = html;

    // Show modal
    const modal = $('#settings-modal');
    if (modal) modal.style.display = 'flex';

    // Wire buttons
    const newBtn = $('#pm-new');
    const saveBtn = $('#pm-save');
    const exportBtn = $('#pm-export');
    const importBtn = $('#pm-import');
    const importInput = $('#pm-import-input');

    if (newBtn) newBtn.onclick = () => { newProject(); modal.style.display = 'none'; modalBody.innerHTML = originalContent; };
    if (saveBtn) saveBtn.onclick = async () => {
      const name = state.get('projectName') || prompt('Nombre del proyecto:') || 'Sin nombre';
      await saveProject(name);
      modal.style.display = 'none';
      modalBody.innerHTML = originalContent;
    };
    if (exportBtn) exportBtn.onclick = () => { exportProject(); };
    if (importBtn) importBtn.onclick = () => importInput?.click();
    if (importInput) importInput.onchange = async (e) => {
      if (e.target.files[0]) {
        await importProject(e.target.files[0]);
        modal.style.display = 'none';
        modalBody.innerHTML = originalContent;
      }
    };

    // Project items
    modalBody.querySelectorAll('.project-item').forEach(el => {
      el.addEventListener('click', async () => {
        await loadProject(el.dataset.id);
        modal.style.display = 'none';
        modalBody.innerHTML = originalContent;
      });
    });

    // Close restores original
    const closeBtn = $('#btn-close-settings');
    if (closeBtn) {
      const origHandler = closeBtn.onclick;
      closeBtn.onclick = () => {
        modal.style.display = 'none';
        modalBody.innerHTML = originalContent;
        closeBtn.onclick = origHandler;
      };
    }
  }
}
