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
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { useHotkeys } from "./use-hotkeys";

function Page({ hotkeys, onPress }: { hotkeys: string; onPress: () => void }) {
  useHotkeys(hotkeys, () => onPress(), { preventDefault: true }, [onPress]);
  return null;
}

function press(hotkeys: string, event: KeyboardEventInit) {
  const onPress = vi.fn();
  const { unmount } = render(<Page hotkeys={hotkeys} onPress={onPress} />);
  fireEvent.keyDown(document.body, event);
  unmount();
  return onPress.mock.calls.length === 1;
}

describe("useHotkeys", () => {
  it.each([
    ["US", { key: "z", code: "KeyZ" }],
    ["German", { key: "z", code: "KeyY" }],
    ["French", { key: "z", code: "KeyW" }],
    ["Russian", { key: "я", code: "KeyZ" }],
  ])("matches Ctrl+Z on a %s keyboard", (_layout, event) => {
    expect(press("mod+z", { ...event, ctrlKey: true })).toBe(true);
  });

  it("does not take a German Ctrl+Z for Ctrl+Y", () => {
    expect(press("ctrl+y", { key: "z", code: "KeyY", ctrlKey: true })).toBe(false);
  });

  it("matches symbols that need Shift", () => {
    expect(press("?", { key: "?", code: "Slash", shiftKey: true })).toBe(true);
    expect(press("slash", { key: "/", code: "Digit7", shiftKey: true })).toBe(true);
    expect(press("slash", { key: "-", code: "Slash" })).toBe(false);
  });

  it("matches the slash key by name or by character", () => {
    const event = { key: "/", code: "Slash", ctrlKey: true };
    expect(press("mod+slash", event)).toBe(true);
    expect(press("mod+/", event)).toBe(true);
  });

  it("matches digits typed with Option on macOS", () => {
    expect(press("alt+1, alt+2", { key: "™", code: "Digit2", altKey: true })).toBe(true);
  });

  it("matches any binding in a list and nothing else", () => {
    const bindings = "mod+arrowleft, mod+arrowup";
    expect(press(bindings, { key: "ArrowUp", code: "ArrowUp", ctrlKey: true })).toBe(true);
    expect(press(bindings, { key: "ArrowUp", code: "ArrowUp" })).toBe(false);
  });

  it("leaves the keys of an input method alone", () => {
    const event = { key: "Enter", code: "Enter", ctrlKey: true };
    expect(press("mod+enter", event)).toBe(true);
    expect(press("mod+enter", { ...event, isComposing: true })).toBe(false);
    // Safari sends the key after the word is accepted, with only this code to tell.
    expect(press("mod+enter", { ...event, keyCode: 229 })).toBe(false);
  });
});
