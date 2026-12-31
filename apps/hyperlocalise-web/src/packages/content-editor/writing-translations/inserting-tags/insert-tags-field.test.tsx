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
import { act, createEvent, fireEvent, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";
import { ContentEditorTargetEditor } from "@/packages/content-editor/writing-translations/translation-field";

import { insertTagsOnKey } from "../insert-tags-textarea";

const NEXT = { key: "F8" };
const ALL = { key: "F8", ctrlKey: true, shiftKey: true };
const NONE = { key: "F8", ctrlKey: true };

/** Whether the browser still handles the key. */
function press(box: HTMLElement, init: KeyboardEventInit = NEXT) {
  const event = createEvent.keyDown(box, init);
  fireEvent(box, event);
  return !event.defaultPrevented;
}

describe("inserting tags in the translation field", () => {
  async function open(sourceText: string, initial: string, disabled = false) {
    function Host() {
      const [value, setValue] = useState(initial);
      return (
        <>
          <ContentEditorTargetEditor
            locale="fr-FR"
            sourceText={sourceText}
            sourcePath="app.json"
            value={value}
            disabled={disabled}
            onChange={setValue}
          />
          <output data-testid="saved">{value}</output>
        </>
      );
    }
    renderWithIntl(<Host />);
    const box = (await screen.findByRole("textbox")) as HTMLElement & { editor: Editor };
    return {
      box,
      editor: box.editor,
      text: () => box.editor.getText({ blockSeparator: "\n" }),
      saved: () => screen.getByTestId("saved").textContent,
    };
  }

  it("inserts one piece after the other at the cursor", async () => {
    const { box, editor, text, saved } = await open("<b>{name}</b> has 3", "");
    act(() => void editor.commands.focus("end"));
    expect(press(box)).toBe(false);
    press(box);
    expect(text()).toBe("<b>{name}");
    press(box);
    act(() => void editor.commands.insertContent(" a "));
    // The Mac's key. With Option held, it types another character.
    press(box, { key: "ˇ", code: "KeyT", altKey: true, shiftKey: true });
    expect(text()).toBe("<b>{name}</b> a 3");
    await waitFor(() => expect(saved()).toBe("<b>{name}</b> a 3"));
    expect(press(box)).toBe(false);
    expect(text()).toBe("<b>{name}</b> a 3");
  });

  it("puts a pair around the selected text, and undo takes it back at once", async () => {
    const { box, editor, text } = await open("Read <b>this</b>", "Lisez ceci");
    act(() => void editor.commands.setTextSelection({ from: 7, to: 11 }));
    press(box);
    expect(text()).toBe("Lisez <b>ceci</b>");
    expect(editor.state.selection.empty).toBe(true);
    expect(editor.state.selection.from).toBe(18);
    act(() => void editor.commands.undo());
    expect(text()).toBe("Lisez ceci");
  });

  it("puts a pair around everything over several lines", async () => {
    const { box, editor, text } = await open("<b>One\ntwo</b>", "Un\ndeux");
    act(() => void editor.commands.selectAll());
    press(box);
    expect(text()).toBe("<b>Un\ndeux</b>");
  });

  it("offers the next piece after an undo", async () => {
    const { box, editor, text } = await open("3 apples for {name}", "trois ");
    act(() => void editor.commands.focus("end"));
    press(box);
    expect(text()).toBe("trois 3");
    act(() => void editor.commands.undo());
    press(box);
    expect(text()).toBe("trois {name}");
  });

  it("inserts all missing tags, and removes all, with keys and buttons", async () => {
    const { box, editor, text } = await open("<b>{name}</b> has 3", "Voici {name}");
    act(() => void editor.commands.focus("end"));
    const insertAll = screen.getByRole("button", {
      name: "Insert all missing tags and placeholders",
    });
    const removeAll = screen.getByRole("button", { name: "Remove all tags and placeholders" });
    press(box, ALL);
    expect(text()).toBe("Voici {name}<b></b>");
    await waitFor(() => expect(insertAll).toBeDisabled());
    press(box, NONE);
    expect(text()).toBe("Voici ");
    await waitFor(() => expect(removeAll).toBeDisabled());
    fireEvent.click(insertAll);
    expect(text()).toBe("Voici <b>{name}</b>");
    await waitFor(() => expect(removeAll).toBeEnabled());
    fireEvent.click(removeAll);
    expect(text()).toBe("Voici ");
  });

  it("changes nothing in a locked field", async () => {
    const { box, text } = await open("{name}", "a", true);
    press(box);
    press(box, ALL);
    expect(text()).toBe("a");
  });
});

describe("inserting tags in a plain text box", () => {
  function open(sourceText: string, initial: string) {
    function Host() {
      const [value, setValue] = useState(initial);
      return (
        <>
          <textarea
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => insertTagsOnKey(event, { sourceText, isPluralForm: true })}
          />
          <output>{value}</output>
        </>
      );
    }
    renderWithIntl(<Host />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox");
    box.setSelectionRange(initial.length, initial.length);
    return box;
  }

  it("inserts the number sign and the placeholders of a plural form", () => {
    const box = open("# files for {name}", "");
    expect(press(box)).toBe(false);
    press(box);
    expect(box.value).toBe("#{name}");
    expect(screen.getByRole("status").textContent).toBe("#{name}");
    expect(box.selectionStart).toBe(7);
  });

  it("puts a pair around the selection", () => {
    const box = open("<b>#</b> files", "# fichiers");
    box.setSelectionRange(0, 1);
    press(box);
    expect(box.value).toBe("<b>#</b> fichiers");
    expect([box.selectionStart, box.selectionEnd]).toEqual([8, 8]);
  });

  it("inserts all and removes all", () => {
    const box = open("<b>#</b> of {total}", "sur ");
    press(box, ALL);
    expect(box.value).toBe("sur <b>#</b>{total}");
    press(box, NONE);
    expect(box.value).toBe("sur ");
    expect(press(box, { key: "F7" })).toBe(true);
  });
});
