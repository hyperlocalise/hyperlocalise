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

import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { SEQUENCE_TIMEOUT_MS } from "./bind-shortcut";
import { Shortcut } from "./shortcut";
import { ShortcutHost } from "./shortcut-host";
import { activeKeys, isSingleKey, shortcutCaps } from "./shortcut-keys";
import { shortcutStore, type ShortcutDefinition } from "./shortcut-store";
import { useShortcutGroup } from "./use-shortcut-group";

function Page({ shortcuts }: { shortcuts: ShortcutDefinition[] }) {
  useShortcutGroup({ id: "page", label: "This page", priority: 20, shortcuts });
  return <input aria-label="Name" />;
}

function renderPage(shortcuts: ShortcutDefinition[]) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <ShortcutHost />
      <Page shortcuts={shortcuts} />
      <Shortcut keys="g>i" data-testid="hint" />
    </IntlProvider>,
  );
}

const goToInbox = (run = vi.fn()) => ({ id: "inbox", label: "Inbox", keys: "g>i", run });

afterEach(() => {
  shortcutStore.setSingleKeysEnabled(true);
  vi.useRealTimers();
});

describe("shortcut keys", () => {
  it("draws caps for each platform, either-or keys and sequences", () => {
    expect(shortcutCaps("mod+shift+z", true)).toEqual([[["⌘", "⇧", "Z"]]]);
    expect(shortcutCaps("mod+/ ?", false)).toEqual([[["Ctrl", "/"]], [["?"]]]);
    expect(shortcutCaps("g>i", false)).toEqual([[["G"], ["I"]]]);
  });

  it("counts only characters without Ctrl, Cmd or Alt as single keys", () => {
    expect(["c", "?", "g>i", "shift+a"].map(isSingleKey)).toEqual([true, true, true, true]);
    expect(["mod+k", "alt+1", "escape", "arrowdown"].map(isSingleKey)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(activeKeys("mod+/ ?", false)).toBe("mod+/");
  });
});

describe("useShortcutGroup", () => {
  it("runs a sequence, and keeps its second key from a shortcut on that key alone", async () => {
    const user = userEvent.setup();
    const inbox = vi.fn();
    const single = vi.fn();
    renderPage([goToInbox(inbox), { id: "single", label: "Single", keys: "i", run: single }]);

    await user.keyboard("gi");
    expect(inbox).toHaveBeenCalledOnce();
    expect(single).not.toHaveBeenCalled();

    await user.keyboard("i");
    expect(single).toHaveBeenCalledOnce();
    expect(inbox).toHaveBeenCalledOnce();
  });

  it("lets a key that ends no sequence do its own job", async () => {
    const user = userEvent.setup();
    const create = vi.fn();
    const inbox = vi.fn();
    renderPage([goToInbox(inbox), { id: "new", label: "New", keys: "c", run: create }]);

    await user.keyboard("gc");
    expect(create).toHaveBeenCalledOnce();
    await user.keyboard("i");
    expect(inbox).not.toHaveBeenCalled();
  });

  it("forgets the first key after a while", () => {
    vi.useFakeTimers();
    const inbox = vi.fn();
    renderPage([goToInbox(inbox)]);

    fireEvent.keyDown(document.body, { key: "g" });
    vi.advanceTimersByTime(SEQUENCE_TIMEOUT_MS);
    fireEvent.keyDown(document.body, { key: "i" });
    expect(inbox).not.toHaveBeenCalled();
  });

  it("forgets the first key on a click or a focus change", async () => {
    const user = userEvent.setup();
    const inbox = vi.fn();
    renderPage([goToInbox(inbox)]);
    const menuItem = document.createElement("button");
    document.body.append(menuItem);

    await user.keyboard("g");
    fireEvent.pointerDown(document.body);
    await user.keyboard("i");
    await user.keyboard("g");
    menuItem.focus();
    await user.keyboard("i");
    expect(inbox).not.toHaveBeenCalled();
    menuItem.remove();
  });

  it("leaves typing alone", async () => {
    const user = userEvent.setup();
    const inbox = vi.fn();
    renderPage([goToInbox(inbox)]);

    await user.type(screen.getByRole("textbox", { name: "Name" }), "gi");
    expect(inbox).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("gi");
  });

  it("stops with the component", async () => {
    const user = userEvent.setup();
    const inbox = vi.fn();
    const { unmount } = renderPage([goToInbox(inbox)]);
    unmount();
    await user.keyboard("gi");
    expect(inbox).not.toHaveBeenCalled();
    expect(shortcutStore.groups).toEqual([]);
  });
});

describe("shortcut list", () => {
  it("opens on ?, puts the page first, and finds rows by name or keys", async () => {
    const user = userEvent.setup();
    const inbox = vi.fn();
    renderPage([goToInbox(inbox), { id: "save", label: "Save", keys: "mod+s" }]);

    await user.keyboard("{Shift>}?{/Shift}");
    const dialog = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    const headings = () =>
      within(dialog)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent);
    expect(headings()).toEqual(["This page", "Everywhere"]);

    const search = within(dialog).getByRole("searchbox", { name: "Search shortcuts" });
    await user.type(search, "ctrl s");
    expect(within(dialog).getByText("Save")).toBeInTheDocument();
    expect(within(dialog).queryByText("Inbox")).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "zzz");
    expect(within(dialog).getByRole("status")).toHaveTextContent("No shortcuts match “zzz”.");
    expect(inbox).not.toHaveBeenCalled();
  });

  it("turns single keys off everywhere, and keeps the ones with Ctrl", async () => {
    const user = userEvent.setup();
    const inbox = vi.fn();
    renderPage([goToInbox(inbox)]);
    expect(screen.getByTestId("hint")).toBeInTheDocument();

    await user.keyboard("{Control>}/{/Control}");
    await user.click(screen.getByRole("switch", { name: "Single-key shortcuts" }));
    expect(screen.queryByTestId("hint")).not.toBeInTheDocument();
    await user.keyboard("{Control>}/{/Control}");
    expect(shortcutStore.helpOpen).toBe(false);

    await user.keyboard("gi");
    await user.keyboard("{Shift>}?{/Shift}");
    expect(inbox).not.toHaveBeenCalled();
    expect(shortcutStore.helpOpen).toBe(false);
    await user.keyboard("{Control>}/{/Control}");
    expect(shortcutStore.helpOpen).toBe(true);
  });
});
