import { AudioTrack } from '../types/editor';
import {
  AudioPacketStream,
  ContainerInspection,
  demuxMp4AudioOnly,
  demuxMp4AudioPackets,
  demuxWebmOrMkvAudioPackets,
  inspectContainerFromSource,
} from './mediaDemuxer';

export type AudioExtractErrorCode = 'no-audio' | 'unsupported' | 'decode-failed' | 'cancelled';

export class AudioExtractError extends Error {
  code: AudioExtractErrorCode;
  constructor(code: AudioExtractErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface ExtractedAudioResult {
  bufferId: string;
  audioUrl: string; // original-codec M4A/AAC blob URL when demuxed, or empty string for lazy WAV
  duration: number;
  waveform: number[];
  sampleRate: number;
  channels: number;
  codecLabel?: string;
}

// In-memory lossless AudioBuffer cache for zero-loss playback on iPhone & Android
const audioBufferCache = new Map<string, AudioBuffer>();
// Map imported asset ids / blob URLs -> original File so project videos use zero-RAM File.slice()
const mediaFileRegistry = new Map<string, File>();
let sharedAudioCtx: AudioContext | null = null;

export function registerMediaFile(key: string, file: File): void {
  if (!key) return;
  mediaFileRegistry.set(key, file);
}

export function unregisterMediaFile(key: string): void {
  if (!key) return;
  mediaFileRegistry.delete(key);
}

export function resolveRegisteredMediaFile(key: string | undefined): File | undefined {
  if (!key) return undefined;
  return mediaFileRegistry.get(key);
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export function getSharedAudioContext(): AudioContext | null {
  if (sharedAudioCtx) return sharedAudioCtx;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    sharedAudioCtx = new Ctor();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export async function resumeSharedAudioContext(): Promise<void> {
  const ctx = getSharedAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // ignore autoplay rejections until user gesture
    }
  }
}

export function getCachedAudioBuffer(bufferId: string): AudioBuffer | undefined {
  return audioBufferCache.get(bufferId);
}

export function releaseAudioBuffer(bufferId: string): void {
  audioBufferCache.delete(bufferId);
}

function yieldToUI(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new AudioExtractError('cancelled', 'تم إلغاء استخراج الصوت.');
  }
}

async function decodeAudioBufferSafe(
  ctx: AudioContext,
  arrayBuffer: ArrayBuffer
): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    const maybePromise = ctx.decodeAudioData(
      arrayBuffer,
      (buf) => resolve(buf),
      (err) => reject(err)
    );
    if (maybePromise && typeof (maybePromise as Promise<AudioBuffer>).catch === 'function') {
      (maybePromise as Promise<AudioBuffer>).then(resolve).catch(reject);
    }
  });
}

/**
 * Read a File into an ArrayBuffer with chunked progress reporting for large mobile videos.
 */
async function readFileWithProgress(
  file: File,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  throwIfAborted(signal);
  if (file.size <= 12 * 1024 * 1024) {
    onProgress?.(25);
    const buf = await file.arrayBuffer();
    throwIfAborted(signal);
    onProgress?.(46);
    return buf;
  }

  const chunkSize = 4 * 1024 * 1024;
  const total = file.size;
  const combined = new Uint8Array(total);
  let offset = 0;
  while (offset < total) {
    throwIfAborted(signal);
    const end = Math.min(total, offset + chunkSize);
    const sliceBuf = await file.slice(offset, end).arrayBuffer();
    combined.set(new Uint8Array(sliceBuf), offset);
    offset = end;
    onProgress?.(Math.min(46, 10 + Math.round((offset / total) * 36)));
    await yieldToUI();
  }
  return combined.buffer;
}

/**
 * Fetch a media URL with streaming byte-level progress.
 */
async function fetchUrlWithProgress(
  url: string,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const contentLength = Number(response.headers.get('content-length') || '0');
  const reader = response.body?.getReader();
  if (!reader) {
    onProgress?.(24);
    const buf = await response.arrayBuffer();
    throwIfAborted(signal);
    onProgress?.(46);
    return buf;
  }

  const chunks: Uint8Array[] = [];
  let loaded = 0;
  while (true) {
    throwIfAborted(signal);
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      if (contentLength > 0) {
        onProgress?.(Math.min(46, 8 + Math.round((loaded / contentLength) * 38)));
      } else {
        onProgress?.(Math.min(42, 10 + Math.round((loaded / (1024 * 1024)) * 3)));
      }
    }
  }

  const combined = new Uint8Array(loaded);
  let pos = 0;
  for (const chunk of chunks) {
    combined.set(chunk, pos);
    pos += chunk.byteLength;
  }
  onProgress?.(46);
  return combined.buffer;
}

/**
 * Fast single-pass, time-sliced waveform peak extraction + silence detection.
 */
export async function computeWaveformPeaksAsync(
  buffer: AudioBuffer,
  bucketCount = 220,
  signal?: AbortSignal
): Promise<{ peaks: number[]; hasSignal: boolean }> {
  const totalFrames = buffer.length;
  if (totalFrames === 0) {
    return { peaks: new Array(bucketCount).fill(0), hasSignal: false };
  }

  const count = Math.max(32, Math.min(bucketCount, totalFrames));
  const channels = buffer.numberOfChannels;
  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    channelData.push(buffer.getChannelData(c));
  }

  const blockSize = totalFrames / count;
  const rawPeaks = new Array<number>(count);
  let maxPeak = 0;
  let lastYield = performance.now();

  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * blockSize);
    const end = Math.min(totalFrames, Math.max(start + 1, Math.floor((i + 1) * blockSize)));
    const stride = Math.max(1, Math.floor((end - start) / 64));
    let peak = 0;
    for (let s = start; s < end; s += stride) {
      for (let c = 0; c < channels; c++) {
        const val = Math.abs(channelData[c][s]);
        if (val > peak) peak = val;
      }
    }
    rawPeaks[i] = peak;
    if (peak > maxPeak) maxPeak = peak;

    if (performance.now() - lastYield > 8) {
      throwIfAborted(signal);
      await yieldToUI();
      lastYield = performance.now();
    }
  }

  if (maxPeak <= 1e-5) {
    return { peaks: rawPeaks.map(() => 0), hasSignal: false };
  }

  return {
    peaks: rawPeaks.map((p) => Number(Math.min(1, p / maxPeak).toFixed(4))),
    hasSignal: true,
  };
}

// ---------------------------------------------------------------------------
// Pure-JS lossless PCM decoder for MOV/MP4/MKV uncompressed audio tracks
// (sowt, twos, lpcm, in24, in32, fl32, fl64, ulaw, alaw, A_PCM/*)
// ---------------------------------------------------------------------------
function ulawToFloat(uVal: number): number {
  const u = (~uVal) & 0xff;
  const sign = u & 0x80;
  const exp = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + 0x84) << exp;
  sample -= 0x84;
  return (sign ? -sample : sample) / 32768;
}

function alawToFloat(aVal: number): number {
  const a = aVal ^ 0x55;
  const sign = a & 0x80;
  const exp = (a >> 4) & 0x07;
  const mantissa = a & 0x0f;
  let sample = exp === 0 ? (mantissa << 4) + 8 : ((mantissa << 4) + 0x108) << (exp - 1);
  return (sign ? sample : -sample) / 32768;
}

async function decodePcmPacketStream(
  stream: AudioPacketStream,
  ctx: AudioContext,
  onProgress?: (label: string, pct: number) => void,
  signal?: AbortSignal
): Promise<AudioBuffer | null> {
  const encoding = stream.pcmEncoding;
  if (!encoding) return null;
  const channels = Math.max(1, Math.min(2, stream.channels || 1));
  const rawChannels = Math.max(1, stream.channels || 1);
  const sampleRate = Math.max(8000, Math.min(192000, stream.sampleRate || 48000));
  const bitDepth = stream.bitDepth || (encoding === 'fl64' ? 64 : encoding === 'fl32' || encoding === 'in32' ? 32 : encoding === 'in24' ? 24 : encoding === 'ulaw' || encoding === 'alaw' ? 8 : 16);
  const bytesPerSample = Math.max(1, Math.round(bitDepth / 8));
  const frameSize = bytesPerSample * rawChannels;
  const le = stream.isLittleEndian ?? (encoding === 'sowt');
  const isFloat = stream.isFloat ?? (encoding === 'fl32' || encoding === 'fl64');

  const chunksL: Float32Array[] = [];
  const chunksR: Float32Array[] = [];
  let totalFrames = 0;

  await stream.readPackets(async (batch, pct) => {
    throwIfAborted(signal);
    onProgress?.(`جارٍ فك تشفير الصوت الأصلي (${stream.codecLabel})...`, pct);
    for (const pkt of batch) {
      const data = pkt.data;
      const frames = Math.floor(data.byteLength / frameSize);
      if (frames <= 0) continue;
      const outL = new Float32Array(frames);
      const outR = channels > 1 ? new Float32Array(frames) : outL;
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

      for (let f = 0; f < frames; f++) {
        for (let c = 0; c < channels; c++) {
          const off = f * frameSize + c * bytesPerSample;
          let sample = 0;
          if (encoding === 'ulaw') {
            sample = ulawToFloat(data[off]);
          } else if (encoding === 'alaw') {
            sample = alawToFloat(data[off]);
          } else if (isFloat && bytesPerSample === 4) {
            sample = view.getFloat32(off, le);
          } else if (isFloat && bytesPerSample === 8) {
            sample = view.getFloat64(off, le);
          } else if (bytesPerSample === 1) {
            sample = (data[off] - 128) / 128;
          } else if (bytesPerSample === 2) {
            sample = view.getInt16(off, le) / 32768;
          } else if (bytesPerSample === 3) {
            const b0 = data[off];
            const b1 = data[off + 1];
            const b2 = data[off + 2];
            let v = le ? b0 | (b1 << 8) | (b2 << 16) : (b0 << 16) | (b1 << 8) | b2;
            if (v & 0x800000) v |= 0xff000000;
            sample = v / 8388608;
          } else if (bytesPerSample === 4) {
            sample = view.getInt32(off, le) / 2147483648;
          }
          if (c === 0) outL[f] = sample;
          else if (c === 1) outR[f] = sample;
        }
      }
      chunksL.push(outL);
      if (channels > 1) chunksR.push(outR);
      totalFrames += frames;
    }
    await yieldToUI();
  }, signal);

  if (totalFrames === 0) return null;
  const buf = ctx.createBuffer(channels, totalFrames, sampleRate);
  const dstL = buf.getChannelData(0);
  let pos = 0;
  for (const c of chunksL) {
    dstL.set(c, pos);
    pos += c.length;
  }
  if (channels > 1) {
    const dstR = buf.getChannelData(1);
    pos = 0;
    for (const c of chunksR) {
      dstR.set(c, pos);
      pos += c.length;
    }
  }
  return buf;
}

// ---------------------------------------------------------------------------
// Hardware WebCodecs AudioDecoder stage (Chrome/Android 94+, iOS Safari 16.4+)
// Zero-bundle, hardware-accelerated decoding for MP4/MOV/fMP4/WebM/MKV packets!
// ---------------------------------------------------------------------------
interface WebCodecsAudioData {
  numberOfChannels: number;
  numberOfFrames: number;
  sampleRate: number;
  copyTo(destination: BufferSource, options: { planeIndex: number; format?: string }): void;
  close(): void;
}

interface WebCodecsDecoderInstance {
  state: string;
  decodeQueueSize: number;
  configure(config: { codec: string; sampleRate: number; numberOfChannels: number; description?: Uint8Array }): void;
  decode(chunk: unknown): void;
  flush(): Promise<void>;
  close(): void;
}

interface WebCodecsCtor {
  isConfigSupported(config: {
    codec: string;
    sampleRate: number;
    numberOfChannels: number;
    description?: Uint8Array;
  }): Promise<{ supported: boolean }>;
  new (init: { output: (data: WebCodecsAudioData) => void; error: (err: unknown) => void }): WebCodecsDecoderInstance;
}

async function decodeWithWebCodecs(
  stream: AudioPacketStream,
  ctx: AudioContext,
  onProgress?: (label: string, pct: number) => void,
  signal?: AbortSignal
): Promise<AudioBuffer | null> {
  if (!stream.webCodec) return null;
  const g = globalThis as unknown as {
    AudioDecoder?: WebCodecsCtor;
    EncodedAudioChunk?: new (init: {
      type: 'key' | 'delta';
      timestamp: number;
      duration?: number;
      data: Uint8Array;
    }) => unknown;
  };
  const AudioDecoderCtor = g.AudioDecoder;
  const EncodedAudioChunkCtor = g.EncodedAudioChunk;
  if (!AudioDecoderCtor || !EncodedAudioChunkCtor) return null;

  const baseRate = Math.max(8000, Math.min(192000, stream.sampleRate || 48000));
  const baseChannels = Math.max(1, Math.min(8, stream.channels || 2));

  // Build candidate configs (some decoders require description, others prefer omitting it)
  const candidates: { codec: string; sampleRate: number; numberOfChannels: number; description?: Uint8Array }[] = [];
  if (stream.description && stream.description.byteLength > 0) {
    candidates.push({
      codec: stream.webCodec,
      sampleRate: baseRate,
      numberOfChannels: baseChannels,
      description: stream.description,
    });
  }
  candidates.push({
    codec: stream.webCodec,
    sampleRate: baseRate,
    numberOfChannels: baseChannels,
  });
  // Extra AAC profile fallbacks (AAC-LC / HE-AAC)
  if (stream.webCodec.startsWith('mp4a.40.') && stream.webCodec !== 'mp4a.40.2') {
    candidates.push({
      codec: 'mp4a.40.2',
      sampleRate: baseRate,
      numberOfChannels: baseChannels,
      description: stream.description,
    });
  }

  let selectedConfig: typeof candidates[0] | null = null;
  for (const cfg of candidates) {
    try {
      const res = await AudioDecoderCtor.isConfigSupported(cfg);
      if (res?.supported) {
        selectedConfig = cfg;
        break;
      }
    } catch {
      // try next candidate
    }
  }
  if (!selectedConfig) return null;

  throwIfAborted(signal);
  onProgress?.(`جارٍ فك تشفير الصوت (${stream.codecLabel}) بمحرك سريع...`, 20);

  const chunksL: Float32Array[] = [];
  const chunksR: Float32Array[] = [];
  let totalFrames = 0;
  let outRate = baseRate;
  let outChannels = Math.min(2, baseChannels);
  let fatalErr = false;

  const decoder = new AudioDecoderCtor({
    output(audioData) {
      try {
        const frames = audioData.numberOfFrames;
        const ch = Math.max(1, audioData.numberOfChannels);
        outRate = audioData.sampleRate || outRate;
        outChannels = Math.min(2, ch);
        if (frames > 0) {
          const left = new Float32Array(frames);
          audioData.copyTo(left, { planeIndex: 0, format: 'f32-planar' });
          chunksL.push(left);
          if (outChannels > 1) {
            const right = new Float32Array(frames);
            audioData.copyTo(right, { planeIndex: 1, format: 'f32-planar' });
            chunksR.push(right);
          }
          totalFrames += frames;
        }
      } catch {
        // fallback for interleaved-only AudioData implementations
        try {
          const frames = audioData.numberOfFrames;
          const ch = Math.max(1, audioData.numberOfChannels);
          outRate = audioData.sampleRate || outRate;
          outChannels = Math.min(2, ch);
          const inter = new Float32Array(frames * ch);
          audioData.copyTo(inter, { planeIndex: 0, format: 'f32' });
          const left = new Float32Array(frames);
          const right = new Float32Array(frames);
          for (let i = 0; i < frames; i++) {
            left[i] = inter[i * ch];
            if (outChannels > 1) right[i] = inter[i * ch + 1];
          }
          chunksL.push(left);
          if (outChannels > 1) chunksR.push(right);
          totalFrames += frames;
        } catch {
          fatalErr = true;
        }
      } finally {
        audioData.close();
      }
    },
    error() {
      fatalErr = true;
    },
  });

  try {
    decoder.configure(selectedConfig);
    await stream.readPackets(async (batch, pct) => {
      throwIfAborted(signal);
      if (fatalErr || decoder.state === 'closed') return;
      for (const pkt of batch) {
        if (fatalErr || decoder.state === 'closed') break;
        const chunk = new EncodedAudioChunkCtor({
          type: 'key',
          timestamp: pkt.timestampUs,
          duration: pkt.durationUs,
          data: pkt.data,
        });
        decoder.decode(chunk);
      }
      // Keep hardware queue bounded on mobile Safari/Chrome
      while (decoder.decodeQueueSize > 32 && !fatalErr && decoder.state !== 'closed') {
        await yieldToUI();
      }
      onProgress?.(`جارٍ فك تشفير الصوت (${stream.codecLabel})...`, pct);
    }, signal);

    if (!fatalErr && decoder.state !== 'closed') {
      await decoder.flush();
    }
  } catch (err) {
    if (err instanceof AudioExtractError) throw err;
    // Allow partial/decoded fallback check below
  } finally {
    try {
      if (decoder.state !== 'closed') decoder.close();
    } catch {
      // ignore
    }
  }

  if (totalFrames === 0 || (fatalErr && totalFrames < outRate * 0.1)) return null;

  const buf = ctx.createBuffer(outChannels, totalFrames, outRate);
  const dstL = buf.getChannelData(0);
  let pos = 0;
  for (const c of chunksL) {
    dstL.set(c, pos);
    pos += c.length;
  }
  if (outChannels > 1) {
    const dstR = buf.getChannelData(1);
    pos = 0;
    for (const c of chunksR) {
      dstR.set(c, pos);
      pos += c.length;
    }
  }
  return buf;
}

/**
 * Fallback Stage 3: Capture decoded audio directly from a hidden <video> element.
 * Strategy A: captureStream()/mozCaptureStream() + MediaRecorder (works MUTED, immune to autoplay blocks!).
 * Strategy B: createMediaElementSource() + ScriptProcessorNode silenced via GainNode(0).
 */
async function captureAudioFromVideoElement(
  source: File | string,
  ctx: AudioContext,
  onProgress?: (label: string, pct: number) => void,
  signal?: AbortSignal
): Promise<{ buffer: AudioBuffer | null; detectedNoAudio: boolean; autoplayBlocked: boolean }> {
  throwIfAborted(signal);
  onProgress?.('جارٍ استخراج الصوت عبر مشغّل الفيديو المتوافق...', 58);

  const ownedUrl = source instanceof File ? URL.createObjectURL(source) : null;
  const srcUrl = ownedUrl ?? (source as string);

  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  video.muted = true; // start muted so Strategy A never triggers NotAllowedError
  video.volume = 1;
  if (!srcUrl.startsWith('blob:') && !srcUrl.startsWith('data:')) {
    video.crossOrigin = 'anonymous';
  }
  video.src = srcUrl;

  let mediaSource: MediaElementAudioSourceNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  let silenceGain: GainNode | null = null;
  let progTimer: number | null = null;
  let activeRecorder: MediaRecorder | null = null;
  let autoplayBlocked = false;

  const cleanup = () => {
    if (progTimer !== null) {
      window.clearInterval(progTimer);
      progTimer = null;
    }
    try {
      if (activeRecorder && activeRecorder.state !== 'inactive') activeRecorder.stop();
    } catch {
      // ignore
    }
    try {
      video.pause();
    } catch {
      // ignore
    }
    try {
      processor?.disconnect();
      mediaSource?.disconnect();
      silenceGain?.disconnect();
    } catch {
      // ignore
    }
    video.removeAttribute('src');
    video.load();
    if (ownedUrl) {
      try {
        URL.revokeObjectURL(ownedUrl);
      } catch {
        // ignore
      }
    }
  };

  try {
    // Wait for metadata with timeout
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('metadata-timeout')), 12000);
      const onLoaded = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      const onErr = () => {
        window.clearTimeout(timeout);
        reject(new Error('video-load-error'));
      };
      video.addEventListener('loadedmetadata', onLoaded, { once: true });
      video.addEventListener('error', onErr, { once: true });
    });

    throwIfAborted(signal);
    const totalDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    if (totalDur <= 0.05) {
      return { buffer: null, detectedNoAudio: true, autoplayBlocked: false };
    }

    const anyVid = video as unknown as {
      audioTracks?: { length: number };
      mozHasAudio?: boolean;
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    if (typeof anyVid.mozHasAudio === 'boolean' && anyVid.mozHasAudio === false) {
      return { buffer: null, detectedNoAudio: true, autoplayBlocked: false };
    }
    if (anyVid.audioTracks && anyVid.audioTracks.length === 0) {
      return { buffer: null, detectedNoAudio: true, autoplayBlocked: false };
    }

    // --- Strategy A: captureStream() + MediaRecorder (muted-safe on Android Chrome & desktop) ---
    const captureFn = typeof anyVid.captureStream === 'function'
      ? () => anyVid.captureStream!()
      : typeof anyVid.mozCaptureStream === 'function'
        ? () => anyVid.mozCaptureStream!()
        : null;

    if (captureFn && typeof MediaRecorder !== 'undefined' && totalDur <= 240) {
      try {
        const mimeCandidates = [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/mp4',
          'audio/ogg;codecs=opus',
        ];
        const chosenMime = mimeCandidates.find((m) => {
          try {
            return MediaRecorder.isTypeSupported(m);
          } catch {
            return false;
          }
        });

        // Start playback muted first so the stream populates audio tracks safely
        video.muted = true;
        video.currentTime = 0;
        await video.play();
        await new Promise((r) => window.setTimeout(r, 120));
        const rawStream = captureFn();
        const audioTracks = rawStream.getAudioTracks();
        if (audioTracks.length > 0 && chosenMime) {
          const audioOnlyStream = new MediaStream(audioTracks);
          const recordedChunks: BlobPart[] = [];
          const recorder = new MediaRecorder(audioOnlyStream, { mimeType: chosenMime });
          activeRecorder = recorder;

          const recDone = new Promise<Blob>((resolve, reject) => {
            recorder.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) recordedChunks.push(ev.data);
            };
            recorder.onerror = () => reject(new Error('recorder-error'));
            recorder.onstop = () => resolve(new Blob(recordedChunks, { type: chosenMime }));
          });

          try {
            video.playbackRate = 2;
          } catch {
            video.playbackRate = 1;
          }
          video.currentTime = 0;
          recorder.start(200);

          progTimer = window.setInterval(() => {
            if (totalDur > 0) {
              const pct = Math.min(89, 58 + Math.round((video.currentTime / totalDur) * 31));
              onProgress?.('جارٍ استخراج الصوت عبر مشغّل الفيديو المتوافق...', pct);
            }
          }, 150);

          await new Promise<void>((resolve, reject) => {
            const onEnded = () => resolve();
            const onAbort = () => reject(new AudioExtractError('cancelled', 'تم إلغاء استخراج الصوت.'));
            video.addEventListener('ended', onEnded, { once: true });
            signal?.addEventListener('abort', onAbort, { once: true });
          });

          if (progTimer !== null) {
            window.clearInterval(progTimer);
            progTimer = null;
          }
          if (recorder.state !== 'inactive') recorder.stop();
          const recordedBlob = await recDone;
          activeRecorder = null;
          if (recordedBlob.size > 0) {
            const recBuf = await recordedBlob.arrayBuffer();
            const decodedRec = await decodeAudioBufferSafe(ctx, recBuf);
            if (decodedRec && decodedRec.length > 0) {
              return { buffer: decodedRec, detectedNoAudio: false, autoplayBlocked: false };
            }
          }
        }
        video.pause();
      } catch (err) {
        if (err instanceof AudioExtractError) throw err;
        // Fall through to Strategy B
        activeRecorder = null;
      }
    }

    // --- Strategy B: createMediaElementSource() + ScriptProcessorNode (Gain 0) ---
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    video.muted = false;
    video.volume = 1;
    const leftChunks: Float32Array[] = [];
    const rightChunks: Float32Array[] = [];
    let totalSamples = 0;

    mediaSource = ctx.createMediaElementSource(video);
    const bufferSize = 4096;
    processor = ctx.createScriptProcessor(bufferSize, 2, 2);
    silenceGain = ctx.createGain();
    silenceGain.gain.value = 0;

    processor.onaudioprocess = (ev) => {
      const ch0 = ev.inputBuffer.getChannelData(0);
      const copyL = new Float32Array(ch0.length);
      copyL.set(ch0);
      leftChunks.push(copyL);
      if (ev.inputBuffer.numberOfChannels > 1) {
        const ch1 = ev.inputBuffer.getChannelData(1);
        const copyR = new Float32Array(ch1.length);
        copyR.set(ch1);
        rightChunks.push(copyR);
      } else {
        rightChunks.push(copyL);
      }
      totalSamples += copyL.length;
    };

    mediaSource.connect(processor);
    processor.connect(silenceGain);
    silenceGain.connect(ctx.destination);

    try {
      video.playbackRate = 2;
    } catch {
      video.playbackRate = 1;
    }
    video.currentTime = 0;

    const donePromise = new Promise<void>((resolve, reject) => {
      const onEnded = () => resolve();
      const onErr = () => reject(new Error('video-play-error'));
      const onAbort = () => reject(new AudioExtractError('cancelled', 'تم إلغاء استخراج الصوت.'));
      video.addEventListener('ended', onEnded, { once: true });
      video.addEventListener('error', onErr, { once: true });
      signal?.addEventListener('abort', onAbort, { once: true });
    });

    progTimer = window.setInterval(() => {
      if (totalDur > 0) {
        const pct = Math.min(89, 58 + Math.round((video.currentTime / totalDur) * 31));
        onProgress?.('جارٍ استخراج الصوت عبر مشغّل الفيديو المتوافق...', pct);
      }
    }, 150);

    try {
      await video.play();
    } catch (playErr) {
      const name = (playErr as { name?: string })?.name;
      if (name === 'NotAllowedError') {
        autoplayBlocked = true;
      }
      throw playErr;
    }
    await donePromise;

    if (totalSamples === 0) {
      return { buffer: null, detectedNoAudio: false, autoplayBlocked: false };
    }

    const actualRate = video.playbackRate > 0 ? video.playbackRate : 1;
    const rawBufLen = totalSamples;
    const targetSampleRate = ctx.sampleRate;
    const outFrameCount = Math.min(
      Math.max(1, Math.round(totalDur * targetSampleRate)),
      Math.round(rawBufLen * actualRate)
    );

    const outBuf = ctx.createBuffer(2, outFrameCount, targetSampleRate);
    const outL = outBuf.getChannelData(0);
    const outR = outBuf.getChannelData(1);

    const flatL = new Float32Array(rawBufLen);
    const flatR = new Float32Array(rawBufLen);
    let pos = 0;
    for (let i = 0; i < leftChunks.length; i++) {
      flatL.set(leftChunks[i], pos);
      flatR.set(rightChunks[i], pos);
      pos += leftChunks[i].length;
    }

    if (Math.abs(actualRate - 1) < 0.01) {
      const len = Math.min(outFrameCount, rawBufLen);
      outL.set(flatL.subarray(0, len));
      outR.set(flatR.subarray(0, len));
    } else {
      const ratio = (rawBufLen - 1) / Math.max(1, outFrameCount - 1);
      for (let i = 0; i < outFrameCount; i++) {
        const srcIdx = i * ratio;
        const i0 = Math.floor(srcIdx);
        const i1 = Math.min(rawBufLen - 1, i0 + 1);
        const frac = srcIdx - i0;
        outL[i] = flatL[i0] + (flatL[i1] - flatL[i0]) * frac;
        outR[i] = flatR[i0] + (flatR[i1] - flatR[i0]) * frac;
      }
    }

    return { buffer: outBuf, detectedNoAudio: false, autoplayBlocked: false };
  } catch (err) {
    if (err instanceof AudioExtractError) throw err;
    return { buffer: null, detectedNoAudio: false, autoplayBlocked };
  } finally {
    cleanup();
  }
}

/**
 * Fast 16-bit PCM WAV encoder using direct Int16Array writes (10x faster than DataView.setInt16).
 * Called lazily ONLY when the user taps "تنزيل WAV".
 */
export async function encodeAudioBufferToWavBlobAsync(buffer: AudioBuffer): Promise<Blob> {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const headerSize = 44;

  const arrayBuffer = new ArrayBuffer(headerSize + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const pcm = new Int16Array(arrayBuffer, headerSize);
  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  const chunkFrames = 65536;
  let outIdx = 0;
  for (let base = 0; base < numFrames; base += chunkFrames) {
    const limit = Math.min(numFrames, base + chunkFrames);
    if (numChannels === 1) {
      const ch0 = channels[0];
      for (let i = base; i < limit; i++) {
        const s = ch0[i];
        pcm[outIdx++] = s >= 1 ? 0x7fff : s <= -1 ? -0x8000 : s < 0 ? s * 0x8000 : s * 0x7fff;
      }
    } else {
      const ch0 = channels[0];
      const ch1 = channels[1];
      for (let i = base; i < limit; i++) {
        const s0 = ch0[i];
        const s1 = ch1[i];
        pcm[outIdx++] = s0 >= 1 ? 0x7fff : s0 <= -1 ? -0x8000 : s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff;
        pcm[outIdx++] = s1 >= 1 ? 0x7fff : s1 <= -1 ? -0x8000 : s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff;
      }
    }
    if (limit < numFrames) {
      await yieldToUI();
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function createAudioWavUrl(bufferId: string): Promise<string> {
  const buffer = audioBufferCache.get(bufferId);
  if (!buffer) {
    throw new AudioExtractError('no-audio', 'البيانات الصوتية غير متاحة حالياً.');
  }
  const blob = await encodeAudioBufferToWavBlobAsync(buffer);
  return URL.createObjectURL(blob);
}

/**
 * Resilient, high-speed, multi-stage local audio extraction pipeline:
 *
 * Stage 0: Real container/stream inspection + registered File resolution (zero-RAM slicing).
 * Stage 1A: Lossless MP4/MOV/M4V/3GP audio-only demux -> decodeAudioData (preserved 'qt  '/'M4A ' brand + ADTS AAC).
 * Stage 1B: Pure-JS lossless PCM decoding (sowt, twos, lpcm, in24, in32, fl32, fl64, ulaw, alaw, A_PCM/*).
 * Stage 1C: Hardware WebCodecs AudioDecoder for MP4/MOV/fMP4 & WebM/MKV packets
 *           (fixes HEVC MOV, fragmented MP4, and WebM/Opus on iOS Safari 16.4+ & Android Chrome!).
 * Stage 2: Direct AudioContext.decodeAudioData() fallback (MP3, WAV, OGG, FLAC, WebM/Opus, M4A).
 * Stage 3: Hidden <video> element capture fallback (captureStream+MediaRecorder, then ScriptProcessor).
 */
export async function extractAudioLocally(
  source: File | string,
  onProgress?: (label: string, pct: number) => void,
  signal?: AbortSignal
): Promise<ExtractedAudioResult> {
  const Ctor = getAudioContextCtor();
  if (!Ctor) {
    throw new AudioExtractError(
      'unsupported',
      'هذا المتصفح لا يدعم استخراج الصوت محلياً عبر Web Audio API.'
    );
  }

  const ctx = getSharedAudioContext() ?? new Ctor();
  throwIfAborted(signal);
  onProgress?.('جارٍ فحص مسارات الصوت داخل الفيديو...', 6);

  // Resolve registered File object when given a project blob: URL (avoids fetching full video into RAM!)
  const resolvedSource: File | string =
    typeof source === 'string' ? resolveRegisteredMediaFile(source) ?? source : source;

  let fetchedBuffer: ArrayBuffer | null = null;
  let inspectTarget: File | ArrayBuffer | null = null;
  let inspection: ContainerInspection = {
    kind: 'unknown',
    hasAudioTrack: null,
    hasVideoTrack: null,
    audioStreams: [],
  };

  try {
    if (resolvedSource instanceof File) {
      inspectTarget = resolvedSource;
    } else {
      fetchedBuffer = await fetchUrlWithProgress(
        resolvedSource,
        (pct) => onProgress?.('جارٍ قراءة الفيديو...', pct),
        signal
      );
      inspectTarget = fetchedBuffer;
    }
  } catch (err) {
    if (err instanceof AudioExtractError) throw err;
    if (signal?.aborted) {
      throw new AudioExtractError('cancelled', 'تم إلغاء استخراج الصوت.');
    }
    inspectTarget = null;
  }

  // --- Stage 0: Actual container & audio stream inspection ---
  if (inspectTarget) {
    try {
      inspection = await inspectContainerFromSource(inspectTarget);
    } catch {
      // Continue gracefully with unknown container
    }
  }

  throwIfAborted(signal);

  if (inspection.hasAudioTrack === false && inspection.hasVideoTrack === true) {
    throw new AudioExtractError(
      'no-audio',
      'هذا الفيديو لا يحتوي على مسار صوتي (فيديو صامت).'
    );
  }

  let decoded: AudioBuffer | null = null;
  let detectedCodecLabel = inspection.audioStreams[0]?.codecLabel;

  // --- Stage 1A: Lossless MP4 / MOV Audio-Only Demux (strips H.264/H.265/HEVC video!) ---
  if (inspectTarget && (inspection.kind === 'mp4' || inspection.kind === 'mov')) {
    onProgress?.(
      detectedCodecLabel
        ? `جارٍ فصل مسار الصوت (${detectedCodecLabel}) بدون إعادة ترميز...`
        : 'جارٍ فصل مسار الصوت من الفيديو...',
      16
    );

    try {
      const demuxed = await demuxMp4AudioOnly(inspectTarget, (pct) => {
        onProgress?.('جارٍ استخراج مسار الصوت الأصلي...', pct);
      });
      if (demuxed) {
        detectedCodecLabel = demuxed.codecLabel;
        if (demuxed.m4a) {
          onProgress?.(`جارٍ فك تشفير الصوت (${demuxed.codecLabel})...`, 50);
          try {
            decoded = await decodeAudioBufferSafe(ctx, demuxed.m4a.buffer);
          } catch {
            decoded = null;
          }
        }
        if (!decoded && demuxed.adts) {
          onProgress?.('جارٍ تجربة فك تشفير AAC المباشر...', 56);
          try {
            decoded = await decodeAudioBufferSafe(ctx, demuxed.adts.buffer);
          } catch {
            decoded = null;
          }
        }
      }
    } catch {
      decoded = null;
    }
  }

  throwIfAborted(signal);

  // --- Stage 1B & 1C: Packet-level Pure-JS PCM & Hardware WebCodecs AudioDecoder ---
  // Handles QuickTime PCM, fragmented MP4, HEVC MOV rejected by decodeAudioData, and WebM/MKV on iOS Safari!
  if (
    !decoded &&
    inspectTarget &&
    (inspection.kind === 'mp4' ||
      inspection.kind === 'mov' ||
      inspection.kind === 'webm' ||
      inspection.kind === 'mkv')
  ) {
    try {
      const packetStream =
        inspection.kind === 'webm' || inspection.kind === 'mkv'
          ? await demuxWebmOrMkvAudioPackets(inspectTarget)
          : await demuxMp4AudioPackets(inspectTarget);

      if (packetStream) {
        detectedCodecLabel = packetStream.codecLabel;
        if (packetStream.isPcm) {
          decoded = await decodePcmPacketStream(packetStream, ctx, onProgress, signal);
        } else if (packetStream.webCodec) {
          decoded = await decodeWithWebCodecs(packetStream, ctx, onProgress, signal);
        }
      }
    } catch (err) {
      if (err instanceof AudioExtractError) throw err;
      decoded = null;
    }
  }

  throwIfAborted(signal);

  // --- Stage 2: Direct AudioContext.decodeAudioData() fallback ---
  if (!decoded) {
    try {
      onProgress?.('جارٍ فك تشفير الصوت مباشرة...', 50);
      let directBuf: ArrayBuffer | null = null;
      if (fetchedBuffer) {
        directBuf = fetchedBuffer.slice(0);
      } else if (resolvedSource instanceof File) {
        if (resolvedSource.size <= 180 * 1024 * 1024) {
          directBuf = await readFileWithProgress(
            resolvedSource,
            (pct) => onProgress?.('جارٍ قراءة بيانات الصوت...', pct),
            signal
          );
        }
      }

      if (directBuf && directBuf.byteLength > 0) {
        decoded = await decodeAudioBufferSafe(ctx, directBuf);
      }
    } catch {
      decoded = null;
    }
  }

  throwIfAborted(signal);

  // --- Stage 3: Hidden <video> Element Audio Capture Fallback ---
  let autoplayBlocked = false;
  if (!decoded) {
    const captureResult = await captureAudioFromVideoElement(resolvedSource, ctx, onProgress, signal);
    autoplayBlocked = captureResult.autoplayBlocked;
    if (captureResult.detectedNoAudio && inspection.hasAudioTrack !== true) {
      throw new AudioExtractError(
        'no-audio',
        'هذا الفيديو لا يحتوي على مسار صوتي (فيديو صامت).'
      );
    }
    if (captureResult.buffer && captureResult.buffer.length > 0) {
      decoded = captureResult.buffer;
    }
  }

  throwIfAborted(signal);

  // --- Stage 4: Accurate codec-aware diagnostic error ---
  if (!decoded || decoded.numberOfChannels === 0 || decoded.duration <= 0.05) {
    if (inspection.hasAudioTrack === false) {
      throw new AudioExtractError(
        'no-audio',
        'هذا الفيديو لا يحتوي على مسار صوتي (فيديو صامت).'
      );
    }
    if (autoplayBlocked && inspection.hasAudioTrack === true) {
      throw new AudioExtractError(
        'decode-failed',
        `تم اكتشاف مسار صوتي (${detectedCodecLabel || 'صوت'})، لكن المتصفح أوقف التشغيل التلقائي المطلوب للاستخراج. أعد الضغط على «استخراج الصوت».`
      );
    }
    if (inspection.hasAudioTrack === true && detectedCodecLabel) {
      throw new AudioExtractError(
        'unsupported',
        `تم اكتشاف مسار صوتي (${detectedCodecLabel}) داخل الفيديو، لكن متصفح هذا الجهاز لا يدعم فك تشفيره محلياً.`
      );
    }
    throw new AudioExtractError(
      'unsupported',
      'تعذّر فك تشفير الصوت من هذا الملف في المتصفح الحالي. جرّب فتحه من معرض الهاتف مباشرة أو تحويل الفيديو إلى MP4 (AAC).'
    );
  }

  onProgress?.('جارٍ تجهيز الموجة الصوتية...', 92);
  const { peaks: waveform, hasSignal } = await computeWaveformPeaksAsync(decoded, 220, signal);
  if (!hasSignal) {
    throw new AudioExtractError(
      'no-audio',
      'المسار الصوتي داخل هذا الفيديو صامت تماماً (لا يحتوي على صوت مسموع).'
    );
  }

  const bufferId = `abuf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  audioBufferCache.set(bufferId, decoded);

  onProgress?.('تم استخراج الصوت', 100);
  return {
    bufferId,
    audioUrl: '', // encoded lazily on WAV download
    duration: Number(decoded.duration.toFixed(3)),
    waveform,
    sampleRate: decoded.sampleRate,
    channels: decoded.numberOfChannels,
    codecLabel: detectedCodecLabel,
  };
}

/**
 * Slice the full waveform array to match a trimmed clip segment.
 */
export function sliceWaveform(
  track: Pick<AudioTrack, 'waveform' | 'originalDuration' | 'sourceOffset' | 'startTime' | 'endTime'>,
  barCount = 96
): number[] {
  const { waveform, originalDuration, sourceOffset, startTime, endTime } = track;
  if (!waveform.length || originalDuration <= 0) return [];
  const clipDuration = Math.max(0.05, endTime - startTime);
  const startFrac = Math.max(0, Math.min(1, sourceOffset / originalDuration));
  const endFrac = Math.max(startFrac, Math.min(1, (sourceOffset + clipDuration) / originalDuration));

  const startIdx = Math.floor(startFrac * waveform.length);
  const endIdx = Math.max(startIdx + 1, Math.min(waveform.length, Math.ceil(endFrac * waveform.length)));
  const segment = waveform.slice(startIdx, endIdx);

  if (segment.length === 0) return [];
  const bars: number[] = new Array(barCount);
  const step = segment.length / barCount;
  for (let i = 0; i < barCount; i++) {
    const s = Math.floor(i * step);
    const e = Math.min(segment.length, Math.max(s + 1, Math.floor((i + 1) * step)));
    let maxVal = 0;
    for (let j = s; j < e; j++) {
      if (segment[j] > maxVal) maxVal = segment[j];
    }
    bars[i] = maxVal;
  }
  return bars;
}

/**
 * Lightweight synchronized Web Audio mixer for live playback of multiple AudioTracks
 * with exact trim offsets, split clips, volume, mute, fade-in, fade-out, and playback speed.
 */
interface ActiveSourceNode {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export class TimelineAudioMixer {
  private active = new Map<string, ActiveSourceNode>();

  stopAll(): void {
    this.active.forEach(({ source, gain }) => {
      try {
        source.stop();
      } catch {
        // already stopped
      }
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    });
    this.active.clear();
  }

  startFrom(tracks: AudioTrack[], timelineTime: number, playbackSpeed: number): void {
    this.stopAll();
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const speed = Math.max(0.25, Math.min(4, playbackSpeed || 1));

    for (const track of tracks) {
      if (track.muted || track.volume <= 0.0001) continue;
      if (timelineTime >= track.endTime) continue;

      const buffer = getCachedAudioBuffer(track.bufferId);
      if (!buffer) continue;

      const clipDuration = Math.max(0.05, track.endTime - track.startTime);
      const delayInTimeline = Math.max(0, track.startTime - timelineTime);
      const elapsedInClip = Math.max(0, timelineTime - track.startTime);
      const remainingClipDuration = clipDuration - elapsedInClip;
      if (remainingClipDuration <= 0.01) continue;

      const bufferOffset = Math.min(
        Math.max(0, track.sourceOffset + elapsedInClip),
        Math.max(0, buffer.duration - 0.01)
      );
      const bufferPlayDuration = Math.min(
        remainingClipDuration,
        Math.max(0.01, buffer.duration - bufferOffset)
      );

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = speed;

      const gainNode = ctx.createGain();
      source.connect(gainNode);
      gainNode.connect(ctx.destination);

      const startAt = now + delayInTimeline / speed;
      const endAt = startAt + bufferPlayDuration / speed;
      const targetGain = Math.max(0, Math.min(2, track.volume));
      const fadeInSec = Math.max(0, Math.min(track.fadeIn, clipDuration));
      const fadeOutSec = Math.max(0, Math.min(track.fadeOut, clipDuration));

      const calcEnvelope = (clipT: number): number => {
        let env = 1;
        if (fadeInSec > 0.005 && clipT < fadeInSec) {
          env = Math.min(env, clipT / fadeInSec);
        }
        if (fadeOutSec > 0.005 && clipT > clipDuration - fadeOutSec) {
          env = Math.min(env, (clipDuration - clipT) / fadeOutSec);
        }
        return Math.max(0, Math.min(1, env)) * targetGain;
      };

      const startGain = calcEnvelope(elapsedInClip);
      gainNode.gain.setValueAtTime(startGain, startAt);

      if (fadeInSec > 0.005 && elapsedInClip < fadeInSec) {
        const fadeInEndAt = startAt + (fadeInSec - elapsedInClip) / speed;
        const clampedFadeInEnd = Math.min(endAt, fadeInEndAt);
        gainNode.gain.linearRampToValueAtTime(calcEnvelope(Math.min(fadeInSec, clipDuration)), clampedFadeInEnd);
      }

      if (fadeOutSec > 0.005) {
        const fadeOutStartInClip = Math.max(0, clipDuration - fadeOutSec);
        if (elapsedInClip < fadeOutStartInClip) {
          const fadeOutStartAt = startAt + (fadeOutStartInClip - elapsedInClip) / speed;
          gainNode.gain.setValueAtTime(targetGain, Math.min(endAt, fadeOutStartAt));
          gainNode.gain.linearRampToValueAtTime(0, endAt);
        } else {
          gainNode.gain.linearRampToValueAtTime(0, endAt);
        }
      }

      try {
        source.start(startAt, bufferOffset, bufferPlayDuration);
        source.onended = () => {
          this.active.delete(track.id);
          try {
            source.disconnect();
            gainNode.disconnect();
          } catch {
            // ignore
          }
        };
        this.active.set(track.id, { source, gain: gainNode });
      } catch {
        try {
          source.disconnect();
          gainNode.disconnect();
        } catch {
          // ignore
        }
      }
    }
  }
}
