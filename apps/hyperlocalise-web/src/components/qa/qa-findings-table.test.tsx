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
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vite-plus/test";

import type { QaFindingRow } from "./qa-findings-table";

const { explain, annotate, devTools, review, reviewMany } = vi.hoisted(() => ({
  explain: vi.fn(),
  annotate: vi.fn(),
  review: vi.fn(),
  reviewMany: vi.fn(),
  devTools: {
    listLinearTeams: vi.fn(),
    createLinearQaFindingIssues: vi.fn(),
    listJiraProjects: vi.fn(),
    createJiraQaFindingIssues: vi.fn(),
  },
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
      devTools,
      qaReport: {
        findings: {
          explain,
          annotate,
          review,
          reviewMany,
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

    expect(screen.getByLabelText("Non-breaking space")).toHaveTextContent("·");
  });

  it("highlights non-breaking spaces without turning on space marks", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <QaText text={"a b\u00a0c"} tokens={[]} visibleWhitespace={false} />
      </IntlProvider>,
    );

    expect(screen.getByLabelText("Non-breaking space").textContent).toBe("\u00a0");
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

function renderTable(findings: QaFindingRow[], canPromote = false, canSendToIssueTracker = false) {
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
          canSendToIssueTracker={canSendToIssueTracker}
          promoteScope="project"
          projectId="project-1"
          showsOpenOnly
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

/** Opens the details of the string's finding. */
async function openRow(user: ReturnType<typeof userEvent.setup>, key: string) {
  await user.click(screen.getByRole("button", { name: new RegExp(` ${key}$`) }));
}

describe("QaFindingsTable grouping", () => {
  const token = (id: string) =>
    `${String.fromCharCode(0x1e)}HLMDPH_${id}${String.fromCharCode(0x1f)}`;

  it("lists errors before warnings with one row per finding", () => {
    renderTable(
      [
        finding({ id: "e1", key: "b", checkType: "format", severity: "error", message: "Bad tag" }),
        finding({ id: "e2", key: "c", checkType: "format", severity: "error", message: "Bad tag" }),
        finding({ id: "w1", key: "b", checkType: "spelling", message: "Typo" }),
      ],
      true,
    );

    const checkboxes = (group: string) =>
      within(screen.getByRole("list", { name: group }))
        .getAllByRole("checkbox")
        .map((box) => box.getAttribute("aria-label"));
    expect(checkboxes("Errors")).toEqual([
      "Select b, fr-FR, Format, tags & ICU",
      "Select c, fr-FR, Format, tags & ICU",
    ]);
    expect(checkboxes("Warnings")).toEqual(["Select b, fr-FR, Spelling"]);
    expect(screen.getAllByText("Bad tag")).toHaveLength(2);
    expect(screen.getByText("Typo")).toBeInTheDocument();
  });

  it("shows the texts and a link to the fix without opening a row", () => {
    renderTable([finding({ checkType: "spelling", key: "only.key" })]);

    const row = screen.getByRole("listitem");
    for (const text of ["only.key", "Hello", "Bonjour"]) {
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
    expect(within(row).getByRole("link", { name: "Fix in editor" })).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("moves through the findings with J and K, and Esc closes the details", async () => {
    const user = userEvent.setup();
    renderTable(["a", "b"].map((key) => finding({ id: key, key, checkType: "spelling" })));

    await user.click(screen.getByRole("button", { name: "Warning Spelling a" }));
    const details = () => screen.getByRole("complementary", { name: "Finding details" });
    expect(within(details()).getByText("1 of 2")).toBeInTheDocument();
    await user.keyboard("j");
    expect(within(details()).getByText("2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Warning Spelling b" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await user.keyboard("k");
    expect(within(details()).getByText("1 of 2")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Warning Spelling a" })).toHaveFocus();
  });

  it("opens the next finding after one is ignored, and offers to undo it", async () => {
    const user = userEvent.setup();
    const showSuccess = vi.spyOn(toast, "success");
    review.mockReset().mockResolvedValue({});
    renderTable(
      ["a", "b"].map((key) => finding({ id: key, key, checkType: "spelling" })),
      true,
    );

    await user.click(screen.getByRole("button", { name: "Warning Spelling a" }));
    await user.click(screen.getByRole("button", { name: "Ignore" }));
    await user.click(await screen.findByRole("menuitem", { name: "Not a real issue" }));

    expect(await screen.findByText("2 of 2")).toBeInTheDocument();
    expect(review).toHaveBeenCalledWith(
      "acme",
      "a",
      expect.objectContaining({ status: "ignored" }),
    );
    const undo = showSuccess.mock.calls.at(-1)![1]?.action as { onClick: (event: never) => void };
    act(() => undo.onClick(undefined as never));
    await waitFor(() =>
      expect(review).toHaveBeenLastCalledWith("acme", "a", { status: "open", reason: "" }),
    );
  });

  it("marks an error on words selected in the translation, with a compact form", async () => {
    const user = userEvent.setup();
    annotate.mockReset().mockResolvedValue({});
    renderTable(
      [
        finding({
          checkType: "spelling",
          key: "scored.key",
          targetText: "Bonjour le monde",
          mqm: {
            scored: true,
            origin: "automatic",
            dimension: "linguistic_conventions",
            subcategory: null,
            severity: "minor",
            points: 1,
            charge: "charged",
            classified: false,
          } as unknown as QaFindingRow["mqm"],
        }),
      ],
      true,
    );

    await openRow(user, "scored.key");
    await user.click(screen.getByRole("button", { name: "More actions for this finding" }));
    await user.click(await screen.findByRole("menuitem", { name: "Mark an error" }));
    const form = screen.getByRole("form", { name: "Mark an error in this translation" });
    expect(within(form).queryByText("Bonjour le monde")).not.toBeInTheDocument();
    expect(within(form).getByText("Whole segment")).toBeInTheDocument();

    const text = within(screen.getByRole("complementary")).getByText("Bonjour le monde");
    const range = document.createRange();
    range.setStart(text.firstChild!, 8);
    range.setEnd(text.firstChild!, 10);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    fireEvent.mouseUp(text);
    expect(within(form).getByText("“le”")).toBeInTheDocument();

    await user.click(within(form).getByRole("radio", { name: /Major/ }));
    await user.click(within(form).getByRole("button", { name: "Add error · −5 points" }));
    expect(annotate).toHaveBeenCalledWith(
      "acme",
      "finding-1",
      expect.objectContaining({ severity: "major", spanStart: 8, spanEnd: 10 }),
    );
  });

  it("shows code instead of placeholder tokens", () => {
    renderTable([
      finding({
        checkType: "format",
        key: "md.Paragraph[11]/line[0]",
        sourcePath: "_posts/en/website-audit.md",
        sourceText: `Declare it, for example ${token("2E8CF2E9CF1B_0")}.`,
        targetText: 'Angiv det, for eksempel `<html lang="fr-FR">`.',
      }),
    ]);

    expect(screen.getByText("Declare it, for example `").parentElement?.textContent).toMatch(
      /^Declare it, for example `<html lang="fr-FR">`\.$/,
    );
    expect(screen.queryByText(/HLMDPH/)).not.toBeInTheDocument();
  });
});

describe("QaFindingsTable guideline explain", () => {
  it("shows the guideline text an explained finding cites", async () => {
    const user = userEvent.setup();
    renderTable([
      finding({
        message: "Use vous.",
        reasoningAvailable: false,
        passageText: "Address the reader as vous.",
      }),
    ]);

    await openRow(user, "greeting");

    expect(screen.getByText("From the guideline")).toBeInTheDocument();
    expect(screen.getByText("Address the reader as vous.")).toBeInTheDocument();
  });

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

    for (const key of ["already", "spelling"]) {
      await openRow(user, key);
      expect(screen.queryByRole("button", { name: "Explain" })).not.toBeInTheDocument();
    }
    await openRow(user, "greeting");
    const button = screen.getByRole("button", { name: "Explain" });
    await user.click(button);
    expect(explain).toHaveBeenCalledTimes(1);
    expect(explain).toHaveBeenCalledWith("acme", "finding-1");
    expect(screen.getByRole("button", { name: "Explaining…" })).toBeDisabled();
    resolveExplain({ finding: { id: "finding-1" } });
  });
});

describe("QaFindingsTable bulk actions", () => {
  it("keeps only the findings of a failed batch selected", async () => {
    const user = userEvent.setup();
    reviewMany.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("timeout"));
    const findings = Array.from({ length: 120 }, (_, index) =>
      finding({ id: `finding-${index}`, key: `key-${index}`, checkType: "spelling" }),
    );
    renderTable(findings, true);

    await user.click(screen.getByRole("checkbox", { name: /Select all/ }));
    expect(screen.getByText("120 selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ignore (120)" }));
    await user.click((await screen.findAllByRole("menuitem"))[0]!);

    expect(await screen.findByText("20 selected")).toBeInTheDocument();
    expect(reviewMany.mock.calls.map(([, body]) => body.findingIds.length)).toEqual([100, 20]);
  });

  it("leaves other selected findings alone when a retry succeeds", async () => {
    const user = userEvent.setup();
    const showError = vi.spyOn(toast, "error");
    reviewMany.mockReset().mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce({});
    renderTable(
      ["a", "b"].map((key) => finding({ id: key, key, checkType: "spelling" })),
      true,
    );
    const [, first, second] = screen.getAllByRole("checkbox");
    await user.click(first!);
    await user.click(screen.getByRole("button", { name: "Ignore (1)" }));
    await user.click((await screen.findAllByRole("menuitem"))[0]!);
    await waitFor(() => expect(showError).toHaveBeenCalledTimes(1));

    await user.click(second!);
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    const retry = showError.mock.calls[0]![1]?.action as {
      label: string;
      onClick: (event: never) => void;
    };
    act(() => retry.onClick(undefined as never));

    expect(await screen.findByText("1 selected")).toBeInTheDocument();
    expect(second).toBeChecked();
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
    await openRow(user, "credit");
    await user.click(screen.getByRole("button", { name: "More actions for this finding" }));
    expect(await screen.findByRole("menuitem", { name: "Hide spaces" })).toBeInTheDocument();
  });

  it("explains why errors cannot be marked on an unscored scan", async () => {
    const user = userEvent.setup();
    renderTable([nbspFinding], true);

    await openRow(user, "credit");
    expect(screen.getByText(/Turn on Score scans in QA settings/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark an error" })).not.toBeInTheDocument();
  });
});

describe("QaFindingsTable Send to Linear and Jira", () => {
  const findings = [
    finding({ id: "f1", key: "a", checkType: "spelling" }),
    finding({ id: "f2", key: "b", checkType: "spelling" }),
  ];

  it("offers it only to a role that may file issues", async () => {
    const user = userEvent.setup();
    renderTable(findings, true);

    await user.click(screen.getByRole("checkbox", { name: "Select all open (2)" }));
    expect(screen.getByRole("button", { name: /Ignore/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send to Linear" })).not.toBeInTheDocument();
  });

  it("keeps only the findings without an issue selected", async () => {
    devTools.listLinearTeams.mockResolvedValue({
      teams: [{ id: "t1", key: "ENG", name: "Engineering" }],
    });
    devTools.createLinearQaFindingIssues.mockResolvedValue({
      issues: [{ findingId: "f1", identifier: "ENG-1", url: "https://linear.app/i/ENG-1" }],
      failedCount: 1,
      skippedCount: 0,
    });
    const user = userEvent.setup();
    renderTable(findings, true, true);

    await user.click(screen.getByRole("checkbox", { name: "Select all open (2)" }));
    await user.click(screen.getByRole("button", { name: "Send to Linear" }));
    await user.click(await screen.findByText("Engineering"));

    const row = (key: string) =>
      screen.getByRole("checkbox", { name: `Select ${key}, fr-FR, Spelling`, hidden: true });
    await waitFor(() => expect(row("a")).not.toBeChecked());
    expect(row("b")).toBeChecked();
  });

  it("shows the issue a finding has, and sends only the others", async () => {
    devTools.createLinearQaFindingIssues.mockClear();
    devTools.listLinearTeams.mockResolvedValue({
      teams: [{ id: "t1", key: "ENG", name: "Engineering" }],
    });
    devTools.createLinearQaFindingIssues.mockResolvedValue({
      issues: [{ findingId: "f2", identifier: "ENG-8", url: "https://linear.app/i/ENG-8" }],
      alreadySent: [],
      failedCount: 0,
      skippedCount: 0,
    });
    const linearIssue = { identifier: "ENG-7", url: "https://linear.app/i/ENG-7" };
    const user = userEvent.setup();
    renderTable([{ ...findings[0]!, linearIssue }, findings[1]!], true, true);

    expect(screen.getByText("Linear ENG-7")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Select a, fr-FR, Spelling" }));
    expect(screen.queryByRole("button", { name: "Send to Linear" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Select b, fr-FR, Spelling" }));
    await user.click(screen.getByRole("button", { name: "Send to Linear" }));
    await user.click(await screen.findByText("Engineering"));
    await waitFor(() =>
      expect(devTools.createLinearQaFindingIssues).toHaveBeenCalledWith(expect.any(String), {
        teamId: "t1",
        findingIds: ["f2"],
      }),
    );
  });

  it("links to the issue in the finding's details", async () => {
    const linearIssue = { identifier: "ENG-7", url: "https://linear.app/i/ENG-7" };
    const user = userEvent.setup();
    renderTable([{ ...findings[0]!, linearIssue }], true, true);

    await openRow(user, "a");
    expect(screen.getByRole("link", { name: "ENG-7" })).toHaveAttribute("href", linearIssue.url);
  });

  it("sends to Jira only what has no Jira issue, whatever Linear has", async () => {
    devTools.listJiraProjects.mockResolvedValue({
      projects: [{ siteId: "s1", siteName: "acme", id: "10001", key: "LOC", name: "Localization" }],
    });
    devTools.createJiraQaFindingIssues.mockResolvedValue({
      issues: [{ findingId: "f2", identifier: "LOC-8", url: "https://acme.test/browse/LOC-8" }],
      failedCount: 0,
      skippedCount: 0,
    });
    const jiraIssue = { identifier: "LOC-7", url: "https://acme.test/browse/LOC-7" };
    const linearIssue = { identifier: "ENG-7", url: "https://linear.app/i/ENG-7" };
    const user = userEvent.setup();
    renderTable(
      [
        { ...findings[0]!, jiraIssue },
        { ...findings[1]!, linearIssue },
      ],
      true,
      true,
    );

    expect(screen.getByText("Jira LOC-7")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Select all open (2)" }));
    await user.click(screen.getByRole("button", { name: "Send to Jira" }));
    await user.click(await screen.findByText("Localization"));
    await waitFor(() =>
      expect(devTools.createJiraQaFindingIssues).toHaveBeenCalledWith(expect.any(String), {
        siteId: "s1",
        jiraProjectId: "10001",
        findingIds: ["f2"],
      }),
    );
  });
});
