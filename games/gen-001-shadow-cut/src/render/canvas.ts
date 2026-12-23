import type { BestCutFrame, EngineSnapshot, VisualCueState } from '../core/engine';
import type { SilhouetteType } from '../core/rhythm';

function drawSilhouettePath(
  ctx: CanvasRenderingContext2D,
  type: SilhouetteType,
  radius: number,
): void {
  ctx.beginPath();
  switch (type) {
    case 'samurai': {
      // Sharp kabuto-like angular silhouette
      ctx.moveTo(0, -radius * 1.15);
      ctx.lineTo(radius * 0.65, -radius * 0.5);
      ctx.lineTo(radius * 1.05, -radius * 0.72);
      ctx.lineTo(radius * 0.78, 0.05 * radius);
      ctx.lineTo(radius * 0.95, radius * 0.92);
      ctx.lineTo(0, radius * 0.58);
      ctx.lineTo(-radius * 0.95, radius * 0.92);
      ctx.lineTo(-radius * 0.78, 0.05 * radius);
      ctx.lineTo(-radius * 1.05, -radius * 0.72);
      ctx.lineTo(-radius * 0.65, -radius * 0.5);
      ctx.closePath();
      break;
    }
    case 'bird': {
      ctx.moveTo(0, -radius * 0.45);
      ctx.lineTo(radius * 1.2, -radius * 0.85);
      ctx.lineTo(radius * 0.55, 0.05 * radius);
      ctx.lineTo(radius * 0.85, radius * 0.65);
      ctx.lineTo(0, radius * 0.35);
      ctx.lineTo(-radius * 0.85, radius * 0.65);
      ctx.lineTo(-radius * 0.55, 0.05 * radius);
      ctx.lineTo(-radius * 1.2, -radius * 0.85);
      ctx.closePath();
      break;
    }
    case 'gear': {
      const teeth = 8;
      for (let i = 0; i < teeth * 2; i += 1) {
        const a = (i * Math.PI) / teeth;
        const r = i % 2 === 0 ? radius : radius * 0.68;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      break;
    }
    case 'crescent': {
      ctx.arc(0, 0, radius, -Math.PI * 0.75, Math.PI * 0.75, false);
      ctx.quadraticCurveTo(radius * 0.2, 0, Math.cos(-Math.PI * 0.75) * radius, Math.sin(-Math.PI * 0.75) * radius);
      ctx.closePath();
      break;
    }
    case 'prism':
    default: {
      ctx.moveTo(0, -radius * 1.1);
      ctx.lineTo(radius * 0.95, radius * 0.35);
      ctx.lineTo(0, radius * 1.05);
      ctx.lineTo(-radius * 0.95, radius * 0.35);
      ctx.closePath();
      break;
    }
  }
}

function drawCue(
  ctx: CanvasRenderingContext2D,
  cue: VisualCueState,
  w: number,
  h: number,
  elapsedMs: number,
  beatPulse: number,
): void {
  const cx = cue.xNorm * w;
  const cy = cue.yNorm * h;
  const baseRadius = Math.min(w, h) * 0.085 * cue.scale;
  const pulseScale = 1 + beatPulse * 0.09;

  const isHold = cue.type === 'HOLD';
  const accent = isHold ? '#f59e0b' : '#38bdf8';
  const secondary = isHold ? '#ef4444' : '#f4f1ea';

  const timeToTarget = cue.targetMs - elapsedMs;
  const approachNorm = Math.max(0, Math.min(1, timeToTarget / Math.max(1, cue.targetMs - cue.precursorMs)));

  ctx.save();
  ctx.translate(cx, cy);

  // Silhouette body (cross-modal beat deformation)
  ctx.save();
  ctx.rotate(cue.angleRad);
  ctx.scale(pulseScale, pulseScale);
  drawSilhouettePath(ctx, cue.silhouette, baseRadius);
  ctx.fillStyle = '#0e111a';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = cue.status === 'holding' ? '#fde68a' : secondary;
  ctx.stroke();
  ctx.restore();

  if (!isHold) {
    // SNAP: single shrinking cyan ring + sharp crosshairs
    const ringRadius = baseRadius * (1.05 + approachNorm * 1.45);
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = accent;
    ctx.stroke();

    // Target lock ring
    ctx.beginPath();
    ctx.arc(0, 0, baseRadius * 1.05, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(244, 241, 234, 0.55)';
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // HOLD: amber/crimson double ring + expanding gauge + release target line
    const targetRingR = baseRadius * 1.75;

    // Ghost guide for Scene 2 first HOLD (no text needed)
    if (cue.ghostGuide) {
      ctx.beginPath();
      ctx.arc(0, 0, targetRingR, 0, Math.PI * 2);
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.stroke();
    }

    // Outer target release ring
    ctx.beginPath();
    ctx.arc(0, 0, targetRingR, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.strokeStyle = secondary;
    ctx.stroke();
    ctx.setLineDash([]);

    // Approach or Hold expansion ring
    const innerR =
      cue.status === 'holding'
        ? baseRadius * (0.9 + Math.min(1.15, cue.holdProgress) * 0.85)
        : baseRadius * (0.9 + (1 - approachNorm) * 0.25);

    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = accent;
    ctx.stroke();

    // Hold progress arc
    if (cue.status === 'holding') {
      ctx.beginPath();
      ctx.arc(
        0,
        0,
        targetRingR + 10,
        -Math.PI / 2,
        -Math.PI / 2 + Math.min(1, cue.holdProgress) * Math.PI * 2,
      );
      ctx.lineWidth = 6;
      ctx.strokeStyle = cue.holdProgress >= 0.85 ? '#22c55e' : '#f59e0b';
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawFilmstripResult(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  snap: EngineSnapshot,
): void {
  const stripW = Math.min(w * 0.86, 1020);
  const stripH = Math.min(h * 0.36, 250);
  const startX = (w - stripW) / 2;
  const startY = h * 0.19;

  ctx.save();
  if (snap.phase === 'gameover') {
    // Surreal film-jam tilt
    ctx.translate(w / 2, startY + stripH / 2);
    ctx.rotate(-0.045);
    ctx.translate(-w / 2, -(startY + stripH / 2));
  }

  // Filmstrip backing
  ctx.fillStyle = '#0d1018';
  ctx.strokeStyle = '#f4f1ea';
  ctx.lineWidth = 4;
  ctx.fillRect(startX, startY, stripW, stripH);
  ctx.strokeRect(startX, startY, stripW, stripH);

  // Sprocket holes top & bottom
  ctx.fillStyle = '#f4f1ea';
  const holeCount = 16;
  const holeW = 18;
  const holeH = 11;
  for (let i = 0; i < holeCount; i += 1) {
    const hx = startX + 20 + (i * (stripW - 40)) / (holeCount - 1) - holeW / 2;
    ctx.fillRect(hx, startY + 8, holeW, holeH);
    ctx.fillRect(hx, startY + stripH - 19, holeW, holeH);
  }

  // 3 Best Cut Frames
  const frames: Array<BestCutFrame | null> = [
    snap.bestCuts[0] ?? null,
    snap.bestCuts[1] ?? null,
    snap.bestCuts[2] ?? null,
  ];
  const padX = 28;
  const gap = 18;
  const frameW = (stripW - padX * 2 - gap * 2) / 3;
  const frameH = stripH - 56;
  const frameY = startY + 28;

  for (let i = 0; i < 3; i += 1) {
    const fx = startX + padX + i * (frameW + gap);
    const frame = frames[i];

    ctx.fillStyle = frame ? `hsla(${frame.hue}, 42%, 14%, 1)` : '#151924';
    ctx.strokeStyle = frame ? '#38bdf8' : '#334155';
    ctx.lineWidth = 2.5;
    ctx.fillRect(fx, frameY, frameW, frameH);
    ctx.strokeRect(fx, frameY, frameW, frameH);

    if (frame) {
      ctx.save();
      ctx.translate(fx + frameW / 2, frameY + frameH / 2 - 8);
      ctx.rotate(frame.angleRad);
      drawSilhouettePath(ctx, frame.silhouette, Math.min(frameW, frameH) * 0.27);
      ctx.fillStyle = '#0a0b10';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#f4f1ea';
      ctx.stroke();

      // Cut slash line
      ctx.beginPath();
      ctx.moveTo(-frameW * 0.34, -frameH * 0.22);
      ctx.lineTo(frameW * 0.34, frameH * 0.22);
      ctx.lineWidth = 3;
      ctx.strokeStyle = frame.actionType === 'HOLD' ? '#f59e0b' : '#38bdf8';
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#f4f1ea';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        `#${i + 1} ${frame.judgment} (${(frame.elapsedMs / 1000).toFixed(1)}s)`,
        fx + 10,
        frameY + frameH - 10,
      );
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        snap.phase === 'gameover' ? 'NG // JAMMED' : 'NO CUT',
        fx + frameW / 2,
        frameY + frameH / 2 + 5,
      );
    }
  }

  ctx.restore();
}

export function renderShadowCut(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  snap: EngineSnapshot,
): void {
  const beatMs = 60000 / snap.bpm;
  const beatPhase = (snap.elapsedMs % beatMs) / beatMs;
  const beatPulse = Math.max(0, 1 - beatPhase * 2.5);

  ctx.save();

  // Camera shake on hitstop or NG jam
  if (snap.hitstopMs > 0 || snap.ngJamMs > 0) {
    const amp = snap.ngJamMs > 0 ? 10 : snap.hitstopMs > 25 ? 8 : 3;
    const dx = (Math.sin(snap.elapsedMs * 0.7) * amp);
    const dy = (Math.cos(snap.elapsedMs * 0.9) * amp);
    ctx.translate(dx, dy);
  }

  // High-contrast background
  const isInverted = snap.invertFlash > 0.35;
  ctx.fillStyle = isInverted ? '#f4f1ea' : '#0a0b10';
  ctx.fillRect(0, 0, w, h);

  // Subtle radial spotlight synced to beat
  const grad = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.58);
  if (snap.inSilence) {
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.45)');
    grad.addColorStop(1, 'rgba(10, 11, 16, 0.95)');
  } else {
    grad.addColorStop(0, `rgba(56, 189, 248, ${0.06 + beatPulse * 0.08})`);
    grad.addColorStop(1, 'rgba(10, 11, 16, 0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Draw active cues during play
  if (snap.phase === 'playing') {
    for (const cue of snap.visibleCues) {
      drawCue(ctx, cue, w, h, snap.elapsedMs, beatPulse);
    }

    // Center judgment feedback
    if (snap.lastJudgment && snap.elapsedMs - snap.lastJudgmentMs < 550) {
      const alpha = Math.max(0, 1 - (snap.elapsedMs - snap.lastJudgmentMs) / 550);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '900 44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle =
        snap.lastJudgment === 'CUT!'
          ? '#38bdf8'
          : snap.lastJudgment === 'GOOD'
            ? '#22c55e'
            : snap.lastJudgment === 'MISS'
              ? '#ef4444'
              : '#f59e0b';
      ctx.fillText(snap.lastJudgment, w / 2, h * 0.22);
      ctx.restore();
    }

    // Silence break indicator
    if (snap.inSilence) {
      ctx.save();
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(244, 241, 234, 0.72)';
      ctx.fillText('... SILENCE BREAK ...', w / 2, h * 0.84);
      ctx.restore();
    }
  } else if (snap.phase === 'clear' || snap.phase === 'gameover') {
    drawFilmstripResult(ctx, w, h, snap);
  }

  // Shatter flash overlay
  if (snap.shatterFlash > 0) {
    ctx.fillStyle = `rgba(244, 241, 234, ${snap.shatterFlash * 0.24})`;
    ctx.fillRect(0, 0, w, h);
  }

  // Cinemascope black bars (top & bottom)
  const barHeight = Math.round(h * (0.075 + snap.cinemaSqueeze * 0.065));
  ctx.fillStyle = '#050608';
  ctx.fillRect(0, 0, w, barHeight);
  ctx.fillRect(0, h - barHeight, w, barHeight);

  // Camera viewfinder corner brackets (inside safe area below top HTML HUD)
  const padX = 34;
  const topY = Math.max(barHeight + 12, 68);
  const botY = h - barHeight - 12;
  const brLen = 26;

  ctx.strokeStyle = 'rgba(244, 241, 234, 0.65)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(padX, topY + brLen);
  ctx.lineTo(padX, topY);
  ctx.lineTo(padX + brLen, topY);
  // Top-right
  ctx.moveTo(w - padX - brLen, topY);
  ctx.lineTo(w - padX, topY);
  ctx.lineTo(w - padX, topY + brLen);
  // Bottom-left
  ctx.moveTo(padX, botY - brLen);
  ctx.lineTo(padX, botY);
  ctx.lineTo(padX + brLen, botY);
  // Bottom-right
  ctx.moveTo(w - padX - brLen, botY);
  ctx.lineTo(w - padX, botY);
  ctx.lineTo(w - padX, botY - brLen);
  ctx.stroke();

  // Viewfinder status text (bottom-left & bottom-right inside brackets)
  ctx.font = '700 13px monospace';
  ctx.textAlign = 'left';
  const recBlink = Math.floor(snap.elapsedMs / 500) % 2 === 0;
  ctx.fillStyle = recBlink ? '#ef4444' : 'rgba(239, 68, 68, 0.35)';
  ctx.fillText('● REC', padX + 12, botY - 12);

  ctx.fillStyle = 'rgba(244, 241, 234, 0.8)';
  ctx.fillText(`SCENE ${snap.scene}/3 // ${snap.sceneName} (${snap.bpm} BPM)`, padX + 74, botY - 12);

  // NG meter pips (bottom-right)
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(244, 241, 234, 0.75)';
  ctx.fillText(
    `NG ${Math.floor(snap.ngMeter)}/${snap.maxNgMeter}`,
    w - padX - 12,
    botY - 12,
  );

  ctx.restore();
}
