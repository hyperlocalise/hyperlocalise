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
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorPluralFormsGate } from "@/packages/content-editor/translating-plurals/plural-forms-gate";
import { renderWithIntl } from "@/packages/render-with-intl";
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";

import { useContentEditorTmMatchUse } from "./tm-match-shortcuts";

const match = {
  id: "match-1",
  source: "# items",
  target: "# elementy",
  matchPercent: 100,
} as unknown as ContentEditorTranslationMemoryMatch;

const onUse = vi.fn();

function Host({ layout }: { layout: "stacked" | "condensed" }) {
  const { confirmDialog } = useContentEditorTmMatchUse({ matches: [match], onUse, hotkeys: true });
  return (
    <>
      <ContentEditorPluralFormsGate
        layout={layout}
        sourceText="{count, plural, one {# item} other {# items}}"
        messageFormat="icu"
        value=""
        locale="pl-PL"
        onChange={() => {}}
        renderRaw={() => null}
      />
      <textarea aria-label="Comment" />
      {confirmDialog}
    </>
  );
}

/** Presses Alt+1; returns whether the browser may still type its character. */
function pressAltOne(field: HTMLElement) {
  field.focus();
  const typed = fireEvent.keyDown(field, { key: "1", code: "Digit1", altKey: true });
  fireEvent.keyUp(field, { key: "1", code: "Digit1", altKey: true });
  return typed;
}

describe("the memory match shortcuts", () => {
  beforeEach(() => {
    onUse.mockClear();
  });

  it.each(["stacked", "condensed"] as const)(
    "use a match while typing in a %s plural form",
    (layout) => {
      renderWithIntl(<Host layout={layout} />);

      const form = screen
        .getAllByRole("textbox")
        .find((field) => field.getAttribute("aria-label") !== "Comment")!;
      expect(pressAltOne(form)).toBe(false);
      expect(onUse).toHaveBeenCalledExactlyOnceWith(match);
    },
  );

  it("leave other text areas alone", () => {
    renderWithIntl(<Host layout="stacked" />);

    expect(pressAltOne(screen.getByRole("textbox", { name: "Comment" }))).toBe(true);
    expect(onUse).not.toHaveBeenCalled();
  });
});
