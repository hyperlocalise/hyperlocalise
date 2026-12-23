// @vitest-environment happy-dom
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
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useOpenCreateFromUrl } from "./use-open-create-from-url";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

describe("useOpenCreateFromUrl", () => {
  beforeEach(() => window.history.replaceState(null, "", "/glossaries"));

  it("opens the dialog and cleans the address, also when the page is already open", () => {
    const open = vi.fn();
    const { rerender } = renderHook(() => useOpenCreateFromUrl(open));
    expect(open).not.toHaveBeenCalled();

    window.history.replaceState(null, "", "/glossaries?sort=name&create=1");
    rerender();
    expect(open).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe("?sort=name");
  });

  it("waits until the dialog can open", () => {
    window.history.replaceState(null, "", "/glossaries?create=1");
    const open = vi.fn();
    const { rerender } = renderHook(({ ready }) => useOpenCreateFromUrl(open, { ready }), {
      initialProps: { ready: false },
    });
    expect(open).not.toHaveBeenCalled();
    rerender({ ready: true });
    expect(open).toHaveBeenCalledTimes(1);
  });
});
