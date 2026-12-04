export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to read audio recording."));
    reader.readAsDataURL(blob);
  });
}

export function base64ToObjectUrl(base64: string, mimeType = "audio/wav"): string {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

/**
 * Downsamples Float32 PCM audio to 16kHz mono and wraps it in a clean RIFF WAV Blob.
 * Works identically across Chrome, Safari, Firefox, mobile browsers, and iframes.
 */
export function encodeMonoWav16k(
  chunks: Float32Array[],
  inputSampleRate: number
): Blob {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;

  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  let samples: Float32Array;
  if (inputSampleRate === targetRate) {
    samples = merged;
  } else {
    const ratio = inputSampleRate / targetRate;
    const outLen = Math.max(1, Math.round(merged.length / ratio));
    samples = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const srcIdx = Math.min(merged.length - 1, Math.floor(i * ratio));
      samples[i] = merged[srcIdx];
    }
  }

  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeStr = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM header length
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, "data");
  view.setUint32(40, dataByteLength, true);

  let writeOffset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(
      writeOffset,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true
    );
    writeOffset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

// 1-sample silent WAV data URL used to unlock HTMLAudioElement inside user tap gestures
const SILENT_WAV_DATA_URL =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

/**
 * Persistent audio element wrapper that unlocks autoplay on first user click
 * so async Pidgin audio replies play aloud automatically without being blocked.
 */
export class UnlockedVoicePlayer {
  public readonly element: HTMLAudioElement;
  private unlocked = false;
  private currentObjectUrl: string | null = null;

  constructor() {
    this.element = new Audio();
    this.element.preload = "auto";
  }

  unlock(): void {
    if (this.unlocked) return;
    try {
      this.element.src = SILENT_WAV_DATA_URL;
      const p = this.element.play();
      if (p) {
        p.then(() => {
          this.element.pause();
          this.element.currentTime = 0;
          this.unlocked = true;
        }).catch(() => {});
      }
    } catch {
      // Ignore if blocked before gesture
    }
  }

  loadObjectUrl(url: string, owned: boolean, playbackRate: number): void {
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
    if (owned) {
      this.currentObjectUrl = url;
    }
    this.element.src = url;
    this.element.playbackRate = playbackRate;
    this.element.load();
  }

  async play(playbackRate: number): Promise<boolean> {
    this.element.playbackRate = playbackRate;
    try {
      await this.element.play();
      this.unlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  pause(): void {
    this.element.pause();
  }

  destroy(): void {
    this.element.pause();
    this.element.src = "";
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
  }
}

/**
 * Compresses a camera/gallery photo to <= 1024px JPEG so roadside 3G uploads stay fast.
 */
export function compressImageFile(
  file: File,
  maxDimension = 1024,
  quality = 0.8
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("Could not prepare photo.");
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
        URL.revokeObjectURL(objectUrl);
        resolve({
          base64,
          mimeType: "image/jpeg",
          previewUrl: dataUrl,
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not load selected photo."));
    };
    img.src = objectUrl;
  });
}

/**
 * Encodes Float32 PCM samples (-1..1) into Base64 16-bit signed little-endian PCM for Gemini Live API.
 */
export function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Decodes Base64 16-bit signed little-endian PCM (24kHz) into Float32Array for Web Audio playback.
 */
export function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLen / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

/**
 * Gapless 24kHz PCM chunk scheduler for Gemini Live API audio output.
 */
export class LivePcmPlayer {
  private ctx: AudioContext;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private onSpeakingChange?: (speaking: boolean) => void;

  constructor(onSpeakingChange?: (speaking: boolean) => void) {
    this.ctx = new AudioContext({ sampleRate: 24000 });
    this.onSpeakingChange = onSpeakingChange;
  }

  async resume(): Promise<void> {
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
  }

  enqueue(base64Pcm: string): void {
    const samples = pcm16Base64ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const buffer = this.ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.ctx.destination);

    const now = this.ctx.currentTime;
    if (this.nextStartTime < now) {
      this.nextStartTime = now + 0.02;
    }

    source.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;
    this.activeSources.add(source);
    this.onSpeakingChange?.(true);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.onSpeakingChange?.(false);
      }
    };
  }

  interrupt(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped nodes
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.onSpeakingChange?.(false);
  }

  close(): void {
    this.interrupt();
    this.ctx.close().catch(() => {});
  }
}
