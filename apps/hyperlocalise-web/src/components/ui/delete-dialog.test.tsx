// @vitest-environment happy-dom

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
import * as React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { Button } from "./button";
import { DeleteDialog } from "./delete-dialog";

const onConfirm = vi.fn();

function renderDialog(props: Partial<React.ComponentProps<typeof DeleteDialog>> = {}) {
  render(
    <IntlProvider locale="en" onError={() => {}}>
      <DeleteDialog
        trigger={<Button>Open</Button>}
        title="Delete it?"
        description="Its terms are deleted too."
        confirmLabel="Delete glossary"
        onConfirm={onConfirm}
        {...props}
      />
    </IntlProvider>,
  );
  return userEvent.setup();
}

const confirm = () => screen.getByRole("button", { name: "Delete glossary" });

beforeEach(() => {
  onConfirm.mockReset();
});

describe("DeleteDialog", () => {
  it("says that it can't be undone, unless it has a warning of its own", async () => {
    const user = renderDialog();
    await user.click(screen.getByRole("button", { name: "Open" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveAccessibleDescription(
      /Its terms are deleted too\..*You can't undo this\./,
    );
    await user.click(confirm());
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("shows its own warning instead", async () => {
    renderDialog({ open: true, trigger: undefined, warning: "You need the key to connect again." });
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveAccessibleDescription(/You need the key to connect again\./);
    expect(dialog).not.toHaveTextContent("You can't undo this.");
  });

  it.each([
    ["Brand", "Brand", true],
    ["Brand", "  Brand ", true],
    ["Brand", "brand", false],
    ["Brand", "Bran", false],
    ["Zoë’s  “new” terms", 'Zoë\'s "new" terms', true],
    ["用語集", "用語集", true],
  ])("asks to type %j, and %j gives %j", async (typeName, typed, enabled) => {
    const user = renderDialog({ typeName });
    await user.click(screen.getByRole("button", { name: "Open" }));
    const field = await screen.findByRole("textbox");
    expect(confirm()).toBeDisabled();
    await user.type(field, `${typed}{Enter}`);
    expect(onConfirm).toHaveBeenCalledTimes(enabled ? 1 : 0);
    if (enabled) expect(confirm()).toBeEnabled();
    else expect(confirm()).toBeDisabled();
  });

  it("forgets the typed name when it opens again", async () => {
    const user = renderDialog({ typeName: "Brand" });
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.type(await screen.findByRole("textbox"), "Brand");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(await screen.findByRole("textbox")).toHaveValue("");
    expect(confirm()).toBeDisabled();
  });
});
