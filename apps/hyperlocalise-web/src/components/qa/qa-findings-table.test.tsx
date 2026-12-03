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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { QaFindingRow } from "./qa-findings-table";

const { explain } = vi.hoisted(() => ({
  explain: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: { href: string; children: ReactNode } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    loading: false,
    client: {
      qaReport: {
        findings: {
          explain,
          review: vi.fn(),
          reviewMany: vi.fn(),
        },
        project: { promoteFindings: vi.fn() },
      },
    },
  }),
}));

import { QaFindingsTable, QaText } from "./qa-findings-table";

describe("QaText", () => {
  it("marks non-breaking spaces so the difference is visible", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <QaText text={"$2,000\u00a0per"} tokens={[]} visibleWhitespace />
      </IntlProvider>,
    );

    expect(screen.getByTitle("Non-breaking space")).toHaveTextContent("·");
  });

  it("highlights non-breaking spaces without turning on space marks", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <QaText text={"a b\u00a0c"} tokens={[]} visibleWhitespace={false} />
      </IntlProvider>,
    );

    expect(screen.getByTitle("Non-breaking space").textContent).toBe("\u00a0");
    expect(screen.queryByText("·")).not.toBeInTheDocument();
  });

  it("renders ordinary visible whitespace in runs", () => {
    const { container } = render(
      <IntlProvider locale="en" messages={{}}>
        <QaText text={"a   b\t\tc"} tokens={[]} visibleWhitespace />
      </IntlProvider>,
    );

    const marks = [...container.querySelectorAll("span")].filter((element) =>
      /^[·⇥]+$/.test(element.textContent ?? ""),
    );
    expect(marks.map((element) => element.textContent)).toEqual(["···", "⇥⇥"]);
  });
});

function finding(overrides: Partial<QaFindingRow> = {}): QaFindingRow {
  return {
    id: "finding-1",
    runId: "run-1",
    projectId: "project-1",
    key: "greeting",
    sourcePath: null,
    targetLocale: "fr-FR",
    checkType: "guideline",
    severity: "warning",
    category: "qa",
    message: "This text may not match a project guideline.",
    relatedTokens: [],
    sourceText: "Hello",
    targetText: "Bonjour",
    editorHref: "/editor",
    status: "open",
    passageId: "passage-1",
    reasoningAvailable: true,
    ...overrides,
  };
}

function renderTable(findings: QaFindingRow[], canPromote = false) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <QaFindingsTable
          organizationSlug="acme"
          findings={findings}
          total={findings.length}
          shownCount={findings.length}
          canPromote={canPromote}
          promoteScope="project"
          projectId="project-1"
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("QaFindingsTable grouping", () => {
  const token = (id: string) =>
    `${String.fromCharCode(0x1e)}HLMDPH_${id}${String.fromCharCode(0x1f)}`;

  it("groups by issue type, errors first, and states a shared message once", () => {
    renderTable(
      [
        finding({
          id: "w1",
          key: "a",
          checkType: "spelling",
          severity: "warning",
          message: "Typo",
        }),
        finding({ id: "e1", key: "b", checkType: "format", severity: "error", message: "Bad tag" }),
        finding({ id: "e2", key: "c", checkType: "format", severity: "error", message: "Bad tag" }),
      ],
      true,
    );

    const sections = screen.getAllByRole("region");
    expect(sections.map((section) => section.getAttribute("aria-label"))).toEqual([
      "Format, tags & ICU",
      "Spelling",
    ]);
    expect(screen.getAllByText("Bad tag")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Ignore all (2)" })).toBeInTheDocument();
  });

  it("collapses a group", async () => {
    const user = userEvent.setup();
    renderTable([finding({ checkType: "spelling", key: "only.key" })]);

    const toggle = screen.getByRole("button", { name: "Show or hide Spelling findings" });
    expect(screen.getByText("only.key")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show or hide details for only.key" }));
    expect(screen.getAllByRole("button", { name: "Fix in editor" }).length).toBeGreaterThan(0);
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("only.key")).not.toBeInTheDocument();
  });

  it("shows a segment's file name and key, and code instead of placeholder tokens", () => {
    renderTable([
      finding({
        checkType: "format",
        key: "md.Paragraph[11]/line[0]",
        sourcePath: "_posts/en/website-audit.md",
        sourceText: `Declare it, for example ${token("2E8CF2E9CF1B_0")}.`,
        targetText: 'Angiv det, for eksempel `<html lang="fr-FR">`.',
      }),
    ]);

    expect(screen.getAllByText("website-audit.md").length).toBeGreaterThan(0);
    expect(screen.getByText("md.Paragraph[11]/line[0]")).toBeInTheDocument();
    expect(screen.getByText('Declare it, for example `<html lang="fr-FR">`.')).toBeInTheDocument();
    expect(screen.queryByText(/HLMDPH/)).not.toBeInTheDocument();
  });
});

describe("QaFindingsTable guideline explain", () => {
  it("explains only an unexplained guideline finding", async () => {
    explain.mockReset();
    let resolveExplain: (value: unknown) => void = () => {};
    explain.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveExplain = resolve;
        }),
    );
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <IntlProvider locale="en" messages={{}}>
          <QaFindingsTable
            organizationSlug="acme"
            findings={[
              finding(),
              finding({
                id: "finding-explained",
                key: "already",
                reasoningAvailable: false,
              }),
              finding({
                id: "finding-spelling",
                key: "spelling",
                checkType: "spelling",
                passageId: null,
                reasoningAvailable: false,
              }),
            ]}
            total={3}
            shownCount={3}
            canPromote={false}
            promoteScope="project"
            projectId="project-1"
          />
        </IntlProvider>
      </QueryClientProvider>,
    );

    for (const toggle of screen.getAllByRole("button", { name: /^Show or hide details for / })) {
      await user.click(toggle);
    }
    const button = screen.getByRole("button", { name: "Explain" });
    await user.click(button);
    expect(explain).toHaveBeenCalledTimes(1);
    expect(explain).toHaveBeenCalledWith("acme", "finding-1");
    expect(screen.getByRole("button", { name: "Explaining…" })).toBeDisabled();
    resolveExplain({ finding: { id: "finding-1" } });
  });
});

describe("QaFindingsTable whitespace findings", () => {
  const nbspFinding = finding({
    checkType: "format",
    severity: "error",
    key: "credit",
    targetLocale: "de-DE",
    message:
      'translation invariant violation: whitespace profile mismatch (non-breaking space count differs from source) | source="a" candidate="b"',
    sourceText: "$2,000 per month AI credit",
    targetText: "2.000 $ KI-Guthaben pro Monat",
  });

  it("says a dropped non-breaking space keeps words together", () => {
    renderTable([{ ...nbspFinding, sourceText: "5\u00a0kg", targetText: "5 kg" }]);

    expect(screen.getByText(/drops a non-breaking space the source uses/)).toBeInTheDocument();
  });

  it("marks an older added-space finding as no longer flagged and shows space marks", async () => {
    const user = userEvent.setup();
    renderTable([nbspFinding], true);

    expect(screen.getByText(/New scans no longer flag this/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show or hide details for credit" }));
    expect(screen.getByRole("button", { name: "Hide spaces" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("explains why errors cannot be marked on an unscored scan", async () => {
    const user = userEvent.setup();
    renderTable([nbspFinding], true);

    await user.click(screen.getByRole("button", { name: "Show or hide details for credit" }));
    expect(screen.getByText(/Turn on Score scans in QA settings/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark an error" })).not.toBeInTheDocument();
  });
});
