/**
 * Client-side audio helpers for:
 * 1) Extracting compact 16kHz mono WAV audio from an uploaded MP4/MOV/WebM file
 *    so Gemini 3.5 Transcribe can generate real speech-aligned viral cuts.
 * 2) Decoding unary WAV base64 audio from Gemini 3.8 Flash Lite TTS and measuring
 *    exact spoken duration for tight word-by-word caption synchronization.
 */

function writeAsciiString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeMono16BitWav(samples: Float32Array, sampleRate: number): Blob {
  const byteLength = 44 + samples.length * 2;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);

  writeAsciiString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAsciiString(view, 8, 'WAVE');
  writeAsciiString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAsciiString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export async function extractCompactAudioFromVideoFile(
  file: File,
  maxSeconds = 120
): Promise<{ blob: Blob; mimeType: string; durationSec: number } | null> {
  // Guard huge local video files (> 120MB) from exhausting browser RAM during ArrayBuffer decode
  if (file.size > 120 * 1024 * 1024) {
    return null;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  try {
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const fullDuration = decoded.duration;
    const targetDuration = Math.min(fullDuration, maxSeconds);
    const targetSampleRate = 16000;
    const frameCount = Math.max(1, Math.floor(targetDuration * targetSampleRate));

    const offline = new OfflineAudioContext(1, frameCount, targetSampleRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0, 0, targetDuration);

    const rendered = await offline.startRendering();
    const monoSamples = rendered.getChannelData(0);
    const wavBlob = encodeMono16BitWav(monoSamples, targetSampleRate);

    return {
      blob: wavBlob,
      mimeType: 'audio/wav',
      durationSec: Math.round(fullDuration),
    };
  } catch {
    return null;
  } finally {
    void ctx.close().catch(() => {});
  }
}

export async function decodeBase64WavWithDuration(
  base64: string,
  mimeType = 'audio/wav'
): Promise<{ blob: Blob; blobUrl: string; durationSec: number }> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);

  let durationSec = 18;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
      if (Number.isFinite(decoded.duration) && decoded.duration > 0.5) {
        durationSec = Number(decoded.duration.toFixed(2));
      }
    } finally {
      void ctx.close().catch(() => {});
    }
  } catch {
    // Fallback to WAV header byte-length estimation (24kHz mono 16-bit = 48000 bytes/sec)
    if (bytes.length > 44) {
      durationSec = Math.max(2, Number(((bytes.length - 44) / 48000).toFixed(2)));
    }
  }

  return { blob, blobUrl, durationSec };
}
