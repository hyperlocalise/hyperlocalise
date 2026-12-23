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

import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { parseAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import { ContextCoverageCardView, type ContextCoverage } from "./context-coverage-card";
import { buildContextCoverageEditorHref, contextCoveragePercents } from "./context-coverage-model";

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({ useGoSvcClient: () => ({ client: {} }) }));

function file(sourcePath: string | null, total: number, covered: number, pending = 0) {
  return {
    sourcePath,
    totalStrings: total,
    coveredStrings: covered,
    pendingStrings: pending,
    uncoveredStrings: total - covered - pending,
  };
}

function coverageOf(files: ReturnType<typeof file>[], branch = "main"): ContextCoverage {
  const sum = (pick: (row: ReturnType<typeof file>) => number) =>
    files.reduce((total, row) => total + pick(row), 0);
  return {
    branch,
    files,
    totalStrings: sum((row) => row.totalStrings),
    coveredStrings: sum((row) => row.coveredStrings),
    pendingStrings: sum((row) => row.pendingStrings),
    uncoveredStrings: sum((row) => row.uncoveredStrings),
  };
}

function renderCard(coverage: ContextCoverage | null, isError = false) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <ContextCoverageCardView
        organizationSlug="acme"
        projectId="project_1"
        coverage={coverage}
        isError={isError}
      />
    </IntlProvider>,
  );
}

function filterOf(href: string) {
  const url = new URL(href, "https://app.test");
  return {
    path: url.pathname,
    sourcePath: url.searchParams.get("sourcePath"),
    branch: url.searchParams.get("branch"),
    filter: parseAdvancedQueueFilter(url.searchParams.get("queueAdvanced")),
  };
}

describe("contextCoveragePercents", () => {
  it("rounds covered down so an almost full project never reads 100%", () => {
    expect(
      contextCoveragePercents({
        totalStrings: 1000,
        coveredStrings: 999,
        pendingStrings: 0,
        uncoveredStrings: 1,
      }),
    ).toEqual({ covered: 99, pending: 0 });
    expect(
      contextCoveragePercents({
        totalStrings: 3,
        coveredStrings: 1,
        pendingStrings: 1,
        uncoveredStrings: 1,
      }),
    ).toEqual({ covered: 33, pending: 33 });
    expect(
      contextCoveragePercents({
        totalStrings: 0,
        coveredStrings: 0,
        pendingStrings: 0,
        uncoveredStrings: 0,
      }),
    ).toEqual({ covered: 0, pending: 0 });
  });
});

describe("buildContextCoverageEditorHref", () => {
  it("opens the editor on one coverage state, file and branch", () => {
    expect(
      filterOf(
        buildContextCoverageEditorHref({
          organizationSlug: "acme",
          projectId: "project_1",
          branch: "release",
          state: "without",
          sourcePath: "locales/a.json",
        }),
      ),
    ).toEqual({
      path: "/org/acme/projects/project_1/strings",
      sourcePath: "locales/a.json",
      branch: "release",
      filter: { screenshots: "without" },
    });
    expect(
      filterOf(
        buildContextCoverageEditorHref({
          organizationSlug: "acme",
          projectId: "project_1",
          branch: "main",
          state: "auto_only",
        }),
      ),
    ).toEqual({
      path: "/org/acme/projects/project_1/strings",
      sourcePath: null,
      branch: null,
      filter: { screenshots: "auto_only" },
    });
  });
});

describe("ContextCoverageCardView", () => {
  it("reads only the covered share, not the pending one", () => {
    renderCard(coverageOf([file("locales/a.json", 10, 6, 2)]));
    for (const bar of screen.getAllByRole("meter", { name: "Context coverage" })) {
      expect(bar).toHaveAttribute("aria-valuenow", "60");
      expect(bar).toHaveAttribute("aria-valuetext", "60%");
    }
  });

  it("renders nothing without strings", () => {
    const { container } = renderCard(coverageOf([]));
    expect(container).toBeEmptyDOMElement();
  });

  it("shows coverage with drill-down links for uncovered and unreviewed strings", () => {
    renderCard(coverageOf([file("locales/a.json", 3, 1, 1), file("locales/b.json", 2, 2)]));

    expect(screen.getByRole("heading", { name: "Context coverage" })).toBeInTheDocument();
    expect(screen.getByText(/60% of strings have a screenshot \(3 of 5\)/)).toBeInTheDocument();
    expect(
      filterOf(screen.getByRole("link", { name: "1 string without context" }).getAttribute("href")!)
        .filter,
    ).toEqual({ screenshots: "without" });
    expect(
      filterOf(screen.getByRole("link", { name: "1 unreviewed match" }).getAttribute("href")!)
        .filter,
    ).toEqual({ screenshots: "auto_only" });

    const fileLink = screen.getByRole("link", { name: "1 without context" });
    expect(filterOf(fileLink.getAttribute("href")!).sourcePath).toBe("locales/a.json");
    expect(screen.getByText("All covered")).toBeInTheDocument();
  });

  it("collapses long file lists", () => {
    const files = Array.from({ length: 7 }, (_, index) => file(`locales/${index}.json`, 2, 1));
    renderCard(coverageOf(files));

    expect(screen.queryByText("locales/6.json")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all 7 files" }));
    expect(screen.getByText("locales/6.json")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show fewer files" })).toBeInTheDocument();
  });

  it("says when coverage could not be loaded", () => {
    renderCard(null, true);
    expect(screen.getByText("Context coverage could not be loaded.")).toBeInTheDocument();
  });
});
