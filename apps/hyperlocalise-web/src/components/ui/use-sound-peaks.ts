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
import { useEffect, useState } from "react";

import { readSoundPeaks } from "@/lib/primitives/media/sound-peaks";

import type { WaveSound } from "./sound-wave";

/** The sound of a video, to draw it. This downloads the whole file. `none` when there is no video, or none that can be read. */
export function useSoundPeaks(src: string | null): WaveSound {
  const [read, setRead] = useState<{ src: string; sound: WaveSound } | null>(null);
  useEffect(() => {
    if (!src) return;
    const controller = new AbortController();
    void readSoundPeaks(src, controller.signal)
      // A video without sound fails too: browsers don't say which it was.
      .catch(() => null)
      .then((peaks) => {
        if (!controller.signal.aborted) setRead({ src, sound: peaks ?? "none" });
      });
    return () => controller.abort();
  }, [src]);
  if (!src) return "none";
  return read?.src === src ? read.sound : "loading";
}
