import type {
  AspectRatioOption,
  CaptionPositionOption,
  ColorAdjustments,
  ColorGradeOption,
  FacecamConfig,
  LayoutModeOption,
  SafeZoneOverlay,
  TimelineTextOverlay,
  TimelineZoomKeyframe,
  ViralClip,
  WordCaption,
} from '../types';
import { StudioBeatEngine } from './musicEngine';

export const STUDIO_BACKDROPS = [
  '/src/assets/images/short_bg_studio_tech_1795857473744.jpg',
  '/src/assets/images/short_bg_finance_city_1795857474564.jpg',
  '/src/assets/images/short_bg_creator_desk_1795857476933.jpg',
];

export const DEFAULT_FACECAM_CONFIG: FacecamConfig = {
  enabled: false,
  sourceMode: 'crop_same_video',
  layout: 'split_bottom',
  pipX: 0.78,
  pipY: 0.24,
  pipScale: 0.34,
  cropX: 0.82,
  cropY: 0.78,
  cropZoom: 2.1,
  mirror: false,
  borderHex: '#E11D48',
  volume: 0.85,
  startOffsetSec: 0,
};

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

export function getColorGradeFilter(
  grade: ColorGradeOption | undefined,
  adjust?: ColorAdjustments
): string {
  const parts: string[] = [];
  switch (grade) {
    case 'viral_punch':
      parts.push('contrast(1.12) saturate(1.22) brightness(1.03)');
      break;
    case 'cinematic_teal':
      parts.push('contrast(1.14) saturate(1.08) hue-rotate(-8deg) brightness(0.97)');
      break;
    case 'warm_creator':
      parts.push('contrast(1.06) saturate(1.16) sepia(0.14) brightness(1.04)');
      break;
    case 'noir_contrast':
      parts.push('grayscale(0.88) contrast(1.32) brightness(0.96)');
      break;
    default:
      break;
  }

  if (adjust) {
    if (Math.abs((adjust.brightness ?? 1) - 1) > 0.01) {
      parts.push(`brightness(${Math.max(0.5, Math.min(1.6, adjust.brightness)).toFixed(2)})`);
    }
    if (Math.abs((adjust.contrast ?? 1) - 1) > 0.01) {
      parts.push(`contrast(${Math.max(0.5, Math.min(1.7, adjust.contrast)).toFixed(2)})`);
    }
    if (Math.abs((adjust.saturation ?? 1) - 1) > 0.01) {
      parts.push(`saturate(${Math.max(0, Math.min(2.2, adjust.saturation)).toFixed(2)})`);
    }
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function computeDynamicCamera(
  baseZoom: number,
  elapsedSec: number,
  autoZoom: boolean,
  keyframes?: TimelineZoomKeyframe[]
): { zoom: number; shakeX: number; shakeY: number } {
  let zoom = baseZoom;
  let shakeX = 0;
  let shakeY = 0;

  if (autoZoom) {
    const cycle = elapsedSec % 3.6;
    const punch =
      cycle < 0.22 ? (cycle / 0.22) * 0.11 : 0.11 * Math.max(0, 1 - (cycle - 0.22) / 3.38);
    const slowDrift = Math.sin(elapsedSec * 0.45) * 0.025;
    zoom += punch + Math.max(0, slowDrift);
  }

  if (Array.isArray(keyframes) && keyframes.length > 0) {
    for (const kf of keyframes) {
      const dur = Math.max(0.25, kf.durationSec || 1.1);
      const dt = elapsedSec - kf.timeSec;
      if (dt >= 0 && dt <= dur) {
        const progress = dt / dur;
        // Fast punch-in, smooth ease-out release
        const envelope =
          progress < 0.16
            ? progress / 0.16
            : Math.pow(Math.max(0, 1 - (progress - 0.16) / 0.84), 1.45);
        const deltaZoom = Math.max(0, (kf.targetZoom || 1.28) - 1);
        zoom += deltaZoom * envelope;

        if (kf.shake && dt < 0.32) {
          const decay = 1 - dt / 0.32;
          shakeX += Math.sin(dt * 85) * 0.012 * decay;
          shakeY += Math.cos(dt * 96) * 0.012 * decay;
        }
      }
    }
  }

  return {
    zoom: Math.max(1, Math.min(2.8, zoom)),
    shakeX,
    shakeY,
  };
}

export function computeDynamicZoom(
  baseZoom: number,
  elapsedSec: number,
  autoZoom: boolean,
  keyframes?: TimelineZoomKeyframe[]
): number {
  return computeDynamicCamera(baseZoom, elapsedSec, autoZoom, keyframes).zoom;
}

export function drawShortFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  clip: ViralClip;
  elapsedSec: number;
  totalDurationSec: number;
  videoEl: HTMLVideoElement | null;
  facecamVideoEl?: HTMLVideoElement | null;
  backdropImg: HTMLImageElement | null;
  safeZone: SafeZoneOverlay;
  hasVoiceover?: boolean;
  transparentBackground?: boolean;
  showWatermark?: boolean;
}) {
  const {
    ctx,
    width,
    height,
    clip,
    elapsedSec,
    totalDurationSec,
    videoEl,
    facecamVideoEl = null,
    backdropImg,
    safeZone,
    hasVoiceover = false,
    transparentBackground = false,
    showWatermark = false,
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
  const camera = computeDynamicCamera(baseZoom, elapsedSec, autoZoom, clip.zoomKeyframes);
  const zoom = camera.zoom;
  const focalX = Math.max(0, Math.min(1, (clip.focalX ?? 0.5) + camera.shakeX));
  const focalY = Math.max(0, Math.min(1, (clip.focalY ?? 0.5) + camera.shakeY));
  const layoutMode: LayoutModeOption = clip.layoutMode || 'smart_crop';
  const gradeFilter = getColorGradeFilter(clip.colorGrade, clip.colorAdjust);
  const fc: FacecamConfig | undefined = clip.facecam?.enabled ? clip.facecam : undefined;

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

  const hasExternalFacecam = Boolean(
    facecamVideoEl &&
      facecamVideoEl.readyState >= 2 &&
      facecamVideoEl.videoWidth > 0 &&
      facecamVideoEl.videoHeight > 0
  );

  // Determine whether we are in a Facecam Split 50/50 layout
  const isFacecamSplit =
    Boolean(fc) && (fc?.layout === 'split_bottom' || fc?.layout === 'split_top');

  // 1. Main visual stage render (skipped for raw background when YouTube IFrame renders underneath)
  if (!transparentBackground && mediaSource && mediaW > 0 && mediaH > 0) {
    const progress = totalDurationSec > 0 ? Math.min(1, elapsedSec / totalDurationSec) : 0;
    const driftFocalX = hasVideo
      ? focalX
      : Math.max(0.15, Math.min(0.85, focalX + Math.sin(progress * Math.PI * 2) * 0.04));

    if (isFacecamSplit && fc) {
      const splitY = Math.round(height * 0.5);
      const mainRect =
        fc.layout === 'split_bottom'
          ? { x: 0, y: 0, w: width, h: splitY }
          : { x: 0, y: splitY, w: width, h: height - splitY };
      const camRect =
        fc.layout === 'split_bottom'
          ? { x: 0, y: splitY, w: width, h: height - splitY }
          : { x: 0, y: 0, w: width, h: splitY };

      // Main footage half
      ctx.save();
      ctx.beginPath();
      ctx.rect(mainRect.x, mainRect.y, mainRect.w, mainRect.h);
      ctx.clip();
      ctx.filter = gradeFilter;
      drawCroppedMedia(
        ctx,
        mediaSource,
        mediaW,
        mediaH,
        mainRect.w,
        mainRect.h,
        driftFocalX,
        focalY,
        zoom,
        mainRect.x,
        mainRect.y
      );
      ctx.restore();

      // Facecam half (external upload/webcam OR dual-cam crop of main video)
      drawFacecamRegion({
        ctx,
        rect: camRect,
        fc,
        facecamVideoEl: hasExternalFacecam ? facecamVideoEl : null,
        fallbackMedia: mediaSource,
        fallbackW: mediaW,
        fallbackH: mediaH,
        gradeFilter,
      });

      // Crisp split divider accented with creator border color
      ctx.save();
      ctx.fillStyle = fc.borderHex || '#E11D48';
      ctx.fillRect(0, splitY - 2, width, Math.max(3, Math.round(height * 0.0028)));
      ctx.restore();
    } else if (layoutMode === 'blur_fill') {
      ctx.save();
      ctx.filter =
        `blur(${Math.round(width * 0.028)}px) brightness(0.45) ${gradeFilter === 'none' ? '' : gradeFilter}`.trim();
      drawCroppedMedia(ctx, mediaSource, mediaW, mediaH, width, height, driftFocalX, focalY, zoom * 1.12);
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
      drawCroppedMedia(
        ctx,
        mediaSource,
        mediaW,
        mediaH,
        cardW,
        cardH,
        driftFocalX,
        focalY,
        zoom,
        cardX,
        cardY
      );
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = Math.max(2, Math.round(width * 0.003));
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, radius);
      ctx.stroke();
      ctx.restore();
    } else if (layoutMode === 'split_cinema') {
      const splitY = Math.round(height * 0.54);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, splitY);
      ctx.clip();
      ctx.filter = gradeFilter;
      drawCroppedMedia(ctx, mediaSource, mediaW, mediaH, width, splitY, driftFocalX, focalY, zoom);
      ctx.restore();

      const lowerGrad = ctx.createLinearGradient(0, splitY, 0, height);
      lowerGrad.addColorStop(0, '#0B1221');
      lowerGrad.addColorStop(1, '#05070C');
      ctx.fillStyle = lowerGrad;
      ctx.fillRect(0, splitY, width, height - splitY);

      ctx.fillStyle = 'rgba(225, 29, 72, 0.65)';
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
      ctx.save();
      ctx.filter = gradeFilter;
      drawCroppedMedia(ctx, mediaSource, mediaW, mediaH, width, height, driftFocalX, focalY, zoom);
      ctx.restore();
    }
  } else if (!transparentBackground) {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(0.55, '#0B1120');
    grad.addColorStop(1, '#06080D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (layoutMode === 'split_cinema' && !isFacecamSplit) {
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

  // 1b. Floating Creator Facecam Overlay (PIP Circle / PIP Card, OR Split over YouTube IFrame when uploaded/recorded!)
  if (fc) {
    if (transparentBackground && isFacecamSplit && hasExternalFacecam && facecamVideoEl) {
      const splitY = Math.round(height * 0.5);
      const camRect =
        fc.layout === 'split_bottom'
          ? { x: 0, y: splitY, w: width, h: height - splitY }
          : { x: 0, y: 0, w: width, h: splitY };
      drawFacecamRegion({
        ctx,
        rect: camRect,
        fc,
        facecamVideoEl,
        fallbackMedia: null,
        fallbackW: 0,
        fallbackH: 0,
        gradeFilter,
      });
      ctx.save();
      ctx.fillStyle = fc.borderHex || '#E11D48';
      ctx.fillRect(0, splitY - 2, width, Math.max(3, Math.round(height * 0.0028)));
      ctx.restore();
    } else if (fc.layout === 'pip_circle' || fc.layout === 'pip_card') {
      const pipSource = hasExternalFacecam
        ? facecamVideoEl
        : !transparentBackground && mediaSource
          ? mediaSource
          : null;
      const pipW = hasExternalFacecam ? facecamVideoEl!.videoWidth : mediaW;
      const pipH = hasExternalFacecam ? facecamVideoEl!.videoHeight : mediaH;

      if (pipSource && pipW > 0 && pipH > 0) {
        drawFacecamPip({
          ctx,
          width,
          height,
          fc,
          source: pipSource,
          srcW: pipW,
          srcH: pipH,
          isSameVideoCrop: !hasExternalFacecam,
          gradeFilter,
        });
      }
    }
  }

  // 2. Impact Flash Pulse on timeline SFX hits (boom / shutter / glitch)
  if (Array.isArray(clip.sfxEvents) && clip.sfxEvents.length > 0) {
    for (const ev of clip.sfxEvents) {
      const dt = elapsedSec - ev.timeSec;
      if (dt >= 0 && dt <= 0.16 && (ev.sfx === 'boom' || ev.sfx === 'shutter' || ev.sfx === 'glitch')) {
        const flashAlpha = (1 - dt / 0.16) * (ev.sfx === 'shutter' ? 0.36 : 0.22);
        ctx.save();
        ctx.fillStyle =
          ev.sfx === 'glitch'
            ? `rgba(225, 29, 72, ${flashAlpha.toFixed(3)})`
            : `rgba(255, 255, 255, ${flashAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
  }

  // 3. Measured contrast scrim for crisp caption & banner legibility
  const topScrim = ctx.createLinearGradient(0, 0, 0, height * 0.24);
  topScrim.addColorStop(0, 'rgba(6, 8, 13, 0.65)');
  topScrim.addColorStop(1, 'rgba(6, 8, 13, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, height * 0.24);

  const bottomScrim = ctx.createLinearGradient(0, height * 0.6, 0, height);
  bottomScrim.addColorStop(0, 'rgba(6, 8, 13, 0)');
  bottomScrim.addColorStop(0.5, 'rgba(6, 8, 13, 0.42)');
  bottomScrim.addColorStop(1, 'rgba(6, 8, 13, 0.78)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, height * 0.6, width, height * 0.4);

  // 4. Kinetic audio waveform for faceless studio mode
  if (!hasVideo && !transparentBackground && layoutMode !== 'split_cinema' && !isFacecamSplit) {
    drawAudioBars(
      ctx,
      width,
      height,
      elapsedSec,
      clip.musicVolume > 0.02 || hasVoiceover,
      layoutMode === 'blur_fill' ? height * 0.17 : height * 0.43
    );
  }

  // 5. Viral 3.5-second Opening Hook Banner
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

  // 6. Custom Timeline Text Overlays (user-created text pops!)
  if (Array.isArray(clip.textOverlays) && clip.textOverlays.length > 0) {
    for (const overlay of clip.textOverlays) {
      if (elapsedSec >= overlay.startSec && elapsedSec <= overlay.endSec) {
        drawCustomTextOverlay(ctx, width, height, overlay, elapsedSec - overlay.startSec);
      }
    }
  }

  // 7. Word-by-word animated viral captions
  if (clip.captionsEnabled !== false) {
    const captionPos: CaptionPositionOption =
      isFacecamSplit ? 'middle' : layoutMode === 'split_cinema' ? 'bottom' : clip.captionPosition || 'bottom';
    drawAnimatedCaptions(ctx, width, height, clip.captions, elapsedSec, clip.captionStyle, captionPos);
  }

  // 8. Retention progress bar along very top
  const ratio = totalDurationSec > 0 ? Math.max(0, Math.min(1, elapsedSec / totalDurationSec)) : 0;
  const barH = Math.max(4, Math.round(height * 0.0045));
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, 0, width, barH);
  ctx.fillStyle = '#E11D48';
  ctx.fillRect(0, 0, width * ratio, barH);

  // 9. Optional Free-tier subtle watermark on exported renders
  if (showWatermark) {
    ctx.save();
    const wmSize = Math.max(12, Math.round(width * 0.024));
    ctx.font = `700 ${wmSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 6;
    ctx.fillText('ClipPulse', width - Math.round(width * 0.045), Math.round(height * 0.032));
    ctx.restore();
  }

  // 10. Optional Mobile Safe-Zone HUD (Preview only)
  if (safeZone !== 'none') {
    drawMobileSafeZoneOverlay(ctx, width, height, safeZone);
  }

  ctx.restore();
}

function drawFacecamRegion(params: {
  ctx: CanvasRenderingContext2D;
  rect: { x: number; y: number; w: number; h: number };
  fc: FacecamConfig;
  facecamVideoEl: HTMLVideoElement | null;
  fallbackMedia: CanvasImageSource | null;
  fallbackW: number;
  fallbackH: number;
  gradeFilter: string;
}) {
  const { ctx, rect, fc, facecamVideoEl, fallbackMedia, fallbackW, fallbackH, gradeFilter } = params;
  const src = facecamVideoEl || fallbackMedia;
  const srcW = facecamVideoEl ? facecamVideoEl.videoWidth : fallbackW;
  const srcH = facecamVideoEl ? facecamVideoEl.videoHeight : fallbackH;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();

  if (src && srcW > 0 && srcH > 0) {
    if (fc.mirror) {
      ctx.translate(rect.x + rect.w, rect.y);
      ctx.scale(-1, 1);
      ctx.translate(-rect.x, -rect.y);
    }
    ctx.filter = gradeFilter;
    const fx = facecamVideoEl ? 0.5 : fc.cropX;
    const fy = facecamVideoEl ? 0.5 : fc.cropY;
    const fz = facecamVideoEl ? Math.max(1, Math.min(2.5, fc.cropZoom * 0.55)) : fc.cropZoom;
    drawCroppedMedia(ctx, src, srcW, srcH, rect.w, rect.h, fx, fy, fz, rect.x, rect.y);
  } else {
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  }

  ctx.restore();
}

function drawFacecamPip(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  fc: FacecamConfig;
  source: CanvasImageSource;
  srcW: number;
  srcH: number;
  isSameVideoCrop: boolean;
  gradeFilter: string;
}) {
  const { ctx, width, height, fc, source, srcW, srcH, isSameVideoCrop, gradeFilter } = params;
  const scale = Math.max(0.18, Math.min(0.54, fc.pipScale || 0.34));
  const pipW = Math.round(width * scale);
  const pipH = fc.layout === 'pip_circle' ? pipW : Math.round(pipW * 1.22);
  const cx = Math.max(pipW / 2 + 12, Math.min(width - pipW / 2 - 12, width * (fc.pipX ?? 0.78)));
  const cy = Math.max(pipH / 2 + 12, Math.min(height - pipH / 2 - 12, height * (fc.pipY ?? 0.24)));
  const px = Math.round(cx - pipW / 2);
  const py = Math.round(cy - pipH / 2);
  const radius = fc.layout === 'pip_circle' ? pipW / 2 : Math.round(pipW * 0.14);

  // Drop shadow behind PIP
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = Math.round(width * 0.04);
  ctx.fillStyle = '#090B0F';
  ctx.beginPath();
  if (fc.layout === 'pip_circle') {
    ctx.arc(cx, cy, pipW / 2, 0, Math.PI * 2);
  } else {
    ctx.roundRect(px, py, pipW, pipH, radius);
  }
  ctx.fill();
  ctx.restore();

  // Clipped facecam video
  ctx.save();
  ctx.beginPath();
  if (fc.layout === 'pip_circle') {
    ctx.arc(cx, cy, pipW / 2, 0, Math.PI * 2);
  } else {
    ctx.roundRect(px, py, pipW, pipH, radius);
  }
  ctx.clip();

  if (fc.mirror) {
    ctx.translate(px + pipW, py);
    ctx.scale(-1, 1);
    ctx.translate(-px, -py);
  }
  ctx.filter = gradeFilter;
  const fx = isSameVideoCrop ? fc.cropX : 0.5;
  const fy = isSameVideoCrop ? fc.cropY : 0.5;
  const fz = isSameVideoCrop ? fc.cropZoom : Math.max(1, Math.min(2.4, fc.cropZoom * 0.6));
  drawCroppedMedia(ctx, source, srcW, srcH, pipW, pipH, fx, fy, fz, px, py);
  ctx.restore();

  // Colored creator ring / border
  ctx.save();
  ctx.strokeStyle = fc.borderHex || '#E11D48';
  ctx.lineWidth = Math.max(3, Math.round(width * 0.0065));
  ctx.beginPath();
  if (fc.layout === 'pip_circle') {
    ctx.arc(cx, cy, pipW / 2, 0, Math.PI * 2);
  } else {
    ctx.roundRect(px, py, pipW, pipH, radius);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCustomTextOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  overlay: TimelineTextOverlay,
  ageSec: number
) {
  const text = (overlay.text || '').trim();
  if (!text) return;
  const popScale = ageSec < 0.14 ? 0.85 + (ageSec / 0.14) * 0.2 : Math.max(1, 1.05 - (ageSec - 0.14) * 0.25);
  const centerY = height * Math.max(0.12, Math.min(0.86, overlay.yPercent ?? 0.34));
  const fontSize = Math.round(width * (overlay.style === 'bold_impact' ? 0.064 : 0.048));

  ctx.save();
  ctx.translate(width / 2, centerY);
  ctx.scale(popScale, popScale);
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const display = overlay.style === 'bold_impact' ? text.toUpperCase() : text;
  const textW = Math.min(width * 0.84, ctx.measureText(display).width);

  if (overlay.style === 'hook_pill') {
    const padX = Math.round(width * 0.055);
    const padY = Math.round(fontSize * 0.42);
    ctx.fillStyle = '#E11D48';
    ctx.beginPath();
    ctx.roundRect(-textW / 2 - padX, -fontSize / 2 - padY, textW + padX * 2, fontSize + padY * 2, 14);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(display, 0, 0, width * 0.82);
  } else if (overlay.style === 'neon_label') {
    const padX = Math.round(width * 0.05);
    const padY = Math.round(fontSize * 0.38);
    ctx.fillStyle = 'rgba(9, 11, 15, 0.86)';
    ctx.beginPath();
    ctx.roundRect(-textW / 2 - padX, -fontSize / 2 - padY, textW + padX * 2, fontSize + padY * 2, 12);
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = Math.max(2, Math.round(width * 0.004));
    ctx.stroke();
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(display, 0, 0, width * 0.82);
  } else {
    ctx.lineWidth = Math.max(6, Math.round(fontSize * 0.18));
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#04060A';
    ctx.strokeText(display, 0, 0, width * 0.86);
    ctx.fillStyle = '#FACC15';
    ctx.fillText(display, 0, 0, width * 0.86);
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
  focalY: number,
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
  const maxOffsetY = Math.max(0, srcH - cropH);
  const sx = maxOffsetX * Math.max(0, Math.min(1, focalX));
  const sy = maxOffsetY * Math.max(0, Math.min(1, focalY));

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

  ctx.fillStyle = 'rgba(11, 15, 23, 0.86)';
  ctx.beginPath();
  ctx.roundRect(boxX, topY, boxW, boxH, Math.round(width * 0.024));
  ctx.fill();

  ctx.strokeStyle = 'rgba(225, 29, 72, 0.65)';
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
    ctx.fillStyle = i % 3 === 0 ? 'rgba(225, 29, 72, 0.88)' : 'rgba(248, 250, 252, 0.45)';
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
    totalW =
      widths.reduce((sum, w) => sum + w, 0) + spaceW * ratio * Math.max(0, displayWords.length - 1);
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
        style === 'beast_pop' ? 1.18 - Math.min(0.08, wordAge * 0.45) : 1.12;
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
      ctx.fillStyle = '#E11D48';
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
      ctx.shadowColor = isActive ? '#E11D48' : 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = isActive ? 22 : 10;
      ctx.fillStyle = isActive ? '#FB7185' : '#F8FAFC';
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
  facecamVideoUrl?: string;
  customAudioBlob?: Blob;
  voiceoverBlob?: Blob;
  resolution: '1080p' | '720p';
  showWatermark?: boolean;
  onProgress: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; extension: string }> {
  const {
    clip,
    localVideoUrl,
    facecamVideoUrl,
    customAudioBlob,
    voiceoverBlob,
    resolution,
    showWatermark = false,
    onProgress,
    signal,
  } = params;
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

  // Prepare optional uploaded main video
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

  // Prepare optional uploaded/recorded Creator Facecam video
  let facecamEl: HTMLVideoElement | null = null;
  if (clip.facecam?.enabled && facecamVideoUrl) {
    facecamEl = document.createElement('video');
    facecamEl.src = facecamVideoUrl;
    facecamEl.muted = (clip.facecam.volume ?? 0.8) <= 0.01;
    facecamEl.volume = Math.max(0, Math.min(1, clip.facecam.volume ?? 0.8));
    facecamEl.playbackRate = speed;
    facecamEl.crossOrigin = 'anonymous';
    facecamEl.playsInline = true;
    await new Promise<void>((resolve) => {
      if (!facecamEl) return resolve();
      facecamEl.onloadedmetadata = () => {
        if (facecamEl) {
          facecamEl.currentTime = Math.min(
            Math.max(0, clip.facecam?.startOffsetSec || 0),
            Math.max(0, facecamEl.duration - 1)
          );
        }
        resolve();
      };
      facecamEl.onerror = () => resolve();
    });
  }

  // Dedicated beat engine instance whose AudioContext + MediaStreamAudioDestinationNode serves as unified audio mix bus
  const exportBeat = new StudioBeatEngine();
  const mixCtx = await exportBeat.unlockAndResume();
  const mixDest = exportBeat.getMixDestination();

  // Optional AI Voiceover WAV routed into unified mix bus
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
      voiceGain.gain.value = Math.max(0, Math.min(1.25, clip.voiceVolume));
      voiceSourceNode.connect(voiceGain);
      voiceGain.connect(mixDest);
    } catch {
      voiceSourceNode = null;
    }
  }

  // Optional user-uploaded Custom Music Track (MP3/WAV) routed into unified mix bus
  let customAudioNode: AudioBufferSourceNode | null = null;
  if (customAudioBlob && clip.musicVolume > 0.01 && mixDest) {
    try {
      const audioBuf = await customAudioBlob.arrayBuffer();
      const decoded = await mixCtx.decodeAudioData(audioBuf.slice(0));
      customAudioNode = mixCtx.createBufferSource();
      customAudioNode.buffer = decoded;
      customAudioNode.loop = true;
      const musicGain = mixCtx.createGain();
      const shouldDuck = Boolean(clip.autoDucking ?? true) && (hasActiveVoiceover || Boolean(videoEl && audioMode === 'original_voice'));
      musicGain.gain.value = Math.max(0, Math.min(1, clip.musicVolume)) * (shouldDuck ? 0.58 : 1);
      customAudioNode.connect(musicGain);
      musicGain.connect(mixDest);
    } catch {
      customAudioNode = null;
    }
  }

  // Optional uploaded main video audio routed into unified mix bus
  if (videoEl && audioMode === 'original_voice' && mixDest) {
    try {
      const videoAudioNode = mixCtx.createMediaElementSource(videoEl);
      const vidGain = mixCtx.createGain();
      vidGain.gain.value = Math.max(0, Math.min(1.2, clip.voiceVolume));
      videoAudioNode.connect(vidGain);
      vidGain.connect(mixDest);
    } catch {
      // Ignore if video has no audio track
    }
  }

  // Optional Facecam reaction audio routed into unified mix bus
  if (facecamEl && (clip.facecam?.volume ?? 0.8) > 0.01 && mixDest) {
    try {
      const fcAudioNode = mixCtx.createMediaElementSource(facecamEl);
      const fcGain = mixCtx.createGain();
      fcGain.gain.value = Math.max(0, Math.min(1.2, clip.facecam?.volume ?? 0.8));
      fcAudioNode.connect(fcGain);
      fcGain.connect(mixDest);
    } catch {
      // Ignore if facecam has no audio track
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
  const preferredMime = MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E01E,mp4a.40.2')
    ? 'video/mp4;codecs=avc1.42E01E,mp4a.40.2'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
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
      if (customAudioNode) {
        try {
          customAudioNode.stop();
        } catch {
          // already stopped
        }
      }
      if (videoEl) {
        videoEl.pause();
        videoEl.src = '';
      }
      if (facecamEl) {
        facecamEl.pause();
        facecamEl.src = '';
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
    const sfxVol = clip.sfxVolume ?? 0.72;
    exportBeat.setSfxVolume(sfxVol);

    if (customAudioNode) {
      const offset = Math.max(0, clip.musicOffsetSec || 0);
      customAudioNode.start(mixCtx.currentTime, offset % Math.max(1, customAudioNode.buffer?.duration || 1));
    } else if (clip.musicVolume > 0.01) {
      exportBeat.start(clip.musicTrackId, clip.musicVolume, shouldDuckMusic);
    }

    if (sfxPack !== 'off' && sfxVol > 0.01) {
      exportBeat.playSfx(
        sfxPack === 'cinematic_whoosh' ? 'riser' : sfxPack === 'creator_pops' ? 'ding' : 'boom'
      );
    }
    if (voiceSourceNode) {
      voiceSourceNode.start(mixCtx.currentTime);
    }
    if (videoEl) {
      void videoEl.play().catch(() => {});
    }
    if (facecamEl) {
      void facecamEl.play().catch(() => {});
    }

    let lastZoomCycle = 0;
    const firedCaptionIndexes = new Set<number>();
    const firedSfxIds = new Set<string>();

    const renderTick = () => {
      if (finished) return;
      const realElapsed = (performance.now() - startedAt) / 1000;
      const timelineElapsed = realElapsed * speed;
      const pct = Math.min(100, Math.round((realElapsed / exportDuration) * 100));
      onProgress(pct);

      // Fire user-placed Timeline SFX Events
      if (Array.isArray(clip.sfxEvents) && clip.sfxEvents.length > 0) {
        for (const ev of clip.sfxEvents) {
          if (!firedSfxIds.has(ev.id) && timelineElapsed >= ev.timeSec && timelineElapsed <= ev.timeSec + 0.16) {
            firedSfxIds.add(ev.id);
            exportBeat.playSfx(ev.sfx, Math.max(0.1, Math.min(1, ev.volume ?? sfxVol)));
          }
        }
      }

      // Trigger automatic SFX Pack cues on dynamic cuts & emphasis caption hits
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
        facecamVideoEl: facecamEl,
        backdropImg,
        safeZone: 'none',
        hasVoiceover: hasActiveVoiceover,
        showWatermark,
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
