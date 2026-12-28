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

import { describe, expect, it } from "vite-plus/test";

import { SearchMatchProvider } from "@/components/ui/search-match";
import { phraseMatcher } from "@/components/ui/search-match-ranges";
import { renderWithIntl } from "@/packages/render-with-intl";

import { MessageText, type MessageTextProps } from "./message-text";

function problems(props: MessageTextProps) {
  const { container } = renderWithIntl(<MessageText {...props} />);
  return Array.from(container.querySelectorAll<HTMLElement>("[data-problem]"), (chip) => [
    chip.dataset.problem,
    chip.textContent,
  ]);
}

describe("MessageText", () => {
  it("marks a source tag that the translation lacks", () => {
    expect(problems({ text: "Open <b>{file}</b>", translations: ["Öffne {file}</b>"] })).toEqual([
      ["missingFromTranslation", "Missing in the translation <b>"],
    ]);
  });

  it("marks a placeholder that the source doesn't have", () => {
    expect(problems({ text: "Öffne {datei}", source: "Open {file}" })).toEqual([
      ["notInSource", "Not in the source {datei}"],
    ]);
  });

  it("stays calm while someone types their first translation", () => {
    expect(problems({ text: "Open {file}", translations: ["", "Öff"] })).toEqual([]);
  });

  it("stays calm while someone changes a translation that was complete", () => {
    expect(problems({ text: "Open {file}", translations: ["Öffne {file}", "Öffne "] })).toEqual([]);
  });

  it("marks the letters and chips after the limit", () => {
    const { container } = renderWithIntl(<MessageText text="Hi {name}, bye" overLimit={8} />);
    expect(
      Array.from(container.querySelectorAll("[data-over-limit]"), (mark) => mark.textContent),
    ).toEqual([expect.stringContaining("{name}"), ", bye"]);
  });

  it("keeps the text and its chips in one element, so a flex parent leaves the spaces alone", () => {
    const { container } = renderWithIntl(
      <div data-testid="parent">
        <MessageText text="Hi {name}, open <b>it</b>" />
      </div>,
    );
    const parent = container.querySelector("[data-testid=parent]");
    expect(parent?.childNodes).toHaveLength(1);
    expect(parent).toHaveTextContent("Hi {name}, open <b>it</b>");
  });

  it("marks what a search found, also where it goes over a placeholder", () => {
    const { container } = renderWithIntl(
      <SearchMatchProvider matcher={phraseMatcher("hi {name}, open")}>
        <MessageText text="Hi {name}, open <b>it</b>" />
      </SearchMatchProvider>,
    );
    const marks = container.querySelectorAll("mark, [data-search-match]");
    expect(Array.from(marks, (mark) => mark.textContent)).toEqual(["Hi ", "{name}", ", open"]);
  });
});
