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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { Button } from "./button";
import { ConfirmDialog } from "./confirm-dialog";

const onConfirm = vi.fn();
const onOpenChange = vi.fn();

function Example(props: Partial<React.ComponentProps<typeof ConfirmDialog>>) {
  return (
    <IntlProvider locale="en" onError={() => {}}>
      <ConfirmDialog
        title="Delete this glossary?"
        description="You can’t undo this."
        confirmLabel="Delete glossary"
        cancelLabel="Cancel"
        destructive
        onConfirm={onConfirm}
        onOpenChange={onOpenChange}
        {...props}
      />
    </IntlProvider>
  );
}

const confirmButton = () => screen.getByRole("button", { name: "Delete glossary" });

beforeEach(() => {
  onConfirm.mockReset();
  onOpenChange.mockReset();
});

describe("ConfirmDialog", () => {
  it("names itself by the question and stays open on confirming", () => {
    render(<Example open />);
    expect(screen.getByRole("alertdialog", { name: "Delete this glossary?" })).toBeTruthy();

    fireEvent.click(confirmButton());

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("reports Cancel", () => {
    render(<Example open />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("can't be closed or confirmed again while pending, and keeps the focus", () => {
    const { rerender } = render(<Example open />);
    confirmButton().focus();
    rerender(<Example open pending />);

    const confirm = confirmButton();
    expect(confirm.getAttribute("aria-busy")).toBe("true");
    expect(document.activeElement).toBe(confirm);

    fireEvent.click(confirm);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(confirm, { key: "Escape" });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("shows why it failed, and hides that during another try", () => {
    const { rerender } = render(<Example open error="It couldn’t be deleted." />);
    expect(screen.getByRole("alert").textContent).toBe("It couldn’t be deleted.");
    rerender(<Example open pending error="It couldn’t be deleted." />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("opens from its trigger and returns the focus there", async () => {
    render(<Example trigger={<Button>Delete</Button>} />);
    const trigger = screen.getByRole("button", { name: "Delete" });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});
