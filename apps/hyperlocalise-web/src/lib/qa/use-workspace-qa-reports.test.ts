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

import {
  qaFailedReport,
  qaWorkspaceReports,
} from "@/packages/qa/following-scans/qa-reports.fixture";

import { workspaceQaReportsRefetchInterval } from "./use-workspace-qa-reports";

describe("workspaceQaReportsRefetchInterval", () => {
  it("polls while a scan is running or queued", () => {
    expect(workspaceQaReportsRefetchInterval(qaWorkspaceReports)).toBe(2000);
    expect(
      workspaceQaReportsRefetchInterval([
        { ...qaWorkspaceReports[0]!, report: { ...qaFailedReport, status: "queued" } },
      ]),
    ).toBe(2000);
    expect(workspaceQaReportsRefetchInterval([qaWorkspaceReports[0]!])).toBe(false);
  });
});
