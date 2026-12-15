// 4K Canvas FX Engine for KidCut Studio
// Implements Color Pop, Glow, Glitch, Beat Zoom, Shake, Speed Lines, and Sparkles

import { mediaRegistry, getClipAtTime } from './state.js';

export class FxEngine {
  constructor() {
    // Offscreen work buffers for Glow and Glitch passes
    this.sceneCanvas = document.createElement('canvas');
    this.sceneCtx = this.sceneCanvas.getContext('2d', { willReadFrequently: false });

    this.glowCanvas = document.createElement('canvas');
    this.glowCtx = this.glowCanvas.getContext('2d');

    this.glitchCanvas = document.createElement('canvas');
    this.glitchCtx = this.glitchCanvas.getContext('2d');

    // Deterministic sparkle particles so preview & 4K export look consistent
    this.sparkles = Array.from({ length: 42 }, (_, i) => {
      const seed = (i + 1) * 9301 + 49297;
      const rand = (n) => Math.abs(Math.sin(seed * n) * 43758.5453) % 1;
      return {
        x: rand(1.1),
        y: rand(2.3),
        size: 0.45 + rand(3.7) * 0.95,
        speedY: 0.03 + rand(4.9) * 0.06,
        phase: rand(6.1) * Math.PI * 2,
        twinkleSpeed: 2.5 + rand(7.3) * 4.0,
        hue: i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#ffe066' : '#66e8ff',
      };
    });
  }

  ensureBufferSize(w, h) {
    if (this.sceneCanvas.width !== w || this.sceneCanvas.height !== h) {
      this.sceneCanvas.width = w;
      this.sceneCanvas.height = h;
    }
    const gw = Math.max(160, Math.round(w * 0.25));
    const gh = Math.max(90, Math.round(h * 0.25));
    if (this.glowCanvas.width !== gw || this.glowCanvas.height !== gh) {
      this.glowCanvas.width = gw;
      this.glowCanvas.height = gh;
    }
    const glw = Math.max(320, Math.round(w * 0.5));
    const glh = Math.max(180, Math.round(h * 0.5));
    if (this.glitchCanvas.width !== glw || this.glitchCanvas.height !== glh) {
      this.glitchCanvas.width = glw;
      this.glitchCanvas.height = glh;
    }
  }

  renderFrame(targetCtx, width, height, state, time) {
    this.ensureBufferSize(width, height);
    const fx = state.fx;
    const sCtx = this.sceneCtx;

    // 1. Draw base video / photo / demo clip into scene buffer
    sCtx.save();
    sCtx.setTransform(1, 0, 0, 1, 0, 0);
    sCtx.clearRect(0, 0, width, height);

    // Apply Beat Zoom + Shake transforms to the video layer
    let zoom = 1;
    if (fx.beatZoom.on && fx.beatZoom.amount > 0) {
      const bps = (state.bpm || 120) / 60;
      const beatPhase = (time * bps) % 1;
      // Snappy kick curve: spikes right on the beat, eases out quickly
      const kick = Math.pow(1 - beatPhase, 3.2);
      zoom += (fx.beatZoom.amount / 100) * 0.22 * kick;
    }

    let shakeX = 0;
    let shakeY = 0;
    let shakeRot = 0;
    if (fx.shake.on && fx.shake.amount > 0) {
      const intensity = fx.shake.amount / 100;
      const maxShift = Math.min(width, height) * 0.028 * intensity;
      shakeX = (Math.sin(time * 47.3) * 0.6 + Math.cos(time * 83.1) * 0.4) * maxShift;
      shakeY = (Math.cos(time * 53.7) * 0.6 + Math.sin(time * 71.9) * 0.4) * maxShift;
      shakeRot = Math.sin(time * 39.2) * 0.024 * intensity;
      // Slight scale compensation so edges don't show black gaps during shake
      zoom = Math.max(zoom, 1 + 0.06 * intensity);
    }

    // Color Pop filter applied cleanly on draw
    if (fx.colorPop.on && fx.colorPop.amount > 0) {
      const a = fx.colorPop.amount / 100;
      const sat = (1 + a * 0.95).toFixed(2);
      const con = (1 + a * 0.28).toFixed(2);
      const bri = (1 + a * 0.06).toFixed(2);
      sCtx.filter = `saturate(${sat}) contrast(${con}) brightness(${bri})`;
    } else {
      sCtx.filter = 'none';
    }

    sCtx.translate(width / 2 + shakeX, height / 2 + shakeY);
    sCtx.rotate(shakeRot);
    sCtx.scale(zoom, zoom);
    sCtx.translate(-width / 2, -height / 2);

    this.drawActiveClip(sCtx, width, height, state, time);
    sCtx.restore();

    // 2. Copy processed scene to target canvas
    targetCtx.save();
    targetCtx.setTransform(1, 0, 0, 1, 0, 0);
    targetCtx.fillStyle = '#000000';
    targetCtx.fillRect(0, 0, width, height);
    targetCtx.drawImage(this.sceneCanvas, 0, 0, width, height);

    // 3. Glow (Bloom pass)
    if (fx.glow.on && fx.glow.amount > 0) {
      this.applyGlow(targetCtx, width, height, fx.glow.amount / 100);
    }

    // 4. Glitch (RGB Chromatic Split + Horizontal Slice Jitter)
    if (fx.glitch.on && fx.glitch.amount > 0) {
      this.applyGlitch(targetCtx, width, height, fx.glitch.amount / 100, time);
    }

    // 5. Speed Lines (Anime radial action lines)
    if (fx.speedLines.on && fx.speedLines.amount > 0) {
      this.drawSpeedLines(targetCtx, width, height, fx.speedLines.amount / 100, time);
    }

    // 6. Sparkles (Twinkling animated 4-point stars)
    if (fx.sparkles.on && fx.sparkles.amount > 0) {
      this.drawSparkles(targetCtx, width, height, fx.sparkles.amount / 100, time);
    }

    targetCtx.restore();
  }

  drawActiveClip(ctx, w, h, state, time) {
    const info = getClipAtTime(state, time);
    if (!info) {
      this.drawDemoScene(ctx, w, h, time, 0);
      return;
    }

    const { clip, mediaTime } = info;
    if (clip.type === 'demo') {
      this.drawDemoScene(ctx, w, h, mediaTime, clip.demoVariant || 0);
      return;
    }

    const media = mediaRegistry.get(clip.mediaId);
    if (!media) {
      this.drawDemoScene(ctx, w, h, mediaTime, 0);
      return;
    }

    const fitMode = state.videoFitMode || 'blur-fit';

    if (clip.type === 'image') {
      // Subtle Ken Burns motion on still photos so they feel alive
      const zoom = 1 + (info.localPlayTime / Math.max(1, info.duration)) * 0.06;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-w / 2, -h / 2);
      this.drawFittedMedia(ctx, media, media.naturalWidth || media.width, media.naturalHeight || media.height, w, h, fitMode);
      ctx.restore();
      return;
    }

    if (clip.type === 'video') {
      if (media.readyState >= 2) {
        this.drawFittedMedia(ctx, media, media.videoWidth, media.videoHeight, w, h, fitMode);
      } else {
        ctx.fillStyle = '#0e131e';
        ctx.fillRect(0, 0, w, h);
      }
    }
  }

  drawFittedMedia(ctx, source, sw, sh, dw, dh, fitMode) {
    if (!sw || !sh) return;

    if (fitMode === 'cover') {
      this.drawCover(ctx, source, sw, sh, dw, dh);
      return;
    }

    if (fitMode === 'contain') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, dw, dh);
      this.drawContain(ctx, source, sw, sh, dw, dh);
      return;
    }

    // 'blur-fit': Draw zoomed, softly blurred background + crisp full uncropped foreground
    const srcAspect = sw / sh;
    const dstAspect = dw / dh;
    const needsBlurBackdrop = Math.abs(srcAspect - dstAspect) > 0.04;

    if (needsBlurBackdrop) {
      const gCtx = this.glowCtx;
      const gw = this.glowCanvas.width;
      const gh = this.glowCanvas.height;

      gCtx.save();
      gCtx.clearRect(0, 0, gw, gh);
      const blurPx = Math.max(8, Math.round(gw * 0.045));
      gCtx.filter = `blur(${blurPx}px) brightness(0.62) saturate(1.25)`;
      this.drawCover(gCtx, source, sw, sh, gw, gh);
      gCtx.restore();

      ctx.save();
      ctx.drawImage(this.glowCanvas, 0, 0, dw, dh);
      // Soft shadow behind foreground frame
      ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
      ctx.shadowBlur = Math.min(dw, dh) * 0.045;
      this.drawContain(ctx, source, sw, sh, dw, dh);
      ctx.restore();
    } else {
      this.drawCover(ctx, source, sw, sh, dw, dh);
    }
  }

  drawCover(ctx, source, sw, sh, dw, dh) {
    if (!sw || !sh) return;
    const scale = Math.max(dw / sw, dh / sh);
    const rw = sw * scale;
    const rh = sh * scale;
    const dx = (dw - rw) / 2;
    const dy = (dh - rh) / 2;
    ctx.drawImage(source, dx, dy, rw, rh);
  }

  drawContain(ctx, source, sw, sh, dw, dh) {
    if (!sw || !sh) return;
    const scale = Math.min(dw / sw, dh / sh);
    const rw = sw * scale;
    const rh = sh * scale;
    const dx = (dw - rw) / 2;
    const dy = (dh - rh) / 2;
    ctx.drawImage(source, dx, dy, rw, rh);
  }

  // Built-in vibrant animated creator demo clip so the app looks exciting immediately
  drawDemoScene(ctx, w, h, t, variant) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    if (variant % 2 === 0) {
      grad.addColorStop(0, '#0a1833');
      grad.addColorStop(0.5, '#13315c');
      grad.addColorStop(1, '#081c24');
    } else {
      grad.addColorStop(0, '#1f0b18');
      grad.addColorStop(0.5, '#3b1526');
      grad.addColorStop(1, '#0e1b33');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Animated diagonal energy ribbons
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const offset = ((t * 0.22 + i * 0.18) % 1.4) - 0.2;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0, 212, 255, 0.14)' : 'rgba(255, 183, 3, 0.14)';
      ctx.beginPath();
      ctx.moveTo(w * offset - w * 0.15, 0);
      ctx.lineTo(w * offset + w * 0.05, 0);
      ctx.lineTo(w * offset - w * 0.22, h);
      ctx.lineTo(w * offset - w * 0.42, h);
      ctx.closePath();
      ctx.fill();
    }

    // Dynamic perspective horizon rings
    const cx = w * 0.5;
    const cy = h * 0.48;
    const maxR = Math.hypot(w, h) * 0.48;
    for (let r = 0; r < 5; r++) {
      const p = (t * 0.45 + r * 0.2) % 1;
      const radius = p * maxR;
      ctx.strokeStyle = variant % 2 === 0
        ? `rgba(0, 212, 255, ${(1 - p) * 0.35})`
        : `rgba(255, 56, 88, ${(1 - p) * 0.38})`;
      ctx.lineWidth = Math.max(2, w * 0.004);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Floating geometric arcade shapes
    for (let j = 0; j < 10; j++) {
      const ang = t * (0.4 + j * 0.07) + j * 1.1;
      const dist = Math.min(w, h) * (0.2 + (j % 4) * 0.09);
      const px = cx + Math.cos(ang) * dist * 1.3;
      const py = cy + Math.sin(ang * 1.2) * dist * 0.72;
      const sz = Math.min(w, h) * (0.025 + (j % 3) * 0.014);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(t * 1.4 + j);
      ctx.fillStyle = j % 3 === 0 ? '#ffb703' : j % 3 === 1 ? '#00d4ff' : '#ff1e42';
      ctx.globalAlpha = 0.78;
      if (j % 2 === 0) {
        ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
      } else {
        ctx.beginPath();
        ctx.moveTo(0, -sz * 0.7);
        ctx.lineTo(sz * 0.65, sz * 0.55);
        ctx.lineTo(-sz * 0.65, sz * 0.55);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Center hero badge text for the demo clip
    const pulse = 1 + Math.sin(t * 5) * 0.03;
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const title = variant % 2 === 0 ? 'KIDCUT 4K STUDIO' : 'NEXT LEVEL EDIT!';
    const sub = variant % 2 === 0
      ? 'TAP "+ ADD CLIP" TO LOAD YOUR IPAD VIDEOS'
      : 'TRY BEAT ZOOM, GLITCH, SPEED LINES & MORE';

    const fontSize = Math.round(Math.min(w, h) * 0.11);
    ctx.font = `900 ${fontSize}px Outfit, sans-serif`;
    ctx.lineWidth = Math.max(4, fontSize * 0.12);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.strokeText(title, 0, -fontSize * 0.12);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title, 0, -fontSize * 0.12);

    const subSize = Math.round(Math.min(w, h) * 0.032);
    ctx.font = `700 ${subSize}px "Space Grotesk", sans-serif`;
    ctx.fillStyle = variant % 2 === 0 ? '#00d4ff' : '#ffb703';
    ctx.fillText(sub, 0, fontSize * 0.78);
    ctx.restore();
  }

  applyGlow(ctx, w, h, intensity) {
    const gCtx = this.glowCtx;
    const gw = this.glowCanvas.width;
    const gh = this.glowCanvas.height;

    gCtx.save();
    gCtx.clearRect(0, 0, gw, gh);
    const blurPx = Math.max(4, Math.round(gw * 0.025 * (0.4 + intensity)));
    gCtx.filter = `blur(${blurPx}px) brightness(${1.1 + intensity * 0.45}) saturate(1.4)`;
    gCtx.drawImage(this.sceneCanvas, 0, 0, gw, gh);
    gCtx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = Math.min(0.85, 0.25 + intensity * 0.6);
    ctx.drawImage(this.glowCanvas, 0, 0, w, h);
    ctx.restore();
  }

  applyGlitch(ctx, w, h, intensity, time) {
    const glCtx = this.glitchCtx;
    const glw = this.glitchCanvas.width;
    const glh = this.glitchCanvas.height;

    // Periodic glitch burst + continuous subtle RGB offset
    const burst = Math.sin(time * 9.5) > 0.35 ? 1.0 : 0.35;
    const shift = Math.round(w * 0.016 * intensity * burst);

    // Chromatic RGB split using tinted additive passes
    glCtx.save();
    glCtx.clearRect(0, 0, glw, glh);
    glCtx.drawImage(this.sceneCanvas, 0, 0, glw, glh);
    glCtx.globalCompositeOperation = 'multiply';
    glCtx.fillStyle = '#ff2a55';
    glCtx.fillRect(0, 0, glw, glh);
    glCtx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.42 * intensity;
    ctx.drawImage(this.glitchCanvas, -shift, 0, w, h);

    // Cyan channel opposite shift
    glCtx.save();
    glCtx.clearRect(0, 0, glw, glh);
    glCtx.drawImage(this.sceneCanvas, 0, 0, glw, glh);
    glCtx.globalCompositeOperation = 'multiply';
    glCtx.fillStyle = '#00e5ff';
    glCtx.fillRect(0, 0, glw, glh);
    glCtx.restore();
    ctx.drawImage(this.glitchCanvas, shift, 0, w, h);
    ctx.restore();

    // Horizontal cyber slice displacement bars
    const sliceCount = Math.ceil(3 + intensity * 7);
    const frameTick = Math.floor(time * 18);
    ctx.save();
    for (let i = 0; i < sliceCount; i++) {
      const pseudo = Math.abs(Math.sin((frameTick + 1) * (i + 3.17) * 19.13));
      if (pseudo < 0.42) continue;
      const sy = Math.floor(((pseudo * 7.3) % 1) * h);
      const sh = Math.max(6, Math.floor(h * (0.015 + (pseudo % 0.04))));
      const dx = Math.round((Math.sin(frameTick * (i + 1) * 3.7)) * w * 0.055 * intensity);
      ctx.drawImage(this.sceneCanvas, 0, sy, w, sh, dx, sy, w, sh);
    }

    // Subtle scanlines
    ctx.fillStyle = `rgba(0, 0, 0, ${0.14 * intensity})`;
    const step = Math.max(4, Math.round(h / 180));
    for (let y = 0; y < h; y += step * 2) {
      ctx.fillRect(0, y, w, Math.max(1, step * 0.5));
    }
    ctx.restore();
  }

  drawSpeedLines(ctx, w, h, intensity, time) {
    const cx = w / 2;
    const cy = h / 2;
    const outerR = Math.hypot(w, h) * 0.58;
    const innerBase = Math.min(w, h) * (0.44 - intensity * 0.14);
    const count = Math.round(28 + intensity * 44);
    const stepTick = Math.floor(time * 24);

    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (stepTick % 3) * 0.018;
      const jitter = Math.abs(Math.sin((i + 1) * 13.7 + stepTick * 1.9));
      const innerR = innerBase * (0.82 + jitter * 0.48);
      const halfSpread = (0.006 + jitter * 0.014) * (0.6 + intensity * 0.8);

      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * innerR, Math.sin(angle) * innerR);
      ctx.lineTo(Math.cos(angle - halfSpread) * outerR, Math.sin(angle - halfSpread) * outerR);
      ctx.lineTo(Math.cos(angle + halfSpread) * outerR, Math.sin(angle + halfSpread) * outerR);
      ctx.closePath();

      ctx.fillStyle = i % 5 === 0
        ? `rgba(0, 212, 255, ${0.35 + intensity * 0.45})`
        : `rgba(255, 255, 255, ${0.38 + intensity * 0.48})`;
      ctx.fill();
    }
    ctx.restore();
  }

  drawSparkles(ctx, w, h, intensity, time) {
    const activeCount = Math.max(8, Math.round(this.sparkles.length * (0.35 + intensity * 0.65)));
    const baseUnit = Math.min(w, h) * 0.026;

    ctx.save();
    for (let i = 0; i < activeCount; i++) {
      const sp = this.sparkles[i];
      const x = ((sp.x + Math.sin(time * 0.5 + sp.phase) * 0.025) % 1 + 1) % 1 * w;
      const y = ((sp.y - time * sp.speedY) % 1 + 1) % 1 * h;
      const twinkle = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(time * sp.twinkleSpeed + sp.phase), 2);
      const r = baseUnit * sp.size * (0.65 + intensity * 0.65) * twinkle;

      if (r < 2) continue;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(time + sp.phase) * 0.35);
      ctx.globalAlpha = Math.min(1, twinkle * (0.55 + intensity * 0.45));

      // Soft glow halo
      const radGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.4);
      radGrad.addColorStop(0, sp.hue);
      radGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = radGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.4, 0, Math.PI * 2);
      ctx.fill();

      // Crisp 4-point star
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      const inner = r * 0.22;
      for (let p = 0; p < 8; p++) {
        const rad = p % 2 === 0 ? r : inner;
        const a = (p * Math.PI) / 4;
        if (p === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}
