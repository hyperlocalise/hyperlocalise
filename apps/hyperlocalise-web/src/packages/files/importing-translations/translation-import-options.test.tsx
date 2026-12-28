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

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  allowedTranslationImportProtections,
  TranslationImportOptions,
} from "./translation-import-options";

const NONE = { allowEqualToSource: false, overwriteApproved: false };
const BOTH = { allowEqualToSource: true, overwriteApproved: true };

function renderOptions(canApprove?: boolean) {
  const onStatusChange = vi.fn();
  const onProtectionsChange = vi.fn();
  render(
    <IntlProvider locale="en" messages={{}}>
      <TranslationImportOptions
        status="needs_review"
        onStatusChange={onStatusChange}
        protections={NONE}
        onProtectionsChange={onProtectionsChange}
        canApprove={canApprove}
      />
    </IntlProvider>,
  );
  return { onStatusChange, onProtectionsChange };
}

async function choose(row: string, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name: row }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

describe("TranslationImportOptions", () => {
  it("lets an approver choose what is approved and replaced", async () => {
    const { onStatusChange, onProtectionsChange } = renderOptions();

    await choose("Approve", "Changed rows");
    expect(onStatusChange).toHaveBeenCalledWith("approve_changed");
    await choose("Approved text", "Replace it");
    expect(onProtectionsChange).toHaveBeenCalledWith({ ...NONE, overwriteApproved: true });
  });

  it("only offers rows that match the source to someone who cannot approve", async () => {
    const { onProtectionsChange } = renderOptions(false);

    expect(screen.queryByRole("combobox", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Approved text" })).toBeNull();
    expect(screen.getByText(/Imported translations wait for review/)).toBeTruthy();
    await choose("Same as source", "Import them");
    expect(onProtectionsChange).toHaveBeenCalledWith({ ...NONE, allowEqualToSource: true });
  });
});

describe("allowedTranslationImportProtections", () => {
  it("keeps every choice for an approver", () => {
    expect(allowedTranslationImportProtections(BOTH, true)).toEqual(BOTH);
  });

  it("drops replacing approved translations for someone who cannot approve", () => {
    expect(allowedTranslationImportProtections(BOTH, false)).toEqual({
      allowEqualToSource: true,
      overwriteApproved: false,
    });
  });
});
