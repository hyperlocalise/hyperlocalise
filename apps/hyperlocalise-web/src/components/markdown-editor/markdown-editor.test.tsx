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

import { render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { MarkdownEditor, MarkdownPreview } from "./markdown-editor";

const TABLE = [
  "| Term | Use          |",
  "| ---- | ------------ |",
  "| Pay  | \\| last step |",
  "| Next | **others**   |",
].join("\n");

describe("MarkdownEditor tables", () => {
  it("keeps the rows and columns of a table in the text it reports", async () => {
    const onInitialContent = vi.fn();
    render(
      <IntlProvider locale="en">
        <MarkdownEditor
          value={`Before\n\n${TABLE}\n\nAfter`}
          onChange={() => {}}
          onInitialContent={onInitialContent}
        />
      </IntlProvider>,
    );

    await waitFor(() => expect(onInitialContent).toHaveBeenCalled());
    const reported = onInitialContent.mock.calls[0]![0] as string;
    expect(reported.replace(/\n{2,}/g, "\n\n")).toBe(`Before\n\n${TABLE}\n\nAfter`);
  });

  it("shows a table in the preview", async () => {
    render(
      <IntlProvider locale="en">
        <MarkdownPreview value={TABLE} />
      </IntlProvider>,
    );

    expect(await screen.findByRole("table")).toBeTruthy();
    expect(screen.getByText("others").closest("td")).not.toBeNull();
  });
});

describe("MarkdownEditor changes", () => {
  it("does not report a change that nobody made", async () => {
    const onChange = vi.fn();
    const onInitialContent = vi.fn();
    const editor = (disabled: boolean) => (
      <IntlProvider locale="en">
        <MarkdownEditor
          value=""
          disabled={disabled}
          onChange={onChange}
          onInitialContent={onInitialContent}
        />
      </IntlProvider>
    );
    const { rerender } = render(editor(false));
    await waitFor(() => expect(onInitialContent).toHaveBeenCalled());
    rerender(editor(true));
    rerender(editor(false));

    expect(onChange).not.toHaveBeenCalled();
  });
});
