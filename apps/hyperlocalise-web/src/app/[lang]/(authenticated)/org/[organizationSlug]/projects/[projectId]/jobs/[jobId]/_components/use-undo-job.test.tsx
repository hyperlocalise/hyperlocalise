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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { useUndoJob } from "./use-undo-job";

const mocks = vi.hoisted(() => ({ operation: vi.fn(), undoOperation: vi.fn() }));
vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { cat: mocks };
  return { useGoSvcClient: () => ({ client }) };
});

beforeEach(() => vi.clearAllMocks());

const undoLarge = { ask: vi.fn(), isPending: false };

function UndoJob({ enabled }: { enabled: boolean }) {
  const { action, notice } = useUndoJob({
    organizationSlug: "acme",
    projectId: "p1",
    jobId: "job_1",
    enabled,
    undoLarge,
  });
  return (
    <>
      {action}
      {notice}
    </>
  );
}

function renderUndo(enabled = true) {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <IntlProvider locale="en" onError={() => {}}>
      <QueryClientProvider client={client}>
        <UndoJob enabled={enabled} />
      </QueryClientProvider>
    </IntlProvider>,
  );
  return invalidate;
}

it("undoes the whole job, says what stayed, and reads the job's history again", async () => {
  mocks.operation
    .mockResolvedValueOnce({ translationCount: 3, undoableCount: 2, tooLarge: false })
    .mockResolvedValue({ translationCount: 3, undoableCount: 0, tooLarge: false });
  mocks.undoOperation.mockResolvedValue({
    operationId: "undo:1",
    restoredCount: 2,
    skippedChangedCount: 1,
    skippedLockedCount: 0,
    skippedSourceReviewCount: 0,
    skippedStrings: [
      {
        externalStringId: "s1",
        key: "cart.total",
        sourceText: "Total",
        targetLocale: "de",
        reason: "changed",
      },
    ],
  });
  const invalidate = renderUndo();

  await userEvent.click(await screen.findByRole("button", { name: "Undo 2 translations" }));
  await userEvent.click(await screen.findByRole("button", { name: "Undo translations" }));

  expect(await screen.findByText("2 translations went back")).toBeInTheDocument();
  expect(screen.getByText("cart.total").closest("li")).toHaveTextContent("Changed since");
  expect(mocks.undoOperation).toHaveBeenCalledWith("acme", "p1", "job:job_1");
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["job-events", "acme", "job_1"] });
  await vi.waitFor(() =>
    expect(screen.queryByRole("button", { name: /^Undo/ })).not.toBeInTheDocument(),
  );
});

it("says that a job is still at work when go-svc refuses to undo it", async () => {
  mocks.operation.mockResolvedValue({ translationCount: 3, undoableCount: 3, tooLarge: false });
  mocks.undoOperation.mockRejectedValue(
    new GoSvcClientError({ code: "job_active", message: "Refused", status: 409 }),
  );
  renderUndo();
  await userEvent.click(await screen.findByRole("button", { name: "Undo 3 translations" }));
  await userEvent.click(await screen.findByRole("button", { name: "Undo translations" }));
  expect(
    await screen.findByText(
      "The job is still at work. Undo its translations when it has finished.",
    ),
  ).toBeInTheDocument();
});

it("asks nothing for people who can't undo a job", () => {
  renderUndo(false);
  expect(mocks.operation).not.toHaveBeenCalled();
});

it("has no button for a job that wrote no translations", async () => {
  mocks.operation.mockRejectedValue(new Error("Operation not found"));
  renderUndo();
  await vi.waitFor(() => expect(mocks.operation).toHaveBeenCalledOnce());
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("hands a very large job to the undo that asks for the languages", async () => {
  mocks.operation.mockResolvedValue({
    translationCount: 1000,
    undoableCount: 1000,
    tooLarge: true,
  });
  renderUndo();
  await userEvent.click(await screen.findByRole("button", { name: "Undo translations" }));
  expect(undoLarge.ask).toHaveBeenCalledOnce();
  expect(mocks.undoOperation).not.toHaveBeenCalled();
});
