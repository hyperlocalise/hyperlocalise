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
// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { useImageGenerationReveal } from "./use-image-generation-reveal";

type Props = { generating: boolean; src: string | null; failed?: boolean };

function setup(initial: Props) {
  return renderHook((props: Props) => useImageGenerationReveal(props), { initialProps: initial });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("useImageGenerationReveal", () => {
  it("keeps the loader up until the new image has been revealed", () => {
    const hook = setup({ generating: true, src: "old.png" });
    expect(hook.result.current).toMatchObject({ showLoader: true, revealSrc: null });

    hook.rerender({ generating: false, src: "old.png" });
    expect(hook.result.current).toMatchObject({ showLoader: true, revealSrc: null });

    hook.rerender({ generating: false, src: "new.png" });
    expect(hook.result.current).toMatchObject({ showLoader: true, revealSrc: "new.png" });

    act(() => hook.result.current.onRevealComplete());
    expect(hook.result.current).toMatchObject({ showLoader: false, revealSrc: null });
  });

  it("drops the loader at once when the run fails", () => {
    const hook = setup({ generating: true, src: "old.png" });

    hook.rerender({ generating: false, src: "old.png", failed: true });

    expect(hook.result.current.showLoader).toBe(false);
  });

  it("gives up waiting when the image never changes", () => {
    vi.useFakeTimers();
    const hook = setup({ generating: true, src: "old.png" });
    hook.rerender({ generating: false, src: "old.png" });

    act(() => {
      vi.advanceTimersByTime(3_000);
    });

    expect(hook.result.current.showLoader).toBe(false);
  });

  it("never shows the loader when nothing is generating", () => {
    const hook = setup({ generating: false, src: "old.png" });

    hook.rerender({ generating: false, src: "new.png" });

    expect(hook.result.current.showLoader).toBe(false);
  });
});
