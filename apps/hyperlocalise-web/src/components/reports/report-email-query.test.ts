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
  reportEmailState,
  reportEmailView,
} from "@/packages/reports/emailing-reports/report-email-view";
import {
  DEFAULT_REPORTS_STATE,
  type ReportsUrlState,
} from "@/packages/reports/filtering-reports/reports-url-state";

import { reportEmailQuery } from "./report-email-query";

const state = (change: Partial<ReportsUrlState>): ReportsUrlState => ({
  ...DEFAULT_REPORTS_STATE,
  ...change,
});

describe("reportEmailView", () => {
  it("keeps the report's filters and leaves out its dates, page and chart", () => {
    expect(
      reportEmailView(
        "words",
        state({
          tab: "words",
          range: "custom",
          from: "2026-10-01",
          to: "2026-10-07",
          page: 3,
          split: "band",
          per: "week",
          projectId: "project_web",
          targetLocale: "de-DE",
          groupBy: "language",
        }),
      ),
    ).toBe("project=project_web&language=de-DE&group=language");
  });

  it("is the same for two views that differ only in what the report does not read", () => {
    const costs = state({ tab: "costs", projectId: "project_web" });
    expect(reportEmailView("costs", { ...costs, unit: "characters", jobId: "job_1" })).toBe(
      reportEmailView("costs", costs),
    );
  });

  it("counts work at every step for Contributors, and translation for the others", () => {
    const query = (report: "words" | "contributors") =>
      reportEmailQuery("acme", report, reportEmailState(report, ""), "2026-10-19");
    expect(query("contributors")).not.toHaveProperty("step");
    expect(query("words")).toMatchObject({ step: "translation" });
  });

  it("counts weeks from the person's own day, only in reports that have weeks", () => {
    const query = (report: "words" | "ai" | "activity" | "costs") =>
      reportEmailQuery("acme", report, reportEmailState(report, ""), "2026-10-19", "sunday");
    for (const report of ["words", "ai", "activity"] as const) {
      expect(query(report)).toMatchObject({ weekStart: "sunday" });
    }
    expect(query("costs")).not.toHaveProperty("weekStart");
  });

  it("asks for what the page asks for, on the email's days", () => {
    const view = reportEmailView(
      "ai",
      state({ aiGroup: "model", aiFilters: { area: "translation", member: "user_1" } }),
    );
    const read = reportEmailState("ai", view, { from: "2026-10-12", to: "2026-10-18" });
    expect(read).toMatchObject({ tab: "ai", range: "custom", from: "2026-10-12" });
    expect(reportEmailQuery("acme", "ai", read, "2026-10-19")).toEqual({
      from: "2026-10-12",
      to: "2026-10-18",
      groupBy: "model",
      rankBy: "tokens",
      area: "translation",
      memberId: "user_1",
      page: "1",
    });
  });
});
