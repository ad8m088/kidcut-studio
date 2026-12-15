// Crisp 4K vector Canvas renderers & touch hit-testing for:
// YouTube Logos, Animated Subscribe + Bell, Custom Channel Badge, and Big Titles

import { mediaRegistry } from './state.js';

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function getOverlayDimensions(ov, canvasW, canvasH) {
  const unit = Math.min(canvasW, canvasH);
  const scale = ov.scale || 1;
  switch (ov.type) {
    case 'subscribeBell':
      return { w: unit * 0.52 * scale, h: unit * 0.14 * scale };
    case 'channelBadge':
      return { w: unit * 0.56 * scale, h: unit * 0.15 * scale };
    case 'ytRed':
    case 'ytGold':
    case 'ytSilver':
      return { w: unit * 0.21 * scale, h: unit * 0.148 * scale };
    case 'ytLive':
      return { w: unit * 0.23 * scale, h: unit * 0.085 * scale };
    case 'ytNew':
      return { w: unit * 0.29 * scale, h: unit * 0.085 * scale };
    case 'title': {
      const textLen = Math.max(4, (ov.text || 'EPIC WIN!!').length);
      const charW = unit * 0.068 * scale;
      return {
        w: Math.min(canvasW * 0.9, Math.max(unit * 0.34 * scale, textLen * charW * 0.72)),
        h: unit * 0.14 * scale,
      };
    }
    default:
      return { w: unit * 0.25 * scale, h: unit * 0.12 * scale };
  }
}

export function drawOverlays(ctx, w, h, state, time, options = {}) {
  const { showSelection = false, snapGuides = null } = options;

  for (const ov of state.overlays) {
    if (time < ov.start || time > ov.end) continue;

    const cx = ov.x * w;
    const cy = ov.y * h;
    const dims = getOverlayDimensions(ov, w, h);

    ctx.save();
    ctx.translate(cx, cy);

    switch (ov.type) {
      case 'subscribeBell':
        drawSubscribeBell(ctx, dims.w, dims.h, time - ov.start);
        break;
      case 'channelBadge':
        drawChannelBadge(ctx, dims.w, dims.h, state.channelBadgeConfig);
        break;
      case 'ytRed':
        drawYouTubeLogo(ctx, dims.w, dims.h, 'red');
        break;
      case 'ytGold':
        drawYouTubeLogo(ctx, dims.w, dims.h, 'gold');
        break;
      case 'ytSilver':
        drawYouTubeLogo(ctx, dims.w, dims.h, 'silver');
        break;
      case 'ytLive':
        drawLiveBadge(ctx, dims.w, dims.h, time);
        break;
      case 'ytNew':
        drawNewVideoBadge(ctx, dims.w, dims.h, time);
        break;
      case 'title':
        drawTitleOverlay(ctx, dims.w, dims.h, ov, time - ov.start);
        break;
    }

    // Draw touch selection outline & corner resize handle (preview only)
    if (showSelection && state.selectedOverlayId === ov.id) {
      const pad = Math.max(8, Math.min(w, h) * 0.014);
      const bx = -dims.w / 2 - pad;
      const by = -dims.h / 2 - pad;
      const bw = dims.w + pad * 2;
      const bh = dims.h + pad * 2;

      ctx.strokeStyle = '#ffb703';
      ctx.lineWidth = Math.max(3, Math.min(w, h) * 0.004);
      ctx.setLineDash([12, 8]);
      roundRectPath(ctx, bx, by, bw, bh, 14);
      ctx.stroke();
      ctx.setLineDash([]);

      // Bottom-right resize knob
      const knobR = Math.max(12, Math.min(w, h) * 0.02);
      ctx.fillStyle = '#ffb703';
      ctx.beginPath();
      ctx.arc(bx + bw, by + bh, knobR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0d12';
      ctx.lineWidth = Math.max(2, knobR * 0.22);
      ctx.stroke();
    }

    ctx.restore();
  }

  // Smart center snap guidelines during touch drag
  if (showSelection && snapGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.85)';
    ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.003);
    ctx.setLineDash([10, 8]);
    if (snapGuides.v) {
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.stroke();
    }
    if (snapGuides.h) {
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawYouTubeLogo(ctx, w, h, variant) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = h * 0.22;
  ctx.shadowOffsetY = h * 0.08;

  const grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  if (variant === 'gold') {
    grad.addColorStop(0, '#fff199');
    grad.addColorStop(0.45, '#f5b800');
    grad.addColorStop(1, '#b57b00');
  } else if (variant === 'silver') {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, '#cbd5e1');
    grad.addColorStop(1, '#7c8ba1');
  } else {
    grad.addColorStop(0, '#ff2644');
    grad.addColorStop(1, '#cc0022');
  }

  roundRectPath(ctx, -w / 2, -h / 2, w, h, h * 0.28);
  ctx.fillStyle = grad;
  ctx.fill();

  if (variant !== 'red') {
    ctx.lineWidth = Math.max(2, h * 0.04);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.stroke();
  }

  // Play triangle
  ctx.shadowColor = 'transparent';
  const tw = w * 0.26;
  const th = h * 0.44;
  ctx.fillStyle = variant === 'red' ? '#ffffff' : '#18140d';
  ctx.beginPath();
  ctx.moveTo(-tw * 0.38, -th / 2);
  ctx.lineTo(-tw * 0.38, th / 2);
  ctx.lineTo(tw * 0.68, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSubscribeBell(ctx, w, h, localTime) {
  // 4-second repeating animation cycle:
  // 0..1.4s: Red SUBSCRIBE
  // 1.4..1.7s: Click bounce
  // 1.7..3.6s: Dark SUBSCRIBED + ringing golden bell + burst sparks
  const cycle = ((localTime % 4.0) + 4.0) % 4.0;
  const isSubscribed = cycle >= 1.55;
  const clickPop = cycle >= 1.4 && cycle < 1.75
    ? 1 - Math.sin(((cycle - 1.4) / 0.35) * Math.PI) * 0.1
    : 1;

  ctx.save();
  ctx.scale(clickPop, clickPop);

  // Outer pill container
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = h * 0.25;
  ctx.shadowOffsetY = h * 0.08;

  roundRectPath(ctx, -w / 2, -h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(14, 17, 24, 0.9)';
  ctx.fill();
  ctx.lineWidth = Math.max(2, h * 0.035);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.stroke();

  ctx.shadowColor = 'transparent';

  // Inner Subscribe Button
  const pad = h * 0.12;
  const bellSize = h - pad * 2;
  const btnW = w - bellSize - pad * 3;
  const btnH = h - pad * 2;
  const btnX = -w / 2 + pad;
  const btnY = -btnH / 2;

  roundRectPath(ctx, btnX, btnY, btnW, btnH, btnH / 2);
  ctx.fillStyle = isSubscribed ? '#272f42' : '#ff0033';
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(btnH * 0.44)}px Outfit, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isSubscribed ? 'SUBSCRIBED ✓' : 'SUBSCRIBE', btnX + btnW / 2, 1);

  // Notification Bell Circle
  const bellCx = w / 2 - pad - bellSize / 2;
  const bellCy = 0;

  ctx.beginPath();
  ctx.arc(bellCx, bellCy, bellSize / 2, 0, Math.PI * 2);
  ctx.fillStyle = isSubscribed ? '#ffb703' : '#242c3d';
  ctx.fill();

  // Bell swing animation right after subscribing
  let bellAngle = 0;
  if (cycle >= 1.6 && cycle < 2.8) {
    bellAngle = Math.sin((cycle - 1.6) * 26) * 0.34 * (1 - (cycle - 1.6) / 1.2);
  }

  ctx.save();
  ctx.translate(bellCx, bellCy);
  ctx.rotate(bellAngle);

  const br = bellSize * 0.25;
  ctx.fillStyle = isSubscribed ? '#161204' : '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -br * 0.25, br * 0.72, Math.PI, 0);
  ctx.lineTo(br * 0.9, br * 0.55);
  ctx.lineTo(-br * 0.9, br * 0.55);
  ctx.closePath();
  ctx.fill();

  // Bell clapper
  ctx.beginPath();
  ctx.arc(0, br * 0.78, br * 0.26, 0, Math.PI * 2);
  ctx.fill();

  // Ring arcs when active
  if (isSubscribed) {
    ctx.strokeStyle = '#161204';
    ctx.lineWidth = Math.max(2, bellSize * 0.045);
    ctx.beginPath();
    ctx.arc(0, -br * 0.1, br * 1.18, -Math.PI * 0.78, -Math.PI * 0.52);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -br * 0.1, br * 1.18, -Math.PI * 0.48, -Math.PI * 0.22);
    ctx.stroke();
  }
  ctx.restore();

  // Mini celebratory burst sparks right on click
  if (cycle >= 1.55 && cycle < 2.15) {
    const p = (cycle - 1.55) / 0.6;
    ctx.save();
    ctx.translate(bellCx, bellCy);
    ctx.globalAlpha = 1 - p;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const dist = bellSize * (0.55 + p * 0.55);
      ctx.fillStyle = i % 2 === 0 ? '#ffb703' : '#ff1e42';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, bellSize * 0.07 * (1 - p * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawChannelBadge(ctx, w, h, cfg) {
  const themes = {
    dark: { bg1: 'rgba(16, 20, 30, 0.92)', bg2: 'rgba(26, 33, 48, 0.92)', border: 'rgba(255,255,255,0.2)', accent: '#00d4ff', text: '#ffffff' },
    red: { bg1: 'rgba(220, 12, 46, 0.94)', bg2: 'rgba(155, 8, 32, 0.94)', border: 'rgba(255,255,255,0.3)', accent: '#ffe066', text: '#ffffff' },
    cyan: { bg1: 'rgba(7, 36, 54, 0.93)', bg2: 'rgba(10, 62, 86, 0.93)', border: 'rgba(0,212,255,0.65)', accent: '#00e5ff', text: '#ffffff' },
    gold: { bg1: 'rgba(54, 40, 8, 0.94)', bg2: 'rgba(94, 68, 12, 0.94)', border: 'rgba(255,212,59,0.7)', accent: '#ffe066', text: '#ffffff' },
  };
  const t = themes[cfg.theme] || themes.dark;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = h * 0.25;
  ctx.shadowOffsetY = h * 0.08;

  const grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  grad.addColorStop(0, t.bg1);
  grad.addColorStop(1, t.bg2);
  roundRectPath(ctx, -w / 2, -h / 2, w, h, h * 0.5);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = Math.max(2, h * 0.035);
  ctx.strokeStyle = t.border;
  ctx.stroke();

  ctx.shadowColor = 'transparent';

  // Avatar Circle
  const pad = h * 0.12;
  const avR = (h - pad * 2) / 2;
  const avX = -w / 2 + pad + avR;
  const avY = 0;

  ctx.save();
  ctx.beginPath();
  ctx.arc(avX, avY, avR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fill();
  ctx.clip();

  const avatarImg = cfg.avatarMediaId ? mediaRegistry.get(cfg.avatarMediaId) : null;
  if (avatarImg) {
    const sc = Math.max((avR * 2) / avatarImg.width, (avR * 2) / avatarImg.height);
    const dw = avatarImg.width * sc;
    const dh = avatarImg.height * sc;
    ctx.drawImage(avatarImg, avX - dw / 2, avY - dh / 2, dw, dh);
  } else {
    ctx.font = `${Math.round(avR * 1.15)}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cfg.avatar || '🎮', avX, avY + avR * 0.08);
  }
  ctx.restore();

  // Avatar ring
  ctx.beginPath();
  ctx.arc(avX, avY, avR, 0, Math.PI * 2);
  ctx.strokeStyle = t.accent;
  ctx.lineWidth = Math.max(2, h * 0.035);
  ctx.stroke();

  // Channel Name + Tagline
  const textX = avX + avR + h * 0.16;
  const maxTextW = w - (textX + w / 2) - h * 0.24;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = t.text;
  ctx.font = `900 ${Math.round(h * 0.33)}px Outfit, sans-serif`;
  ctx.fillText(cfg.name || '@SuperKidTV', textX, -h * 0.14, maxTextW);

  ctx.fillStyle = t.accent;
  ctx.font = `700 ${Math.round(h * 0.2)}px "Space Grotesk", sans-serif`;
  ctx.fillText(cfg.tagline || 'ROAD TO 10K SUBS', textX, h * 0.2, maxTextW);

  ctx.restore();
}

function drawLiveBadge(ctx, w, h, time) {
  ctx.save();
  ctx.shadowColor = 'rgba(255, 30, 66, 0.45)';
  ctx.shadowBlur = h * 0.35;

  roundRectPath(ctx, -w / 2, -h / 2, w, h, h * 0.28);
  ctx.fillStyle = '#ff1e42';
  ctx.fill();

  const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 6));
  ctx.fillStyle = `rgba(255,255,255,${pulse})`;
  ctx.beginPath();
  ctx.arc(-w * 0.26, 0, h * 0.16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(h * 0.54)}px Outfit, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIVE', w * 0.1, 1);
  ctx.restore();
}

function drawNewVideoBadge(ctx, w, h, time) {
  const tilt = Math.sin(time * 3) * 0.03;
  ctx.save();
  ctx.rotate(tilt);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = h * 0.25;

  roundRectPath(ctx, -w / 2, -h / 2, w, h, h * 0.25);
  ctx.fillStyle = '#ffb703';
  ctx.fill();
  ctx.lineWidth = Math.max(2, h * 0.06);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.fillStyle = '#161204';
  ctx.font = `900 ${Math.round(h * 0.46)}px Outfit, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NEW VIDEO!', 0, 1);
  ctx.restore();
}

function drawTitleOverlay(ctx, w, h, ov, localTime) {
  const pop = localTime < 0.22 ? 0.65 + 0.35 * (localTime / 0.22) : 1;
  const styles = {
    pop: { fill: '#ffe033', stroke: '#11141c' },
    yt: { fill: '#ff1e42', stroke: '#ffffff' },
    cyan: { fill: '#00e5ff', stroke: '#0a1624' },
    white: { fill: '#ffffff', stroke: '#0b0d12' },
  };
  const st = styles[ov.style] || styles.pop;

  ctx.save();
  ctx.scale(pop, pop);
  ctx.font = `900 ${Math.round(h * 0.72)}px Outfit, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(5, h * 0.14);
  ctx.strokeStyle = st.stroke;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = h * 0.22;
  ctx.shadowOffsetY = h * 0.07;

  const text = ov.text || 'EPIC WIN!!';
  ctx.strokeText(text, 0, 0);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = st.fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// Hit-testing in normalized canvas coordinates (0..1)
export function hitTestOverlay(state, time, nx, ny, canvasW, canvasH) {
  const px = nx * canvasW;
  const py = ny * canvasH;

  // Check top-most first (reverse order)
  for (let i = state.overlays.length - 1; i >= 0; i--) {
    const ov = state.overlays[i];
    if (time < ov.start || time > ov.end) continue;

    const cx = ov.x * canvasW;
    const cy = ov.y * canvasH;
    const dims = getOverlayDimensions(ov, canvasW, canvasH);
    const pad = Math.max(10, Math.min(canvasW, canvasH) * 0.02);

    // Check resize handle first if selected
    if (state.selectedOverlayId === ov.id) {
      const hx = cx + dims.w / 2 + pad;
      const hy = cy + dims.h / 2 + pad;
      const handleRadius = Math.max(24, Math.min(canvasW, canvasH) * 0.045);
      if (Math.hypot(px - hx, py - hy) <= handleRadius) {
        return { overlay: ov, mode: 'resize' };
      }
    }

    if (
      px >= cx - dims.w / 2 - pad &&
      px <= cx + dims.w / 2 + pad &&
      py >= cy - dims.h / 2 - pad &&
      py <= cy + dims.h / 2 + pad
    ) {
      return { overlay: ov, mode: 'drag' };
    }
  }
  return null;
}
