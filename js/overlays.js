// Crisp 4K vector Canvas renderers & touch hit-testing for:
// YouTube Logos, Wordmark, Shorts, Like•Bell•Share, Subscribe + Bell,
// Thumbnail Arrows & Red Circle, Comic Starbursts, Gamer Badges,
// 24 Kid Emojis, Custom Uploaded PNG Stickers, Channel Badge, and Big Titles

import { mediaRegistry } from './state.js';

export const KID_EMOJIS = [
  '⭐', '🔥', '🏆', '👑', '⚡', '🚀',
  '🎉', '🎮', '❤️', '😂', '😎', '🤩',
  '🌈', '🦖', '⚽', '🏀', '🍕', '💥',
  '✨', '🦄', '🎸', '🛸', '🎯', '💯',
];

export const COMIC_BURSTS = [
  { text: 'WOW!', bg1: '#ffeb3b', bg2: '#ff9800', stroke: '#11141c', textCol: '#ff1e42' },
  { text: 'EPIC!', bg1: '#00e5ff', bg2: '#0077ff', stroke: '#ffffff', textCol: '#ffe033' },
  { text: 'BOOM!', bg1: '#ff3b30', bg2: '#ff9500', stroke: '#11141c', textCol: '#ffffff' },
  { text: 'OMG!', bg1: '#ff2d55', bg2: '#ff6b00', stroke: '#ffffff', textCol: '#ffe033' },
  { text: 'LOL!', bg1: '#34c759', bg2: '#00b894', stroke: '#11141c', textCol: '#ffffff' },
];

export const GAMER_BADGES = [
  { id: 'victory', icon: '👑', text: 'VICTORY!', bg1: '#f5b800', bg2: '#d97706', border: '#fff3b0', textCol: '#181000' },
  { id: 'gg', icon: '🎮', text: 'GG!', bg1: '#00b4d8', bg2: '#0077b6', border: '#90e0ef', textCol: '#ffffff' },
  { id: 'levelup', icon: '⬆️', text: 'LEVEL UP!', bg1: '#22c55e', bg2: '#15803d', border: '#bbf7d0', textCol: '#ffffff' },
  { id: 'smashlike', icon: '👍', text: 'SMASH LIKE!', bg1: '#ff1e42', bg2: '#b91c1c', border: '#fecaca', textCol: '#ffffff' },
  { id: 'comment', icon: '💬', text: 'COMMENT BELOW!', bg1: '#1e293b', bg2: '#0f172a', border: '#38bdf8', textCol: '#ffffff' },
  { id: 'watchnext', icon: '⏭️', text: 'WATCH NEXT!', bg1: '#ff6b00', bg2: '#c2410c', border: '#fed7aa', textCol: '#ffffff' },
];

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
    case 'ytWordmark':
      return { w: unit * 0.54 * scale, h: unit * 0.14 * scale };
    case 'ytShorts':
      return { w: unit * 0.36 * scale, h: unit * 0.14 * scale };
    case 'ytLikeBellShare':
      return { w: unit * 0.62 * scale, h: unit * 0.13 * scale };
    case 'ytLive':
      return { w: unit * 0.23 * scale, h: unit * 0.085 * scale };
    case 'ytNew':
      return { w: unit * 0.29 * scale, h: unit * 0.085 * scale };
    case 'arrowRed':
    case 'arrowYellow':
      return { w: unit * 0.34 * scale, h: unit * 0.18 * scale };
    case 'circleRed':
      return { w: unit * 0.34 * scale, h: unit * 0.34 * scale };
    case 'comic':
      return { w: unit * 0.38 * scale, h: unit * 0.28 * scale };
    case 'gamerBadge': {
      const len = (ov.text || 'VICTORY!').length;
      return { w: unit * Math.max(0.32, Math.min(0.68, 0.18 + len * 0.032)) * scale, h: unit * 0.13 * scale };
    }
    case 'emoji':
      return { w: unit * 0.22 * scale, h: unit * 0.22 * scale };
    case 'customImage': {
      const img = ov.mediaId ? mediaRegistry.get(ov.mediaId) : null;
      if (img && img.naturalWidth && img.naturalHeight) {
        const aspect = img.naturalWidth / img.naturalHeight;
        const base = unit * 0.32 * scale;
        return aspect >= 1
          ? { w: base, h: base / aspect }
          : { w: base * aspect, h: base };
      }
      return { w: unit * 0.3 * scale, h: unit * 0.3 * scale };
    }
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
    const rotRad = ((ov.rotation || 0) * Math.PI) / 180;

    ctx.save();
    ctx.translate(cx, cy);
    if (rotRad !== 0) ctx.rotate(rotRad);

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
      case 'ytWordmark':
        drawYouTubeWordmark(ctx, dims.w, dims.h);
        break;
      case 'ytShorts':
        drawYouTubeShorts(ctx, dims.w, dims.h);
        break;
      case 'ytLikeBellShare':
        drawLikeBellShare(ctx, dims.w, dims.h, time - ov.start);
        break;
      case 'ytLive':
        drawLiveBadge(ctx, dims.w, dims.h, time);
        break;
      case 'ytNew':
        drawNewVideoBadge(ctx, dims.w, dims.h, time);
        break;
      case 'arrowRed':
        drawThumbArrow(ctx, dims.w, dims.h, '#ff1e42', '#ffffff');
        break;
      case 'arrowYellow':
        drawThumbArrow(ctx, dims.w, dims.h, '#ffd400', '#11141c');
        break;
      case 'circleRed':
        drawHighlightCircle(ctx, dims.w, dims.h, time);
        break;
      case 'comic':
        drawComicBurst(ctx, dims.w, dims.h, ov, time - ov.start);
        break;
      case 'gamerBadge':
        drawGamerBadge(ctx, dims.w, dims.h, ov);
        break;
      case 'emoji':
        drawEmojiSticker(ctx, dims.w, dims.h, ov.emoji || '⭐');
        break;
      case 'customImage':
        drawCustomImageSticker(ctx, dims.w, dims.h, ov.mediaId);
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

function drawYouTubeWordmark(ctx, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
  ctx.shadowBlur = h * 0.24;
  ctx.shadowOffsetY = h * 0.08;

  // Pill backing for readability on bright video footage
  roundRectPath(ctx, -w / 2, -h / 2, w, h, h * 0.34);
  ctx.fillStyle = 'rgba(13, 16, 23, 0.88)';
  ctx.fill();
  ctx.lineWidth = Math.max(2, h * 0.035);
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.stroke();
  ctx.shadowColor = 'transparent';

  // Red play badge on left
  const iconH = h * 0.64;
  const iconW = iconH * 1.42;
  const iconCx = -w / 2 + h * 0.22 + iconW / 2;
  ctx.save();
  ctx.translate(iconCx, 0);
  drawYouTubeLogo(ctx, iconW, iconH, 'red');
  ctx.restore();

  // Bold "YouTube" text
  const textX = iconCx + iconW / 2 + h * 0.14;
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(h * 0.54)}px Outfit, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('YouTube', textX, 1);
  ctx.restore();
}

function drawYouTubeShorts(ctx, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = h * 0.22;
  ctx.shadowOffsetY = h * 0.07;

  roundRectPath(ctx, -w / 2, -h / 2, w, h, h * 0.36);
  ctx.fillStyle = 'rgba(16, 18, 26, 0.9)';
  ctx.fill();
  ctx.lineWidth = Math.max(2, h * 0.035);
  ctx.strokeStyle = 'rgba(255, 30, 66, 0.55)';
  ctx.stroke();
  ctx.shadowColor = 'transparent';

  // Stylized Shorts red lightning-S emblem
  const ex = -w / 2 + h * 0.52;
  const er = h * 0.32;
  ctx.save();
  ctx.translate(ex, 0);
  ctx.rotate(-0.22);
  ctx.fillStyle = '#ff0033';
  roundRectPath(ctx, -er * 0.72, -er * 1.05, er * 1.44, er * 1.45, er * 0.65);
  ctx.fill();
  roundRectPath(ctx, -er * 0.72, -er * 0.4, er * 1.44, er * 1.45, er * 0.65);
  ctx.fill();
  ctx.rotate(0.22);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-er * 0.26, -er * 0.38);
  ctx.lineTo(-er * 0.26, er * 0.38);
  ctx.lineTo(er * 0.44, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(h * 0.5)}px Outfit, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Shorts', ex + h * 0.42, 1);
  ctx.restore();
}

function drawLikeBellShare(ctx, w, h, localTime) {
  const step = Math.floor(((localTime % 3.6) + 3.6) % 3.6 / 1.2); // 0=LIKE, 1=BELL, 2=SHARE
  const items = [
    { icon: '👍', label: 'LIKE', color: '#00d4ff' },
    { icon: '🔔', label: 'BELL', color: '#ffb703' },
    { icon: '↗️', label: 'SHARE', color: '#ff1e42' },
  ];

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = h * 0.25;
  ctx.shadowOffsetY = h * 0.08;

  roundRectPath(ctx, -w / 2, -h / 2, w, h, h * 0.5);
  ctx.fillStyle = 'rgba(13, 17, 25, 0.92)';
  ctx.fill();
  ctx.lineWidth = Math.max(2, h * 0.035);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.stroke();
  ctx.shadowColor = 'transparent';

  const pad = h * 0.12;
  const segW = (w - pad * 2) / 3;
  const segH = h - pad * 2;

  items.forEach((item, idx) => {
    const sx = -w / 2 + pad + idx * segW;
    const active = idx === step;
    if (active) {
      roundRectPath(ctx, sx + 2, -segH / 2, segW - 4, segH, segH / 2);
      ctx.fillStyle = item.color;
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = active && idx !== 2 ? '#0b0d12' : '#ffffff';
    ctx.font = `900 ${Math.round(segH * 0.4)}px Outfit, sans-serif`;
    ctx.fillText(`${item.icon} ${item.label}`, sx + segW / 2, 1);
  });

  ctx.restore();
}

function drawThumbArrow(ctx, w, h, fill, stroke) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = h * 0.2;
  ctx.shadowOffsetY = h * 0.08;

  const shaftH = h * 0.36;
  const headX = w * 0.06;

  ctx.beginPath();
  ctx.moveTo(-w * 0.48, -shaftH / 2);
  ctx.lineTo(headX, -shaftH / 2);
  ctx.lineTo(headX, -h * 0.46);
  ctx.lineTo(w * 0.48, 0);
  ctx.lineTo(headX, h * 0.46);
  ctx.lineTo(headX, shaftH / 2);
  ctx.lineTo(-w * 0.48, shaftH / 2);
  ctx.closePath();

  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, h * 0.09);
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

function drawHighlightCircle(ctx, w, h, time) {
  const pulse = 1 + Math.sin(time * 5.5) * 0.03;
  ctx.save();
  ctx.scale(pulse, pulse);
  ctx.shadowColor = 'rgba(255, 30, 66, 0.65)';
  ctx.shadowBlur = h * 0.14;

  const rx = w * 0.44;
  const ry = h * 0.44;
  ctx.lineWidth = Math.max(6, Math.min(w, h) * 0.075);
  ctx.strokeStyle = '#ff1e42';
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Inner bright highlight ring
  ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.02);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, -Math.PI * 0.75, -Math.PI * 0.25);
  ctx.stroke();
  ctx.restore();
}

function drawComicBurst(ctx, w, h, ov, localTime) {
  const cfg = COMIC_BURSTS.find((c) => c.text === ov.text) || COMIC_BURSTS[0];
  const pop = localTime < 0.2 ? 0.65 + 0.35 * (localTime / 0.2) : 1;
  const spikes = 14;
  const rxOut = w * 0.48;
  const ryOut = h * 0.48;
  const rxIn = w * 0.34;
  const ryIn = h * 0.33;

  ctx.save();
  ctx.scale(pop, pop);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = h * 0.16;
  ctx.shadowOffsetY = h * 0.06;

  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i * Math.PI) / spikes;
    const rx = i % 2 === 0 ? rxOut : rxIn;
    const ry = i % 2 === 0 ? ryOut : ryIn;
    const px = Math.cos(a) * rx;
    const py = Math.sin(a) * ry;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  const grad = ctx.createRadialGradient(0, 0, h * 0.05, 0, 0, w * 0.5);
  grad.addColorStop(0, cfg.bg1);
  grad.addColorStop(1, cfg.bg2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = Math.max(4, h * 0.045);
  ctx.strokeStyle = cfg.stroke;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.shadowColor = 'transparent';
  ctx.rotate(-0.08);
  ctx.font = `900 ${Math.round(h * 0.36)}px Outfit, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(4, h * 0.065);
  ctx.strokeStyle = '#11141c';
  ctx.strokeText(cfg.text, 0, 2);
  ctx.fillStyle = cfg.textCol;
  ctx.fillText(cfg.text, 0, 2);
  ctx.restore();
}

function drawGamerBadge(ctx, w, h, ov) {
  const cfg = GAMER_BADGES.find((b) => b.id === ov.badgeId) || GAMER_BADGES[0];

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
  ctx.shadowBlur = h * 0.24;
  ctx.shadowOffsetY = h * 0.08;

  const grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  grad.addColorStop(0, cfg.bg1);
  grad.addColorStop(1, cfg.bg2);

  roundRectPath(ctx, -w / 2, -h / 2, w, h, h * 0.48);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = Math.max(3, h * 0.055);
  ctx.strokeStyle = cfg.border;
  ctx.stroke();

  // Top gloss sheen
  ctx.shadowColor = 'transparent';
  roundRectPath(ctx, -w / 2 + h * 0.14, -h / 2 + h * 0.08, w - h * 0.28, h * 0.32, h * 0.2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fill();

  ctx.fillStyle = cfg.textCol;
  ctx.font = `900 ${Math.round(h * 0.44)}px Outfit, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${cfg.icon} ${cfg.text}`, 0, 2);
  ctx.restore();
}

function drawEmojiSticker(ctx, w, h, emoji) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = h * 0.16;
  ctx.shadowOffsetY = h * 0.05;
  ctx.font = `${Math.round(Math.min(w, h) * 0.82)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 0, h * 0.04);
  ctx.restore();
}

function drawCustomImageSticker(ctx, w, h, mediaId) {
  const img = mediaId ? mediaRegistry.get(mediaId) : null;
  if (!img) return;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = Math.min(w, h) * 0.1;
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawSubscribeBell(ctx, w, h, localTime) {
  const cycle = ((localTime % 4.0) + 4.0) % 4.0;
  const isSubscribed = cycle >= 1.55;
  const clickPop = cycle >= 1.4 && cycle < 1.75
    ? 1 - Math.sin(((cycle - 1.4) / 0.35) * Math.PI) * 0.1
    : 1;

  ctx.save();
  ctx.scale(clickPop, clickPop);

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

  const bellCx = w / 2 - pad - bellSize / 2;
  const bellCy = 0;

  ctx.beginPath();
  ctx.arc(bellCx, bellCy, bellSize / 2, 0, Math.PI * 2);
  ctx.fillStyle = isSubscribed ? '#ffb703' : '#242c3d';
  ctx.fill();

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

  ctx.beginPath();
  ctx.arc(0, br * 0.78, br * 0.26, 0, Math.PI * 2);
  ctx.fill();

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

  ctx.beginPath();
  ctx.arc(avX, avY, avR, 0, Math.PI * 2);
  ctx.strokeStyle = t.accent;
  ctx.lineWidth = Math.max(2, h * 0.035);
  ctx.stroke();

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

// Hit-testing in normalized canvas coordinates (0..1), accounting for overlay rotation
export function hitTestOverlay(state, time, nx, ny, canvasW, canvasH) {
  const px = nx * canvasW;
  const py = ny * canvasH;

  for (let i = state.overlays.length - 1; i >= 0; i--) {
    const ov = state.overlays[i];
    if (time < ov.start || time > ov.end) continue;

    const cx = ov.x * canvasW;
    const cy = ov.y * canvasH;
    const dims = getOverlayDimensions(ov, canvasW, canvasH);
    const pad = Math.max(10, Math.min(canvasW, canvasH) * 0.02);

    // Transform touch point into overlay's local unrotated space
    const dx = px - cx;
    const dy = py - cy;
    const rotRad = -((ov.rotation || 0) * Math.PI) / 180;
    const lx = dx * Math.cos(rotRad) - dy * Math.sin(rotRad);
    const ly = dx * Math.sin(rotRad) + dy * Math.cos(rotRad);

    if (state.selectedOverlayId === ov.id) {
      const hx = dims.w / 2 + pad;
      const hy = dims.h / 2 + pad;
      const handleRadius = Math.max(24, Math.min(canvasW, canvasH) * 0.045);
      if (Math.hypot(lx - hx, ly - hy) <= handleRadius) {
        return { overlay: ov, mode: 'resize' };
      }
    }

    if (
      lx >= -dims.w / 2 - pad &&
      lx <= dims.w / 2 + pad &&
      ly >= -dims.h / 2 - pad &&
      ly <= dims.h / 2 + pad
    ) {
      return { overlay: ov, mode: 'drag' };
    }
  }
  return null;
}
