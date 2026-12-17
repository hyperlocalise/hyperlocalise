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
import { cleanup, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { GlossaryTermStatusChips } from "./glossary-concept-status-table";

afterEach(cleanup);

function renderChips(active: "" | "forbidden", total: number) {
  render(
    <IntlProvider locale="en" messages={{}}>
      <GlossaryTermStatusChips
        active={active}
        total={total}
        counts={{ preferred: 90, forbidden: 5 }}
        showClear={false}
        onSelect={() => {}}
        onClear={() => {}}
      />
    </IntlProvider>,
  );
  return screen.getByRole("button", { name: /^All/ });
}

describe("GlossaryTermStatusChips", () => {
  it("counts every concept on All while no status is picked", () => {
    expect(renderChips("", 100).textContent).toBe("All100");
  });

  it("does not show the filtered total as the All count", () => {
    // With Forbidden picked, the list's total is the 5 forbidden concepts, not all of them.
    expect(renderChips("forbidden", 5).textContent).toBe("All");
  });
});
