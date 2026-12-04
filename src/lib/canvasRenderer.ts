import type {
  AspectRatioOption,
  CaptionPositionOption,
  ColorGradeOption,
  LayoutModeOption,
  SafeZoneOverlay,
  ViralClip,
  WordCaption,
} from '../types';
import { StudioBeatEngine } from './musicEngine';

export const STUDIO_BACKDROPS = [
  '/src/assets/images/short_bg_studio_tech_1795857473744.jpg',
  '/src/assets/images/short_bg_finance_city_1795857474564.jpg',
  '/src/assets/images/short_bg_creator_desk_1795857476933.jpg',
];

export function getExportDimensions(
  aspectRatio: AspectRatioOption,
  resolution: '1080p' | '720p' = '1080p'
): { width: number; height: number } {
  const scale = resolution === '1080p' ? 1 : 2 / 3;
  if (aspectRatio === '1:1') {
    return { width: Math.round(1080 * scale), height: Math.round(1080 * scale) };
  }
  if (aspectRatio === '4:5') {
    return { width: Math.round(1080 * scale), height: Math.round(1350 * scale) };
  }
  return { width: Math.round(1080 * scale), height: Math.round(1920 * scale) };
}

export function pickBackdropForClip(clipId: string): string {
  let hash = 0;
  for (let i = 0; i < clipId.length; i++) {
    hash = (hash * 31 + clipId.charCodeAt(i)) >>> 0;
  }
  return STUDIO_BACKDROPS[hash % STUDIO_BACKDROPS.length];
}

export function getColorGradeFilter(grade: ColorGradeOption | undefined): string {
  switch (grade) {
    case 'viral_punch':
      return 'contrast(1.12) saturate(1.22) brightness(1.03)';
    case 'cinematic_teal':
      return 'contrast(1.14) saturate(1.08) hue-rotate(-8deg) brightness(0.97)';
    case 'warm_creator':
      return 'contrast(1.06) saturate(1.16) sepia(0.14) brightness(1.04)';
    case 'noir_contrast':
      return 'grayscale(0.88) contrast(1.32) brightness(0.96)';
    default:
      return 'none';
  }
}

export function computeDynamicZoom(baseZoom: number, elapsedSec: number, autoZoom: boolean): number {
  if (!autoZoom) return baseZoom;
  // Smooth rhythmic punch-in pattern every 3.6 seconds (classic OpusClip / CapCut viral pacing)
  const cycle = elapsedSec % 3.6;
  const punch = cycle < 0.25 ? (cycle / 0.25) * 0.11 : 0.11 * Math.max(0, 1 - (cycle - 0.25) / 3.35);
  const slowDrift = Math.sin(elapsedSec * 0.45) * 0.025;
  return Math.max(1, Math.min(2.5, baseZoom + punch + Math.max(0, slowDrift)));
}

export function drawShortFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  clip: ViralClip;
  elapsedSec: number;
  totalDurationSec: number;
  videoEl: HTMLVideoElement | null;
  backdropImg: HTMLImageElement | null;
  safeZone: SafeZoneOverlay;
  hasVoiceover?: boolean;
  transparentBackground?: boolean;
}) {
  const {
    ctx,
    width,
    height,
    clip,
    elapsedSec,
    totalDurationSec,
    videoEl,
    backdropImg,
    safeZone,
    hasVoiceover = false,
    transparentBackground = false,
  } = params;

  ctx.save();
  if (transparentBackground) {
    ctx.clearRect(0, 0, width, height);
  } else {
    ctx.fillStyle = '#06080D';
    ctx.fillRect(0, 0, width, height);
  }

  const baseZoom = Math.max(1, Math.min(2.5, clip.zoom || 1.05));
  const autoZoom = clip.autoZoom ?? true;
  const zoom = computeDynamicZoom(baseZoom, elapsedSec, autoZoom);
  const focalX = Math.max(0, Math.min(1, clip.focalX ?? 0.5));
  const layoutMode: LayoutModeOption = clip.layoutMode || 'smart_crop';
  const gradeFilter = getColorGradeFilter(clip.colorGrade);

  const hasVideo = Boolean(
    transparentBackground ||
      (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0)
  );
  const mediaSource: CanvasImageSource | null = transparentBackground
    ? null
    : videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0
      ? videoEl
      : backdropImg && backdropImg.complete && backdropImg.naturalWidth > 0
        ? backdropImg
        : null;
  const mediaW =
    videoEl && videoEl.readyState >= 2 ? videoEl.videoWidth : backdropImg?.naturalWidth || 0;
  const mediaH =
    videoEl && videoEl.readyState >= 2 ? videoEl.videoHeight : backdropImg?.naturalHeight || 0;

  // 1. Transformative framing & color-graded visual render (skipped when real YouTube layer renders underneath)
  if (!transparentBackground && mediaSource && mediaW > 0 && mediaH > 0) {
    const progress = totalDurationSec > 0 ? Math.min(1, elapsedSec / totalDurationSec) : 0;
    const driftFocalX = hasVideo
      ? focalX
      : Math.max(0.15, Math.min(0.85, focalX + Math.sin(progress * Math.PI * 2) * 0.04));

    if (layoutMode === 'blur_fill') {
      // Blurred motion fill backdrop + sharp framed center card (transformative commentary layout)
      ctx.save();
      ctx.filter = `blur(${Math.round(width * 0.028)}px) brightness(0.45) ${gradeFilter === 'none' ? '' : gradeFilter}`.trim();
      drawCroppedMedia(ctx, mediaSource, mediaW, mediaH, width, height, driftFocalX, zoom * 1.12);
      ctx.restore();

      const cardW = Math.round(width * 0.9);
      const cardH = Math.round(Math.min(height * 0.44, cardW * (mediaH / mediaW) * 1.08));
      const cardX = Math.round((width - cardW) / 2);
      const cardY = Math.round(height * 0.24);
      const radius = Math.round(width * 0.03);

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
      ctx.shadowBlur = Math.round(width * 0.045);
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, radius);
      ctx.clip();
      ctx.filter = gradeFilter;
      drawCroppedMedia(ctx, mediaSource, mediaW, mediaH, cardW, cardH, driftFocalX, zoom, cardX, cardY);
      ctx.restore();

      // Subtle crisp rim border around framed video
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = Math.max(2, Math.round(width * 0.003));
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, radius);
      ctx.stroke();
      ctx.restore();
    } else if (layoutMode === 'split_cinema') {
      // Top half sharp video + bottom half kinetic audio theater (high-retention split screen)
      const splitY = Math.round(height * 0.54);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, splitY);
      ctx.clip();
      ctx.filter = gradeFilter;
      drawCroppedMedia(ctx, mediaSource, mediaW, mediaH, width, splitY, driftFocalX, zoom);
      ctx.restore();

      // Lower atmospheric studio stage
      const lowerGrad = ctx.createLinearGradient(0, splitY, 0, height);
      lowerGrad.addColorStop(0, '#0B1221');
      lowerGrad.addColorStop(1, '#05070C');
      ctx.fillStyle = lowerGrad;
      ctx.fillRect(0, splitY, width, height - splitY);

      ctx.fillStyle = 'rgba(59, 130, 246, 0.55)';
      ctx.fillRect(0, splitY - 2, width, Math.max(2, Math.round(height * 0.0025)));

      drawAudioBars(
        ctx,
        width,
        height,
        elapsedSec,
        clip.musicVolume > 0.02 || hasVoiceover,
        splitY + Math.round((height - splitY) * 0.16)
      );
    } else {
      // Smart 9:16 Full-Bleed Crop
      ctx.save();
      ctx.filter = gradeFilter;
      drawCroppedMedia(ctx, mediaSource, mediaW, mediaH, width, height, driftFocalX, zoom);
      ctx.restore();
    }
  } else if (!transparentBackground) {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(0.55, '#0B1120');
    grad.addColorStop(1, '#06080D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (layoutMode === 'split_cinema') {
    // Lower kinetic audio theater stage over bottom half of split-screen YouTube footage
    const splitY = Math.round(height * 0.54);
    const lowerGrad = ctx.createLinearGradient(0, splitY, 0, height);
    lowerGrad.addColorStop(0, '#090B0F');
    lowerGrad.addColorStop(1, '#050608');
    ctx.fillStyle = lowerGrad;
    ctx.fillRect(0, splitY, width, height - splitY);
    ctx.fillStyle = 'rgba(225, 29, 72, 0.72)';
    ctx.fillRect(0, splitY - 2, width, Math.max(2, Math.round(height * 0.0025)));
    drawAudioBars(
      ctx,
      width,
      height,
      elapsedSec,
      true,
      splitY + Math.round((height - splitY) * 0.16)
    );
  }

  // 2. Measured contrast scrim for crisp caption & banner legibility (WCAG AA+)
  const topScrim = ctx.createLinearGradient(0, 0, 0, height * 0.28);
  topScrim.addColorStop(0, 'rgba(6, 8, 13, 0.72)');
  topScrim.addColorStop(1, 'rgba(6, 8, 13, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, height * 0.28);

  const bottomScrim = ctx.createLinearGradient(0, height * 0.56, 0, height);
  bottomScrim.addColorStop(0, 'rgba(6, 8, 13, 0)');
  bottomScrim.addColorStop(0.5, 'rgba(6, 8, 13, 0.48)');
  bottomScrim.addColorStop(1, 'rgba(6, 8, 13, 0.84)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, height * 0.56, width, height * 0.44);

  // 3. Kinetic audio waveform for faceless studio mode (smart_crop / blur_fill without video)
  if (!hasVideo && !transparentBackground && layoutMode !== 'split_cinema') {
    drawAudioBars(
      ctx,
      width,
      height,
      elapsedSec,
      clip.musicVolume > 0.02 || hasVoiceover,
      layoutMode === 'blur_fill' ? height * 0.17 : height * 0.43
    );
  }

  // 4. Viral 3.5-second Opening Hook Banner (or persistent top title on faceless clips)
  const hookBannerEnabled = clip.hookBanner ?? true;
  if (hookBannerEnabled && (elapsedSec <= 3.8 || (!hasVideo && layoutMode === 'smart_crop'))) {
    const bannerAlpha =
      !hasVideo && layoutMode === 'smart_crop'
        ? Math.min(1, elapsedSec * 2.5 + 0.4)
        : elapsedSec <= 3.0
          ? Math.min(1, elapsedSec * 4 + 0.3)
          : Math.max(0, 1 - (elapsedSec - 3.0) / 0.8);
    drawHookBanner(ctx, width, height, clip.seoTitle || clip.title, bannerAlpha);
  }

  // 5. Word-by-word animated viral captions (strictly gated by Captions ON/OFF toggle)
  if (clip.captionsEnabled !== false) {
    const captionPos: CaptionPositionOption =
      layoutMode === 'split_cinema' ? 'bottom' : clip.captionPosition || 'bottom';
    drawAnimatedCaptions(ctx, width, height, clip.captions, elapsedSec, clip.captionStyle, captionPos);
  }

  // 6. Retention progress bar along very top
  const ratio = totalDurationSec > 0 ? Math.max(0, Math.min(1, elapsedSec / totalDurationSec)) : 0;
  const barH = Math.max(4, Math.round(height * 0.0045));
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, 0, width, barH);
  ctx.fillStyle = '#E11D48';
  ctx.fillRect(0, 0, width * ratio, barH);

  // 7. Optional Mobile Safe-Zone HUD (Preview only)
  if (safeZone !== 'none') {
    drawMobileSafeZoneOverlay(ctx, width, height, safeZone);
  }

  ctx.restore();
}

function drawCroppedMedia(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  focalX: number,
  zoom: number,
  dstX = 0,
  dstY = 0
) {
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;

  let cropW = srcW;
  let cropH = srcH;
  if (srcRatio > dstRatio) {
    cropW = srcH * dstRatio;
  } else {
    cropH = srcW / dstRatio;
  }

  cropW = cropW / zoom;
  cropH = cropH / zoom;

  const maxOffsetX = Math.max(0, srcW - cropW);
  const sx = maxOffsetX * focalX;
  const sy = Math.max(0, (srcH - cropH) / 2);

  ctx.drawImage(source, sx, sy, cropW, cropH, dstX, dstY, dstW, dstH);
}

function drawHookBanner(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  headline: string,
  alpha: number
) {
  if (alpha <= 0.01) return;
  const padX = width * 0.08;
  const topY = height * 0.115;
  const fontSize = Math.round(width * 0.044);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  const words = headline.split(' ');
  const lines: string[] = [];
  let current = '';
  const maxWidth = width - padX * 2.4;
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  const visibleLines = lines.slice(0, 2);
  const lineHeight = Math.round(fontSize * 1.28);
  const boxH = visibleLines.length * lineHeight + Math.round(fontSize * 0.72);
  const maxLineW = Math.max(...visibleLines.map((l) => ctx.measureText(l).width), width * 0.35);
  const boxW = Math.min(width - padX * 1.2, maxLineW + Math.round(width * 0.1));
  const boxX = (width - boxW) / 2;

  // High-contrast creator banner card
  ctx.fillStyle = 'rgba(11, 15, 23, 0.86)';
  ctx.beginPath();
  ctx.roundRect(boxX, topY, boxW, boxH, Math.round(width * 0.024));
  ctx.fill();

  ctx.strokeStyle = 'rgba(59, 130, 246, 0.65)';
  ctx.lineWidth = Math.max(2, Math.round(width * 0.003));
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  visibleLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, topY + Math.round(fontSize * 0.38) + idx * lineHeight);
  });
  ctx.restore();
}

function drawAudioBars(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  elapsedSec: number,
  active: boolean,
  baseY: number
) {
  const barCount = 26;
  const totalWidth = width * 0.58;
  const startX = (width - totalWidth) / 2;
  const barW = totalWidth / (barCount * 1.8);
  const gap = barW * 0.8;

  ctx.save();
  for (let i = 0; i < barCount; i++) {
    const wave = active
      ? Math.abs(Math.sin(elapsedSec * 5.8 + i * 0.45)) * 0.72 +
        Math.abs(Math.cos(elapsedSec * 3.4 - i * 0.28)) * 0.28
      : 0.14;
    const h = Math.max(8, wave * height * 0.052);
    const x = startX + i * (barW + gap);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(59, 130, 246, 0.88)' : 'rgba(248, 250, 252, 0.45)';
    ctx.beginPath();
    ctx.roundRect(x, baseY - h / 2, barW, h, barW / 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawAnimatedCaptions(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  captions: WordCaption[],
  elapsedSec: number,
  style: ViralClip['captionStyle'],
  position: CaptionPositionOption
) {
  if (!captions || captions.length === 0) return;

  const chunkSize = style === 'clean' ? 5 : style === 'karaoke' ? 4 : 3;
  let activeWordIdx = captions.findIndex((c) => elapsedSec >= c.start && elapsedSec <= c.end);
  if (activeWordIdx === -1) {
    for (let i = captions.length - 1; i >= 0; i--) {
      if (elapsedSec >= captions[i].start) {
        activeWordIdx = i;
        break;
      }
    }
    if (activeWordIdx === -1) activeWordIdx = 0;
  }

  const chunkIndex = Math.floor(activeWordIdx / chunkSize);
  const phraseWords = captions.slice(chunkIndex * chunkSize, (chunkIndex + 1) * chunkSize);
  const localActiveIdx = activeWordIdx - chunkIndex * chunkSize;

  const centerY =
    position === 'top' ? height * 0.27 : position === 'middle' ? height * 0.51 : height * 0.69;

  const baseFontSize =
    style === 'hormozi' || style === 'beast_pop'
      ? Math.round(width * 0.072)
      : style === 'clean'
        ? Math.round(width * 0.048)
        : Math.round(width * 0.062);

  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const displayWords = phraseWords.map((w) =>
    style === 'hormozi' || style === 'beast_pop' || style === 'boxed'
      ? w.word.toUpperCase()
      : w.word
  );

  const fontWeight = style === 'clean' ? 600 : 800;
  ctx.font = `${fontWeight} ${baseFontSize}px "Plus Jakarta Sans", sans-serif`;

  // Auto-shrink phrase slightly if long words exceed 86% of frame width
  const spaceW = ctx.measureText(' ').width * 1.15;
  let widths = displayWords.map((t) => ctx.measureText(t).width);
  let totalW = widths.reduce((sum, w) => sum + w, 0) + spaceW * Math.max(0, displayWords.length - 1);
  const maxPhraseW = width * 0.86;
  let effectiveFont = baseFontSize;
  if (totalW > maxPhraseW && totalW > 0) {
    const ratio = maxPhraseW / totalW;
    effectiveFont = Math.max(18, Math.round(baseFontSize * ratio));
    ctx.font = `${fontWeight} ${effectiveFont}px "Plus Jakarta Sans", sans-serif`;
    widths = displayWords.map((t) => ctx.measureText(t).width);
    totalW = widths.reduce((sum, w) => sum + w, 0) + (spaceW * ratio) * Math.max(0, displayWords.length - 1);
  }
  const effectiveSpaceW = totalW > 0 ? Math.max(6, ctx.measureText(' ').width * 1.1) : spaceW;

  if (style === 'clean' || style === 'karaoke') {
    const padX = Math.round(width * 0.04);
    const padY = Math.round(effectiveFont * 0.42);
    ctx.fillStyle = 'rgba(11, 15, 23, 0.82)';
    ctx.beginPath();
    ctx.roundRect(
      (width - totalW) / 2 - padX,
      centerY - effectiveFont / 2 - padY,
      totalW + padX * 2,
      effectiveFont + padY * 2,
      14
    );
    ctx.fill();
  }

  let cursorX = (width - totalW) / 2;
  displayWords.forEach((wordText, i) => {
    const isActive = i === localActiveIdx;
    const isPast = i < localActiveIdx;
    const isEmphasis = phraseWords[i]?.emphasis;
    const wordW = widths[i];

    ctx.save();
    if (isActive && (style === 'hormozi' || style === 'beast_pop')) {
      const cx = cursorX + wordW / 2;
      const activeWord = phraseWords[i];
      const wordAge = activeWord ? Math.max(0, elapsedSec - activeWord.start) : 0;
      const bounceScale =
        style === 'beast_pop'
          ? 1.18 - Math.min(0.08, wordAge * 0.45)
          : 1.12;
      ctx.translate(cx, centerY);
      ctx.scale(bounceScale, bounceScale);
      if (style === 'beast_pop') {
        ctx.rotate(((chunkIndex + i) % 2 === 0 ? -1 : 1) * 0.035);
      }
      ctx.translate(-cx, -centerY);
    }

    if (isActive && style === 'boxed') {
      const padX = Math.round(effectiveFont * 0.24);
      const padY = Math.round(effectiveFont * 0.2);
      ctx.fillStyle = '#2563EB';
      ctx.beginPath();
      ctx.roundRect(
        cursorX - padX,
        centerY - effectiveFont / 2 - padY,
        wordW + padX * 2,
        effectiveFont + padY * 2,
        12
      );
      ctx.fill();
    }

    if (style === 'hormozi') {
      ctx.lineWidth = Math.max(6, Math.round(effectiveFont * 0.16));
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#04060A';
      ctx.strokeText(wordText, cursorX, centerY);
      ctx.fillStyle = isActive ? (isEmphasis ? '#FACC15' : '#38BDF8') : '#FFFFFF';
      ctx.fillText(wordText, cursorX, centerY);
    } else if (style === 'beast_pop') {
      ctx.lineWidth = Math.max(7, Math.round(effectiveFont * 0.2));
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#020408';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 12;
      ctx.strokeText(wordText, cursorX, centerY);
      ctx.fillStyle = isActive ? '#22C55E' : isEmphasis ? '#FACC15' : '#FFFFFF';
      ctx.fillText(wordText, cursorX, centerY);
    } else if (style === 'karaoke') {
      ctx.fillStyle = isActive ? '#FACC15' : isPast ? '#60A5FA' : 'rgba(241, 245, 249, 0.55)';
      ctx.fillText(wordText, cursorX, centerY);
    } else if (style === 'neon') {
      ctx.shadowColor = isActive ? '#3B82F6' : 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = isActive ? 22 : 10;
      ctx.fillStyle = isActive ? '#60A5FA' : '#F8FAFC';
      ctx.fillText(wordText, cursorX, centerY);
    } else if (style === 'boxed') {
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(wordText, cursorX, centerY);
    } else {
      ctx.fillStyle = isActive ? '#60A5FA' : '#F1F5F9';
      ctx.fillText(wordText, cursorX, centerY);
    }

    ctx.restore();
    cursorX += wordW + effectiveSpaceW;
  });

  ctx.restore();
}

function drawMobileSafeZoneOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  platform: SafeZoneOverlay
) {
  ctx.save();
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);

  const topSafe = height * 0.11;
  const bottomSafe = platform === 'youtube_shorts' ? height * 0.78 : height * 0.8;
  const rightSafe = width * 0.82;

  ctx.beginPath();
  ctx.moveTo(0, topSafe);
  ctx.lineTo(width, topSafe);
  ctx.moveTo(0, bottomSafe);
  ctx.lineTo(width, bottomSafe);
  ctx.moveTo(rightSafe, topSafe);
  ctx.lineTo(rightSafe, bottomSafe);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
  ctx.fillRect(rightSafe, height * 0.42, width - rightSafe, bottomSafe - height * 0.42);
  ctx.fillRect(0, bottomSafe, width, height - bottomSafe);

  ctx.font = `600 ${Math.round(width * 0.026)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = 'rgba(147, 197, 253, 0.9)';
  ctx.textAlign = 'left';
  ctx.fillText(
    platform === 'youtube_shorts' ? 'SHORTS SAFE ZONE' : 'REELS SAFE ZONE',
    Math.round(width * 0.04),
    topSafe - 12
  );
  ctx.restore();
}

export async function exportClipToHdVideo(params: {
  clip: ViralClip;
  localVideoUrl?: string;
  voiceoverBlob?: Blob;
  resolution: '1080p' | '720p';
  onProgress: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; extension: string }> {
  const { clip, localVideoUrl, voiceoverBlob, resolution, onProgress, signal } = params;
  const { width, height } = getExportDimensions(clip.aspectRatio, resolution);
  const speed = Math.max(0.75, Math.min(1.5, clip.playbackSpeed || 1));
  const rawClipDuration = Math.max(4, Math.min(clip.endSec - clip.startSec, 60));
  const exportDuration = Math.max(3, rawClipDuration / speed);
  const audioMode = clip.audioMode || (voiceoverBlob ? 'ai_voiceover' : 'original_voice');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable for HD export.');

  const backdropUrl = clip.backdropUrl || pickBackdropForClip(clip.id);
  const backdropImg = await loadImageSafe(backdropUrl);

  // Prepare optional uploaded source video
  let videoEl: HTMLVideoElement | null = null;
  if (localVideoUrl) {
    videoEl = document.createElement('video');
    videoEl.src = localVideoUrl;
    videoEl.muted = audioMode !== 'original_voice';
    videoEl.volume = Math.max(0, Math.min(1, clip.voiceVolume));
    videoEl.playbackRate = speed;
    videoEl.crossOrigin = 'anonymous';
    videoEl.playsInline = true;
    await new Promise<void>((resolve) => {
      if (!videoEl) return resolve();
      videoEl.onloadedmetadata = () => {
        if (videoEl) {
          videoEl.currentTime = Math.min(clip.startSec, Math.max(0, videoEl.duration - 2));
        }
        resolve();
      };
      videoEl.onerror = () => resolve();
    });
  }

  // Dedicated beat engine instance whose AudioContext + MediaStreamAudioDestinationNode serves as unified audio mix bus
  const exportBeat = new StudioBeatEngine();
  const mixCtx = exportBeat.ensureContext();
  const mixDest = exportBeat.getMixDestination();

  // Optional AI Voiceover WAV routed into the unified mix bus
  let voiceSourceNode: AudioBufferSourceNode | null = null;
  const hasActiveVoiceover = Boolean(voiceoverBlob && audioMode === 'ai_voiceover');
  if (hasActiveVoiceover && voiceoverBlob && mixDest) {
    try {
      const wavBuf = await voiceoverBlob.arrayBuffer();
      const decoded = await mixCtx.decodeAudioData(wavBuf.slice(0));
      voiceSourceNode = mixCtx.createBufferSource();
      voiceSourceNode.buffer = decoded;
      voiceSourceNode.playbackRate.value = speed;
      const voiceGain = mixCtx.createGain();
      voiceGain.gain.value = Math.max(0, Math.min(1.2, clip.voiceVolume));
      voiceSourceNode.connect(voiceGain);
      voiceGain.connect(mixDest);
    } catch {
      voiceSourceNode = null;
    }
  }

  // Optional uploaded video original audio routed into unified mix bus
  if (videoEl && audioMode === 'original_voice' && mixDest) {
    try {
      const videoAudioNode = mixCtx.createMediaElementSource(videoEl);
      const vidGain = mixCtx.createGain();
      vidGain.gain.value = Math.max(0, Math.min(1.2, clip.voiceVolume));
      videoAudioNode.connect(vidGain);
      vidGain.connect(mixDest);
    } catch {
      // Non-fatal if browser blocks MediaElementAudioSource on video without audio track
    }
  }

  const tracks: MediaStreamTrack[] = [];
  const videoStream = canvas.captureStream(30);
  videoStream.getVideoTracks().forEach((t) => tracks.push(t));

  const mixedAudioStream = exportBeat.getAudioStream();
  if (mixedAudioStream) {
    mixedAudioStream.getAudioTracks().forEach((t) => tracks.push(t));
  }

  const combinedStream = new MediaStream(tracks);
  const preferredMime = MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')
    ? 'video/mp4;codecs=avc1'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: preferredMime,
    videoBitsPerSecond: resolution === '1080p' ? 8_000_000 : 4_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  return new Promise((resolve, reject) => {
    let rafId = 0;
    let finished = false;
    const startedAt = performance.now();

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      exportBeat.stop();
      if (voiceSourceNode) {
        try {
          voiceSourceNode.stop();
        } catch {
          // already stopped
        }
      }
      if (videoEl) {
        videoEl.pause();
        videoEl.src = '';
      }
      combinedStream.getTracks().forEach((t) => t.stop());
    };

    const handleAbort = () => {
      if (finished) return;
      finished = true;
      if (recorder.state !== 'inactive') recorder.stop();
      cleanup();
      reject(new Error('Export cancelled.'));
    };

    if (signal) {
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      const mime = preferredMime.split(';')[0];
      const extension = mime === 'video/mp4' ? 'mp4' : 'webm';
      resolve({
        blob: new Blob(chunks, { type: mime }),
        mimeType: mime,
        extension,
      });
    };

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('MediaRecorder failed during HD export.'));
    };

    recorder.start(250);
    const shouldDuckMusic =
      Boolean(clip.autoDucking ?? true) &&
      (hasActiveVoiceover || (Boolean(videoEl) && audioMode === 'original_voice'));

    const sfxPack = clip.sfxPack || 'viral_hits';
    const sfxVol = clip.sfxVolume ?? 0.65;
    exportBeat.setSfxVolume(sfxVol);

    if (clip.musicVolume > 0.01) {
      exportBeat.start(clip.musicTrackId, clip.musicVolume, shouldDuckMusic);
    }
    if (sfxPack !== 'off' && sfxVol > 0.01) {
      exportBeat.playSfx(sfxPack === 'cinematic_whoosh' ? 'riser' : sfxPack === 'creator_pops' ? 'ding' : 'boom');
    }
    if (voiceSourceNode) {
      voiceSourceNode.start(mixCtx.currentTime);
    }
    if (videoEl) {
      void videoEl.play().catch(() => {});
    }

    let lastZoomCycle = 0;
    const firedCaptionIndexes = new Set<number>();

    const renderTick = () => {
      if (finished) return;
      const realElapsed = (performance.now() - startedAt) / 1000;
      const timelineElapsed = realElapsed * speed;
      const pct = Math.min(100, Math.round((realElapsed / exportDuration) * 100));
      onProgress(pct);

      // Trigger synchronized Sound Effects on dynamic cuts & emphasis caption hits
      if (sfxPack !== 'off' && sfxVol > 0.01) {
        const currentCycle = Math.floor(timelineElapsed / 3.6);
        if (currentCycle > lastZoomCycle) {
          lastZoomCycle = currentCycle;
          if (sfxPack === 'viral_hits' || sfxPack === 'cinematic_whoosh') {
            exportBeat.playSfx('whoosh', 0.85);
          }
        }
        if (sfxPack === 'viral_hits' || sfxPack === 'creator_pops') {
          const hitIdx = clip.captions.findIndex(
            (c, i) =>
              c.emphasis &&
              i > 0 &&
              i % 3 === 0 &&
              !firedCaptionIndexes.has(i) &&
              timelineElapsed >= c.start &&
              timelineElapsed <= c.start + 0.14
          );
          if (hitIdx !== -1) {
            firedCaptionIndexes.add(hitIdx);
            exportBeat.playSfx(sfxPack === 'creator_pops' ? 'ding' : 'pop', 0.72);
          }
        }
      }

      drawShortFrame({
        ctx,
        width,
        height,
        clip,
        elapsedSec: timelineElapsed,
        totalDurationSec: rawClipDuration,
        videoEl,
        backdropImg,
        safeZone: 'none',
        hasVoiceover: hasActiveVoiceover,
      });

      if (realElapsed >= exportDuration) {
        onProgress(100);
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }
      rafId = requestAnimationFrame(renderTick);
    };

    rafId = requestAnimationFrame(renderTick);
  });
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
