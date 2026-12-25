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

import { automationRunsFixture } from "./automation-editor.fixture";
import { AutomationStartedRuns, followStartedRuns } from "./automation-started-runs";

function run(
  id: string,
  status: WorkspaceAutomationRunRecord["status"],
  triggerSource: WorkspaceAutomationRunRecord["triggerSource"] = "source_upload",
): WorkspaceAutomationRunRecord {
  return {
    ...automationRunsFixture[0]!,
    id,
    status,
    triggerSource,
    outputSummary: {},
    error: null,
  };
}

function show(count: number, recentRuns: WorkspaceAutomationRunRecord[]) {
  const onShowRuns = vi.fn();
  render(
    <IntlProvider locale="en">
      <AutomationStartedRuns
        started={{ count, knownRunIds: ["old"] }}
        recentRuns={recentRuns}
        onShowRuns={onShowRuns}
        onDismiss={vi.fn()}
      />
    </IntlProvider>,
  );
  return onShowRuns;
}

describe("followStartedRuns", () => {
  it("follows nothing until something is started", () => {
    expect(followStartedRuns(null, [run("old", "running")]).working).toBe(false);
  });

  it("waits for a run that is not in the list yet", () => {
    expect(followStartedRuns({ runId: "new" }, [run("old", "succeeded")]).working).toBe(true);
    expect(followStartedRuns({ runId: "new" }, [run("new", "succeeded")]).working).toBe(false);
  });

  it("leaves out earlier runs and runs that something else started", () => {
    const { runs } = followStartedRuns({ count: 1, knownRunIds: ["old"] }, [
      run("new", "running"),
      run("night", "running", "scheduled"),
      run("old", "failed"),
    ]);
    expect(runs.map(({ id }) => id)).toEqual(["new"]);
  });

  it("stops once every run the server sends is over, even if more were started", () => {
    const sent = Array.from({ length: 10 }, (_, index) => run(`run-${index}`, "succeeded"));
    expect(followStartedRuns({ count: 40, knownRunIds: [] }, sent).working).toBe(false);
  });
});

describe("AutomationStartedRuns", () => {
  it("counts the runs of several files, and leads to them", async () => {
    const onShowRuns = show(3, [run("a", "succeeded"), run("b", "running")]);

    expect(screen.getByText("1 of 3 runs finished")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "See runs" }));
    expect(onShowRuns).toHaveBeenCalledOnce();
  });

  it("says how many failed", () => {
    show(2, [run("a", "succeeded"), run("b", "failed")]);
    expect(screen.getByText("1 of 2 runs failed")).toBeInTheDocument();
  });

  it("says when no file needed a run", () => {
    show(0, []);
    expect(screen.getByText("No runs started for the selected files")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /See run/ })).not.toBeInTheDocument();
  });
});
