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
const SAMPLE_RATE = 8_000;
const HEADER_BYTES = 44;

/** A sound file with one steady tone for this many seconds, which every browser can read. */
export function wavTone(seconds: number) {
  const samples = Math.round(seconds * SAMPLE_RATE);
  const bytes = samples * 2;
  const file = Buffer.alloc(HEADER_BYTES + bytes);
  file.write("RIFF", 0, "latin1");
  file.writeUInt32LE(HEADER_BYTES - 8 + bytes, 4);
  file.write("WAVEfmt ", 8, "latin1");
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20); // PCM
  file.writeUInt16LE(1, 22); // One channel
  file.writeUInt32LE(SAMPLE_RATE, 24);
  file.writeUInt32LE(SAMPLE_RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write("data", 36, "latin1");
  file.writeUInt32LE(bytes, 40);
  for (let index = 0; index < samples; index++) {
    const value = Math.sin((2 * Math.PI * 440 * index) / SAMPLE_RATE);
    file.writeInt16LE(Math.round(value * 20_000), HEADER_BYTES + index * 2);
  }
  return file;
}
