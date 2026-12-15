// KidCut Studio 4K — Main UI Controller & iPad Touch Interaction Engine

import {
  FX_DEFS,
  FX_PRESETS,
  HistoryManager,
  createDefaultState,
  getClipAtTime,
  getClipPlayDuration,
  getTotalDuration,
  mediaRegistry,
  nextId,
} from './state.js';
import { FxEngine } from './fx-engine.js';
import {
  COMIC_BURSTS,
  GAMER_BADGES,
  KID_EMOJIS,
  drawOverlays,
  hitTestOverlay,
} from './overlays.js';
import { AudioEngine } from './audio.js';
import { exportThumbnail4K, exportVideo, getExportSpec } from './exporter.js';

const history = new HistoryManager(createDefaultState());
const fxEngine = new FxEngine();
const audioEngine = new AudioEngine();

let currentTime = 0;
let isPlaying = false;
let lastFrameWall = 0;
let activeExportAbort = null;
let exportBlobUrl = null;
let toastTimer = null;

// Active touch / pointer state on preview canvas
const activePointers = new Map();
let dragSession = null; // { mode: 'drag'|'resize'|'pinch', overlayId, startSnapshot, startX, startY, origX, origY, origScale, startDist }
let snapGuides = null;

// DOM References
const previewCanvas = document.getElementById('previewCanvas');
const previewCtx = previewCanvas.getContext('2d');
const canvasFrame = document.getElementById('canvasFrame');
const resBadgeBtn = document.getElementById('resBadgeBtn');

const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');
const snapBtn = document.getElementById('snapBtn');
const exportBtn = document.getElementById('exportBtn');

const playPauseBtn = document.getElementById('playPauseBtn');
const playIcon = document.getElementById('playIcon');
const pauseIcon = document.getElementById('pauseIcon');
const skipStartBtn = document.getElementById('skipStartBtn');
const muteBtn = document.getElementById('muteBtn');
const volOnIcon = document.getElementById('volOnIcon');
const volOffIcon = document.getElementById('volOffIcon');
const currentTimeLabel = document.getElementById('currentTimeLabel');
const totalTimeLabel = document.getElementById('totalTimeLabel');

const overlayToolbar = document.getElementById('overlayToolbar');
const overlaySelectedName = document.getElementById('overlaySelectedName');
const toastEl = document.getElementById('toast');

const timeRuler = document.getElementById('timeRuler');
const videoTrackLane = document.getElementById('videoTrackLane');
const overlayTrackLane = document.getElementById('overlayTrackLane');
const timelineCanvas = document.getElementById('timelineCanvas');
const playheadEl = document.getElementById('playhead');

// Helper: Toast Notification
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2200);
}

function formatTime(sec) {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function getPreviewDimensions(aspect) {
  if (aspect === '9:16') return { w: 1080, h: 1920 };
  if (aspect === '1:1') return { w: 1200, h: 1200 };
  return { w: 1920, h: 1080 };
}

const stageViewport = document.getElementById('stageViewport');

function fitCanvasToStage() {
  const rect = stageViewport.getBoundingClientRect();
  const styles = getComputedStyle(stageViewport);
  const padX = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
  const padY = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
  const availW = Math.max(120, rect.width - padX);
  const availH = Math.max(80, rect.height - padY);

  const aspect = previewCanvas.width / Math.max(1, previewCanvas.height);
  let cssW = availW;
  let cssH = cssW / aspect;
  if (cssH > availH) {
    cssH = availH;
    cssW = cssH * aspect;
  }
  previewCanvas.style.width = `${Math.floor(cssW)}px`;
  previewCanvas.style.height = `${Math.floor(cssH)}px`;
}

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => fitCanvasToStage()).observe(stageViewport);
}
window.addEventListener('resize', fitCanvasToStage);

function syncCanvasAspect() {
  const state = history.state;
  const dims = getPreviewDimensions(state.aspect);
  if (previewCanvas.width !== dims.w || previewCanvas.height !== dims.h) {
    previewCanvas.width = dims.w;
    previewCanvas.height = dims.h;
  }
  canvasFrame.classList.remove('aspect-9-16', 'aspect-1-1');
  if (state.aspect === '9:16') canvasFrame.classList.add('aspect-9-16');
  else if (state.aspect === '1:1') canvasFrame.classList.add('aspect-1-1');

  const resLabel = state.resolution.toUpperCase();
  resBadgeBtn.textContent = `${resLabel} • ${state.aspect}`;
  fitCanvasToStage();
}

// =========================================================
// UI Rendering & Sync
// =========================================================
function refreshAllUI() {
  const state = history.state;
  syncCanvasAspect();

  // Undo / Redo buttons
  undoBtn.disabled = !history.canUndo();
  redoBtn.disabled = !history.canRedo();

  // Mute icons
  volOnIcon.classList.toggle('hidden', state.muted);
  volOffIcon.classList.toggle('hidden', !state.muted);

  // Selected overlay floating toolbar
  const selOv = state.overlays.find((o) => o.id === state.selectedOverlayId);
  if (selOv) {
    overlayToolbar.classList.remove('hidden');
    overlaySelectedName.textContent = selOv.type === 'title' ? `"${selOv.text}"` : selOv.label;
    if (selOv.type === 'title') {
      document.getElementById('titleTextInput').value = selOv.text || '';
    }
  } else {
    overlayToolbar.classList.add('hidden');
  }

  renderFxControls();
  renderBadgeControls();
  renderClipControls();
  renderSoundControls();
  renderTimeline();
  updateExportModalSpec();
  updateTimeDisplay();
}

function renderFxControls() {
  const state = history.state;
  const fxList = document.getElementById('fxList');
  fxList.innerHTML = '';

  for (const def of FX_DEFS) {
    const val = state.fx[def.key];
    const card = document.createElement('div');
    card.className = `fx-card${val.on ? ' enabled' : ''}`;
    card.innerHTML = `
      <div class="fx-card-top">
        <div class="fx-meta">
          <div class="fx-icon">${def.icon}</div>
          <div>
            <div class="fx-title">${def.name}</div>
            <div class="fx-val">${val.on ? `${val.amount}%` : 'OFF'}</div>
          </div>
        </div>
        <button class="switch${val.on ? ' on' : ''}" type="button" aria-label="Toggle ${def.name}" aria-pressed="${val.on}"></button>
      </div>
      <input type="range" min="10" max="100" value="${val.amount}" aria-label="${def.name} intensity" />
    `;

    const toggleBtn = card.querySelector('.switch');
    const slider = card.querySelector('input[type="range"]');
    const valLabel = card.querySelector('.fx-val');

    toggleBtn.addEventListener('click', () => {
      history.commit((s) => {
        s.fx[def.key].on = !s.fx[def.key].on;
        if (s.fx[def.key].on && s.fx[def.key].amount < 20) s.fx[def.key].amount = 60;
      });
      refreshAllUI();
    });

    let sliderStartSnapshot = null;
    slider.addEventListener('pointerdown', () => {
      sliderStartSnapshot = history.snapshot();
    });
    slider.addEventListener('input', () => {
      const num = Number(slider.value);
      history.state.fx[def.key].amount = num;
      history.state.fx[def.key].on = true;
      card.classList.add('enabled');
      toggleBtn.classList.add('on');
      valLabel.textContent = `${num}%`;
    });
    slider.addEventListener('change', () => {
      if (sliderStartSnapshot) {
        history.undoStack.push(sliderStartSnapshot);
        if (history.undoStack.length > history.limit) history.undoStack.shift();
        history.redoStack = [];
        sliderStartSnapshot = null;
        undoBtn.disabled = !history.canUndo();
        redoBtn.disabled = !history.canRedo();
      }
    });

    fxList.appendChild(card);
  }

  // BPM buttons
  document.querySelectorAll('#bpmSegment button').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.bpm) === state.bpm);
  });
}

function renderBadgeControls() {
  const cfg = history.state.channelBadgeConfig;
  const nameInput = document.getElementById('channelNameInput');
  const tagInput = document.getElementById('channelTagInput');
  if (document.activeElement !== nameInput) nameInput.value = cfg.name;
  if (document.activeElement !== tagInput) tagInput.value = cfg.tagline;

  document.querySelectorAll('#avatarPicker button').forEach((btn) => {
    btn.classList.toggle('active', !cfg.avatarMediaId && btn.dataset.avatar === cfg.avatar);
  });
  document.getElementById('clearAvatarBtn').classList.toggle('hidden', !cfg.avatarMediaId);

  document.querySelectorAll('#badgeThemePicker button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === cfg.theme);
  });
}

function renderClipControls() {
  const state = history.state;
  const fitMode = state.videoFitMode || 'blur-fit';
  document.querySelectorAll('#videoFitSegment button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.fit === fitMode);
  });

  const clip = state.clips.find((c) => c.id === state.selectedClipId) || state.clips[0];
  const card = document.getElementById('selectedClipCard');
  if (!clip) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');
  document.getElementById('selectedClipTitle').textContent = clip.name;
  document.getElementById('selectedClipDur').textContent = `${getClipPlayDuration(clip).toFixed(1)}s`;

  document.querySelectorAll('#clipSpeedSegment button').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.speed) === (clip.speed || 1));
  });
}

function renderSoundControls() {
  const state = history.state;
  const vidVolPct = Math.round((state.videoVolume ?? 1.0) * 100);
  document.getElementById('videoVolSlider').value = vidVolPct;
  document.getElementById('videoVolVal').textContent = `${vidVolPct}%`;

  document.querySelectorAll('#beatPicker button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.beat === state.beatMode);
  });
  const volPct = Math.round((state.musicVolume ?? 0.65) * 100);
  document.getElementById('musicVolSlider').value = volPct;
  document.getElementById('musicVolVal').textContent = `${volPct}%`;

  const customBox = document.getElementById('customAudioInfo');
  if (state.customAudioId) {
    customBox.classList.remove('hidden');
    document.getElementById('customAudioName').textContent = state.customAudioName || 'Custom Music';
  } else {
    customBox.classList.add('hidden');
  }
}

// =========================================================
// Touch Timeline Rendering & Scrubbing
// =========================================================
const PX_PER_SEC = 58;
const TRACK_LEFT_OFFSET = 64;

function renderTimeline() {
  const state = history.state;
  const totalDur = getTotalDuration(state);
  const laneWidth = Math.max(520, Math.ceil((totalDur + 2) * PX_PER_SEC));
  timelineCanvas.style.width = `${laneWidth + TRACK_LEFT_OFFSET + 20}px`;

  // Time Ruler
  timeRuler.innerHTML = '';
  const maxSec = Math.ceil(totalDur + 1);
  for (let s = 0; s <= maxSec; s++) {
    const tick = document.createElement('div');
    tick.className = 'ruler-tick';
    tick.style.left = `${s * PX_PER_SEC}px`;
    tick.textContent = `${s}s`;
    timeRuler.appendChild(tick);
  }

  // Video Clips Track
  videoTrackLane.innerHTML = '';
  let cursor = 0;
  for (const clip of state.clips) {
    const dur = getClipPlayDuration(clip);
    const block = document.createElement('div');
    block.className = `clip-block${state.selectedClipId === clip.id ? ' selected' : ''}`;
    block.style.left = `${cursor * PX_PER_SEC}px`;
    block.style.width = `${Math.max(36, dur * PX_PER_SEC - 3)}px`;

    const label = document.createElement('span');
    label.className = 'clip-block-label';
    label.textContent = `${clip.name} (${dur.toFixed(1)}s)`;
    block.appendChild(label);

    const leftHandle = document.createElement('div');
    leftHandle.className = 'trim-handle left';
    const rightHandle = document.createElement('div');
    rightHandle.className = 'trim-handle right';
    block.appendChild(leftHandle);
    block.appendChild(rightHandle);

    block.addEventListener('pointerdown', (e) => {
      if (e.target.classList.contains('trim-handle')) return;
      history.state.selectedClipId = clip.id;
      renderClipControls();
      renderTimeline();
    });

    attachTrimDrag(leftHandle, clip, 'left');
    attachTrimDrag(rightHandle, clip, 'right');

    videoTrackLane.appendChild(block);
    cursor += dur;
  }

  // Overlays & SFX Track (non-overlapping touchable chips)
  overlayTrackLane.innerHTML = '';
  const chipRow = document.createElement('div');
  chipRow.className = 'overlay-chip-row';
  for (const ov of state.overlays) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `overlay-chip-block${state.selectedOverlayId === ov.id ? ' selected' : ''}`;
    chip.textContent = ov.type === 'title' ? `Aa: ${ov.text}` : ov.label;

    chip.addEventListener('click', () => {
      history.state.selectedOverlayId = ov.id;
      refreshAllUI();
    });
    chipRow.appendChild(chip);
  }
  overlayTrackLane.appendChild(chipRow);

  for (const ev of state.sfxEvents) {
    const m = document.createElement('div');
    m.className = 'sfx-marker';
    m.style.left = `${ev.time * PX_PER_SEC}px`;
    m.title = `SFX: ${ev.type} at ${ev.time.toFixed(1)}s`;
    m.textContent = '♪';
    overlayTrackLane.appendChild(m);
  }

  updatePlayheadPosition();
}

function attachTrimDrag(handleEl, clip, edge) {
  handleEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    handleEl.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const origTrimStart = clip.trimStart;
    const origTrimEnd = clip.trimEnd;
    const startSnap = history.snapshot();

    const onMove = (ev) => {
      const dxSec = ((ev.clientX - startX) / PX_PER_SEC) * (clip.speed || 1);
      if (edge === 'left') {
        clip.trimStart = Math.max(0, Math.min(origTrimEnd - 0.5, origTrimStart + dxSec));
      } else {
        clip.trimEnd = Math.min(clip.sourceDuration, Math.max(origTrimStart + 0.5, origTrimEnd + dxSec));
      }
      renderClipControls();
      renderTimeline();
      updateTimeDisplay();
    };

    const onUp = () => {
      handleEl.removeEventListener('pointermove', onMove);
      handleEl.removeEventListener('pointerup', onUp);
      handleEl.removeEventListener('pointercancel', onUp);
      if (clip.trimStart !== origTrimStart || clip.trimEnd !== origTrimEnd) {
        history.undoStack.push(startSnap);
        if (history.undoStack.length > history.limit) history.undoStack.shift();
        history.redoStack = [];
        undoBtn.disabled = !history.canUndo();
        redoBtn.disabled = !history.canRedo();
      }
    };

    handleEl.addEventListener('pointermove', onMove);
    handleEl.addEventListener('pointerup', onUp);
    handleEl.addEventListener('pointercancel', onUp);
  });
}

function updatePlayheadPosition() {
  const x = TRACK_LEFT_OFFSET + currentTime * PX_PER_SEC;
  playheadEl.style.left = `${x}px`;
}

function updateTimeDisplay() {
  const total = getTotalDuration(history.state);
  if (currentTime > total) currentTime = total;
  currentTimeLabel.textContent = formatTime(currentTime);
  totalTimeLabel.textContent = formatTime(total);
  updatePlayheadPosition();
}

function scrubToClientX(clientX) {
  const rect = timelineCanvas.getBoundingClientRect();
  const relX = clientX - rect.left - TRACK_LEFT_OFFSET;
  const total = getTotalDuration(history.state);
  currentTime = Math.max(0, Math.min(total, relX / PX_PER_SEC));
  syncVideoElementsToTime(currentTime, false);
  updateTimeDisplay();
}

function attachScrubber(el) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    pausePlayback();
    scrubToClientX(e.clientX);

    const onMove = (ev) => scrubToClientX(ev.clientX);
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  });
}
attachScrubber(playheadEl);
attachScrubber(timeRuler);

// =========================================================
// iPad Multi-Touch Canvas Manipulation (Drag, Resize, Pinch)
// =========================================================
function clientToNormalized(clientX, clientY) {
  const rect = previewCanvas.getBoundingClientRect();
  return {
    nx: (clientX - rect.left) / rect.width,
    ny: (clientY - rect.top) / rect.height,
  };
}

previewCanvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  previewCanvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  const state = history.state;

  // Two-finger pinch-to-scale on iPad!
  if (activePointers.size === 2 && state.selectedOverlayId) {
    const ov = state.overlays.find((o) => o.id === state.selectedOverlayId);
    if (ov) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      dragSession = {
        mode: 'pinch',
        overlayId: ov.id,
        startSnapshot: dragSession?.startSnapshot || history.snapshot(),
        startDist: Math.max(20, dist),
        origScale: ov.scale || 1,
      };
      return;
    }
  }

  // Single-finger tap / drag / corner resize
  const { nx, ny } = clientToNormalized(e.clientX, e.clientY);
  const hit = hitTestOverlay(state, currentTime, nx, ny, previewCanvas.width, previewCanvas.height);

  if (hit) {
    state.selectedOverlayId = hit.overlay.id;
    refreshAllUI();
    dragSession = {
      mode: hit.mode,
      overlayId: hit.overlay.id,
      startSnapshot: history.snapshot(),
      startNx: nx,
      startNy: ny,
      origX: hit.overlay.x,
      origY: hit.overlay.y,
      origScale: hit.overlay.scale || 1,
    };
  } else {
    if (state.selectedOverlayId) {
      state.selectedOverlayId = null;
      refreshAllUI();
    }
    dragSession = null;
  }
});

previewCanvas.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (!dragSession) return;
  const ov = history.state.overlays.find((o) => o.id === dragSession.overlayId);
  if (!ov) return;

  if (dragSession.mode === 'pinch' && activePointers.size >= 2) {
    const pts = Array.from(activePointers.values());
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const ratio = dist / dragSession.startDist;
    ov.scale = Math.max(0.35, Math.min(2.6, dragSession.origScale * ratio));
    return;
  }

  const { nx, ny } = clientToNormalized(e.clientX, e.clientY);

  if (dragSession.mode === 'drag') {
    let newX = Math.max(0.05, Math.min(0.95, dragSession.origX + (nx - dragSession.startNx)));
    let newY = Math.max(0.05, Math.min(0.95, dragSession.origY + (ny - dragSession.startNy)));

    // Magnetic center snap
    const snapV = Math.abs(newX - 0.5) < 0.025;
    const snapH = Math.abs(newY - 0.5) < 0.025;
    if (snapV) newX = 0.5;
    if (snapH) newY = 0.5;
    snapGuides = snapV || snapH ? { v: snapV, h: snapH } : null;

    ov.x = newX;
    ov.y = newY;
  } else if (dragSession.mode === 'resize') {
    const startDist = Math.hypot(dragSession.startNx - ov.x, dragSession.startNy - ov.y);
    const curDist = Math.hypot(nx - ov.x, ny - ov.y);
    const ratio = curDist / Math.max(0.04, startDist);
    ov.scale = Math.max(0.35, Math.min(2.6, dragSession.origScale * ratio));
  }
});

function endPointer(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size === 0 && dragSession) {
    const ov = history.state.overlays.find((o) => o.id === dragSession.overlayId);
    const changed =
      ov &&
      (Math.abs(ov.x - (dragSession.origX ?? ov.x)) > 0.002 ||
        Math.abs(ov.y - (dragSession.origY ?? ov.y)) > 0.002 ||
        Math.abs((ov.scale || 1) - dragSession.origScale) > 0.01);

    if (changed && dragSession.startSnapshot) {
      history.undoStack.push(dragSession.startSnapshot);
      if (history.undoStack.length > history.limit) history.undoStack.shift();
      history.redoStack = [];
      undoBtn.disabled = !history.canUndo();
      redoBtn.disabled = !history.canRedo();
    }
    dragSession = null;
    snapGuides = null;
  }
}

previewCanvas.addEventListener('pointerup', endPointer);
previewCanvas.addEventListener('pointercancel', endPointer);

// =========================================================
// Playback Loop & Media Sync
// =========================================================
function syncVideoElementsToTime(t, shouldPlay) {
  const active = getClipAtTime(history.state, t);
  for (const clip of history.state.clips) {
    if (clip.type !== 'video') continue;
    const vid = mediaRegistry.get(clip.mediaId);
    if (!vid) continue;

    if (active && active.clip.id === clip.id) {
      if (shouldPlay) {
        audioEngine.connectVideoElement(vid);
        audioEngine.setVideoVolume(history.state.videoVolume ?? 1.0, history.state.muted);
        vid.muted = false;
        vid.volume = 1;
      }
      vid.playbackRate = clip.speed || 1;
      if (Math.abs(vid.currentTime - active.mediaTime) > 0.25) {
        try {
          vid.currentTime = active.mediaTime;
        } catch {
          // ignore
        }
      }
      if (shouldPlay && vid.paused) {
        vid.play().catch(() => {});
      } else if (!shouldPlay && !vid.paused) {
        vid.pause();
      }
    } else if (!vid.paused) {
      vid.pause();
    }
  }
}

function startPlayback() {
  audioEngine.ensureContext();
  const total = getTotalDuration(history.state);
  if (currentTime >= total - 0.05) {
    currentTime = 0;
  }
  isPlaying = true;
  lastFrameWall = performance.now();
  audioEngine.resetPlaybackTracking();
  audioEngine.startCustomAudio(history.state, currentTime);
  syncVideoElementsToTime(currentTime, true);
  playIcon.classList.add('hidden');
  pauseIcon.classList.remove('hidden');
}

function pausePlayback() {
  isPlaying = false;
  audioEngine.stopCustomAudio();
  syncVideoElementsToTime(currentTime, false);
  playIcon.classList.remove('hidden');
  pauseIcon.classList.add('hidden');
}

function renderLoop(now) {
  if (isPlaying) {
    const dt = Math.min(0.1, (now - lastFrameWall) / 1000);
    lastFrameWall = now;
    currentTime += dt;
    const total = getTotalDuration(history.state);
    if (currentTime >= total) {
      currentTime = 0;
      audioEngine.resetPlaybackTracking();
      audioEngine.startCustomAudio(history.state, 0);
    }
    audioEngine.tick(history.state, currentTime);
    syncVideoElementsToTime(currentTime, true);
    updateTimeDisplay();
  }

  fxEngine.renderFrame(previewCtx, previewCanvas.width, previewCanvas.height, history.state, currentTime);
  drawOverlays(previewCtx, previewCanvas.width, previewCanvas.height, history.state, currentTime, {
    showSelection: true,
    snapGuides,
  });

  requestAnimationFrame(renderLoop);
}

// =========================================================
// Event Listeners & Controls Wiring
// =========================================================

// Tabs
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-selected', String(b === btn));
    });
    document.querySelectorAll('.tool-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `panel-${tab}`);
    });
  });
});

// Undo / Redo
undoBtn.addEventListener('click', () => {
  if (history.undo()) {
    refreshAllUI();
    showToast('Undid last change');
  }
});
redoBtn.addEventListener('click', () => {
  if (history.redo()) {
    refreshAllUI();
    showToast('Redid change');
  }
});

// Keyboard shortcuts (iPad Magic Keyboard / Desktop)
window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redoBtn.click();
    else undoBtn.click();
  } else if (e.code === 'Space') {
    e.preventDefault();
    if (isPlaying) pausePlayback();
    else startPlayback();
  } else if ((e.key === 'Backspace' || e.key === 'Delete') && history.state.selectedOverlayId) {
    e.preventDefault();
    document.getElementById('overlayDeleteBtn').click();
  }
});

// Transport
playPauseBtn.addEventListener('click', () => {
  if (isPlaying) pausePlayback();
  else startPlayback();
});
skipStartBtn.addEventListener('click', () => {
  currentTime = 0;
  syncVideoElementsToTime(0, isPlaying);
  updateTimeDisplay();
});
muteBtn.addEventListener('click', () => {
  history.commit((s) => {
    s.muted = !s.muted;
  });
  audioEngine.setVolume(history.state.musicVolume, history.state.muted, history.state.videoVolume ?? 1.0);
  refreshAllUI();
});

// FX Presets & Reset
document.querySelectorAll('.preset-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = FX_PRESETS[btn.dataset.preset];
    if (!preset) return;
    history.commit((s) => {
      s.fx = JSON.parse(JSON.stringify(preset));
    });
    refreshAllUI();
    showToast(`Applied ${btn.textContent.trim()} FX!`);
  });
});

document.getElementById('resetFxBtn').addEventListener('click', () => {
  history.commit((s) => {
    for (const def of FX_DEFS) {
      s.fx[def.key].on = false;
    }
  });
  refreshAllUI();
  showToast('All FX turned off');
});

document.querySelectorAll('#bpmSegment button').forEach((btn) => {
  btn.addEventListener('click', () => {
    history.commit((s) => {
      s.bpm = Number(btn.dataset.bpm);
    });
    refreshAllUI();
  });
});

// YouTube & Sticker Overlays
const OVERLAY_META = {
  subscribeBell: { label: 'Subscribe + Bell', x: 0.74, y: 0.84, scale: 1 },
  ytLikeBellShare: { label: 'Like • Bell • Share', x: 0.5, y: 0.86, scale: 1 },
  ytWordmark: { label: 'YouTube Wordmark', x: 0.25, y: 0.14, scale: 0.95 },
  ytShorts: { label: 'YouTube Shorts', x: 0.82, y: 0.14, scale: 0.95 },
  ytRed: { label: 'YouTube Logo', x: 0.88, y: 0.14, scale: 0.95 },
  ytGold: { label: 'Gold Play Button', x: 0.5, y: 0.28, scale: 1.05 },
  ytSilver: { label: 'Silver Play Button', x: 0.5, y: 0.28, scale: 1.05 },
  ytLive: { label: 'LIVE Badge', x: 0.14, y: 0.12, scale: 0.95 },
  ytNew: { label: 'NEW VIDEO Tag', x: 0.18, y: 0.14, scale: 0.95 },
  arrowRed: { label: 'Red Arrow', x: 0.5, y: 0.45, scale: 1 },
  arrowYellow: { label: 'Yellow Arrow', x: 0.5, y: 0.45, scale: 1 },
  circleRed: { label: 'Red Circle', x: 0.5, y: 0.5, scale: 1 },
};

function addOverlayItem(item, toastMsg) {
  const total = getTotalDuration(history.state);
  const id = nextId('ov');
  history.commit((s) => {
    s.overlays.push({
      rotation: 0,
      start: 0,
      end: Math.max(total, 12),
      ...item,
      id,
    });
    s.selectedOverlayId = id;
  });
  refreshAllUI();
  showToast(toastMsg || `Added ${item.label}!`);
}

document.querySelectorAll('[data-add-overlay]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.addOverlay;
    const meta = OVERLAY_META[type];
    if (!meta) return;
    if (type === 'subscribeBell' || type === 'ytLikeBellShare') audioEngine.playSfx('ding');
    addOverlayItem({
      type,
      label: meta.label,
      x: meta.x,
      y: meta.y,
      scale: meta.scale,
    });
  });
});

// Populate Comic Starbursts Grid
const comicGrid = document.getElementById('comicStickerGrid');
for (const c of COMIC_BURSTS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'comic-btn';
  btn.style.background = `linear-gradient(135deg, ${c.bg1}, ${c.bg2})`;
  btn.style.color = c.textCol;
  btn.textContent = c.text;
  btn.addEventListener('click', () => {
    audioEngine.playSfx('boom');
    addOverlayItem({
      type: 'comic',
      label: c.text,
      text: c.text,
      x: 0.5,
      y: 0.34,
      scale: 1,
    });
  });
  comicGrid.appendChild(btn);
}

// Populate Gamer Badges Grid
const gamerGrid = document.getElementById('gamerStickerGrid');
for (const g of GAMER_BADGES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'gamer-btn';
  btn.style.background = `linear-gradient(135deg, ${g.bg1}, ${g.bg2})`;
  btn.style.color = g.textCol;
  btn.textContent = `${g.icon} ${g.text}`;
  btn.addEventListener('click', () => {
    addOverlayItem({
      type: 'gamerBadge',
      badgeId: g.id,
      text: g.text,
      label: `${g.icon} ${g.text}`,
      x: 0.5,
      y: 0.25,
      scale: 1,
    });
  });
  gamerGrid.appendChild(btn);
}

// Populate 24 Fun Kid Emojis Grid
const emojiGrid = document.getElementById('emojiStickerGrid');
for (const em of KID_EMOJIS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'emoji-btn';
  btn.textContent = em;
  btn.setAttribute('aria-label', `Add ${em} sticker`);
  btn.addEventListener('click', () => {
    addOverlayItem({
      type: 'emoji',
      emoji: em,
      label: `${em} Sticker`,
      x: 0.5,
      y: 0.5,
      scale: 1,
    });
  });
  emojiGrid.appendChild(btn);
}

// Custom Sticker / PNG Upload
const stickerFileInput = document.getElementById('stickerFileInput');
document.getElementById('uploadStickerBtn').addEventListener('click', () => stickerFileInput.click());
stickerFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const mid = nextId('stk');
    mediaRegistry.set(mid, img);
    const shortName = file.name.replace(/\.[^/.]+$/, '').slice(0, 16) || 'Custom Sticker';
    addOverlayItem(
      {
        type: 'customImage',
        mediaId: mid,
        label: shortName,
        x: 0.5,
        y: 0.5,
        scale: 1,
      },
      `Added custom sticker: ${shortName}!`
    );
  };
  img.src = url;
  stickerFileInput.value = '';
});

// Floating Overlay Toolbar Actions (Big 1-tap iPad buttons)
document.getElementById('overlayScaleUpBtn').addEventListener('click', () => {
  history.commit((s) => {
    const ov = s.overlays.find((o) => o.id === s.selectedOverlayId);
    if (ov) ov.scale = Math.min(2.6, (ov.scale || 1) + 0.18);
  });
  refreshAllUI();
});

document.getElementById('overlayScaleDownBtn').addEventListener('click', () => {
  history.commit((s) => {
    const ov = s.overlays.find((o) => o.id === s.selectedOverlayId);
    if (ov) ov.scale = Math.max(0.35, (ov.scale || 1) - 0.18);
  });
  refreshAllUI();
});

document.getElementById('overlayTiltLeftBtn').addEventListener('click', () => {
  history.commit((s) => {
    const ov = s.overlays.find((o) => o.id === s.selectedOverlayId);
    if (ov) ov.rotation = ((ov.rotation || 0) - 15) % 360;
  });
  refreshAllUI();
});

document.getElementById('overlayTiltRightBtn').addEventListener('click', () => {
  history.commit((s) => {
    const ov = s.overlays.find((o) => o.id === s.selectedOverlayId);
    if (ov) ov.rotation = ((ov.rotation || 0) + 15) % 360;
  });
  refreshAllUI();
});

document.getElementById('overlayKeepWholeBtn').addEventListener('click', () => {
  const total = getTotalDuration(history.state);
  history.commit((s) => {
    const ov = s.overlays.find((o) => o.id === s.selectedOverlayId);
    if (ov) {
      ov.start = 0;
      ov.end = Math.max(total, 12);
    }
  });
  refreshAllUI();
  showToast('Sticker stays on screen for the whole video!');
});

document.getElementById('overlayDuplicateBtn').addEventListener('click', () => {
  history.commit((s) => {
    const ov = s.overlays.find((o) => o.id === s.selectedOverlayId);
    if (!ov) return;
    const copy = { ...ov, id: nextId('ov'), x: Math.min(0.9, ov.x + 0.05), y: Math.min(0.9, ov.y + 0.05) };
    s.overlays.push(copy);
    s.selectedOverlayId = copy.id;
  });
  refreshAllUI();
  showToast('Duplicated sticker');
});

document.getElementById('overlayFrontBtn').addEventListener('click', () => {
  history.commit((s) => {
    const idx = s.overlays.findIndex((o) => o.id === s.selectedOverlayId);
    if (idx >= 0) {
      const [item] = s.overlays.splice(idx, 1);
      s.overlays.push(item);
    }
  });
  refreshAllUI();
});

document.getElementById('overlayDeleteBtn').addEventListener('click', () => {
  history.commit((s) => {
    s.overlays = s.overlays.filter((o) => o.id !== s.selectedOverlayId);
    s.selectedOverlayId = null;
  });
  refreshAllUI();
  showToast('Removed sticker');
});

// Custom Channel Badge Controls
document.getElementById('toggleChannelBadgeBtn').addEventListener('click', () => {
  const total = getTotalDuration(history.state);
  history.commit((s) => {
    const existing = s.overlays.find((o) => o.type === 'channelBadge');
    if (existing) {
      s.selectedOverlayId = existing.id;
    } else {
      const id = nextId('ov');
      s.overlays.push({
        id,
        type: 'channelBadge',
        label: 'Channel Badge',
        x: 0.22,
        y: 0.85,
        scale: 1,
        start: 0,
        end: Math.max(total, 12),
      });
      s.selectedOverlayId = id;
    }
  });
  refreshAllUI();
  showToast('Channel Badge active on video!');
});

document.getElementById('channelNameInput').addEventListener('input', (e) => {
  history.state.channelBadgeConfig.name = e.target.value;
});
document.getElementById('channelTagInput').addEventListener('input', (e) => {
  history.state.channelBadgeConfig.tagline = e.target.value;
});

document.querySelectorAll('#avatarPicker button').forEach((btn) => {
  btn.addEventListener('click', () => {
    history.commit((s) => {
      s.channelBadgeConfig.avatar = btn.dataset.avatar;
      s.channelBadgeConfig.avatarMediaId = null;
    });
    refreshAllUI();
  });
});

document.querySelectorAll('#badgeThemePicker button').forEach((btn) => {
  btn.addEventListener('click', () => {
    history.commit((s) => {
      s.channelBadgeConfig.theme = btn.dataset.theme;
    });
    refreshAllUI();
  });
});

const avatarFileInput = document.getElementById('avatarFileInput');
document.getElementById('uploadAvatarBtn').addEventListener('click', () => avatarFileInput.click());
document.getElementById('clearAvatarBtn').addEventListener('click', () => {
  history.commit((s) => {
    s.channelBadgeConfig.avatarMediaId = null;
  });
  refreshAllUI();
});

avatarFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const mid = nextId('avatar');
    mediaRegistry.set(mid, img);
    history.commit((s) => {
      s.channelBadgeConfig.avatarMediaId = mid;
    });
    refreshAllUI();
    showToast('Updated channel avatar photo!');
  };
  img.src = url;
  avatarFileInput.value = '';
});

// Big Titles Controls
let selectedTitleStyle = 'pop';
document.querySelectorAll('#textStylePicker button').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedTitleStyle = btn.dataset.style;
    document.querySelectorAll('#textStylePicker button').forEach((b) => b.classList.toggle('active', b === btn));
    const selOv = history.state.overlays.find((o) => o.id === history.state.selectedOverlayId && o.type === 'title');
    if (selOv) {
      history.commit((s) => {
        const target = s.overlays.find((o) => o.id === selOv.id);
        if (target) target.style = selectedTitleStyle;
      });
      refreshAllUI();
    }
  });
});

document.getElementById('titleTextInput').addEventListener('input', (e) => {
  const selOv = history.state.overlays.find((o) => o.id === history.state.selectedOverlayId && o.type === 'title');
  if (selOv) {
    selOv.text = e.target.value;
    renderTimeline();
  }
});

document.getElementById('addTitleBtn').addEventListener('click', () => {
  const txt = document.getElementById('titleTextInput').value.trim() || 'EPIC WIN!!';
  const total = getTotalDuration(history.state);
  const id = nextId('title');
  history.commit((s) => {
    s.overlays.push({
      id,
      type: 'title',
      label: txt,
      text: txt,
      style: selectedTitleStyle,
      x: 0.5,
      y: 0.24,
      scale: 1,
      start: 0,
      end: Math.max(total, 12),
    });
    s.selectedOverlayId = id;
  });
  refreshAllUI();
  showToast('Added Big Title!');
});

// Clips Import & Editing
const mediaFileInput = document.getElementById('mediaFileInput');
document.getElementById('importMediaBtn').addEventListener('click', () => mediaFileInput.click());
document.getElementById('addMediaQuickBtn').addEventListener('click', () => mediaFileInput.click());

mediaFileInput.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  for (const file of files) {
    const url = URL.createObjectURL(file);
    if (file.type.startsWith('image/')) {
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const mid = nextId('img');
          mediaRegistry.set(mid, img);
          const cid = nextId('clip');
          history.commit((s) => {
            s.clips.push({
              id: cid,
              name: file.name.replace(/\.[^/.]+$/, '').slice(0, 20),
              type: 'image',
              mediaId: mid,
              sourceDuration: 15,
              trimStart: 0,
              trimEnd: 5,
              speed: 1,
            });
            s.selectedClipId = cid;
          });
          resolve();
        };
        img.onerror = resolve;
        img.src = url;
      });
    } else if (file.type.startsWith('video/')) {
      await new Promise((resolve) => {
        const vid = document.createElement('video');
        vid.playsInline = true;
        vid.setAttribute('playsinline', '');
        vid.preload = 'auto';
        vid.muted = true;
        vid.onloadedmetadata = () => {
          const dur = isFinite(vid.duration) && vid.duration > 0.3 ? vid.duration : 8;
          const mid = nextId('vid');
          mediaRegistry.set(mid, vid);
          const cid = nextId('clip');
          history.commit((s) => {
            // If only default demo clips exist, keep or append cleanly
            s.clips.push({
              id: cid,
              name: file.name.replace(/\.[^/.]+$/, '').slice(0, 20),
              type: 'video',
              mediaId: mid,
              sourceDuration: dur,
              trimStart: 0,
              trimEnd: dur,
              speed: 1,
            });
            s.selectedClipId = cid;
          });
          resolve();
        };
        vid.onerror = resolve;
        vid.src = url;
      });
    }
  }
  mediaFileInput.value = '';
  refreshAllUI();
  showToast(`Imported ${files.length} clip${files.length > 1 ? 's' : ''}!`);
});

document.getElementById('addDemoClipBtn').addEventListener('click', () => {
  const cid = nextId('clip');
  history.commit((s) => {
    const variant = s.clips.length % 2;
    s.clips.push({
      id: cid,
      name: variant === 0 ? 'Arcade Action' : 'Hyper Boost',
      type: 'demo',
      demoVariant: variant,
      mediaId: null,
      sourceDuration: 8,
      trimStart: 0,
      trimEnd: 5,
      speed: 1,
    });
    s.selectedClipId = cid;
  });
  refreshAllUI();
  showToast('Added animated action clip!');
});

// Split clip at playhead
document.getElementById('splitClipBtn').addEventListener('click', () => {
  const active = getClipAtTime(history.state, currentTime);
  if (!active) return;
  const { clip, index, mediaTime } = active;
  if (mediaTime - clip.trimStart < 0.4 || clip.trimEnd - mediaTime < 0.4) {
    showToast('Move playhead inside a clip to split');
    return;
  }
  history.commit((s) => {
    const target = s.clips[index];
    const part2 = {
      ...target,
      id: nextId('clip'),
      name: `${target.name} B`,
      trimStart: mediaTime,
    };
    target.trimEnd = mediaTime;
    s.clips.splice(index + 1, 0, part2);
    s.selectedClipId = part2.id;
  });
  refreshAllUI();
  showToast('Clip split at playhead!');
});

document.querySelectorAll('#videoFitSegment button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.fit;
    history.commit((s) => {
      s.videoFitMode = mode;
    });
    refreshAllUI();
    const label = mode === 'blur-fit' ? 'Fit + Blur Background' : mode === 'cover' ? 'Fill Screen' : 'Fit';
    showToast(`Video fit: ${label}`);
  });
});

document.querySelectorAll('#clipSpeedSegment button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const spd = Number(btn.dataset.speed);
    history.commit((s) => {
      const clip = s.clips.find((c) => c.id === s.selectedClipId);
      if (clip) clip.speed = spd;
    });
    refreshAllUI();
  });
});

document.getElementById('moveClipLeftBtn').addEventListener('click', () => {
  history.commit((s) => {
    const idx = s.clips.findIndex((c) => c.id === s.selectedClipId);
    if (idx > 0) {
      [s.clips[idx - 1], s.clips[idx]] = [s.clips[idx], s.clips[idx - 1]];
    }
  });
  refreshAllUI();
});

document.getElementById('moveClipRightBtn').addEventListener('click', () => {
  history.commit((s) => {
    const idx = s.clips.findIndex((c) => c.id === s.selectedClipId);
    if (idx >= 0 && idx < s.clips.length - 1) {
      [s.clips[idx + 1], s.clips[idx]] = [s.clips[idx], s.clips[idx + 1]];
    }
  });
  refreshAllUI();
});

document.getElementById('dupClipBtn').addEventListener('click', () => {
  history.commit((s) => {
    const idx = s.clips.findIndex((c) => c.id === s.selectedClipId);
    if (idx >= 0) {
      const copy = { ...s.clips[idx], id: nextId('clip'), name: `${s.clips[idx].name} Copy` };
      s.clips.splice(idx + 1, 0, copy);
      s.selectedClipId = copy.id;
    }
  });
  refreshAllUI();
  showToast('Duplicated clip');
});

document.getElementById('delClipBtn').addEventListener('click', () => {
  if (history.state.clips.length <= 1) {
    showToast('Keep at least 1 clip on timeline');
    return;
  }
  history.commit((s) => {
    s.clips = s.clips.filter((c) => c.id !== s.selectedClipId);
    s.selectedClipId = s.clips[0]?.id || null;
  });
  refreshAllUI();
  showToast('Deleted clip');
});

// Sound Panel
document.getElementById('videoVolSlider').addEventListener('input', (e) => {
  const v = Number(e.target.value) / 100;
  history.state.videoVolume = v;
  document.getElementById('videoVolVal').textContent = `${e.target.value}%`;
  audioEngine.ensureContext();
  audioEngine.setVideoVolume(v, history.state.muted);
});

document.querySelectorAll('#beatPicker button').forEach((btn) => {
  btn.addEventListener('click', () => {
    audioEngine.ensureContext();
    history.commit((s) => {
      s.beatMode = btn.dataset.beat;
    });
    refreshAllUI();
    showToast(btn.dataset.beat === 'off' ? 'Creator beat off' : `Beat set to ${btn.textContent}`);
  });
});

document.getElementById('musicVolSlider').addEventListener('input', (e) => {
  const v = Number(e.target.value) / 100;
  history.state.musicVolume = v;
  document.getElementById('musicVolVal').textContent = `${e.target.value}%`;
  audioEngine.setVolume(v, history.state.muted, history.state.videoVolume ?? 1.0);
});

document.querySelectorAll('.sfx-pad').forEach((btn) => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.sfx;
    audioEngine.playSfx(type);
    history.commit((s) => {
      s.sfxEvents.push({ id: nextId('sfx'), type, time: Number(currentTime.toFixed(2)) });
    });
    refreshAllUI();
    showToast(`Dropped ${btn.textContent.trim()} at ${currentTime.toFixed(1)}s`);
  });
});

const audioFileInput = document.getElementById('audioFileInput');
document.getElementById('importAudioBtn').addEventListener('click', () => audioFileInput.click());
audioFileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const buffer = await audioEngine.decodeAudioFile(file);
    if (buffer) {
      const aid = nextId('aud');
      mediaRegistry.set(aid, buffer);
      history.commit((s) => {
        s.customAudioId = aid;
        s.customAudioName = file.name;
      });
      refreshAllUI();
      showToast(`Loaded ${file.name}!`);
    }
  } catch {
    showToast('Could not decode audio file');
  }
  audioFileInput.value = '';
});

document.getElementById('removeAudioBtn').addEventListener('click', () => {
  audioEngine.stopCustomAudio();
  history.commit((s) => {
    s.customAudioId = null;
    s.customAudioName = '';
  });
  refreshAllUI();
});

// =========================================================
// 4K Thumbnail & 4K Video Export Modal
// =========================================================
snapBtn.addEventListener('click', async () => {
  showToast('Saving 4K PNG Thumbnail...');
  await exportThumbnail4K(fxEngine, history.state, currentTime);
  showToast('Saved 4K YouTube Thumbnail!');
});

const exportModal = document.getElementById('exportModal');
const exportProgressWrap = document.getElementById('exportProgressWrap');
const exportProgressFill = document.getElementById('exportProgressFill');
const exportProgressText = document.getElementById('exportProgressText');
const exportDoneBox = document.getElementById('exportDoneBox');
const downloadVideoLink = document.getElementById('downloadVideoLink');
const startExportBtn = document.getElementById('startExportBtn');

function updateExportModalSpec() {
  const state = history.state;
  const spec = getExportSpec(state.resolution, state.aspect);
  document.getElementById('exportSpecLabel').textContent = `Output: ${spec.w} × ${spec.h} @ 30fps`;

  document.querySelectorAll('#exportResSegment button').forEach((b) => {
    b.classList.toggle('active', b.dataset.res === state.resolution);
  });
  document.querySelectorAll('#exportAspectSegment button').forEach((b) => {
    b.classList.toggle('active', b.dataset.aspect === state.aspect);
  });
}

function openExportModal() {
  pausePlayback();
  exportProgressWrap.classList.add('hidden');
  exportDoneBox.classList.add('hidden');
  startExportBtn.disabled = false;
  updateExportModalSpec();
  exportModal.classList.remove('hidden');
}

function closeExportModal() {
  if (activeExportAbort) {
    activeExportAbort.abort();
    activeExportAbort = null;
  }
  exportModal.classList.add('hidden');
}

exportBtn.addEventListener('click', openExportModal);
resBadgeBtn.addEventListener('click', openExportModal);
document.getElementById('closeExportModalBtn').addEventListener('click', closeExportModal);
document.getElementById('cancelExportBtn').addEventListener('click', closeExportModal);

document.querySelectorAll('#exportResSegment button').forEach((btn) => {
  btn.addEventListener('click', () => {
    history.commit((s) => {
      s.resolution = btn.dataset.res;
    });
    refreshAllUI();
  });
});

document.querySelectorAll('#exportAspectSegment button').forEach((btn) => {
  btn.addEventListener('click', () => {
    history.commit((s) => {
      s.aspect = btn.dataset.aspect;
    });
    refreshAllUI();
  });
});

startExportBtn.addEventListener('click', async () => {
  startExportBtn.disabled = true;
  exportDoneBox.classList.add('hidden');
  exportProgressWrap.classList.remove('hidden');
  exportProgressFill.style.width = '0%';
  exportProgressText.textContent = `Rendering ${history.state.resolution.toUpperCase()} video... 0%`;

  if (exportBlobUrl) {
    URL.revokeObjectURL(exportBlobUrl);
    exportBlobUrl = null;
  }

  activeExportAbort = new AbortController();
  try {
    const { blob, ext } = await exportVideo({
      fxEngine,
      audioEngine,
      state: history.state,
      abortSignal: activeExportAbort.signal,
      onProgress: (pct) => {
        exportProgressFill.style.width = `${pct}%`;
        exportProgressText.textContent = `Rendering ${history.state.resolution.toUpperCase()} video... ${pct}%`;
      },
    });
    exportBlobUrl = URL.createObjectURL(blob);
    downloadVideoLink.href = exportBlobUrl;
    downloadVideoLink.download = `KidCut-Studio-${history.state.resolution.toUpperCase()}.${ext}`;
    exportProgressText.textContent = 'Render complete! 100%';
    exportDoneBox.classList.remove('hidden');
  } catch (err) {
    if (err?.message !== 'Export canceled') {
      exportProgressText.textContent = 'Export failed — try 1080p HD on older browsers.';
    }
  } finally {
    activeExportAbort = null;
    startExportBtn.disabled = false;
  }
});

// Boot Studio
refreshAllUI();
requestAnimationFrame(renderLoop);
