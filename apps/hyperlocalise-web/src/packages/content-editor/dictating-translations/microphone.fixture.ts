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
import { encodeWav } from "./record-speech";

export type Microphone = "sound" | "silence" | "refused" | "missing";

/**
 * Stands in for the microphone in stories: a tone, or nothing, as long as the recorder ran. Returns
 * how to put the browser's own back.
 */
export function replaceMicrophone(microphone: Microphone) {
  const { mediaDevices } = navigator;
  const getUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
  const { MediaRecorder } = window;
  mediaDevices.getUserMedia = async () => {
    if (microphone === "refused") throw new DOMException("", "NotAllowedError");
    if (microphone === "missing") throw new DOMException("", "NotFoundError");
    return new MediaStream();
  };
  window.MediaRecorder = class extends EventTarget {
    state = "inactive";
    mimeType = "audio/wav";
    private startedAt = 0;

    start() {
      this.state = "recording";
      this.startedAt = performance.now();
    }

    stop() {
      this.state = "inactive";
      const samples = new Float32Array(Math.round((performance.now() - this.startedAt) * 16));
      if (microphone === "sound") samples.forEach((_, i) => (samples[i] = Math.sin(i / 8) / 2));
      this.dispatchEvent(new BlobEvent("dataavailable", { data: encodeWav(samples) }));
      this.dispatchEvent(new Event("stop"));
    }
  } as unknown as typeof window.MediaRecorder;
  return () => {
    mediaDevices.getUserMedia = getUserMedia;
    window.MediaRecorder = MediaRecorder;
  };
}
