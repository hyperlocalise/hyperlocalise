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
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { MarkdownContent, MarkdownPreview } from "./markdown-content";

function withIntl(children: ReactNode) {
  return <IntlProvider locale="en">{children}</IntlProvider>;
}

describe("MarkdownContent", () => {
  it("shows the new text when the app changes it", async () => {
    const { rerender } = render(withIntl(<MarkdownContent value="First" />));
    await screen.findByText("First");
    rerender(withIntl(<MarkdownContent value="Second" />));

    await waitFor(() => expect(screen.getByText("Second")).toBeTruthy());
    expect(screen.queryByText("First")).toBeNull();
  });

  it("opens a mention instead of following its link", async () => {
    const onOpenMention = vi.fn();
    render(
      withIntl(
        <MarkdownContent
          value="Ask [@Mai](mention:user:user-1) first"
          onOpenMention={onOpenMention}
        />,
      ),
    );
    await userEvent.click(await screen.findByText("@Mai"));

    expect(onOpenMention).toHaveBeenCalledTimes(1);
  });
});

describe("MarkdownContent images", () => {
  const value = "Cut off here:\n\n![checkout](/images/claude.png)\n\n![](/images/other.png)";

  it("opens an image with a click or the keyboard", async () => {
    render(withIntl(<MarkdownContent value={value} openImages />));
    const image = await screen.findByRole("button", { name: "Open image: checkout" });
    await userEvent.click(image);
    expect(await screen.findByRole("dialog", { name: "checkout" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    screen.getByRole("button", { name: "Open image" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "Image" })).toBeTruthy();
  });

  it("shows plain images unless the app asks for more", async () => {
    render(withIntl(<MarkdownContent value={value} />));
    await userEvent.click(await screen.findByRole("img", { name: "checkout" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("MarkdownPreview", () => {
  it("shows a table", async () => {
    render(
      withIntl(<MarkdownPreview value={"| Term | Use |\n| --- | --- |\n| Next | **others** |"} />),
    );

    expect(await screen.findByRole("table")).toBeTruthy();
    expect(screen.getByText("others").closest("td")).not.toBeNull();
  });

  it("says when there is nothing to show", () => {
    render(withIntl(<MarkdownPreview value="  " />));

    expect(screen.getByText("No description")).toBeTruthy();
  });
});
