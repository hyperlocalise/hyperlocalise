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

import { isClosedJobStatus, isJobStatus } from "./job-status";

describe("isJobStatus", () => {
  it("knows the app's statuses", () => {
    expect(isJobStatus("running")).toBe(true);
    expect(isJobStatus("unknown_status")).toBe(false);
  });
});

describe("isClosedJobStatus", () => {
  it("leaves failed jobs open, since they still need someone", () => {
    expect(isClosedJobStatus("succeeded")).toBe(true);
    expect(isClosedJobStatus("cancelled")).toBe(true);
    expect(isClosedJobStatus("failed")).toBe(false);
  });
});
