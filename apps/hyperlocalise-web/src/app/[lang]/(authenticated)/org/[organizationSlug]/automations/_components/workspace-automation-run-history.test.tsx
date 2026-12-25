// @vitest-environment happy-dom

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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { WorkspaceAutomationRunRecord } from "@/lib/agents/workspace-automation-types";

vi.mock("@/packages/documents/editing-markdown/markdown-content", () => ({
  MarkdownContent: ({ value, ariaLabel }: { value: string; ariaLabel?: string }) => (
    <div role="article" aria-label={ariaLabel}>
      {value}
    </div>
  ),
}));

const { RunDetails, RunHistoryTable } = await import("./workspace-automation-run-history");

function run(overrides: Partial<WorkspaceAutomationRunRecord> = {}): WorkspaceAutomationRunRecord {
  return {
    id: "run-1",
    automationId: "automation-1",
    organizationId: "org-1",
    triggerSource: "manual",
    status: "succeeded",
    idempotencyKey: null,
    inputSnapshot: {},
    outputSummary: {},
    error: null,
    githubRepositoryAutomationJobId: null,
    startedAt: null,
    completedAt: null,
    createdAt: "2026-12-11T10:03:00.000Z",
    updatedAt: "2026-12-11T10:04:00.000Z",
    ...overrides,
  };
}

function renderDetails(record: WorkspaceAutomationRunRecord) {
  return render(
    <IntlProvider locale="en">
      <RunDetails run={record} />
    </IntlProvider>,
  );
}

describe("RunDetails", () => {
  it("renders the report as markdown once and lists the other fields", () => {
    renderDetails(
      run({ outputSummary: { summary: "## Overview\nNo changes.", validatedFiles: 12 } }),
    );

    expect(screen.getByRole("article", { name: "Run report" }).textContent).toBe(
      "## Overview\nNo changes.",
    );
    expect(screen.getAllByText(/No changes\./)).toHaveLength(1);
    expect(screen.queryByText("Summary")).toBeNull();
    expect(screen.getByText("Validated files")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
  });

  it("shows only the field list when there is no top-level prose", () => {
    renderDetails(run({ outputSummary: { step: { summary: "Listed issues" } } }));

    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.getByText("Listed issues")).toBeTruthy();
  });

  it("renders a markdown field of a step result and keeps its siblings plain", () => {
    const digest = "# Repository Digest\n\n- **`dialog.result.test`** is new.";
    renderDetails(
      run({
        outputSummary: {
          orchestratorStepResults: { use_gitlab_repository: { branch: "master", digest } },
        },
      }),
    );

    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("article", { name: "Digest" }).textContent).toBe(digest);
    expect(screen.getByText("Digest", { selector: "dt" })).toBeTruthy();
    expect(screen.getByText("master")).toBeTruthy();
  });

  it("shows error text literally", () => {
    const message = "No files match **/*.json";
    renderDetails(run({ status: "failed", error: { message, cause: { message } } }));

    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.getAllByText(message)).toHaveLength(2);
  });
});

describe("RunHistoryTable", () => {
  function renderTable(openRunId?: string) {
    render(
      <IntlProvider locale="en">
        <RunHistoryTable
          openRunId={openRunId}
          runs={[
            run({ outputSummary: { summary: "Checked 12 files", validatedFiles: 12 } }),
            run({ id: "run-2", outputSummary: { summary: "Checked 7 files", validatedFiles: 7 } }),
          ]}
        />
      </IntlProvider>,
    );
    return screen.getByRole("button", { name: "Run details: Checked 12 files" });
  }

  it("opens and closes a run from the keyboard", async () => {
    const user = userEvent.setup();
    const button = renderTable();
    expect(button).toHaveAttribute("aria-expanded", "false");

    await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Validated files")).toBeInTheDocument();

    await user.keyboard(" ");
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("opens a run with a click on its button or anywhere on its row", async () => {
    const user = userEvent.setup();
    const button = renderTable();

    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getAllByText("Manual")[0]!);
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("starts with the run a link asks for open", () => {
    const first = renderTable("run-2");
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Run details: Checked 7 files" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
});
