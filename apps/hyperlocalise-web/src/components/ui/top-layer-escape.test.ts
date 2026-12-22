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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { useEscapeAfterNestedPopup } from "./top-layer-escape";

function escapeFrom(target: Element) {
  const onOpenChange = vi.fn();
  const details = {
    reason: "escape-key",
    event: { target } as unknown as Event,
    cancel: vi.fn(),
    allowPropagation: vi.fn(),
  };
  const { result } = renderHook(() => useEscapeAfterNestedPopup(onOpenChange));
  result.current(false, details);
  return { onOpenChange, details };
}

function optionIn(page: Document) {
  const popup = page.createElement("div");
  popup.setAttribute("popover", "manual");
  const option = page.createElement("div");
  popup.append(option);
  page.body.append(popup);
  return option;
}

afterEach(() => vi.unstubAllGlobals());

describe("useEscapeAfterNestedPopup", () => {
  it("keeps the dialog open when Escape comes from a popup", () => {
    const { onOpenChange, details } = escapeFrom(optionIn(document));
    expect(details.cancel).toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("does the same in a popout window, which has its own Element class", () => {
    const option = optionIn(document);
    vi.stubGlobal("Element", class {});
    expect(option instanceof Element).toBe(false);

    const { onOpenChange, details } = escapeFrom(option);
    expect(details.cancel).toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes the dialog when Escape comes from the dialog itself", () => {
    const { onOpenChange, details } = escapeFrom(document.body);
    expect(details.cancel).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false, details);
  });
});
