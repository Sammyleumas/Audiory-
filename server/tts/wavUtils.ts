/**
 * Pure Node.js WAV buffer assembly helpers for Gemini 3.8 TTS output
 * (24kHz mono 16-bit PCM wrapped in standard 44-byte RIFF/WAVE header).
 */

export interface WavFormat {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Buffer;
}

export function parseWavBuffer(wav: Buffer): WavFormat {
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    // Assume raw 24kHz mono 16-bit L16 PCM fallback
    return {
      sampleRate: 24000,
      numChannels: 1,
      bitsPerSample: 16,
      pcmData: wav,
    };
  }

  let offset = 12;
  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let pcmStart = 44;
  let pcmSize = wav.length - 44;

  while (offset + 8 <= wav.length) {
    const chunkId = wav.toString('ascii', offset, offset + 4);
    const chunkSize = wav.readUInt32LE(offset + 4);
    if (chunkId === 'fmt ' && chunkSize >= 16 && offset + 24 <= wav.length) {
      numChannels = wav.readUInt16LE(offset + 10);
      sampleRate = wav.readUInt32LE(offset + 12);
      bitsPerSample = wav.readUInt16LE(offset + 22);
    } else if (chunkId === 'data') {
      pcmStart = offset + 8;
      pcmSize = Math.min(chunkSize, wav.length - pcmStart);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  return {
    sampleRate,
    numChannels,
    bitsPerSample,
    pcmData: wav.subarray(pcmStart, pcmStart + pcmSize),
  };
}

export function createSilencePcm(durationMs: number, sampleRate = 24000, numChannels = 1, bitsPerSample = 16): Buffer {
  const bytesPerSample = bitsPerSample / 8;
  const totalSamples = Math.max(0, Math.floor((sampleRate * durationMs) / 1000));
  return Buffer.alloc(totalSamples * numChannels * bytesPerSample, 0);
}

export function buildWavBuffer(
  pcmData: Buffer,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16,
): Buffer {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size for PCM
  header.writeUInt16LE(1, 20); // AudioFormat 1 = PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);

  return Buffer.concat([header, pcmData]);
}

export interface WavSegmentOffset {
  index: number;
  startSec: number;
  endSec: number;
}

export function concatWavBuffersWithOffsets(wavs: Buffer[], pauseBetweenMs = 280): {
  wav: Buffer;
  durationSec: number;
  offsets: WavSegmentOffset[];
} {
  if (wavs.length === 0) {
    throw new Error('Cannot assemble an empty audio buffer list.');
  }

  const parsed = wavs.map(parseWavBuffer);
  const { sampleRate, numChannels, bitsPerSample } = parsed[0];
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const pauseBuf = pauseBetweenMs > 0 ? createSilencePcm(pauseBetweenMs, sampleRate, numChannels, bitsPerSample) : null;
  const pauseSec = pauseBuf && byteRate > 0 ? pauseBuf.length / byteRate : 0;

  const segments: Buffer[] = [];
  const offsets: WavSegmentOffset[] = [];
  let cursorSec = 0;

  parsed.forEach((p, idx) => {
    const segDurSec = byteRate > 0 ? p.pcmData.length / byteRate : 0;
    offsets.push({
      index: idx,
      startSec: Math.round(cursorSec * 100) / 100,
      endSec: Math.round((cursorSec + segDurSec) * 100) / 100,
    });
    segments.push(p.pcmData);
    cursorSec += segDurSec;
    if (pauseBuf && idx < parsed.length - 1) {
      segments.push(pauseBuf);
      cursorSec += pauseSec;
    }
  });

  const combinedPcm = Buffer.concat(segments);
  const durationSec = byteRate > 0 ? Math.round((combinedPcm.length / byteRate) * 10) / 10 : 0;

  return {
    wav: buildWavBuffer(combinedPcm, sampleRate, numChannels, bitsPerSample),
    durationSec,
    offsets,
  };
}

export function concatWavBuffers(wavs: Buffer[], pauseBetweenMs = 280): {
  wav: Buffer;
  durationSec: number;
} {
  const { wav, durationSec } = concatWavBuffersWithOffsets(wavs, pauseBetweenMs);
  return { wav, durationSec };
}

