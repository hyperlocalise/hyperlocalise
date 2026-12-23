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
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { MarkdownEditor } from "./markdown-editor";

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

  it("uses a new label and state while it is open", async () => {
    const editor = (ariaLabel: string, disabled: boolean) => (
      <IntlProvider locale="en">
        <MarkdownEditor value="" ariaLabel={ariaLabel} disabled={disabled} onChange={() => {}} />
      </IntlProvider>
    );
    const { rerender } = render(editor("Notes", false));
    expect(await screen.findByRole("textbox", { name: "Notes" })).toBeTruthy();
    rerender(editor("Description", true));

    const field = await screen.findByLabelText("Description");
    expect(field.getAttribute("aria-disabled")).toBe("true");
    expect(field.getAttribute("contenteditable")).toBe("false");
  });
});

describe("MarkdownEditor mentions", () => {
  it("opens a mention once for each click", async () => {
    const onOpen = vi.fn();
    render(
      <IntlProvider locale="en">
        <MarkdownEditor
          value="Ask [@Mai](mention:user:user-1) first"
          onChange={() => {}}
          mentions={{ search: () => ({ users: [], issues: [] }), onOpen }}
        />
      </IntlProvider>,
    );
    await userEvent.click(await screen.findByText("@Mai"));

    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
