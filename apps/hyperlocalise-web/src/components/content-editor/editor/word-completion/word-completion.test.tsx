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

import { act, fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorTargetEditor } from "@/components/content-editor/editor/content-editor-target-editor";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import type { WordCompletionSource } from "./use-word-completion-source";
import { acceptWord, wordCompletionKey, wordCompletionTakesKey } from "./word-completion-extension";

const SOURCE: WordCompletionSource = {
  targetLocale: "de-DE",
  getIntelligence: () => ({
    glossaryTerms: [
      { id: "1", source: "workspace", target: "Arbeitsbereich", approved: true, forbidden: false },
    ],
    aiSuggestion: "Neuen Arbeitsplatz löschen",
  }),
  getOtherTranslations: () => ["Neue Arbeitszeit erfassen"],
};

type TiptapElement = HTMLElement & { editor: import("@tiptap/core").Editor };

async function open() {
  const onChange = vi.fn();
  function Host() {
    const [value, setValue] = useState("");
    return (
      <ContentEditorTargetEditor
        sourceText="Delete {name}"
        value={value}
        completion={SOURCE}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
      />
    );
  }
  renderWithContentEditorProviders(<Host />);
  const box = (await screen.findByRole("textbox")) as TiptapElement;
  const { editor } = box;
  act(() => void editor.commands.focus("end"));
  return {
    box,
    editor,
    onChange,
    /** One transaction per character, as the browser's key presses make. */
    type: (text: string) =>
      act(() => {
        for (const character of text) editor.view.dispatch(editor.state.tr.insertText(character));
      }),
    press: (key: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(box, { key, ...init }),
    options: () => screen.queryAllByRole("option").map((option) => option.textContent),
    text: () => editor.getText({ blockSeparator: "\n" }),
  };
}

describe("word completion in the translation box", () => {
  it("lists words while typing, and Tab takes the highlighted one", async () => {
    const { type, press, options, text, onChange } = await open();
    type("arb");
    expect(options()).toEqual([
      expect.stringContaining("Arbeitsbereich"),
      expect.stringContaining("Arbeitsplatz"),
      expect.stringContaining("Arbeitszeit"),
    ]);
    expect(screen.getByText("Suggested: Arbeitsbereich. Press Tab to use it.")).toBeInTheDocument();

    press("Tab");
    expect(text()).toBe("Arbeitsbereich");
    expect(onChange).toHaveBeenLastCalledWith("Arbeitsbereich");
    expect(options()).toEqual([]);
  });

  it("starts a new line with Enter, unless an arrow key picked a word", async () => {
    const { box, type, press, options, text } = await open();
    type("arb");
    press("Enter");
    expect(text()).toBe("arb\n");
    expect(options()).toEqual([]);

    type("arb");
    press("ArrowDown");
    expect(box).toHaveAttribute("aria-activedescendant", screen.getAllByRole("option")[1]!.id);
    press("Enter");
    expect(text()).toBe("arb\nArbeitsplatz");
  });

  it("closes with Escape, and keeps the key from the row around it", async () => {
    const { box, type, press, options, text } = await open();
    const onKeyDown = vi.fn();
    box.parentElement!.addEventListener("keydown", onKeyDown);
    type("arb");
    press("Escape");
    expect(options()).toEqual([]);
    expect(text()).toBe("arb");
    expect(onKeyDown).not.toHaveBeenCalled();
    press("Escape");
    expect(onKeyDown).toHaveBeenCalledOnce();
  });

  it("brings back what was typed with undo, and offers nothing for it", async () => {
    const { editor, type, press, options, text } = await open();
    type("arb");
    press("Tab");
    act(() => void editor.commands.undo());
    expect(text()).toBe("arb");
    expect(options()).toEqual([]);
  });

  it("takes a clicked word", async () => {
    const { type, text } = await open();
    type("arb");
    fireEvent.click(screen.getAllByRole("option")[2]!);
    expect(text()).toBe("Arbeitszeit");
  });

  it("stays closed for inserted text, or a moved cursor", async () => {
    const { editor, type, options } = await open();
    act(() => void editor.commands.insertContent("Neue arb"));
    expect(options()).toEqual([]);
    type("e");
    expect(options()).not.toEqual([]);
    act(() => void editor.commands.setTextSelection(1));
    expect(options()).toEqual([]);
  });

  it("leaves shortcuts and Shift+Tab alone", async () => {
    const { type, press, text } = await open();
    type("arb");
    press("Tab", { shiftKey: true });
    press("ArrowDown", { altKey: true });
    expect(text()).toBe("arb");
  });

  it("offers nothing and takes no key while an input method composes a word", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { box, type, press, options, text } = await open();
      type("ar");
      expect(options()).not.toEqual([]);
      act(
        () => void box.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })),
      );
      expect(options()).toEqual([]);
      type("b");
      expect(options()).toEqual([]);
      press("Tab", { isComposing: true });
      press("Enter", { isComposing: true });
      expect(text()).toBe("arb");

      act(() => {
        box.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
        vi.advanceTimersByTime(50);
      });
      expect(options()).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells a wrapper which keys belong to the open list", async () => {
    const { box, editor, type, press } = await open();
    const takes = (key: string, shiftKey = false) =>
      wordCompletionTakesKey({ key, shiftKey, target: box });
    expect(takes("Tab")).toBe(false);
    type("arb");
    expect([takes("Tab"), takes("Escape"), takes("Enter"), takes("Tab", true)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    press("ArrowUp");
    expect(takes("Enter")).toBe(true);
    expect(wordCompletionKey.getState(editor.state)).toMatchObject({ index: 2, picked: true });
    act(() => void acceptWord(editor.view, 0));
    expect(takes("Escape")).toBe(false);
  });
});
