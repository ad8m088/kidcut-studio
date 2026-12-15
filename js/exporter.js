// 4K Video & 4K Thumbnail Exporter for KidCut Studio

import { RESOLUTIONS, getTotalDuration, getClipAtTime, mediaRegistry } from './state.js';
import { drawOverlays } from './overlays.js';

export function getExportSpec(resolution, aspect) {
  const resGroup = RESOLUTIONS[resolution] || RESOLUTIONS['4k'];
  return resGroup[aspect] || resGroup['16:9'];
}

export function pickSupportedMimeType() {
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

export function exportThumbnail4K(fxEngine, state, time) {
  const { w, h } = getExportSpec('4k', state.aspect);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  fxEngine.renderFrame(ctx, w, h, state, time);
  drawOverlays(ctx, w, h, state, time, { showSelection: false });

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(null);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `KidCut-4K-Thumbnail-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      resolve(blob);
    }, 'image/png');
  });
}

export async function exportVideo({ fxEngine, audioEngine, state, onProgress, abortSignal }) {
  const { w, h } = getExportSpec(state.resolution, state.aspect);
  const totalDur = getTotalDuration(state);
  const fps = 30;

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = w;
  exportCanvas.height = h;
  const ctx = exportCanvas.getContext('2d');

  const mimeType = pickSupportedMimeType();
  const videoStream = exportCanvas.captureStream(fps);
  const audioStream = audioEngine.getAudioStream();

  const tracks = [...videoStream.getVideoTracks()];
  if (audioStream) {
    tracks.push(...audioStream.getAudioTracks());
  }
  const combinedStream = new MediaStream(tracks);

  const bitsPerSecond = state.resolution === '4k' ? 20_000_000 : state.resolution === '1080p' ? 8_000_000 : 4_000_000;
  const recorderOptions = mimeType ? { mimeType, videoBitsPerSecond: bitsPerSecond } : { videoBitsPerSecond: bitsPerSecond };
  const recorder = new MediaRecorder(combinedStream, recorderOptions);
  const chunks = [];

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const recordingFinished = new Promise((resolve, reject) => {
    recorder.onstop = () => {
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
      resolve({ blob, ext });
    };
    recorder.onerror = (err) => reject(err);
  });

  // Connect all imported video clips into Web Audio bus so original voice is captured in export
  audioEngine.ensureContext();
  audioEngine.setVolume(state.musicVolume ?? 0.65, state.muted, state.videoVolume ?? 1.0);
  for (const clip of state.clips) {
    if (clip.type === 'video') {
      const vid = mediaRegistry.get(clip.mediaId);
      if (vid) {
        audioEngine.connectVideoElement(vid);
        vid.pause();
      }
    }
  }

  // Reset audio and start recording
  audioEngine.resetPlaybackTracking();
  audioEngine.startCustomAudio(state, 0);
  recorder.start(250);

  const startWall = performance.now();

  const stopAllExportVideos = () => {
    for (const clip of state.clips) {
      if (clip.type === 'video') {
        const vid = mediaRegistry.get(clip.mediaId);
        if (vid && !vid.paused) vid.pause();
      }
    }
  };

  return await new Promise((resolve, reject) => {
    const step = () => {
      if (abortSignal?.aborted) {
        audioEngine.stopCustomAudio();
        stopAllExportVideos();
        if (recorder.state !== 'inactive') recorder.stop();
        reject(new Error('Export canceled'));
        return;
      }

      const elapsed = (performance.now() - startWall) / 1000;
      const t = Math.min(totalDur, elapsed);

      // Sync active HTMLVideoElement clip and pause non-active ones
      const active = getClipAtTime(state, t);
      for (const clip of state.clips) {
        if (clip.type !== 'video') continue;
        const vid = mediaRegistry.get(clip.mediaId);
        if (!vid) continue;
        if (active && active.clip.id === clip.id) {
          audioEngine.connectVideoElement(vid);
          vid.muted = false;
          vid.volume = 1;
          vid.playbackRate = clip.speed || 1;
          if (Math.abs(vid.currentTime - active.mediaTime) > 0.25) {
            try {
              vid.currentTime = active.mediaTime;
            } catch {
              // ignore seek error
            }
          }
          if (vid.paused) {
            vid.play().catch(() => {});
          }
        } else if (!vid.paused) {
          vid.pause();
        }
      }

      audioEngine.tick(state, t);
      fxEngine.renderFrame(ctx, w, h, state, t);
      drawOverlays(ctx, w, h, state, t, { showSelection: false });

      const pct = Math.min(100, Math.round((t / Math.max(0.1, totalDur)) * 100));
      if (onProgress) onProgress(pct, t, totalDur);

      if (elapsed >= totalDur) {
        audioEngine.stopCustomAudio();
        stopAllExportVideos();
        if (recorder.state !== 'inactive') recorder.stop();
        recordingFinished.then(resolve).catch(reject);
      } else {
        requestAnimationFrame(step);
      }
    };

    requestAnimationFrame(step);
  });
}
