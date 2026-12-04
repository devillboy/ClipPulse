import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Video,
  Square,
  Circle,
  FlipHorizontal2,
  SplitSquareVertical,
  Trash2,
  Volume2,
  Crop,
  AlertCircle,
} from 'lucide-react';
import type { FacecamConfig, FacecamLayoutOption, FacecamSourceMode } from '../types';
import { DEFAULT_FACECAM_CONFIG } from '../lib/canvasRenderer';

interface FacecamStudioPanelProps {
  facecam: FacecamConfig;
  facecamVideoUrl: string | null;
  facecamVideoName: string | null;
  hasLocalMainVideo: boolean;
  onChangeFacecam: (next: FacecamConfig) => void;
  onAttachFacecamFile: (file: File) => void;
  onRecordedFacecamBlob: (blob: Blob) => void;
  onClearFacecamVideo: () => void;
  onStartMainPlaybackForReaction?: () => void;
  onStopMainPlaybackForReaction?: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const BORDER_SWATCHES = [
  { hex: '#E11D48', label: 'Crimson' },
  { hex: '#FAFAFA', label: 'White' },
  { hex: '#38BDF8', label: 'Sky' },
  { hex: '#22C55E', label: 'Emerald' },
  { hex: '#FACC15', label: 'Gold' },
  { hex: '#A855F7', label: 'Violet' },
];

const CROP_PRESETS = [
  { label: 'Bottom-Right Cam', cropX: 0.9, cropY: 0.85, cropZoom: 2.3 },
  { label: 'Bottom-Left Cam', cropX: 0.1, cropY: 0.85, cropZoom: 2.3 },
  { label: 'Top-Right Cam', cropX: 0.9, cropY: 0.15, cropZoom: 2.3 },
  { label: 'Podcast Left', cropX: 0.22, cropY: 0.45, cropZoom: 1.7 },
  { label: 'Podcast Right', cropX: 0.78, cropY: 0.45, cropZoom: 1.7 },
];

export const FacecamStudioPanel: React.FC<FacecamStudioPanelProps> = ({
  facecam,
  facecamVideoUrl,
  facecamVideoName,
  hasLocalMainVideo,
  onChangeFacecam,
  onAttachFacecamFile,
  onRecordedFacecamBlob,
  onClearFacecamVideo,
  onStartMainPlaybackForReaction,
  onStopMainPlaybackForReaction,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const liveCamVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);

  const [cameraActive, setCameraActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const fc: FacecamConfig = { ...DEFAULT_FACECAM_CONFIG, ...facecam };

  const patch = (partial: Partial<FacecamConfig>) => {
    onChangeFacecam({ ...fc, ...partial });
  };

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const stopCameraStream = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setCameraActive(false);
    setIsRecording(false);
    setRecordSeconds(0);
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  const handleOpenWebcam = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Your browser does not support webcam recording here. Upload a Facecam MP4/MOV instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 720 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: true,
      });
      mediaStreamRef.current = stream;
      setCameraActive(true);
      patch({ enabled: true, sourceMode: 'upload_or_record' });
      window.setTimeout(() => {
        if (liveCamVideoRef.current) {
          liveCamVideoRef.current.srcObject = stream;
          void liveCamVideoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError(
        'Camera permission was denied or no webcam was found. Allow camera access or upload a creator facecam video.'
      );
    }
  };

  const handleStartRecording = () => {
    const stream = mediaStreamRef.current;
    if (!stream) return;
    recordedChunksRef.current = [];
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';

    try {
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: mime.split(';')[0] });
        if (blob.size > 0) {
          onRecordedFacecamBlob(blob);
          patch({ enabled: true, sourceMode: 'upload_or_record', mirror: true });
          onNotify('Facecam reaction recorded and added to Track 2!', 'success');
        }
        onStopMainPlaybackForReaction?.();
      };
      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecordSeconds(0);
      setIsRecording(true);
      onStartMainPlaybackForReaction?.();
    } catch {
      setCameraError('Could not start webcam recorder on this browser.');
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  return (
    <div className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onAttachFacecamFile(f);
            patch({ enabled: true, sourceMode: 'upload_or_record' });
          }
          e.target.value = '';
        }}
      />

      {/* Enable Facecam Header */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#222733]">
        <div>
          <h3 className="text-sm font-semibold text-white">Creator Facecam & Dual-Cam</h3>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Add a creator reaction cam, split-screen streamer facecam, or record yourself live.
          </p>
        </div>
        <button
          type="button"
          onClick={() => patch({ enabled: !fc.enabled })}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            fc.enabled
              ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-300'
              : 'bg-[#090B0F] border border-[#222733] text-[#94A3B8] hover:text-white'
          }`}
        >
          {fc.enabled ? 'Facecam ON' : 'Enable Facecam'}
        </button>
      </div>

      {/* Step 1: Choose Source Mode */}
      <div className="space-y-2.5">
        <div className="text-xs font-medium text-[#CBD5E1]">1. Facecam Source</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {(
            [
              {
                id: 'crop_same_video',
                title: 'Dual-Cam Crop (Same Video)',
                hint: 'Crop streamer webcam or 2nd podcast speaker directly from the source video',
                icon: Crop,
              },
              {
                id: 'upload_or_record',
                title: 'Upload / Record Facecam',
                hint: 'Attach any creator reaction MP4 or record live from your webcam',
                icon: Camera,
              },
            ] as Array<{
              id: FacecamSourceMode;
              title: string;
              hint: string;
              icon: React.ComponentType<{ className?: string }>;
            }>
          ).map((opt) => {
            const Icon = opt.icon;
            const active = fc.enabled && fc.sourceMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => patch({ enabled: true, sourceMode: opt.id })}
                className={`p-3 rounded-lg border text-left transition-colors space-y-1 ${
                  active
                    ? 'bg-[#E11D48]/12 border-[#E11D48]/60 text-white'
                    : 'bg-[#090B0F] border-[#222733] text-[#CBD5E1] hover:border-[#343C4E]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#E11D48]' : 'text-[#94A3B8]'}`} />
                  <span>{opt.title}</span>
                </div>
                <p className="text-[11px] text-[#94A3B8] leading-snug">{opt.hint}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Source Action Area */}
      {fc.sourceMode === 'upload_or_record' ? (
        <div className="space-y-3 p-3.5 rounded-lg bg-[#090B0F] border border-[#222733]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{facecamVideoUrl ? 'Replace Facecam Video' : 'Upload Creator Video'}</span>
            </button>

            {!cameraActive ? (
              <button
                type="button"
                onClick={handleOpenWebcam}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#222733] bg-[#11141B] hover:border-[#E11D48]/60 text-xs font-medium text-white transition-colors whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 text-[#E11D48]" />
                <span>Open Live Webcam</span>
              </button>
            ) : (
              <>
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#E11D48] hover:bg-[#F43F5E] text-white text-xs font-semibold whitespace-nowrap"
                  >
                    <Circle className="w-3.5 h-3.5 fill-current" />
                    <span>Record Reaction</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStopRecording}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#090B0F] text-xs font-semibold font-mono tabular-nums whitespace-nowrap"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop ({recordSeconds}s)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={stopCameraStream}
                  className="px-2.5 py-2 rounded-lg text-xs text-[#94A3B8] hover:text-white"
                >
                  Close Cam
                </button>
              </>
            )}
          </div>

          {cameraError && (
            <div className="flex items-start gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg p-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{cameraError}</span>
            </div>
          )}

          {cameraActive && (
            <div className="relative rounded-lg overflow-hidden border border-[#222733] aspect-video bg-black">
              <video
                ref={liveCamVideoRef}
                muted
                playsInline
                className="w-full h-full object-cover scale-x-[-1]"
              />
              {isRecording && (
                <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#E11D48] text-[11px] font-mono font-semibold text-white">
                  REC {recordSeconds}s
                </div>
              )}
            </div>
          )}

          {facecamVideoUrl && (
            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex items-center gap-2 text-emerald-300 min-w-0">
                <Video className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{facecamVideoName || 'Creator Facecam Ready'}</span>
              </div>
              <button
                type="button"
                onClick={onClearFacecamVideo}
                className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3 p-3.5 rounded-lg bg-[#090B0F] border border-[#222733]">
          <div className="text-xs text-[#94A3B8]">
            {hasLocalMainVideo
              ? 'Select where the creator facecam sits in your original landscape video:'
              : 'Tip: Works best with uploaded MP4/MOV or live YouTube split framing. Pick a facecam corner preset:'}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CROP_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() =>
                  patch({
                    enabled: true,
                    sourceMode: 'crop_same_video',
                    cropX: p.cropX,
                    cropY: p.cropY,
                    cropZoom: p.cropZoom,
                  })
                }
                className="px-2.5 py-1.5 rounded-md border border-[#222733] bg-[#11141B] hover:border-[#E11D48]/60 text-[11px] text-[#CBD5E1] hover:text-white transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <label className="space-y-1 text-[11px] text-[#94A3B8]">
              <div className="flex justify-between font-mono tabular-nums">
                <span>Cam Pan X</span>
                <span className="text-white">{Math.round(fc.cropX * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={fc.cropX}
                onChange={(e) => patch({ cropX: Number(e.target.value) })}
                className="w-full accent-[#E11D48]"
              />
            </label>
            <label className="space-y-1 text-[11px] text-[#94A3B8]">
              <div className="flex justify-between font-mono tabular-nums">
                <span>Cam Pan Y</span>
                <span className="text-white">{Math.round(fc.cropY * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={fc.cropY}
                onChange={(e) => patch({ cropY: Number(e.target.value) })}
                className="w-full accent-[#E11D48]"
              />
            </label>
            <label className="space-y-1 text-[11px] text-[#94A3B8]">
              <div className="flex justify-between font-mono tabular-nums">
                <span>Cam Zoom</span>
                <span className="text-white">{fc.cropZoom.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={1}
                max={3.2}
                step={0.1}
                value={fc.cropZoom}
                onChange={(e) => patch({ cropZoom: Number(e.target.value) })}
                className="w-full accent-[#E11D48]"
              />
            </label>
          </div>
        </div>
      )}

      {/* Step 2: Facecam Layout */}
      <div className="space-y-2">
        <div className="text-xs font-medium text-[#CBD5E1]">2. Facecam Layout Style</div>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: 'split_bottom', label: 'Split 50/50 · Cam Bottom' },
              { id: 'split_top', label: 'Split 50/50 · Cam Top' },
              { id: 'pip_circle', label: 'Circle Reaction PIP' },
              { id: 'pip_card', label: 'Rounded Card PIP' },
            ] as Array<{ id: FacecamLayoutOption; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => patch({ enabled: true, layout: opt.id })}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                fc.layout === opt.id && fc.enabled
                  ? 'bg-[#E11D48]/15 border-[#E11D48]/60 text-white'
                  : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
              }`}
            >
              <SplitSquareVertical className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{opt.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Step 3: PIP Position & Size (when Circle or Card PIP selected) */}
      {(fc.layout === 'pip_circle' || fc.layout === 'pip_card') && (
        <div className="space-y-3 p-3.5 rounded-lg bg-[#090B0F] border border-[#222733]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#CBD5E1]">PIP Position & Size</span>
            <div className="flex items-center gap-1">
              {[
                { label: 'TL', x: 0.22, y: 0.22 },
                { label: 'TR', x: 0.78, y: 0.22 },
                { label: 'BL', x: 0.22, y: 0.76 },
                { label: 'BR', x: 0.78, y: 0.76 },
              ].map((corner) => (
                <button
                  key={corner.label}
                  type="button"
                  onClick={() => patch({ pipX: corner.x, pipY: corner.y })}
                  className="px-2 py-0.5 text-[10px] font-mono rounded bg-[#161B26] hover:bg-[#1E2534] text-[#CBD5E1]"
                >
                  {corner.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="space-y-1 text-[11px] text-[#94A3B8]">
              <div className="flex justify-between font-mono tabular-nums">
                <span>Pos X</span>
                <span className="text-white">{Math.round(fc.pipX * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.14}
                max={0.86}
                step={0.02}
                value={fc.pipX}
                onChange={(e) => patch({ pipX: Number(e.target.value) })}
                className="w-full accent-[#E11D48]"
              />
            </label>
            <label className="space-y-1 text-[11px] text-[#94A3B8]">
              <div className="flex justify-between font-mono tabular-nums">
                <span>Pos Y</span>
                <span className="text-white">{Math.round(fc.pipY * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.14}
                max={0.86}
                step={0.02}
                value={fc.pipY}
                onChange={(e) => patch({ pipY: Number(e.target.value) })}
                className="w-full accent-[#E11D48]"
              />
            </label>
            <label className="space-y-1 text-[11px] text-[#94A3B8]">
              <div className="flex justify-between font-mono tabular-nums">
                <span>Size</span>
                <span className="text-white">{Math.round(fc.pipScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={0.52}
                step={0.02}
                value={fc.pipScale}
                onChange={(e) => patch({ pipScale: Number(e.target.value) })}
                className="w-full accent-[#E11D48]"
              />
            </label>
          </div>
        </div>
      )}

      {/* Step 4: Mirror, Border Ring Color, Facecam Audio Volume */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3 rounded-lg bg-[#090B0F] border border-[#222733] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#CBD5E1]">Border Accent</span>
            <button
              type="button"
              onClick={() => patch({ mirror: !fc.mirror })}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium ${
                fc.mirror ? 'bg-[#E11D48]/20 text-[#FDA4AF]' : 'bg-[#161B26] text-[#94A3B8]'
              }`}
            >
              <FlipHorizontal2 className="w-3 h-3" />
              <span>{fc.mirror ? 'Mirrored' : 'Mirror'}</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            {BORDER_SWATCHES.map((s) => (
              <button
                key={s.hex}
                type="button"
                title={s.label}
                onClick={() => patch({ borderHex: s.hex })}
                className={`w-6 h-6 rounded-full border-2 transition-transform ${
                  fc.borderHex === s.hex ? 'border-white scale-110' : 'border-transparent'
                }`}
                style={{ backgroundColor: s.hex }}
              />
            ))}
          </div>
        </div>

        <div className="p-3 rounded-lg bg-[#090B0F] border border-[#222733] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
              <Volume2 className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span>Facecam Audio</span>
            </span>
            <span className="font-mono tabular-nums text-white">{Math.round(fc.volume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={fc.volume}
            onChange={(e) => patch({ volume: Number(e.target.value) })}
            className="w-full accent-[#E11D48]"
          />
          <div className="flex items-center justify-between text-[11px] text-[#64748B]">
            <span>Sync Start Offset</span>
            <input
              type="number"
              min={0}
              max={600}
              step={0.5}
              value={fc.startOffsetSec}
              onChange={(e) => patch({ startOffsetSec: Math.max(0, Number(e.target.value) || 0) })}
              className="w-16 px-1.5 py-0.5 rounded bg-[#11141B] border border-[#222733] text-white font-mono text-right"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
