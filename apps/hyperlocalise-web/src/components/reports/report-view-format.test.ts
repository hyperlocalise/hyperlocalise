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

import { reportViewFormat } from "./report-view-format";
import {
  MEMBER_TABS,
  parseReportsSearchParams,
  REPORTS_TABS,
} from "@/packages/reports/filtering-reports/reports-url-state";

const pageState = (query: string) => parseReportsSearchParams(new URLSearchParams(query));
const workspace = reportViewFormat({ tabs: REPORTS_TABS });
const shop = reportViewFormat({ tabs: REPORTS_TABS, fixedProjectId: "shop" });
const manual = reportViewFormat({ tabs: REPORTS_TABS, fixedProjectId: "manual" });

describe("reportViewFormat", () => {
  it("reads back what it saved, and keeps a period as a period", () => {
    const state = pageState(
      "tab=words&range=last_month&project=shop&language=fr-FR&split=language",
    );
    const saved = workspace.write(state);
    expect(saved).toEqual({
      tab: "words",
      range: "last_month",
      project: "shop",
      language: "fr-FR",
      split: "language",
    });
    expect(workspace.read(saved)).toEqual(state);
  });

  it("leaves out the page, and what another report's filters left in the address", () => {
    const saved = workspace.write(pageState("tab=costs&language=fr-FR&step=review&page=3"));
    expect(saved).toEqual({ tab: "costs", language: "fr-FR" });
  });

  it("offers no view for a report without filters", () => {
    expect(workspace.isWorthSaving?.(workspace.write(pageState("tab=words&page=2")))).toBe(false);
    expect(workspace.isWorthSaving?.(workspace.write(pageState("tab=words&range=7")))).toBe(true);
  });

  it("hides a view of a report that the person can't see", () => {
    const member = reportViewFormat({ tabs: MEMBER_TABS });
    expect(member.read({ tab: "costs" })).toBeNull();
    expect(member.read({ range: "7" })).toBeNull();
    expect(member.read({ tab: "time", range: "7" })).toMatchObject({ tab: "time" });
  });

  it("opens a view of one project in every project, unless it is of tasks", () => {
    const general = shop.write({ ...pageState("tab=words&range=7"), projectId: "shop" });
    expect(general).toEqual({ tab: "words", range: "7" });
    expect(manual.read(general)).toMatchObject({ range: "7", projectId: null });

    const ofTask = shop.write({ ...pageState("tab=words&task=job_1"), projectId: "shop" });
    expect(ofTask).toEqual({ tab: "words", project: "shop", task: "job_1" });
    expect(shop.read(ofTask)).toMatchObject({ jobId: "job_1", projectId: null });
    expect(manual.read(ofTask)).toBeNull();
    expect(workspace.read(ofTask)).toMatchObject({ jobId: "job_1", projectId: "shop" });
  });

  it("keeps a view with a project filter to the workspace's Reports", () => {
    expect(shop.read({ project: "manual" })).toBeNull();
    expect(shop.read({ project: "shop" })).toBeNull();
  });
});
