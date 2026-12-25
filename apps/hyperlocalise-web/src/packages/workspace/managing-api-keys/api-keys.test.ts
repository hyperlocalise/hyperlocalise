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

import { describe, expect, it } from "vite-plus/test";

import { createIntl } from "react-intl";

import { formatKeyDate } from "./api-keys";

const intl = createIntl({ locale: "en", messages: {} });

describe("formatKeyDate", () => {
  it("returns the never-used label when lastUsedAt is null", () => {
    expect(formatKeyDate(intl, null, "Never")).toBe("Never");
  });

  it("formats a timestamp for last-used metadata", () => {
    expect(formatKeyDate(intl, "2026-08-01T15:30:00.000Z", "Never")).toBe(
      intl.formatDate(new Date("2026-08-01T15:30:00.000Z"), { dateStyle: "medium" }),
    );
  });
});
