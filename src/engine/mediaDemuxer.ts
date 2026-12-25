/**
 * Lightweight, zero-dependency container & audio stream inspector +
 * lossless MP4/MOV/M4V/3GP audio-only demuxer (zero re-encoding).
 *
 * Designed specifically for iPhone Safari (HEVC/H.264 .MOV/.MP4) and Android Chrome
 * (MP4/WebM/MKV) — works directly on File.slice() without loading entire 4K videos into RAM!
 */

export type ContainerKind = 'mp4' | 'mov' | 'webm' | 'mkv' | 'avi' | 'ogg' | 'mp3' | 'wav' | 'flac' | 'aac' | 'unknown';

export interface DetectedAudioStream {
  codec: string; // e.g. 'mp4a', 'Opus', 'ac-3', 'A_OPUS', 'A_VORBIS'
  codecLabel: string; // user-friendly label e.g. 'AAC (mp4a)', 'Opus'
  sampleRate?: number;
  channels?: number;
}

export interface ContainerInspection {
  kind: ContainerKind;
  hasAudioTrack: boolean | null; // null = unknown container, true/false = definitively detected
  hasVideoTrack: boolean | null;
  audioStreams: DetectedAudioStream[];
  duration?: number;
}

export interface ExtractedRawAudio {
  buffer: ArrayBuffer;
  mimeType: string;
  codec: string;
  codecLabel: string;
  isStandaloneAudio: boolean;
}

export interface AudioPacketSample {
  data: Uint8Array;
  timestampUs: number;
  durationUs: number;
}

export interface AudioPacketStream {
  kind: 'mp4' | 'mov' | 'webm' | 'mkv';
  codec: string;
  codecLabel: string;
  webCodec?: string; // WebCodecs codec string e.g. 'mp4a.40.2', 'opus', 'vorbis', 'flac', 'mp3'
  sampleRate: number;
  channels: number;
  durationSec?: number;
  description?: Uint8Array; // AudioSpecificConfig (AAC), dOps (Opus), or EBML CodecPrivate
  isPcm?: boolean;
  bitDepth?: number;
  isLittleEndian?: boolean;
  isFloat?: boolean;
  pcmEncoding?: 'sowt' | 'twos' | 'lpcm' | 'in24' | 'in32' | 'fl32' | 'fl64' | 'ulaw' | 'alaw';
  packetCount: number;
  readPackets: (
    onBatch: (batch: AudioPacketSample[], progressPct: number) => Promise<void> | void,
    signal?: AbortSignal
  ) => Promise<void>;
}

// ---------------------------------------------------------------------------
// Minimal random-access reader supporting both File (zero-RAM slicing) & ArrayBuffer
// ---------------------------------------------------------------------------
interface ByteReader {
  size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
}

export function createFileReader(file: File): ByteReader {
  return {
    size: file.size,
    async read(offset: number, length: number): Promise<Uint8Array> {
      const start = Math.max(0, Math.min(file.size, offset));
      const end = Math.max(start, Math.min(file.size, start + length));
      if (end <= start) return new Uint8Array(0);
      const buf = await file.slice(start, end).arrayBuffer();
      return new Uint8Array(buf);
    },
  };
}

export function createBufferReader(buffer: ArrayBuffer): ByteReader {
  const full = new Uint8Array(buffer);
  return {
    size: full.byteLength,
    async read(offset: number, length: number): Promise<Uint8Array> {
      const start = Math.max(0, Math.min(full.byteLength, offset));
      const end = Math.max(start, Math.min(full.byteLength, start + length));
      return full.subarray(start, end);
    },
  };
}

function readU16BE(d: Uint8Array, o: number): number {
  return ((d[o] << 8) | d[o + 1]) >>> 0;
}

function readU32BE(d: Uint8Array, o: number): number {
  return (((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0);
}

function readU64BE(d: Uint8Array, o: number): number {
  const hi = readU32BE(d, o);
  const lo = readU32BE(d, o + 4);
  return hi * 4294967296 + lo;
}

function writeU32BE(d: Uint8Array, o: number, v: number): void {
  d[o] = (v >>> 24) & 0xff;
  d[o + 1] = (v >>> 16) & 0xff;
  d[o + 2] = (v >>> 8) & 0xff;
  d[o + 3] = v & 0xff;
}

function writeU64BE(d: Uint8Array, o: number, v: number): void {
  const hi = Math.floor(v / 4294967296);
  const lo = v >>> 0;
  writeU32BE(d, o, hi);
  writeU32BE(d, o + 4, lo);
}

function readFourCC(d: Uint8Array, o: number): string {
  return String.fromCharCode(d[o], d[o + 1], d[o + 2], d[o + 3]);
}

function readI32BE(d: Uint8Array, o: number): number {
  return (d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3];
}

function readI16BE(d: Uint8Array, o: number): number {
  const v = (d[o] << 8) | d[o + 1];
  return v & 0x8000 ? v - 0x10000 : v;
}

function readFloatBE(d: Uint8Array, o: number, size: number): number {
  if (o + size > d.byteLength) return 0;
  const view = new DataView(d.buffer, d.byteOffset + o, size);
  if (size === 4) return view.getFloat32(0, false);
  if (size === 8) return view.getFloat64(0, false);
  return 0;
}

function readUIntBEVar(d: Uint8Array, o: number, size: number): number {
  let val = 0;
  for (let i = 0; i < size && o + i < d.byteLength; i++) {
    val = val * 256 + d[o + i];
  }
  return val;
}

function friendlyCodecLabel(codec: string): string {
  const c = codec.toLowerCase();
  if (c === 'mp4a' || c.includes('aac')) return 'AAC';
  if (c === 'opus' || c === 'a_opus') return 'Opus';
  if (c === 'vorbis' || c === 'a_vorbis') return 'Vorbis';
  if (c === '.mp3' || c === 'mp3 ' || c === 'a_mpeg/l3' || c === 'a_mpeg/l2') return 'MP3';
  if (c === 'flac' || c === 'a_flac') return 'FLAC';
  if (c === 'alac') return 'ALAC';
  if (c === 'ac-3' || c === 'a_ac3') return 'Dolby Digital (AC-3)';
  if (c === 'ec-3' || c === 'a_eac3') return 'Dolby Digital+ (E-AC-3)';
  if (c === 'dtsc' || c === 'dtsh' || c === 'a_dts') return 'DTS';
  if (
    c === 'sowt' || c === 'twos' || c === 'lpcm' ||
    c === 'in24' || c === 'in32' || c === 'fl32' || c === 'fl64' ||
    c.startsWith('a_pcm')
  ) {
    return 'PCM';
  }
  if (c === 'ulaw' || c === 'alaw') return 'G.711 PCM';
  if (c === 'samr' || c === 'sawb') return 'AMR';
  return codec.trim() || 'صوت غير معروف';
}

function parseAacWebCodec(asc: Uint8Array | null | undefined, codecId?: string): string {
  if (asc && asc.byteLength >= 2) {
    let aot = (asc[0] >>> 3) & 0x1f;
    if (aot === 31 && asc.byteLength >= 3) {
      aot = 32 + (((asc[0] & 0x07) << 3) | ((asc[1] >>> 5) & 0x07));
    }
    if (aot >= 1 && aot <= 42) return `mp4a.40.${aot}`;
  }
  const c = (codecId || '').toUpperCase();
  if (c.includes('HE') || c.includes('SBR')) return 'mp4a.40.5';
  return 'mp4a.40.2';
}

function mapMp4CodecToWebCodec(
  codec: string,
  asc: Uint8Array | null | undefined
): string | undefined {
  const c = codec.toLowerCase();
  if (c === 'mp4a') return parseAacWebCodec(asc);
  if (c === 'opus') return 'opus';
  if (c === 'flac') return 'flac';
  if (c === '.mp3' || c === 'mp3 ') return 'mp3';
  if (c === 'alac') return 'alac';
  if (c === 'vorbis') return 'vorbis';
  return undefined;
}

function mapEbmlCodecToWebCodec(codecId: string, privateData?: Uint8Array): string | undefined {
  const c = codecId.toUpperCase();
  if (c === 'A_OPUS') return 'opus';
  if (c === 'A_VORBIS') return 'vorbis';
  if (c.startsWith('A_AAC')) return parseAacWebCodec(privateData, codecId);
  if (c === 'A_MPEG/L3') return 'mp3';
  if (c === 'A_FLAC') return 'flac';
  return undefined;
}

function isMp4PcmCodec(codec: string): boolean {
  const c = codec.toLowerCase();
  return (
    c === 'sowt' || c === 'twos' || c === 'lpcm' ||
    c === 'in24' || c === 'in32' || c === 'fl32' || c === 'fl64' ||
    c === 'ulaw' || c === 'alaw'
  );
}

// ---------------------------------------------------------------------------
// MP4 / MOV box iteration helpers
// ---------------------------------------------------------------------------
interface Mp4Box {
  type: string;
  offset: number; // start of box header
  dataOffset: number; // start of payload
  size: number; // total box size including header
  headerSize: number;
  end: number;
}

function parseBoxesInMemory(buf: Uint8Array, start = 0, end = buf.byteLength): Mp4Box[] {
  const boxes: Mp4Box[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = readU32BE(buf, pos);
    const type = readFourCC(buf, pos + 4);
    let headerSize = 8;
    if (size === 1) {
      if (pos + 16 > end) break;
      size = readU64BE(buf, pos + 8);
      headerSize = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < headerSize || pos + size > end + 16) break;
    const clampedEnd = Math.min(end, pos + size);
    boxes.push({
      type,
      offset: pos,
      dataOffset: pos + headerSize,
      size: clampedEnd - pos,
      headerSize,
      end: clampedEnd,
    });
    if (clampedEnd <= pos) break;
    pos = clampedEnd;
  }
  return boxes;
}

function findChildBox(buf: Uint8Array, parent: Mp4Box, type: string): Mp4Box | null {
  const children = parseBoxesInMemory(buf, parent.dataOffset, parent.end);
  return children.find((b) => b.type === type) ?? null;
}

function findNestedBox(buf: Uint8Array, parent: Mp4Box, path: string[]): Mp4Box | null {
  let cur: Mp4Box | null = parent;
  for (const name of path) {
    if (!cur) return null;
    cur = findChildBox(buf, cur, name);
  }
  return cur;
}

/**
 * Scan top-level boxes on a File or ArrayBuffer without reading huge `mdat` payloads!
 */
async function scanTopLevelMp4Boxes(reader: ByteReader): Promise<{
  ftyp: Uint8Array | null;
  moov: { offset: number; size: number; data: Uint8Array } | null;
  brand: string;
}> {
  let pos = 0;
  let ftyp: Uint8Array | null = null;
  let moov: { offset: number; size: number; data: Uint8Array } | null = null;
  let brand = '';
  let guard = 0;

  while (pos + 8 <= reader.size && guard < 256) {
    guard++;
    const hdr = await reader.read(pos, 16);
    if (hdr.byteLength < 8) break;
    let size = readU32BE(hdr, 0);
    const type = readFourCC(hdr, 4);
    let headerSize = 8;
    if (size === 1) {
      if (hdr.byteLength < 16) break;
      size = readU64BE(hdr, 8);
      headerSize = 16;
    } else if (size === 0) {
      size = reader.size - pos;
    }
    if (size < headerSize || !Number.isFinite(size)) break;

    if (type === 'ftyp' && !ftyp && size <= 1024) {
      ftyp = await reader.read(pos, size);
      if (ftyp.byteLength >= 12) {
        brand = readFourCC(ftyp, 8);
      }
    } else if (type === 'moov' && !moov && size <= 40 * 1024 * 1024) {
      const data = await reader.read(pos, size);
      moov = { offset: pos, size, data };
      if (ftyp) break;
    }

    pos += size;
  }

  return { ftyp, moov, brand };
}

// ---------------------------------------------------------------------------
// Parse ESDS (MPEG-4 AudioSpecificConfig) for raw ADTS AAC fallback
// ---------------------------------------------------------------------------
function readEsdsAudioSpecificConfig(buf: Uint8Array, esdsBox: Mp4Box): Uint8Array | null {
  const start = esdsBox.dataOffset + 4; // skip version+flags
  const end = esdsBox.end;
  let pos = start;

  const readLength = (): number => {
    let len = 0;
    for (let i = 0; i < 4 && pos < end; i++) {
      const b = buf[pos++];
      len = (len << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
    return len;
  };

  while (pos < end) {
    const tag = buf[pos++];
    const len = readLength();
    if (tag === 0x03) {
      // ES_Descriptor: skip ES_ID (2) + flags (1)
      if (pos + 3 > end) return null;
      pos += 2;
      const flags = buf[pos++];
      if (flags & 0x80) pos += 2; // dependsOn
      if (flags & 0x40) {
        const urlLen = buf[pos++] || 0;
        pos += urlLen;
      }
      if (flags & 0x20) pos += 2; // OCR_ES_Id
    } else if (tag === 0x04) {
      // DecoderConfigDescriptor: skip objectType(1)+streamType(1)+bufSize(3)+maxBitrate(4)+avgBitrate(4)=13
      if (pos + 13 > end) return null;
      pos += 13;
    } else if (tag === 0x05) {
      // DecoderSpecificInfo = AudioSpecificConfig
      if (pos + len > end || len < 2) return null;
      return buf.subarray(pos, pos + len);
    } else {
      pos += len;
    }
  }
  return null;
}

const ADTS_SAMPLE_RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050,
  16000, 12000, 11025, 8000, 7350,
];

function parseAacConfig(asc: Uint8Array): {
  profile: number;
  freqIndex: number;
  channelConfig: number;
  sampleRate: number;
} | null {
  if (asc.byteLength < 2) return null;
  let audioObjectType = (asc[0] >>> 3) & 0x1f;
  let freqIndex = ((asc[0] & 0x07) << 1) | ((asc[1] >>> 7) & 0x01);
  let channelConfig = (asc[1] >>> 3) & 0x0f;
  if (audioObjectType === 31 && asc.byteLength >= 3) {
    audioObjectType = 32 + (((asc[0] & 0x07) << 3) | ((asc[1] >>> 5) & 0x07));
    freqIndex = (asc[1] >>> 1) & 0x0f;
    channelConfig = ((asc[1] & 0x01) << 3) | ((asc[2] >>> 5) & 0x07);
  }
  if (freqIndex >= ADTS_SAMPLE_RATES.length) return null;
  // Normalize HE-AAC / SBR (5, 29) back to AAC-LC profile index 1 for ADTS header
  const profile = audioObjectType === 5 || audioObjectType === 29 ? 1 : Math.max(0, Math.min(3, audioObjectType - 1));
  return {
    profile,
    freqIndex,
    channelConfig: Math.max(1, Math.min(7, channelConfig)),
    sampleRate: ADTS_SAMPLE_RATES[freqIndex],
  };
}

function makeAdtsHeader(
  frameLength: number,
  profile: number,
  freqIndex: number,
  channelConfig: number
): Uint8Array {
  const fullLen = frameLength + 7;
  const h = new Uint8Array(7);
  h[0] = 0xff;
  h[1] = 0xf1; // MPEG-4, no CRC
  h[2] = ((profile & 0x03) << 6) | ((freqIndex & 0x0f) << 2) | ((channelConfig >>> 2) & 0x01);
  h[3] = ((channelConfig & 0x03) << 6) | ((fullLen >>> 11) & 0x03);
  h[4] = (fullLen >>> 3) & 0xff;
  h[5] = ((fullLen & 0x07) << 5) | 0x1f;
  h[6] = 0xfc;
  return h;
}

// ---------------------------------------------------------------------------
// EBML (WebM / MKV) audio track scanner
// ---------------------------------------------------------------------------
function readEbmlVint(d: Uint8Array, pos: number, maskLeadingBit = true): { value: number; length: number } | null {
  if (pos >= d.byteLength) return null;
  const first = d[pos];
  if (first === 0) return null;
  let mask = 0x80;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>>= 1;
    length++;
  }
  if (length > 8 || pos + length > d.byteLength) return null;
  let value = maskLeadingBit ? first & (mask - 1) : first;
  for (let i = 1; i < length; i++) {
    value = value * 256 + d[pos + i];
  }
  return { value, length };
}

function inspectWebmOrMkvHeader(head: Uint8Array): ContainerInspection {
  // Detect DocType ("webm" vs "matroska")
  const textSample = new TextDecoder('ascii', { fatal: false }).decode(head.subarray(0, Math.min(256, head.byteLength)));
  const isWebm = textSample.toLowerCase().includes('webm');
  const kind: ContainerKind = isWebm ? 'webm' : 'mkv';

  const audioStreams: DetectedAudioStream[] = [];
  let hasVideo = false;
  let hasAudio = false;

  // Scan EBML bytes for Tracks element (0x1654AE6B) or TrackEntry (0xAE)
  let pos = 0;
  while (pos + 4 < head.byteLength) {
    if (
      head[pos] === 0x16 &&
      head[pos + 1] === 0x54 &&
      head[pos + 2] === 0xae &&
      head[pos + 3] === 0x6b
    ) {
      const sz = readEbmlVint(head, pos + 4, true);
      if (!sz) break;
      const tracksStart = pos + 4 + sz.length;
      const tracksEnd = Math.min(head.byteLength, tracksStart + sz.value);
      let tp = tracksStart;
      while (tp + 2 < tracksEnd) {
        if (head[tp] === 0xae) {
          const entrySz = readEbmlVint(head, tp + 1, true);
          if (!entrySz) break;
          const eStart = tp + 1 + entrySz.length;
          const eEnd = Math.min(tracksEnd, eStart + entrySz.value);
          let trackType = 0;
          let codecId = '';
          let ep = eStart;
          while (ep + 2 < eEnd) {
            const idV = readEbmlVint(head, ep, false);
            if (!idV) break;
            const lenV = readEbmlVint(head, ep + idV.length, true);
            if (!lenV) break;
            const valStart = ep + idV.length + lenV.length;
            const valEnd = Math.min(eEnd, valStart + lenV.value);
            if (idV.value === 0x83 && lenV.value >= 1) {
              trackType = head[valStart]; // 1=video, 2=audio
            } else if (idV.value === 0x86 && valEnd > valStart) {
              codecId = new TextDecoder('ascii', { fatal: false }).decode(head.subarray(valStart, valEnd));
            }
            ep = valEnd;
            if (ep <= eStart) break;
          }
          if (trackType === 1) hasVideo = true;
          if (trackType === 2) {
            hasAudio = true;
            audioStreams.push({
              codec: codecId || 'unknown',
              codecLabel: friendlyCodecLabel(codecId || 'WebM'),
            });
          }
          tp = eEnd;
        } else {
          tp++;
        }
      }
      break;
    }
    pos++;
  }

  // Only claim definitively false if we found the Tracks section and saw video without audio
  const foundTracks = hasVideo || hasAudio;
  return {
    kind,
    hasAudioTrack: foundTracks ? hasAudio : null,
    hasVideoTrack: foundTracks ? hasVideo : null,
    audioStreams,
  };
}

// ---------------------------------------------------------------------------
// Public Container Inspector — detects real audio streams inside any file/buffer
// ---------------------------------------------------------------------------
export async function inspectContainerFromSource(
  source: File | ArrayBuffer
): Promise<ContainerInspection> {
  const reader = source instanceof File ? createFileReader(source) : createBufferReader(source);
  const head = await reader.read(0, Math.min(reader.size, 256 * 1024));
  if (head.byteLength < 12) {
    return { kind: 'unknown', hasAudioTrack: null, hasVideoTrack: null, audioStreams: [] };
  }

  // EBML: WebM / MKV
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    return inspectWebmOrMkvHeader(head);
  }

  // RIFF: AVI or WAV
  if (readFourCC(head, 0) === 'RIFF') {
    const form = readFourCC(head, 8);
    if (form === 'WAVE') {
      return {
        kind: 'wav',
        hasAudioTrack: true,
        hasVideoTrack: false,
        audioStreams: [{ codec: 'pcm', codecLabel: 'WAV / PCM' }],
      };
    }
    if (form === 'AVI ') {
      const ascii = new TextDecoder('ascii', { fatal: false }).decode(head);
      const hasAuds = ascii.includes('auds');
      return {
        kind: 'avi',
        hasAudioTrack: hasAuds ? true : null,
        hasVideoTrack: true,
        audioStreams: hasAuds ? [{ codec: 'avi-audio', codecLabel: 'AVI Audio' }] : [],
      };
    }
  }

  // Standalone audio signatures
  if (readFourCC(head, 0) === 'OggS') {
    return {
      kind: 'ogg',
      hasAudioTrack: true,
      hasVideoTrack: false,
      audioStreams: [{ codec: 'ogg', codecLabel: 'OGG / Opus' }],
    };
  }
  if (readFourCC(head, 0) === 'fLaC') {
    return {
      kind: 'flac',
      hasAudioTrack: true,
      hasVideoTrack: false,
      audioStreams: [{ codec: 'flac', codecLabel: 'FLAC' }],
    };
  }
  if (
    (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) || // ID3
    (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) // MPEG/ADTS sync
  ) {
    const isAdts = head[0] === 0xff && (head[1] & 0xf6) === 0xf0;
    return {
      kind: isAdts ? 'aac' : 'mp3',
      hasAudioTrack: true,
      hasVideoTrack: false,
      audioStreams: [{ codec: isAdts ? 'aac' : 'mp3', codecLabel: isAdts ? 'AAC' : 'MP3' }],
    };
  }

  // ISO BMFF: MP4 / MOV / M4V / 3GP
  const boxType = readFourCC(head, 4);
  if (boxType === 'ftyp' || boxType === 'moov' || boxType === 'mdat' || boxType === 'wide' || boxType === 'free') {
    const { moov, brand } = await scanTopLevelMp4Boxes(reader);
    const kind: ContainerKind = brand.startsWith('qt') ? 'mov' : 'mp4';
    if (!moov) {
      return { kind, hasAudioTrack: null, hasVideoTrack: null, audioStreams: [] };
    }
    return inspectMoovTracks(moov.data, kind);
  }

  return { kind: 'unknown', hasAudioTrack: null, hasVideoTrack: null, audioStreams: [] };
}

function inspectMoovTracks(moovData: Uint8Array, kind: ContainerKind): ContainerInspection {
  const moovBox = parseBoxesInMemory(moovData, 0, moovData.byteLength)[0];
  if (!moovBox) {
    return { kind, hasAudioTrack: null, hasVideoTrack: null, audioStreams: [] };
  }

  const mvhd = findChildBox(moovData, moovBox, 'mvhd');
  let duration: number | undefined;
  if (mvhd && mvhd.size >= 24) {
    const ver = moovData[mvhd.dataOffset];
    if (ver === 0 && mvhd.dataOffset + 20 <= mvhd.end) {
      const ts = readU32BE(moovData, mvhd.dataOffset + 12);
      const dur = readU32BE(moovData, mvhd.dataOffset + 16);
      if (ts > 0) duration = dur / ts;
    } else if (ver === 1 && mvhd.dataOffset + 32 <= mvhd.end) {
      const ts = readU32BE(moovData, mvhd.dataOffset + 20);
      const dur = readU64BE(moovData, mvhd.dataOffset + 24);
      if (ts > 0) duration = dur / ts;
    }
  }

  const children = parseBoxesInMemory(moovData, moovBox.dataOffset, moovBox.end);
  const traks = children.filter((b) => b.type === 'trak');
  const audioStreams: DetectedAudioStream[] = [];
  let hasVideo = false;

  for (const trak of traks) {
    const hdlr = findNestedBox(moovData, trak, ['mdia', 'hdlr']);
    if (!hdlr || hdlr.dataOffset + 12 > hdlr.end) continue;
    const handlerType = readFourCC(moovData, hdlr.dataOffset + 8);
    if (handlerType === 'vide') {
      hasVideo = true;
    } else if (handlerType === 'soun') {
      let codec = 'unknown';
      let channels: number | undefined;
      let sampleRate: number | undefined;
      const stsd = findNestedBox(moovData, trak, ['mdia', 'minf', 'stbl', 'stsd']);
      if (stsd && stsd.dataOffset + 16 <= stsd.end) {
        const entryOffset = stsd.dataOffset + 8;
        codec = readFourCC(moovData, entryOffset + 4);
        if (entryOffset + 36 <= stsd.end) {
          channels = readU16BE(moovData, entryOffset + 24);
          sampleRate = readU32BE(moovData, entryOffset + 32) >>> 16;
        }
      }
      audioStreams.push({
        codec,
        codecLabel: friendlyCodecLabel(codec),
        channels,
        sampleRate,
      });
    }
  }

  return {
    kind,
    hasAudioTrack: audioStreams.length > 0,
    hasVideoTrack: hasVideo,
    audioStreams,
    duration,
  };
}

// ---------------------------------------------------------------------------
// Lossless MP4 / MOV Audio-Only Demuxer (strips H.264/H.265/HEVC video!)
// Builds a tiny standalone audio-only M4A container (zero re-encoding, 100% quality)
// AND optionally wraps raw AAC frames into ADTS for browsers that prefer raw ADTS.
// ---------------------------------------------------------------------------
interface AudioSampleRange {
  offset: number;
  size: number;
}

function getTrackChunkRanges(moovData: Uint8Array, stbl: Mp4Box): {
  chunkOffsets: number[];
  sampleRanges: AudioSampleRange[];
} | null {
  const stsz = findChildBox(moovData, stbl, 'stsz');
  const stsc = findChildBox(moovData, stbl, 'stsc');
  const stco = findChildBox(moovData, stbl, 'stco');
  const co64 = findChildBox(moovData, stbl, 'co64');
  if (!stsz || !stsc || (!stco && !co64)) return null;

  // 1. Parse sample sizes (stsz)
  const defaultSize = readU32BE(moovData, stsz.dataOffset + 4);
  const sampleCount = readU32BE(moovData, stsz.dataOffset + 8);
  if (sampleCount === 0) return null;
  const sampleSizes = new Uint32Array(sampleCount);
  if (defaultSize > 0) {
    sampleSizes.fill(defaultSize);
  } else {
    let p = stsz.dataOffset + 12;
    for (let i = 0; i < sampleCount && p + 4 <= stsz.end; i++) {
      sampleSizes[i] = readU32BE(moovData, p);
      p += 4;
    }
  }

  // 2. Parse chunk offsets (stco or co64)
  const chunkOffsets: number[] = [];
  if (stco) {
    const count = readU32BE(moovData, stco.dataOffset + 4);
    let p = stco.dataOffset + 8;
    for (let i = 0; i < count && p + 4 <= stco.end; i++) {
      chunkOffsets.push(readU32BE(moovData, p));
      p += 4;
    }
  } else if (co64) {
    const count = readU32BE(moovData, co64.dataOffset + 4);
    let p = co64.dataOffset + 8;
    for (let i = 0; i < count && p + 8 <= co64.end; i++) {
      chunkOffsets.push(readU64BE(moovData, p));
      p += 8;
    }
  }
  if (chunkOffsets.length === 0) return null;

  // 3. Parse sample-to-chunk mapping (stsc)
  const stscCount = readU32BE(moovData, stsc.dataOffset + 4);
  const stscEntries: { firstChunk: number; samplesPerChunk: number }[] = [];
  let sp = stsc.dataOffset + 8;
  for (let i = 0; i < stscCount && sp + 12 <= stsc.end; i++) {
    stscEntries.push({
      firstChunk: readU32BE(moovData, sp),
      samplesPerChunk: readU32BE(moovData, sp + 4),
    });
    sp += 12;
  }
  if (stscEntries.length === 0) return null;

  const sampleRanges: AudioSampleRange[] = [];
  let sampleIdx = 0;
  for (let c = 0; c < chunkOffsets.length && sampleIdx < sampleCount; c++) {
    const chunkNum1 = c + 1;
    let samplesInChunk = stscEntries[0].samplesPerChunk;
    for (let e = 0; e < stscEntries.length; e++) {
      if (chunkNum1 >= stscEntries[e].firstChunk) {
        samplesInChunk = stscEntries[e].samplesPerChunk;
      } else {
        break;
      }
    }
    let off = chunkOffsets[c];
    for (let k = 0; k < samplesInChunk && sampleIdx < sampleCount; k++) {
      const sz = sampleSizes[sampleIdx++];
      sampleRanges.push({ offset: off, size: sz });
      off += sz;
    }
  }

  return { chunkOffsets, sampleRanges };
}

/**
 * Group contiguous audio samples into merged read ranges so reading a 1-hour MOV
 * takes only a handful of fast File.slice() calls instead of thousands!
 */
function mergeContiguousRanges(ranges: AudioSampleRange[], maxGap = 16384): { start: number; end: number }[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a.offset - b.offset);
  const merged: { start: number; end: number }[] = [];
  let curStart = sorted[0].offset;
  let curEnd = sorted[0].offset + sorted[0].size;
  for (let i = 1; i < sorted.length; i++) {
    const r = sorted[i];
    // Tighter 16KB gap cap prevents pulling interleaved 4K H.264/HEVC video chunks into audio spans
    if (r.offset <= curEnd + maxGap) {
      curEnd = Math.max(curEnd, r.offset + r.size);
    } else {
      merged.push({ start: curStart, end: curEnd });
      curStart = r.offset;
      curEnd = r.offset + r.size;
    }
  }
  merged.push({ start: curStart, end: curEnd });
  return merged;
}

function parseSttsDurations(moovData: Uint8Array, stbl: Mp4Box, sampleCount: number): Uint32Array | null {
  const stts = findChildBox(moovData, stbl, 'stts');
  if (!stts || stts.dataOffset + 8 > stts.end) return null;
  const entryCount = readU32BE(moovData, stts.dataOffset + 4);
  const durations = new Uint32Array(sampleCount);
  let idx = 0;
  let p = stts.dataOffset + 8;
  for (let i = 0; i < entryCount && p + 8 <= stts.end && idx < sampleCount; i++) {
    const count = readU32BE(moovData, p);
    const delta = readU32BE(moovData, p + 4);
    p += 8;
    const limit = Math.min(sampleCount, idx + count);
    while (idx < limit) durations[idx++] = delta;
  }
  return durations;
}

function parseAudioTrakMeta(moovData: Uint8Array, audioTrak: Mp4Box): {
  trackId: number;
  timescale: number;
  durationSec?: number;
  codec: string;
  sampleRate: number;
  channels: number;
  bitDepth: number;
  isLittleEndian: boolean;
  isFloat: boolean;
  esdsBox: Mp4Box | null;
  description?: Uint8Array;
  stbl: Mp4Box | null;
} {
  let trackId = 0;
  const tkhd = findChildBox(moovData, audioTrak, 'tkhd');
  if (tkhd && tkhd.dataOffset + 20 <= tkhd.end) {
    const ver = moovData[tkhd.dataOffset];
    trackId = readU32BE(moovData, tkhd.dataOffset + (ver === 1 ? 20 : 12));
  }

  let timescale = 48000;
  let durationSec: number | undefined;
  const mdhd = findNestedBox(moovData, audioTrak, ['mdia', 'mdhd']);
  if (mdhd && mdhd.dataOffset + 20 <= mdhd.end) {
    const ver = moovData[mdhd.dataOffset];
    if (ver === 0 && mdhd.dataOffset + 20 <= mdhd.end) {
      timescale = readU32BE(moovData, mdhd.dataOffset + 12) || 48000;
      const dur = readU32BE(moovData, mdhd.dataOffset + 16);
      if (timescale > 0 && dur > 0) durationSec = dur / timescale;
    } else if (ver === 1 && mdhd.dataOffset + 32 <= mdhd.end) {
      timescale = readU32BE(moovData, mdhd.dataOffset + 20) || 48000;
      const dur = readU64BE(moovData, mdhd.dataOffset + 24);
      if (timescale > 0 && dur > 0) durationSec = dur / timescale;
    }
  }

  const stbl = findNestedBox(moovData, audioTrak, ['mdia', 'minf', 'stbl']);
  const stsd = stbl ? findChildBox(moovData, stbl, 'stsd') : null;
  let codec = 'mp4a';
  let channels = 2;
  let sampleRate = timescale;
  let bitDepth = 16;
  let isLittleEndian = false;
  let isFloat = false;
  let esdsBox: Mp4Box | null = null;
  let description: Uint8Array | undefined;

  if (stsd && stsd.dataOffset + 16 <= stsd.end) {
    const entryOffset = stsd.dataOffset + 8;
    const entrySize = readU32BE(moovData, entryOffset);
    codec = readFourCC(moovData, entryOffset + 4);
    const entryEnd = Math.min(stsd.end, entryOffset + entrySize);
    const version = entryOffset + 18 <= entryEnd ? readU16BE(moovData, entryOffset + 16) : 0;

    if (entryOffset + 36 <= entryEnd) {
      channels = readU16BE(moovData, entryOffset + 24) || 2;
      bitDepth = readU16BE(moovData, entryOffset + 26) || 16;
      const srFixed = readU32BE(moovData, entryOffset + 32) >>> 16;
      if (srFixed > 0) sampleRate = srFixed;
    }

    // QuickTime SoundSampleEntry v2 holds 64-bit float sampleRate, exact channels & LPCM flags!
    if (version === 2 && entryOffset + 72 <= entryEnd) {
      const srFloat = readFloatBE(moovData, entryOffset + 40, 8);
      if (Number.isFinite(srFloat) && srFloat >= 4000 && srFloat <= 384000) {
        sampleRate = Math.round(srFloat);
      }
      const ch32 = readU32BE(moovData, entryOffset + 48);
      if (ch32 > 0 && ch32 <= 32) channels = ch32;
      const bitsPerCh = readU32BE(moovData, entryOffset + 56);
      if (bitsPerCh > 0 && bitsPerCh <= 64) bitDepth = bitsPerCh;
      const formatFlags = readU32BE(moovData, entryOffset + 60);
      if (codec.toLowerCase() === 'lpcm') {
        isFloat = (formatFlags & 0x01) !== 0;
        isLittleEndian = (formatFlags & 0x02) === 0;
      }
    } else {
      const lc = codec.toLowerCase();
      isLittleEndian = lc === 'sowt' || lc === 'lpcm';
      isFloat = lc === 'fl32' || lc === 'fl64';
    }

    const childStart = entryOffset + (version === 2 ? 72 : version === 1 ? 52 : 36);
    if (childStart < entryEnd) {
      const subBoxes = parseBoxesInMemory(moovData, childStart, entryEnd);
      esdsBox = subBoxes.find((b) => b.type === 'esds') ?? null;
      if (!esdsBox) {
        const wave = subBoxes.find((b) => b.type === 'wave');
        if (wave) {
          esdsBox = findChildBox(moovData, wave, 'esds');
        }
      }
      if (esdsBox) {
        const asc = readEsdsAudioSpecificConfig(moovData, esdsBox);
        if (asc) description = asc.slice();
      }
      if (!description) {
        const dOps = subBoxes.find((b) => b.type === 'dOps');
        if (dOps && dOps.end > dOps.dataOffset) {
          // Convert MP4 dOps to standard OpusHead identification header for WebCodecs
          const body = moovData.subarray(dOps.dataOffset, dOps.end);
          if (body.byteLength >= 11) {
            const opusHead = new Uint8Array(19 + Math.max(0, body.byteLength - 11));
            opusHead.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64]); // 'OpusHead'
            opusHead[8] = 1; // version
            opusHead[9] = body[1]; // channel count
            // pre-skip (LE)
            opusHead[10] = body[3];
            opusHead[11] = body[2];
            // input sample rate (LE)
            opusHead[12] = body[7];
            opusHead[13] = body[6];
            opusHead[14] = body[5];
            opusHead[15] = body[4];
            // output gain (LE)
            opusHead[16] = body[9];
            opusHead[17] = body[8];
            opusHead[18] = body[10]; // channel mapping family
            if (body.byteLength > 11) opusHead.set(body.subarray(11), 19);
            description = opusHead;
          }
        }
        const dfLa = subBoxes.find((b) => b.type === 'dfLa');
        if (dfLa && dfLa.dataOffset + 4 < dfLa.end) {
          const payload = moovData.subarray(dfLa.dataOffset + 4, dfLa.end);
          const flacHdr = new Uint8Array(4 + payload.byteLength);
          flacHdr.set([0x66, 0x4c, 0x61, 0x43], 0); // 'fLaC'
          flacHdr.set(payload, 4);
          description = flacHdr;
        }
        const alac = subBoxes.find((b) => b.type === 'alac');
        if (alac && alac.dataOffset + 4 < alac.end) {
          description = moovData.slice(alac.dataOffset + 4, alac.end);
        }
      }
    }
  }

  return {
    trackId,
    timescale,
    durationSec,
    codec,
    sampleRate: sampleRate || 48000,
    channels: channels || 2,
    bitDepth,
    isLittleEndian,
    isFloat,
    esdsBox,
    description,
    stbl,
  };
}

/**
 * Scan fragmented MP4 (`moof`/`traf`/`trun`) segments for the given audio trackId.
 */
async function scanFragmentedMp4AudioSamples(
  reader: ByteReader,
  trackId: number,
  timescale: number,
  defaultSampleDur = 1024,
  defaultSampleSz = 0
): Promise<{ offset: number; size: number; timestampUs: number; durationUs: number }[]> {
  const packets: { offset: number; size: number; timestampUs: number; durationUs: number }[] = [];
  let pos = 0;
  let guard = 0;
  let runningDts = 0;

  while (pos + 8 <= reader.size && guard < 16384) {
    guard++;
    const hdr = await reader.read(pos, 16);
    if (hdr.byteLength < 8) break;
    let size = readU32BE(hdr, 0);
    const type = readFourCC(hdr, 4);
    let headerSize = 8;
    if (size === 1) {
      if (hdr.byteLength < 16) break;
      size = readU64BE(hdr, 8);
      headerSize = 16;
    } else if (size === 0) {
      size = reader.size - pos;
    }
    if (size < headerSize || !Number.isFinite(size)) break;

    if (type === 'moof' && size <= 8 * 1024 * 1024) {
      const moofData = await reader.read(pos, size);
      const moofBox = parseBoxesInMemory(moofData, 0, moofData.byteLength)[0];
      if (moofBox) {
        const trafs = parseBoxesInMemory(moofData, moofBox.dataOffset, moofBox.end).filter(
          (b) => b.type === 'traf'
        );
        for (const traf of trafs) {
          const tfhd = findChildBox(moofData, traf, 'tfhd');
          if (!tfhd || tfhd.dataOffset + 8 > tfhd.end) continue;
          const tfFlags = readU32BE(moofData, tfhd.dataOffset) & 0xffffff;
          const trafTrackId = readU32BE(moofData, tfhd.dataOffset + 4);
          if (trafTrackId !== trackId) continue;

          let p = tfhd.dataOffset + 8;
          let baseDataOffset = pos; // default = start of moof
          let defDur = defaultSampleDur;
          let defSize = defaultSampleSz;
          if (tfFlags & 0x000001) { baseDataOffset = readU64BE(moofData, p); p += 8; }
          if (tfFlags & 0x000002) { p += 4; }
          if (tfFlags & 0x000008) { defDur = readU32BE(moofData, p); p += 4; }
          if (tfFlags & 0x000010) { defSize = readU32BE(moofData, p); p += 4; }

          const tfdt = findChildBox(moofData, traf, 'tfdt');
          if (tfdt && tfdt.dataOffset + 8 <= tfdt.end) {
            const ver = moovVer(moofData, tfdt.dataOffset);
            runningDts = ver === 1 && tfdt.dataOffset + 12 <= tfdt.end
              ? readU64BE(moofData, tfdt.dataOffset + 4)
              : readU32BE(moofData, tfdt.dataOffset + 4);
          }

          const truns = parseBoxesInMemory(moofData, traf.dataOffset, traf.end).filter(
            (b) => b.type === 'trun'
          );
          let cursorOffset = baseDataOffset;
          for (const trun of truns) {
            if (trun.dataOffset + 8 > trun.end) continue;
            const trFlags = readU32BE(moofData, trun.dataOffset) & 0xffffff;
            const count = readU32BE(moofData, trun.dataOffset + 4);
            let tp = trun.dataOffset + 8;
            if (trFlags & 0x000001) {
              const dataOff = readI32BE(moofData, tp);
              cursorOffset = baseDataOffset + dataOff;
              tp += 4;
            }
            if (trFlags & 0x000004) tp += 4;

            for (let i = 0; i < count && tp <= trun.end; i++) {
              const dur = trFlags & 0x000100 ? readU32BE(moofData, tp) : defDur;
              if (trFlags & 0x000100) tp += 4;
              const sz = trFlags & 0x000200 ? readU32BE(moofData, tp) : defSize;
              if (trFlags & 0x000200) tp += 4;
              if (trFlags & 0x000400) tp += 4;
              if (trFlags & 0x000800) tp += 4;

              if (sz > 0) {
                packets.push({
                  offset: cursorOffset,
                  size: sz,
                  timestampUs: Math.round((runningDts / timescale) * 1_000_000),
                  durationUs: Math.round((dur / timescale) * 1_000_000),
                });
                cursorOffset += sz;
              }
              runningDts += dur;
            }
          }
        }
      }
    }
    pos += size;
  }

  return packets;
}

function moovVer(buf: Uint8Array, offset: number): number {
  return buf[offset] ?? 0;
}

/**
 * Extract a lossless audio-only M4A/MP4 buffer (and optional ADTS AAC buffer)
 * directly from any MP4/MOV/M4V/3GP file — zero re-encoding, bypasses H.265/HEVC/AV1 video!
 */
export async function demuxMp4AudioOnly(
  source: File | ArrayBuffer,
  onProgress?: (pct: number) => void
): Promise<{
  m4a?: ExtractedRawAudio;
  adts?: ExtractedRawAudio;
  codec: string;
  codecLabel: string;
} | null> {
  const reader = source instanceof File ? createFileReader(source) : createBufferReader(source);
  const { moov, brand } = await scanTopLevelMp4Boxes(reader);
  if (!moov) return null;

  const moovData = moov.data;
  const moovBox = parseBoxesInMemory(moovData, 0, moovData.byteLength)[0];
  if (!moovBox) return null;

  const moovChildren = parseBoxesInMemory(moovData, moovBox.dataOffset, moovBox.end);
  const mvhd = moovChildren.find((b) => b.type === 'mvhd');
  const audioTrak = moovChildren.find((b) => {
    if (b.type !== 'trak') return false;
    const hdlr = findNestedBox(moovData, b, ['mdia', 'hdlr']);
    return hdlr && hdlr.dataOffset + 12 <= hdlr.end && readFourCC(moovData, hdlr.dataOffset + 8) === 'soun';
  });

  if (!mvhd || !audioTrak) return null;
  const stbl = findNestedBox(moovData, audioTrak, ['mdia', 'minf', 'stbl']);
  if (!stbl) return null;

  const meta = parseAudioTrakMeta(moovData, audioTrak);
  const codec = meta.codec;
  const esdsBox = meta.esdsBox;
  const codecLabel = friendlyCodecLabel(codec);

  const rangesInfo = getTrackChunkRanges(moovData, stbl);
  if (!rangesInfo || rangesInfo.sampleRanges.length === 0) return null;

  // Read ONLY the audio byte spans from the file (skips 90-98% of the video!)
  const merged = mergeContiguousRanges(rangesInfo.sampleRanges, 16384);
  let totalAudioSpanBytes = 0;
  for (const m of merged) totalAudioSpanBytes += m.end - m.start;
  // Sanity limit: 160MB packed audio span
  if (totalAudioSpanBytes <= 0 || totalAudioSpanBytes > 160 * 1024 * 1024) return null;

  const spanBuffers: { start: number; data: Uint8Array }[] = [];
  let bytesRead = 0;
  for (const m of merged) {
    const data = await reader.read(m.start, m.end - m.start);
    spanBuffers.push({ start: m.start, data });
    bytesRead += data.byteLength;
    onProgress?.(Math.min(44, 10 + Math.round((bytesRead / totalAudioSpanBytes) * 34)));
  }

  const readSampleBytes = (origOffset: number, size: number): Uint8Array | null => {
    for (const sb of spanBuffers) {
      if (origOffset >= sb.start && origOffset + size <= sb.start + sb.data.byteLength) {
        const rel = origOffset - sb.start;
        return sb.data.subarray(rel, rel + size);
      }
    }
    return null;
  };

  // --- Build Option A: Minimal standalone audio-only M4A/MOV (zero re-encoding!) ---
  let m4a: ExtractedRawAudio | undefined;
  try {
    // Preserve original QuickTime 'qt  ' brand for MOV so Safari/Chrome accept SoundSampleEntry v1/v2!
    const isQt = brand.startsWith('qt');
    const mdatPayloadSize = totalAudioSpanBytes;
    const ftyp = new Uint8Array(28);
    writeU32BE(ftyp, 0, 28);
    ftyp.set([0x66, 0x74, 0x79, 0x70], 4); // 'ftyp'
    if (isQt) {
      ftyp.set([0x71, 0x74, 0x20, 0x20], 8); // 'qt  '
      writeU32BE(ftyp, 12, 0x00000200);
      ftyp.set([0x71, 0x74, 0x20, 0x20], 16); // 'qt  '
      ftyp.set([0x6d, 0x70, 0x34, 0x32], 20); // 'mp42'
      ftyp.set([0x69, 0x73, 0x6f, 0x6d], 24); // 'isom'
    } else {
      ftyp.set([0x4d, 0x34, 0x41, 0x20], 8); // 'M4A '
      writeU32BE(ftyp, 12, 0);
      ftyp.set([0x4d, 0x34, 0x41, 0x20], 16); // compatible 'M4A '
      ftyp.set([0x6d, 0x70, 0x34, 0x32], 20); // 'mp42'
      ftyp.set([0x69, 0x73, 0x6f, 0x6d], 24); // 'isom'
    }

    // Build chunk offset mapping from original offset -> packed mdat offset
    const offsetMap = (origOff: number): number | null => {
      let running = 0;
      for (const sb of spanBuffers) {
        if (origOff >= sb.start && origOff < sb.start + sb.data.byteLength) {
          return running + (origOff - sb.start);
        }
        running += sb.data.byteLength;
      }
      return null;
    };

    // Clone mvhd + audio trak verbatim, then patch ONLY stco/co64 chunk offsets
    const mvhdClone = moovData.slice(mvhd.offset, mvhd.end);
    const trakClone = moovData.slice(audioTrak.offset, audioTrak.end);
    const newMoovSize = 8 + mvhdClone.byteLength + trakClone.byteLength;
    const mdatHeaderSize = 8;
    const mdatBase = ftyp.byteLength + newMoovSize + mdatHeaderSize;

    // Patch stco or co64 inside trakClone
    const clonedTrakBox = parseBoxesInMemory(trakClone, 0, trakClone.byteLength)[0];
    const clonedStbl = clonedTrakBox ? findNestedBox(trakClone, clonedTrakBox, ['mdia', 'minf', 'stbl']) : null;
    if (clonedStbl) {
      const cStco = findChildBox(trakClone, clonedStbl, 'stco');
      const cCo64 = findChildBox(trakClone, clonedStbl, 'co64');
      let patchOk = true;
      if (cStco) {
        const count = readU32BE(trakClone, cStco.dataOffset + 4);
        let p = cStco.dataOffset + 8;
        for (let i = 0; i < count && p + 4 <= cStco.end; i++) {
          const orig = readU32BE(trakClone, p);
          const mapped = offsetMap(orig);
          if (mapped === null) {
            patchOk = false;
            break;
          }
          writeU32BE(trakClone, p, mdatBase + mapped);
          p += 4;
        }
      } else if (cCo64) {
        const count = readU32BE(trakClone, cCo64.dataOffset + 4);
        let p = cCo64.dataOffset + 8;
        for (let i = 0; i < count && p + 8 <= cCo64.end; i++) {
          const orig = readU64BE(trakClone, p);
          const mapped = offsetMap(orig);
          if (mapped === null) {
            patchOk = false;
            break;
          }
          writeU64BE(trakClone, p, mdatBase + mapped);
          p += 8;
        }
      } else {
        patchOk = false;
      }

      if (patchOk && mdatPayloadSize + ftyp.byteLength + newMoovSize + mdatHeaderSize <= 0xffffffff) {
        const totalSize = ftyp.byteLength + newMoovSize + mdatHeaderSize + mdatPayloadSize;
        const out = new Uint8Array(totalSize);
        let pos = 0;
        out.set(ftyp, pos);
        pos += ftyp.byteLength;

        writeU32BE(out, pos, newMoovSize);
        out.set([0x6d, 0x6f, 0x6f, 0x76], pos + 4); // 'moov'
        pos += 8;
        out.set(mvhdClone, pos);
        pos += mvhdClone.byteLength;
        out.set(trakClone, pos);
        pos += trakClone.byteLength;

        writeU32BE(out, pos, mdatHeaderSize + mdatPayloadSize);
        out.set([0x6d, 0x64, 0x61, 0x74], pos + 4); // 'mdat'
        pos += 8;
        for (const sb of spanBuffers) {
          out.set(sb.data, pos);
          pos += sb.data.byteLength;
        }

        m4a = {
          buffer: out.buffer,
          mimeType: 'audio/mp4',
          codec,
          codecLabel,
          isStandaloneAudio: true,
        };
      }
    }
  } catch {
    // proceed to ADTS fallback
  }

  // --- Build Option B: Raw ADTS AAC stream (works even on quirky Safari/Android MP4 decoders) ---
  let adts: ExtractedRawAudio | undefined;
  if (codec.toLowerCase() === 'mp4a' && esdsBox) {
    try {
      const asc = readEsdsAudioSpecificConfig(moovData, esdsBox);
      const cfg = asc ? parseAacConfig(asc) : null;
      if (cfg) {
        let adtsSize = 0;
        for (const s of rangesInfo.sampleRanges) {
          if (s.size > 0) adtsSize += s.size + 7;
        }
        if (adtsSize > 7 && adtsSize <= 100 * 1024 * 1024) {
          const out = new Uint8Array(adtsSize);
          let pos = 0;
          let ok = true;
          for (const s of rangesInfo.sampleRanges) {
            if (s.size <= 0) continue;
            const raw = readSampleBytes(s.offset, s.size);
            if (!raw) {
              ok = false;
              break;
            }
            const hdr = makeAdtsHeader(raw.byteLength, cfg.profile, cfg.freqIndex, cfg.channelConfig);
            out.set(hdr, pos);
            pos += 7;
            out.set(raw, pos);
            pos += raw.byteLength;
          }
          if (ok && pos > 7) {
            const trimmed = pos === out.byteLength ? out : out.slice(0, pos);
            adts = {
              buffer: trimmed.buffer,
              mimeType: 'audio/aac',
              codec,
              codecLabel: 'AAC',
              isStandaloneAudio: true,
            };
          }
        }
      }
    } catch {
      // ignore
    }
  }

  if (!m4a && !adts) return null;
  return { m4a, adts, codec, codecLabel };
}

// ---------------------------------------------------------------------------
// Packet-level MP4 / MOV / fMP4 Audio Reader (powers WebCodecs + pure-JS PCM)
// ---------------------------------------------------------------------------
export async function demuxMp4AudioPackets(
  source: File | ArrayBuffer
): Promise<AudioPacketStream | null> {
  const reader = source instanceof File ? createFileReader(source) : createBufferReader(source);
  const { moov, brand } = await scanTopLevelMp4Boxes(reader);
  if (!moov) return null;

  const moovData = moov.data;
  const moovBox = parseBoxesInMemory(moovData, 0, moovData.byteLength)[0];
  if (!moovBox) return null;

  const moovChildren = parseBoxesInMemory(moovData, moovBox.dataOffset, moovBox.end);
  const audioTrak = moovChildren.find((b) => {
    if (b.type !== 'trak') return false;
    const hdlr = findNestedBox(moovData, b, ['mdia', 'hdlr']);
    return hdlr && hdlr.dataOffset + 12 <= hdlr.end && readFourCC(moovData, hdlr.dataOffset + 8) === 'soun';
  });
  if (!audioTrak) return null;

  const meta = parseAudioTrakMeta(moovData, audioTrak);
  const codec = meta.codec;
  const lc = codec.toLowerCase();
  const isPcm = isMp4PcmCodec(codec);
  const webCodec = mapMp4CodecToWebCodec(codec, meta.description);
  if (!isPcm && !webCodec) return null;

  const kind: 'mp4' | 'mov' = brand.startsWith('qt') ? 'mov' : 'mp4';

  // Collect exact sample offsets + timestamps from stbl OR fragmented moof/traf/trun
  const rawPackets: { offset: number; size: number; timestampUs: number; durationUs: number }[] = [];
  if (meta.stbl) {
    const rangesInfo = getTrackChunkRanges(moovData, meta.stbl);
    if (rangesInfo && rangesInfo.sampleRanges.length > 0) {
      const durations = parseSttsDurations(moovData, meta.stbl, rangesInfo.sampleRanges.length);
      let dts = 0;
      const defaultDur = Math.max(1, Math.round(meta.timescale / (meta.sampleRate / 1024)));
      for (let i = 0; i < rangesInfo.sampleRanges.length; i++) {
        const sr = rangesInfo.sampleRanges[i];
        const dur = durations ? durations[i] || defaultDur : defaultDur;
        if (sr.size > 0) {
          rawPackets.push({
            offset: sr.offset,
            size: sr.size,
            timestampUs: Math.round((dts / meta.timescale) * 1_000_000),
            durationUs: Math.round((dur / meta.timescale) * 1_000_000),
          });
        }
        dts += dur;
      }
    }
  }

  // Fragmented MP4 fallback (empty stsz/stco)
  if (rawPackets.length === 0 && meta.trackId > 0) {
    let defDur = 1024;
    let defSize = 0;
    const mvex = moovChildren.find((b) => b.type === 'mvex');
    if (mvex) {
      const trexs = parseBoxesInMemory(moovData, mvex.dataOffset, mvex.end).filter((b) => b.type === 'trex');
      for (const trex of trexs) {
        if (trex.dataOffset + 24 <= trex.end && readU32BE(moovData, trex.dataOffset + 4) === meta.trackId) {
          defDur = readU32BE(moovData, trex.dataOffset + 12) || 1024;
          defSize = readU32BE(moovData, trex.dataOffset + 16) || 0;
        }
      }
    }
    const frag = await scanFragmentedMp4AudioSamples(reader, meta.trackId, meta.timescale, defDur, defSize);
    rawPackets.push(...frag);
  }

  if (rawPackets.length === 0) return null;

  return {
    kind,
    codec,
    codecLabel: friendlyCodecLabel(codec),
    webCodec,
    sampleRate: meta.sampleRate,
    channels: meta.channels,
    durationSec: meta.durationSec,
    description: meta.description,
    isPcm,
    bitDepth: meta.bitDepth,
    isLittleEndian: meta.isLittleEndian,
    isFloat: meta.isFloat,
    pcmEncoding: isPcm
      ? (lc as 'sowt' | 'twos' | 'lpcm' | 'in24' | 'in32' | 'fl32' | 'fl64' | 'ulaw' | 'alaw')
      : undefined,
    packetCount: rawPackets.length,
    async readPackets(onBatch, signal) {
      // Stream in compact range batches (<= 2MB each) so huge 4K MOVs use almost zero RAM
      const total = rawPackets.length;
      const BATCH_LIMIT = 256;
      let i = 0;
      while (i < total) {
        if (signal?.aborted) return;
        const endIdx = Math.min(total, i + BATCH_LIMIT);
        const batchRanges: AudioSampleRange[] = [];
        for (let k = i; k < endIdx; k++) {
          batchRanges.push({ offset: rawPackets[k].offset, size: rawPackets[k].size });
        }
        const merged = mergeContiguousRanges(batchRanges, 8192);
        const spans: { start: number; data: Uint8Array }[] = [];
        for (const m of merged) {
          if (m.end - m.start > 16 * 1024 * 1024) continue;
          const data = await reader.read(m.start, m.end - m.start);
          spans.push({ start: m.start, data });
        }
        const outBatch: AudioPacketSample[] = [];
        for (let k = i; k < endIdx; k++) {
          const pkt = rawPackets[k];
          let found: Uint8Array | null = null;
          for (const sp of spans) {
            if (pkt.offset >= sp.start && pkt.offset + pkt.size <= sp.start + sp.data.byteLength) {
              const rel = pkt.offset - sp.start;
              found = sp.data.subarray(rel, rel + pkt.size);
              break;
            }
          }
          if (!found) {
            found = await reader.read(pkt.offset, pkt.size);
          }
          if (found.byteLength > 0) {
            outBatch.push({
              data: found,
              timestampUs: pkt.timestampUs,
              durationUs: pkt.durationUs,
            });
          }
        }
        i = endIdx;
        const pct = Math.min(88, 22 + Math.round((i / total) * 66));
        if (outBatch.length > 0) {
          await onBatch(outBatch, pct);
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Streaming EBML (WebM / MKV) Audio Packet Demuxer (fixes WebM on iOS Safari!)
// ---------------------------------------------------------------------------
function readEbmlSignedVint(d: Uint8Array, pos: number): { value: number; length: number } | null {
  const raw = readEbmlVint(d, pos, true);
  if (!raw) return null;
  const bias = Math.pow(2, 7 * raw.length - 1) - 1;
  return { value: raw.value - bias, length: raw.length };
}

function splitEbmlBlockLaces(
  payload: Uint8Array,
  startOffset: number,
  flags: number
): Uint8Array[] {
  const lacing = (flags >>> 1) & 0x03;
  if (lacing === 0 || startOffset >= payload.byteLength) {
    return [payload.subarray(startOffset)];
  }
  const numFrames = payload[startOffset] + 1;
  let pos = startOffset + 1;
  if (numFrames <= 1 || pos >= payload.byteLength) {
    return [payload.subarray(startOffset)];
  }

  const frames: Uint8Array[] = [];
  if (lacing === 2) {
    // Fixed-size lacing
    const remaining = payload.byteLength - pos;
    const frameSize = Math.floor(remaining / numFrames);
    if (frameSize <= 0) return [payload.subarray(pos)];
    for (let i = 0; i < numFrames; i++) {
      const end = i === numFrames - 1 ? payload.byteLength : pos + frameSize;
      frames.push(payload.subarray(pos, end));
      pos = end;
    }
    return frames;
  }

  const sizes: number[] = [];
  if (lacing === 1) {
    // Xiph lacing
    for (let i = 0; i < numFrames - 1 && pos < payload.byteLength; i++) {
      let sz = 0;
      while (pos < payload.byteLength) {
        const b = payload[pos++];
        sz += b;
        if (b !== 255) break;
      }
      sizes.push(sz);
    }
  } else if (lacing === 3) {
    // EBML lacing
    const first = readEbmlVint(payload, pos, true);
    if (!first) return [payload.subarray(pos)];
    pos += first.length;
    let prev = first.value;
    sizes.push(prev);
    for (let i = 1; i < numFrames - 1 && pos < payload.byteLength; i++) {
      const diff = readEbmlSignedVint(payload, pos);
      if (!diff) break;
      pos += diff.length;
      prev += diff.value;
      sizes.push(Math.max(0, prev));
    }
  }

  for (const sz of sizes) {
    if (pos + sz > payload.byteLength) break;
    frames.push(payload.subarray(pos, pos + sz));
    pos += sz;
  }
  if (pos < payload.byteLength) {
    frames.push(payload.subarray(pos));
  }
  return frames;
}

export async function demuxWebmOrMkvAudioPackets(
  source: File | ArrayBuffer
): Promise<AudioPacketStream | null> {
  const reader = source instanceof File ? createFileReader(source) : createBufferReader(source);
  const scanSize = Math.min(reader.size, 512 * 1024);
  const head = await reader.read(0, scanSize);
  if (head.byteLength < 16) return null;
  if (!(head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3)) {
    return null;
  }

  const textSample = new TextDecoder('ascii', { fatal: false }).decode(
    head.subarray(0, Math.min(256, head.byteLength))
  );
  const kind: 'webm' | 'mkv' = textSample.toLowerCase().includes('webm') ? 'webm' : 'mkv';

  // Parse Info (TimestampScale) and Tracks (TrackNumber, CodecID, CodecPrivate, Audio)
  let timestampScaleNs = 1_000_000; // default 1ms
  let durationSec: number | undefined;
  let audioTrackNum = -1;
  let codecId = '';
  let codecPrivate: Uint8Array | undefined;
  let sampleRate = 48000;
  let channels = 2;
  let bitDepth = 16;

  // Locate Segment payload start (0x18538067)
  let segStart = 0;
  for (let i = 0; i + 8 < head.byteLength; i++) {
    if (head[i] === 0x18 && head[i + 1] === 0x53 && head[i + 2] === 0x80 && head[i + 3] === 0x67) {
      const sz = readEbmlVint(head, i + 4, true);
      if (sz) {
        segStart = i + 4 + sz.length;
        break;
      }
    }
  }

  // Parse Info (0x1549A966)
  for (let i = segStart; i + 8 < head.byteLength; i++) {
    if (head[i] === 0x15 && head[i + 1] === 0x49 && head[i + 2] === 0xa9 && head[i + 3] === 0x66) {
      const sz = readEbmlVint(head, i + 4, true);
      if (!sz) break;
      let p = i + 4 + sz.length;
      const end = Math.min(head.byteLength, p + sz.value);
      while (p + 2 < end) {
        const idV = readEbmlVint(head, p, false);
        if (!idV) break;
        const lenV = readEbmlVint(head, p + idV.length, true);
        if (!lenV) break;
        const vs = p + idV.length + lenV.length;
        const ve = Math.min(end, vs + lenV.value);
        if (idV.value === 0x2ad7b1) {
          const ts = readUIntBEVar(head, vs, lenV.value);
          if (ts > 0) timestampScaleNs = ts;
        } else if (idV.value === 0x4489 && (lenV.value === 4 || lenV.value === 8)) {
          const durVal = readFloatBE(head, vs, lenV.value);
          if (durVal > 0 && Number.isFinite(durVal)) {
            durationSec = (durVal * timestampScaleNs) / 1_000_000_000;
          }
        }
        p = ve;
        if (p <= vs - idV.length - lenV.length) break;
      }
      break;
    }
  }

  // Parse Tracks (0x1654AE6B)
  let firstClusterOffset = -1;
  for (let i = segStart; i + 4 < head.byteLength; i++) {
    if (head[i] === 0x16 && head[i + 1] === 0x54 && head[i + 2] === 0xae && head[i + 3] === 0x6b) {
      const sz = readEbmlVint(head, i + 4, true);
      if (!sz) break;
      const tracksStart = i + 4 + sz.length;
      const tracksEnd = Math.min(head.byteLength, tracksStart + sz.value);
      let tp = tracksStart;
      while (tp + 2 < tracksEnd) {
        if (head[tp] === 0xae) {
          const entrySz = readEbmlVint(head, tp + 1, true);
          if (!entrySz) break;
          const eStart = tp + 1 + entrySz.length;
          const eEnd = Math.min(tracksEnd, eStart + entrySz.value);
          let tNum = -1;
          let tType = 0;
          let tCodec = '';
          let tPriv: Uint8Array | undefined;
          let tSr = 48000;
          let tCh = 2;
          let tBd = 16;
          let ep = eStart;
          while (ep + 2 < eEnd) {
            const idV = readEbmlVint(head, ep, false);
            if (!idV) break;
            const lenV = readEbmlVint(head, ep + idV.length, true);
            if (!lenV) break;
            const vs = ep + idV.length + lenV.length;
            const ve = Math.min(eEnd, vs + lenV.value);
            if (idV.value === 0xd7) tNum = readUIntBEVar(head, vs, lenV.value);
            else if (idV.value === 0x83 && lenV.value >= 1) tType = head[vs];
            else if (idV.value === 0x86 && ve > vs) {
              tCodec = new TextDecoder('ascii', { fatal: false }).decode(head.subarray(vs, ve));
            } else if (idV.value === 0x63a2 && ve > vs) {
              tPriv = head.slice(vs, ve);
            } else if (idV.value === 0xe1) {
              // Audio settings sub-element
              let ap = vs;
              while (ap + 2 < ve) {
                const aid = readEbmlVint(head, ap, false);
                if (!aid) break;
                const alen = readEbmlVint(head, ap + aid.length, true);
                if (!alen) break;
                const avs = ap + aid.length + alen.length;
                const ave = Math.min(ve, avs + alen.value);
                if (aid.value === 0xb5 && (alen.value === 4 || alen.value === 8)) {
                  const sr = readFloatBE(head, avs, alen.value);
                  if (sr >= 4000 && sr <= 384000) tSr = Math.round(sr);
                } else if (aid.value === 0x9f) {
                  tCh = readUIntBEVar(head, avs, alen.value) || 2;
                } else if (aid.value === 0x6264) {
                  tBd = readUIntBEVar(head, avs, alen.value) || 16;
                }
                ap = ave;
                if (ap <= avs - aid.length - alen.length) break;
              }
            }
            ep = ve;
            if (ep <= vs - idV.length - lenV.length) break;
          }
          if (tType === 2 && audioTrackNum < 0) {
            audioTrackNum = tNum;
            codecId = tCodec;
            codecPrivate = tPriv;
            sampleRate = tSr;
            channels = tCh;
            bitDepth = tBd;
          }
          tp = eEnd;
        } else {
          tp++;
        }
      }
      firstClusterOffset = tracksEnd;
      break;
    }
  }

  if (audioTrackNum < 0 || !codecId) return null;

  const upperCodec = codecId.toUpperCase();
  const isPcm = upperCodec.startsWith('A_PCM/');
  const webCodec = mapEbmlCodecToWebCodec(codecId, codecPrivate);
  if (!isPcm && !webCodec) return null;

  const pcmEncoding = isPcm
    ? upperCodec.includes('FLOAT')
      ? bitDepth === 64 ? 'fl64' : 'fl32'
      : upperCodec.includes('BIG')
        ? bitDepth === 24 ? 'in24' : bitDepth === 32 ? 'in32' : 'twos'
        : bitDepth === 24 ? 'in24' : bitDepth === 32 ? 'in32' : 'sowt'
    : undefined;

  return {
    kind,
    codec: codecId,
    codecLabel: friendlyCodecLabel(codecId),
    webCodec,
    sampleRate,
    channels,
    durationSec,
    description: codecPrivate,
    isPcm,
    bitDepth,
    isLittleEndian: !upperCodec.includes('BIG'),
    isFloat: upperCodec.includes('FLOAT'),
    pcmEncoding,
    packetCount: 0,
    async readPackets(onBatch, signal) {
      // Load full WebM/MKV if <= 140MB for rock-solid fast sequential parsing
      if (reader.size > 140 * 1024 * 1024) return;
      const full = await reader.read(0, reader.size);
      const len = full.byteLength;

      // Find first Cluster (0x1F43B675)
      let pos = Math.max(0, firstClusterOffset);
      let foundCluster = false;
      while (pos + 4 < len) {
        if (
          full[pos] === 0x1f &&
          full[pos + 1] === 0x43 &&
          full[pos + 2] === 0xb6 &&
          full[pos + 3] === 0x75
        ) {
          foundCluster = true;
          break;
        }
        pos++;
      }
      if (!foundCluster) return;

      const batch: AudioPacketSample[] = [];
      let clusterTs = 0;
      const nsToUs = timestampScaleNs / 1000;

      const emitBlock = (vs: number, ve: number) => {
        if (ve - vs < 4) return;
        const tn = readEbmlVint(full, vs, true);
        if (!tn || tn.value !== audioTrackNum) return;
        const relTsOff = vs + tn.length;
        if (relTsOff + 3 > ve) return;
        const relTs = readI16BE(full, relTsOff);
        const flags = full[relTsOff + 2];
        const tsUs = Math.max(0, Math.round((clusterTs + relTs) * nsToUs));
        const frames = splitEbmlBlockLaces(full.subarray(0, ve), relTsOff + 3, flags);
        for (const frame of frames) {
          if (frame.byteLength > 0) {
            batch.push({ data: frame, timestampUs: tsUs, durationUs: 20_000 });
          }
        }
      };

      while (pos + 2 < len) {
        if (signal?.aborted) return;
        const idV = readEbmlVint(full, pos, false);
        if (!idV) {
          pos++;
          continue;
        }
        const lenV = readEbmlVint(full, pos + idV.length, true);
        if (!lenV) break;
        const vs = pos + idV.length + lenV.length;

        // Check for unknown-size element (all 1s in VINT data bits)
        const isUnknownSize =
          (lenV.length === 1 && full[pos + idV.length] === 0xff) ||
          (lenV.length === 8 && lenV.value >= 0x00fffffffffffffe);

        if (idV.value === 0x1f43b675) {
          // Enter Cluster body directly
          pos = vs;
          continue;
        }

        const ve = isUnknownSize ? len : Math.min(len, vs + lenV.value);

        if (idV.value === 0xe7 && !isUnknownSize) {
          clusterTs = readUIntBEVar(full, vs, lenV.value);
          pos = ve;
        } else if (idV.value === 0xa3 && !isUnknownSize) {
          emitBlock(vs, ve);
          pos = ve;
        } else if (idV.value === 0xa0 && !isUnknownSize) {
          // BlockGroup -> find Block (0xA1)
          let bp = vs;
          while (bp + 2 < ve) {
            const bid = readEbmlVint(full, bp, false);
            if (!bid) break;
            const blen = readEbmlVint(full, bp + bid.length, true);
            if (!blen) break;
            const bvs = bp + bid.length + blen.length;
            const bve = Math.min(ve, bvs + blen.value);
            if (bid.value === 0xa1) emitBlock(bvs, bve);
            bp = bve;
            if (bp <= bvs - bid.length - blen.length) break;
          }
          pos = ve;
        } else {
          pos = isUnknownSize ? vs : ve;
        }

        if (batch.length >= 256) {
          const pct = Math.min(88, 22 + Math.round((pos / len) * 66));
          await onBatch(batch.splice(0, batch.length), pct);
        }
      }

      if (batch.length > 0) {
        await onBatch(batch, 88);
      }
    },
  };
}
