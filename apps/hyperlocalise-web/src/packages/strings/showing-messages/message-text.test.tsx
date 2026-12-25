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

import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { MessageText, type MessageTextProps } from "./message-text";

const renderText = (ui: ReactElement) =>
  render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );

function problems(props: MessageTextProps) {
  const { container } = renderText(<MessageText {...props} />);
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

  it("keeps the text and its chips in one element, so a flex parent leaves the spaces alone", () => {
    const { container } = renderText(
      <div data-testid="parent">
        <MessageText text="Hi {name}, open <b>it</b>" />
      </div>,
    );
    const parent = container.querySelector("[data-testid=parent]");
    expect(parent?.childNodes).toHaveLength(1);
    expect(parent).toHaveTextContent("Hi {name}, open <b>it</b>");
  });
});
