// Central state + Undo/Redo history manager for KidCut Studio 4K

export const FX_DEFS = [
  { key: 'colorPop', name: 'Color Pop', icon: '🎨', desc: 'Punchy YouTube saturation & contrast' },
  { key: 'glow', name: 'Glow', icon: '✨', desc: 'Dreamy neon highlight bloom' },
  { key: 'glitch', name: 'Glitch', icon: '📺', desc: 'RGB split & cyber slice jitter' },
  { key: 'beatZoom', name: 'Beat Zoom', icon: '🥁', desc: 'Rhythmic punch-zoom to the beat' },
  { key: 'shake', name: 'Shake', icon: '📳', desc: 'Dynamic impact camera shake' },
  { key: 'speedLines', name: 'Speed Lines', icon: '💨', desc: 'Anime radial action lines' },
  { key: 'sparkles', name: 'Sparkles', icon: '⭐', desc: 'Twinkling floating 4-point stars' },
];

export const FX_PRESETS = {
  gamer: {
    colorPop: { on: true, amount: 70 },
    glow: { on: true, amount: 45 },
    glitch: { on: false, amount: 40 },
    beatZoom: { on: true, amount: 65 },
    shake: { on: false, amount: 35 },
    speedLines: { on: true, amount: 55 },
    sparkles: { on: false, amount: 50 },
  },
  anime: {
    colorPop: { on: true, amount: 80 },
    glow: { on: true, amount: 65 },
    glitch: { on: false, amount: 30 },
    beatZoom: { on: true, amount: 75 },
    shake: { on: true, amount: 45 },
    speedLines: { on: true, amount: 85 },
    sparkles: { on: true, amount: 70 },
  },
  glitch: {
    colorPop: { on: true, amount: 60 },
    glow: { on: true, amount: 55 },
    glitch: { on: true, amount: 80 },
    beatZoom: { on: true, amount: 50 },
    shake: { on: true, amount: 40 },
    speedLines: { on: false, amount: 40 },
    sparkles: { on: false, amount: 40 },
  },
  clean: {
    colorPop: { on: true, amount: 55 },
    glow: { on: true, amount: 30 },
    glitch: { on: false, amount: 0 },
    beatZoom: { on: false, amount: 0 },
    shake: { on: false, amount: 0 },
    speedLines: { on: false, amount: 0 },
    sparkles: { on: true, amount: 45 },
  },
};

export const RESOLUTIONS = {
  '4k': {
    '16:9': { w: 3840, h: 2160 },
    '9:16': { w: 2160, h: 3840 },
    '1:1': { w: 2160, h: 2160 },
  },
  '1080p': {
    '16:9': { w: 1920, h: 1080 },
    '9:16': { w: 1080, h: 1920 },
    '1:1': { w: 1080, h: 1080 },
  },
  '720p': {
    '16:9': { w: 1280, h: 720 },
    '9:16': { w: 720, h: 1280 },
    '1:1': { w: 720, h: 720 },
  },
};

// Non-serializable live media cache (HTMLVideoElement / HTMLImageElement / AudioBuffer)
export const mediaRegistry = new Map();

let idCounter = 1;
export function nextId(prefix = 'item') {
  return `${prefix}_${Date.now().toString(36)}_${idCounter++}`;
}

export function createDefaultState() {
  return {
    resolution: '4k',
    aspect: '16:9',
    bpm: 120,
    muted: false,
    beatMode: 'off',
    musicVolume: 0.65,
    videoVolume: 1.0,
    videoFitMode: 'blur-fit',
    customAudioId: null,
    customAudioName: '',
    fx: {
      colorPop: { on: true, amount: 55 },
      glow: { on: true, amount: 35 },
      glitch: { on: false, amount: 55 },
      beatZoom: { on: false, amount: 60 },
      shake: { on: false, amount: 45 },
      speedLines: { on: false, amount: 60 },
      sparkles: { on: true, amount: 55 },
    },
    channelBadgeConfig: {
      name: '@SuperKidTV',
      tagline: 'ROAD TO 10K SUBS',
      avatar: '🎮',
      avatarMediaId: null,
      theme: 'dark',
    },
    clips: [
      {
        id: 'clip_demo_1',
        name: 'Arcade Intro (Demo)',
        type: 'demo',
        demoVariant: 0,
        mediaId: null,
        sourceDuration: 6,
        trimStart: 0,
        trimEnd: 6,
        speed: 1,
      },
      {
        id: 'clip_demo_2',
        name: 'Hyper Boost (Demo)',
        type: 'demo',
        demoVariant: 1,
        mediaId: null,
        sourceDuration: 6,
        trimStart: 0,
        trimEnd: 6,
        speed: 1,
      },
    ],
    overlays: [
      {
        id: 'ov_badge_1',
        type: 'channelBadge',
        label: 'Channel Badge',
        x: 0.21,
        y: 0.86,
        scale: 1,
        rotation: 0,
        start: 0,
        end: 12,
      },
      {
        id: 'ov_sub_1',
        type: 'subscribeBell',
        label: 'Subscribe + Bell',
        x: 0.78,
        y: 0.86,
        scale: 1,
        rotation: 0,
        start: 0,
        end: 12,
      },
      {
        id: 'ov_yt_1',
        type: 'ytRed',
        label: 'YouTube Logo',
        x: 0.91,
        y: 0.12,
        scale: 0.9,
        rotation: 0,
        start: 0,
        end: 12,
      },
    ],
    sfxEvents: [],
    selectedClipId: 'clip_demo_1',
    selectedOverlayId: null,
  };
}

export function getClipPlayDuration(clip) {
  const raw = Math.max(0.4, clip.trimEnd - clip.trimStart);
  return raw / (clip.speed || 1);
}

export function getTotalDuration(state) {
  if (!state.clips.length) return 4;
  return state.clips.reduce((acc, c) => acc + getClipPlayDuration(c), 0);
}

export function getClipAtTime(state, time) {
  let cursor = 0;
  for (let i = 0; i < state.clips.length; i++) {
    const clip = state.clips[i];
    const dur = getClipPlayDuration(clip);
    if (time <= cursor + dur || i === state.clips.length - 1) {
      const localPlayTime = Math.max(0, Math.min(dur, time - cursor));
      const mediaTime = clip.trimStart + localPlayTime * (clip.speed || 1);
      return { clip, index: i, startOnTimeline: cursor, duration: dur, localPlayTime, mediaTime };
    }
    cursor += dur;
  }
  return null;
}

export class HistoryManager {
  constructor(initialState, limit = 50) {
    this.limit = limit;
    this.undoStack = [];
    this.redoStack = [];
    this.state = initialState;
  }

  snapshot() {
    return JSON.parse(JSON.stringify(this.state));
  }

  commit(mutatorFn) {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > this.limit) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    mutatorFn(this.state);
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snapshot());
    this.state = this.undoStack.pop();
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snapshot());
    this.state = this.redoStack.pop();
    return true;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }
}
