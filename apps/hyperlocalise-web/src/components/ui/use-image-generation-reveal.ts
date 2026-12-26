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
import { useCallback, useEffect, useState } from "react";

/** How long to keep the loader up after generation ends while the new image URL arrives. */
const AWAIT_RESULT_MS = 2_500;

type RevealState =
  | { phase: "idle"; generating: boolean }
  | { phase: "generating"; generating: true; startSrc: string | null }
  | { phase: "awaiting"; generating: false; startSrc: string | null }
  | { phase: "revealing"; generating: boolean; revealSrc: string };

/**
 * Keeps an `ImageGenerationLoadingCard` on screen after generation ends, until it has revealed the
 * new image. Pass whether generation is running and the current image URL; when generation stops
 * and the URL changes, the card gets it as `revealSrc` and the caller swaps to its normal image
 * view once `onRevealComplete` fires. A failed run (`failed`) or a URL that never changes ends
 * without a reveal.
 */
export function useImageGenerationReveal({
  generating,
  src,
  failed = false,
}: {
  generating: boolean;
  src: string | null | undefined;
  failed?: boolean;
}) {
  const current = src ?? null;
  const [state, setState] = useState<RevealState>(() =>
    generating
      ? { phase: "generating", generating: true, startSrc: current }
      : { phase: "idle", generating: false },
  );

  // Derive transitions while rendering, so the loader never drops out for a frame between them.
  let next = state;
  if (generating && next.phase !== "generating") {
    next = { phase: "generating", generating: true, startSrc: current };
  } else if (!generating && next.phase === "generating") {
    next = failed
      ? { phase: "idle", generating: false }
      : { phase: "awaiting", generating: false, startSrc: next.startSrc };
  }
  if (next.phase === "awaiting") {
    if (failed) {
      next = { phase: "idle", generating: false };
    } else if (current && current !== next.startSrc) {
      next = { phase: "revealing", generating: false, revealSrc: current };
    }
  }
  if (next !== state) setState(next);

  useEffect(() => {
    if (next.phase !== "awaiting") return;
    const timer = window.setTimeout(
      () =>
        setState((latest) =>
          latest.phase === "awaiting" ? { phase: "idle", generating: false } : latest,
        ),
      AWAIT_RESULT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [next.phase]);

  const onRevealComplete = useCallback(() => {
    setState((latest) =>
      latest.phase === "revealing" ? { phase: "idle", generating: latest.generating } : latest,
    );
  }, []);

  return {
    /** Whether the loading card should be on screen. */
    showLoader: next.phase !== "idle",
    revealSrc: next.phase === "revealing" ? next.revealSrc : null,
    onRevealComplete,
  };
}
