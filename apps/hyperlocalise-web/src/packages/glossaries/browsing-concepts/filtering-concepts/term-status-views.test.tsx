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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { termStatusViews } from "./term-status-views";

const intl = createIntl({ locale: "en", messages: {} });
const counts = { preferred: 90, forbidden: 5 };

describe("termStatusViews", () => {
  it("counts every concept on All while no status is picked", () => {
    expect(termStatusViews(intl, { active: "", total: 100, counts })[0]!.label).toBe("All 100");
  });

  it("does not show the filtered total as the All count", () => {
    // With Forbidden picked, the list's total is the 5 forbidden concepts, not all of them.
    const views = termStatusViews(intl, { active: "forbidden", total: 5, counts });
    expect(views[0]!.label).toBe("All");
    expect(views.map(({ label }) => label)).toContain("Forbidden 5");
  });
});
