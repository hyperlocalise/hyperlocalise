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

import { isCustomerIoSourcePath } from "@/lib/customer-io/source-path";

describe("isCustomerIoSourcePath", () => {
  it("matches Customer.io message paths for Push and Ingest matching", () => {
    expect(isCustomerIoSourcePath("customer-io/broadcasts/1/actions/a1.json")).toBe(true);
    expect(isCustomerIoSourcePath("customer-io/newsletters/2/contents/c3.json")).toBe(true);
    expect(isCustomerIoSourcePath("braze/templates/welcome-email.html")).toBe(false);
    expect(isCustomerIoSourcePath("locales/en.json")).toBe(false);
  });
});
