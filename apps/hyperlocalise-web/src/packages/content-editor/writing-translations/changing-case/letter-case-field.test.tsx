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

import { act, createEvent, fireEvent, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";
import { ContentEditorTargetEditor } from "@/packages/content-editor/writing-translations/translation-field";

import { switchLetterCaseOnKey } from "../letter-case-textarea";

/** Whether the browser still handles the key, such as with its own search. */
function press(box: HTMLElement, init: KeyboardEventInit = { key: "F3", shiftKey: true }) {
  const event = createEvent.keyDown(box, init);
  fireEvent(box, event);
  return !event.defaultPrevented;
}

describe("switching letter case in the translation field", () => {
  async function open(initial: string, disabled = false) {
    function Host() {
      const [value, setValue] = useState(initial);
      return (
        <ContentEditorTargetEditor
          locale="fr-FR"
          sourceText="Source"
          sourcePath="app.json"
          value={value}
          disabled={disabled}
          onChange={setValue}
        />
      );
    }
    renderWithIntl(<Host />);
    const box = (await screen.findByRole("textbox")) as HTMLElement & { editor: Editor };
    const { editor } = box;
    const selected = () =>
      editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, "\n");
    return { box, editor, selected, text: () => editor.getText({ blockSeparator: "\n" }) };
  }

  it("changes the word at the cursor and leaves the cursor there", async () => {
    const { box, editor, text } = await open("annuler ma commande");
    act(() => void editor.commands.setTextSelection(4));
    expect(press(box)).toBe(false);
    expect(text()).toBe("Annuler ma commande");
    expect(editor.state.selection.empty).toBe(true);
    expect(editor.state.selection.from).toBe(4);
    press(box);
    expect(text()).toBe("ANNULER ma commande");
  });

  it("changes the selection over lines and links, and keeps both", async () => {
    const { box, editor, selected, text } = await open("annuler\nma commande");
    act(() => {
      editor.chain().setTextSelection({ from: 13, to: 21 }).setLink({ href: "https://a.io" }).run();
      editor.commands.selectAll();
    });
    press(box);
    expect(text()).toBe("Annuler\nma commande");
    press(box);
    expect(text()).toBe("Annuler\nMa Commande");
    expect(box.querySelector("a")).toHaveTextContent("Commande");
    expect(selected()).toBe("Annuler\nMa Commande");
  });

  it("takes back one press with undo", async () => {
    const { box, editor, text } = await open("annuler");
    act(() => void editor.commands.setTextSelection(2));
    press(box);
    press(box);
    act(() => void editor.commands.undo());
    expect(text()).toBe("Annuler");
    act(() => void editor.commands.undo());
    expect(text()).toBe("annuler");
  });

  it("starts anew after other changes", async () => {
    const { box, editor, text } = await open("iPhone");
    act(() => void editor.commands.setTextSelection(2));
    press(box);
    expect(text()).toBe("iphone");
    act(() => editor.view.dispatch(editor.state.tr.insertText("s", 7)));
    press(box);
    press(box);
    press(box);
    expect(text()).toBe("iphones");
  });

  it("keeps the key from the browser, but not other keys", async () => {
    const { box, text } = await open("", false);
    expect(press(box)).toBe(false);
    expect(press(box, { key: "F3" })).toBe(true);
    expect(press(box, { key: "U", metaKey: true, shiftKey: true })).toBe(false);
    expect(text()).toBe("");
  });

  it("changes nothing in a locked field", async () => {
    const { box, text } = await open("annuler", true);
    press(box);
    expect(text()).toBe("annuler");
  });
});

describe("switching letter case in a plain text box", () => {
  function open(initial: string) {
    function Host() {
      const [value, setValue] = useState(initial);
      return (
        <>
          <textarea
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => switchLetterCaseOnKey(event, { locale: "de-DE" })}
          />
          <output>{value}</output>
        </>
      );
    }
    renderWithIntl(<Host />);
    return screen.getByRole<HTMLTextAreaElement>("textbox");
  }

  it("changes the selection and keeps it while the length changes", () => {
    const box = open("die straße, bitte");
    box.setSelectionRange(4, 10);
    press(box);
    expect(box.value).toBe("die Straße, bitte");
    expect(screen.getByRole("status").textContent).toBe("die Straße, bitte");
    press(box);
    expect(box.value).toBe("die STRASSE, bitte");
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe("STRASSE");
    press(box);
    expect(box.value).toBe("die straße, bitte");
  });

  it("changes the word at the cursor", () => {
    const box = open("{count} tage");
    box.setSelectionRange(10, 10);
    press(box);
    expect(box.value).toBe("{count} Tage");
    expect([box.selectionStart, box.selectionEnd]).toEqual([10, 10]);
  });
});
