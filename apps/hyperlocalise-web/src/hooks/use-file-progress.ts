"use client";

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
import { useCallback, useState } from "react";

import { progressOfBytes, type FileProgress } from "@/components/ui/file-progress";

/**
 * How far each file of an upload is, by a key of the caller's, for `progress` of `FileRow`. A key
 * without one has not started.
 */
export function useFileProgress<Key>() {
  const [progress, setProgress] = useState<ReadonlyMap<Key, FileProgress>>(() => new Map());
  const show = useCallback(
    (key: Key, next: FileProgress) => setProgress((current) => new Map(current).set(key, next)),
    [],
  );
  const clear = useCallback(() => setProgress(new Map()), []);
  /** Sends one file: from its first byte to a check, or a red outline when it fails. */
  const track = useCallback(
    async <Result>(
      key: Key,
      send: (onSent: (sent: number, total: number) => void) => Promise<Result>,
    ) => {
      show(key, { state: "sending", sent: 0 });
      try {
        const result = await send((sent, total) => show(key, progressOfBytes(sent, total)));
        show(key, { state: "done" });
        return result;
      } catch (error) {
        show(key, { state: "failed" });
        throw error;
      }
    },
    [show],
  );
  return { progress, track, clear };
}
