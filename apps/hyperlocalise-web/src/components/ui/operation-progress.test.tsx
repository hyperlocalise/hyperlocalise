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

import { act, render, screen } from "@testing-library/react";
import { IntlProvider, createIntl } from "react-intl";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { toastBulkResult } from "./bulk-result-toast";
import {
  OPERATION_PROGRESS_DELAY_MS,
  OPERATION_PROGRESS_SLOW_MS,
  OperationProgress,
  type OperationProgressProps,
} from "./operation-progress";

function renderProgress(props: Partial<OperationProgressProps>) {
  return render(
    <IntlProvider locale="en-US">
      <OperationProgress label="Deleting screenshots" {...props} />
    </IntlProvider>,
  );
}

const pass = (milliseconds: number) => {
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
};

describe("OperationProgress", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("names the work at once and holds the count back so quick work does not flash", () => {
    renderProgress({ completed: 12, total: 50 });

    expect(screen.getByRole("status")).toHaveTextContent("Deleting screenshots");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();

    pass(OPERATION_PROGRESS_DELAY_MS);

    expect(screen.getByText("12 of 50")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Deleting screenshots" })).toHaveAttribute(
      "aria-valuenow",
      "24",
    );
  });

  it("shows no bar without a total, and a line after ten seconds without a count", () => {
    renderProgress({});
    pass(OPERATION_PROGRESS_DELAY_MS);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText(/Still working/)).not.toBeInTheDocument();

    pass(OPERATION_PROGRESS_SLOW_MS);
    expect(screen.getByText("Still working. This can take a minute.")).toBeInTheDocument();
  });

  it("counts without a bar when only the finished items are known", () => {
    renderProgress({ completed: 2000 });
    pass(OPERATION_PROGRESS_SLOW_MS);

    expect(screen.getByText("2,000 so far")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText(/Still working/)).not.toBeInTheDocument();
  });
});

describe("toastBulkResult", () => {
  const intl = createIntl({ locale: "en-US" });
  const copy = {
    success: (count: number) => `${count} done`,
    partial: ({ succeeded, total }: { succeeded: number; total: number }) =>
      `${succeeded} of ${total} done`,
    failure: (count: number) => `${count} failed`,
    stopped: ({ succeeded, total }: { succeeded: number; total: number }) =>
      `Stopped at ${succeeded} of ${total}`,
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends one toast for a partial failure and retries only what failed", () => {
    const warning = vi.spyOn(toast, "warning");
    const success = vi.spyOn(toast, "success");
    const onRetry = vi.fn();

    toastBulkResult(
      intl,
      { succeeded: ["a", "b"], failed: ["c"], skipped: [] },
      { ...copy, onRetry },
    );

    expect(success).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledTimes(1);
    const [message, options] = warning.mock.calls[0]!;
    expect(message).toBe("2 of 3 done");
    const action = options?.action as { label: string; onClick: (event: never) => void };
    expect(action.label).toBe("Try again");
    action.onClick(undefined as never);
    expect(onRetry).toHaveBeenCalledWith(["c"]);
  });

  it("says how far a stopped run got", () => {
    const info = vi.spyOn(toast, "info");
    toastBulkResult(intl, { succeeded: ["a"], failed: [], skipped: ["b", "c"] }, copy);
    expect(info).toHaveBeenCalledWith("Stopped at 1 of 3");
  });
});
