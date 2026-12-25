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

import { screen, waitFor } from "@testing-library/react";
import { createIntl } from "react-intl";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { promptMarkdownEditorLink } from "./link-dialog";

const intl = createIntl({ locale: "en" });

describe("promptMarkdownEditorLink", () => {
  it("resolves the trimmed address on Enter", async () => {
    const user = userEvent.setup();
    const result = promptMarkdownEditorLink(intl);

    const input = await screen.findByRole("textbox", { name: "Link address" });
    expect(input).toHaveValue("https://");
    await user.clear(input);
    await user.type(input, " https://example.com {Enter}");

    await expect(result).resolves.toBe("https://example.com");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("starts from the address it is given and resolves null on cancel", async () => {
    const user = userEvent.setup();
    const result = promptMarkdownEditorLink(intl, "https://old.example");

    expect(await screen.findByRole("textbox", { name: "Link address" })).toHaveValue(
      "https://old.example",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await expect(result).resolves.toBeNull();
  });
});
