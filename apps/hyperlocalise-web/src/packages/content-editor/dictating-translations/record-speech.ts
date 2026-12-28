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
/** The server takes only this. Its size gives its length, which the workspace pays for. */
const SAMPLE_RATE = 16_000;

/** The server refuses a longer recording. */
export const MAX_SPEECH_SECONDS = 120;

/** Quieter or shorter than any word. A speech model makes words up when it hears nothing. */
const SILENCE = 0.005;
const SHORTEST_SECONDS = 0.2;

const subscribeToNothing = () => () => {};
const isRecorderAvailable = () =>
  typeof MediaRecorder !== "undefined" && navigator.mediaDevices !== undefined;

/** For `useSyncExternalStore`: whether this browser can record. It can't on a page without HTTPS. */
export const recorderAvailability = [subscribeToNothing, isRecorderAvailable, () => false] as const;

export type SpeechRecording = {
  /** Ends the recording. Null when there is no sound in it. */
  finish: () => Promise<Blob | null>;
  /** Ends the recording and throws it away. */
  cancel: () => void;
};

/** Starts to record, after the browser asked for the microphone where it has to. */
export async function recordSpeech(): Promise<SpeechRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  try {
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    recorder.addEventListener("dataavailable", (event) => parts.push(event.data));
    // Also comes when the microphone is unplugged, so `finish` keeps what was said until then.
    const stopped = new Promise<void>((resolve) => {
      recorder.addEventListener("stop", () => resolve(), { once: true });
    });
    const stop = () => {
      if (recorder.state !== "inactive") recorder.stop();
      release();
    };
    recorder.start();
    return {
      finish: async () => {
        stop();
        await stopped;
        const recorded = await new Blob(parts, { type: recorder.mimeType }).arrayBuffer();
        if (recorded.byteLength === 0) return null;
        // Decoding in a context of this rate also converts the recording to it.
        const sound = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(recorded);
        const samples = sound.getChannelData(0).subarray(0, MAX_SPEECH_SECONDS * SAMPLE_RATE);
        return hasSpeech(samples) ? encodeWav(samples) : null;
      },
      cancel: stop,
    };
  } catch (error) {
    release();
    throw error;
  }
}

/** Whether there is anything to hear in it. */
export function hasSpeech(samples: Float32Array): boolean {
  return (
    samples.length >= SHORTEST_SECONDS * SAMPLE_RATE &&
    samples.some((sample) => Math.abs(sample) > SILENCE)
  );
}

/** The samples as a 16-bit mono WAV file. */
export function encodeWav(samples: Float32Array): Blob {
  const headerBytes = 44;
  const view = new DataView(new ArrayBuffer(headerBytes + samples.length * 2));
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) {
      view.setUint8(offset + index, text.charCodeAt(index));
    }
  };
  writeText(0, "RIFF");
  view.setUint32(4, view.byteLength - 8, true);
  writeText(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => {
    const clipped = Math.max(-1, Math.min(1, sample));
    view.setInt16(headerBytes + index * 2, clipped * 0x7fff, true);
  });
  return new Blob([view.buffer], { type: "audio/wav" });
}
