import type { IRResource } from '../../types';

export const BUILTIN_IRS: IRResource[] = [
  {
    id: 'builtin-small-room',
    name: 'Small Room',
    format: 'pcm-16',
    channels: 1,
    durationSec: 1.2,
    bytes: 115244,
    license: 'CC0 1.0 Universal',
    source: '/ir/small-room.wav',
    builtin: true,
  },
  {
    id: 'builtin-plate-studio',
    name: 'Plate Studio',
    format: 'pcm-16',
    channels: 1,
    durationSec: 1.8,
    bytes: 172844,
    license: 'CC0 1.0 Universal',
    source: '/ir/plate-studio.wav',
    builtin: true,
  },
  {
    id: 'builtin-large-hall',
    name: 'Large Hall',
    format: 'pcm-16',
    channels: 2,
    durationSec: 2.4,
    bytes: 460844,
    license: 'CC0 1.0 Universal',
    source: '/ir/large-hall.wav',
    builtin: true,
  },
];

export const DEFAULT_IR_ID = BUILTIN_IRS[0]!.id;
