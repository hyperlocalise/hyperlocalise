/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
/** How loud a sound is over time, to draw it. */
export type SoundPeaks = {
  /** The loudest point of each fiftieth of a second, from 0 to 1. */
  peaks: readonly number[];
  /** In seconds. */
  duration: number;
};

export const PEAKS_PER_SECOND = 50;
/** Quieter than this is drawn, and counted, as silence. */
export const SILENCE = 0.03;
/** The whole file is needed to draw its sound, so the sound of a larger one is not read. */
export const MAX_SOUND_FILE_BYTES = 100 * 1024 * 1024;
/** Enough to see speech, and a sixth of the memory of the real rate. */
const SAMPLE_RATE = 8000;

/** The peaks of all channels together. The loudest point of a sound is 1, so quiet ones show too. */
export function peaksOfChannels(channels: readonly Float32Array[], sampleRate: number): number[] {
  const length = Math.max(0, ...channels.map((channel) => channel.length));
  const step = sampleRate / PEAKS_PER_SECOND;
  const peaks = Array.from({ length: Math.ceil(length / step) }, () => 0);
  let loudest = 0;
  for (const channel of channels) {
    for (let index = 0; index < channel.length; index++) {
      const value = Math.abs(channel[index]!);
      const place = Math.floor(index / step);
      if (value > peaks[place]!) peaks[place] = value;
      if (value > loudest) loudest = value;
    }
  }
  // Noise that nobody hears is not made to look like speech.
  return loudest < 0.005 ? peaks.fill(0) : peaks.map((peak) => peak / loudest);
}

/** The moment of the last sound, in seconds. 0 for a silent file. */
export function soundEnd({ peaks }: SoundPeaks): number {
  return (peaks.findLastIndex((peak) => peak > SILENCE) + 1) / PEAKS_PER_SECOND;
}

/**
 * How many seconds the translation is still heard after the original has ended. Less than one
 * second is not worth a warning, so that is 0.
 */
export function secondsTooLong(original: SoundPeaks, translation: SoundPeaks): number {
  const seconds = soundEnd(translation) - original.duration;
  return seconds >= 1 ? seconds : 0;
}

async function readAtMost(response: Response, limit: number): Promise<ArrayBuffer | null> {
  if (Number(response.headers.get("Content-Length")) > limit || !response.body) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  return new Blob(parts).arrayBuffer();
}

/**
 * Reads the sound of a video or a sound file in the browser. Null when it has none, when the
 * browser can't read it, or when the file is too large.
 */
export async function readSoundPeaks(src: string, signal: AbortSignal): Promise<SoundPeaks | null> {
  const response = await fetch(src, { signal });
  if (!response.ok) {
    await response.body?.cancel();
    return null;
  }
  const file = await readAtMost(response, MAX_SOUND_FILE_BYTES);
  if (!file || signal.aborted) return null;
  // This context never plays: it only turns the file into numbers, at its own low rate.
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const sound = await context.decodeAudioData(file);
  const channels = Array.from({ length: sound.numberOfChannels }, (_, index) =>
    sound.getChannelData(index),
  );
  return { peaks: peaksOfChannels(channels, sound.sampleRate), duration: sound.duration };
}
