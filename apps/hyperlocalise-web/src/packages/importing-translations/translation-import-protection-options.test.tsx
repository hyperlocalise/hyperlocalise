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
  TranslationImportProtectionOptions,
} from "./translation-import-protection-options";

const NONE = { allowEqualToSource: false, overwriteApproved: false };
const BOTH = { allowEqualToSource: true, overwriteApproved: true };

function renderOptions(canApprove?: boolean) {
  const onChange = vi.fn();
  render(
    <IntlProvider locale="en" messages={{}}>
      <TranslationImportProtectionOptions
        value={NONE}
        onChange={onChange}
        canApprove={canApprove}
      />
    </IntlProvider>,
  );
  return onChange;
}

describe("TranslationImportProtectionOptions", () => {
  it("lets an approver choose to replace approved translations", async () => {
    const onChange = renderOptions();

    await userEvent.click(screen.getByRole("checkbox", { name: "Replace approved translations" }));

    expect(onChange).toHaveBeenCalledWith({ ...NONE, overwriteApproved: true });
  });

  it("hides replacing approved translations from someone who cannot approve", async () => {
    const onChange = renderOptions(false);

    expect(screen.queryByRole("checkbox", { name: "Replace approved translations" })).toBeNull();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Import rows that match the source text" }),
    );
    expect(onChange).toHaveBeenCalledWith({ ...NONE, allowEqualToSource: true });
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
