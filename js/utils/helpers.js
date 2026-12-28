/* ==========================================
   MR Studio v2.0 — Helper Utilities
   ========================================== */

let _clipIdCounter = 0;
let _textIdCounter = 0;
let _toastTimer = null;

export function nextClipId() { return ++_clipIdCounter; }
export function nextTextId() { return ++_textIdCounter; }

export function formatTime(s) {
  if (!s || isNaN(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

export function formatTimePrecise(s) {
  if (!s || isNaN(s) || s < 0) return '0:00.0';
  const m = Math.floor(s / 60);
  const sec = (s % 60).toFixed(1);
  return `${m}:${sec.padStart(4, '0')}`;
}

export function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}

export function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

export function $(sel) { return document.querySelector(sel); }
export function $$(sel) { return document.querySelectorAll(sel); }

export function showToast(msg, duration = 2500) {
  const toast = $('#toast');
  if (!toast) return;
  clearTimeout(_toastTimer);
  toast.textContent = msg;
  toast.classList.add('show');
  _toastTimer = setTimeout(() => toast.classList.remove('show'), duration);
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

export function throttle(fn, ms) {
  let last = 0;
  return (...args) => {
    const now = Date.now();
    if (now - last >= ms) {
      last = now;
      fn(...args);
    }
  };
}

export function waitFrame() {
  return new Promise(r => requestAnimationFrame(r));
}

export function getFileCategory(file) {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('image/')) return 'image';
  const ext = file.name.split('.').pop().toLowerCase();
  const videoExts = ['mp4', 'mov', 'webm', 'm4v', 'avi', 'mkv', '3gp'];
  const imageExts = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'];
  if (videoExts.includes(ext)) return 'video';
  if (imageExts.includes(ext)) return 'image';
  return null;
}

export function getVideoDuration(url) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.playsInline = true;
    v.muted = true;
    const timeout = setTimeout(() => resolve(10), 5000);
    v.onloadedmetadata = () => {
      clearTimeout(timeout);
      resolve(v.duration || 10);
    };
    v.onerror = () => { clearTimeout(timeout); resolve(10); };
    v.src = url;
  });
}

export function getVideoThumbnail(url, timePercent = 0.1) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.playsInline = true;
    const timeout = setTimeout(() => resolve(null), 5000);
    v.onloadeddata = () => {
      v.currentTime = Math.min(0.5, (v.duration || 1) * timePercent);
    };
    v.onseeked = () => {
      clearTimeout(timeout);
      try {
        const c = document.createElement('canvas');
        c.width = 120;
        c.height = 68;
        const ctx = c.getContext('2d');
        ctx.drawImage(v, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.6));
      } catch (e) {
        resolve(null);
      }
    };
    v.onerror = () => { clearTimeout(timeout); resolve(null); };
    v.src = url;
  });
}

// Generate multiple thumbnails for timeline strip
export function getVideoThumbnails(url, count = 8) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.playsInline = true;
    const thumbs = [];
    let idx = 0;

    const timeout = setTimeout(() => resolve(thumbs), 10000);

    v.onloadeddata = () => {
      captureNext();
    };

    function captureNext() {
      if (idx >= count) {
        clearTimeout(timeout);
        v.removeAttribute('src');
        v.load();
        resolve(thumbs);
        return;
      }
      const t = (v.duration * (idx + 0.5)) / count;
      v.currentTime = t;
    }

    v.onseeked = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 60;
        c.height = 34;
        const ctx = c.getContext('2d');
        ctx.drawImage(v, 0, 0, c.width, c.height);
        thumbs.push(c.toDataURL('image/jpeg', 0.5));
      } catch (e) {
        thumbs.push(null);
      }
      idx++;
      captureNext();
    };

    v.onerror = () => { clearTimeout(timeout); resolve(thumbs); };
    v.src = url;
  });
}
