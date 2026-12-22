import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const sampleRate = 48000;
const outputDir = join(process.cwd(), 'public', 'ir');
mkdirSync(outputDir, { recursive: true });

function writeWav(path, { durationSec, channels, seed, decay, brightness }) {
  const frames = Math.floor(durationSec * sampleRate);
  const dataBytes = frames * channels * 2;
  const buffer = Buffer.alloc(44 + dataBytes);

  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channels * 2, 28);
  buffer.writeUInt16LE(channels * 2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataBytes, 40);

  let state = seed >>> 0;
  const nextRandom = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0xffffffff * 2 - 1;
  };

  let lp = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    const time = frame / sampleRate;
    const envelope = Math.exp(-time / decay);
    const noise = nextRandom();
    lp += (noise - lp) * brightness;
    let value = frame === 0 ? 0.85 : lp * envelope * 0.65;
    value = Math.max(-1, Math.min(1, value));
    const sample = Math.round(value * 32767);

    for (let channel = 0; channel < channels; channel += 1) {
      const channelSample = channel === 0 ? sample : Math.round(sample * 0.94);
      buffer.writeInt16LE(channelSample, 44 + (frame * channels + channel) * 2);
    }
  }

  writeFileSync(path, buffer);
  return { bytes: buffer.length, frames, channels };
}

const specs = [
  {
    file: 'small-room.wav',
    durationSec: 1.2,
    channels: 1,
    seed: 101,
    decay: 0.18,
    brightness: 0.35,
  },
  {
    file: 'plate-studio.wav',
    durationSec: 1.8,
    channels: 1,
    seed: 202,
    decay: 0.35,
    brightness: 0.55,
  },
  {
    file: 'large-hall.wav',
    durationSec: 2.4,
    channels: 2,
    seed: 303,
    decay: 0.6,
    brightness: 0.25,
  },
];

for (const spec of specs) {
  const info = writeWav(join(outputDir, spec.file), spec);
  console.log(`${spec.file}: ${info.bytes} bytes, ${info.channels} ch`);
}
