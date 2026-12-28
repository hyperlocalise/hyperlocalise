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
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import {
  ContentEditorTaskScopeProvider,
  type ContentEditorTaskScope,
} from "@/components/content-editor/shared/content-editor-task-scope-context";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { ContentEditorStringHistory } from "./content-editor-string-history";

function revision(id: string, day: number, status: string, isCurrent = false) {
  return {
    id,
    text: `Text of ${id}`,
    status,
    isCurrent,
    provenance: "manual",
    origin: "human",
    sourceJobId: null,
    operationId: `operation-${id}`,
    restoredFromRevisionId: null,
    createdAt: `2026-11-0${day}T00:00:00.000Z`,
    actor: { kind: "user", displayName: "Ada", userId: "user-1" },
  };
}

function renderHistory(taskScope: ContentEditorTaskScope | null) {
  const client = {
    cat: {
      activityLogs: vi.fn(async () => ({ activityLogs: [], nextCursor: null })),
      segmentRevisions: vi.fn(async () => ({
        revisions: [
          revision("current", 5, "draft", true),
          revision("approved", 4, "approved"),
          revision("rejected", 3, "rejected"),
          revision("draft", 2, "draft"),
          revision("machine", 1, "needs_review"),
        ],
        nextCursor: null,
      })),
      restoreSegmentRevision: vi.fn(async () => {
        throw new GoSvcClientError({
          code: "source_review_pending",
          message: "Waiting",
          status: 409,
        });
      }),
      undoOperation: vi.fn(async () => ({
        operationId: "undo:1",
        restoredCount: 1,
        skippedChangedCount: 0,
        skippedLockedCount: 0,
        skippedSourceReviewCount: 2,
        skippedStrings: [
          {
            externalStringId: "b-1",
            key: "cart.total",
            sourceText: "Total",
            targetLocale: "de",
            reason: "source_review",
          },
        ],
      })),
    },
  };
  const history = (
    <ContentEditorStringHistory
      scope={{ client: client as never, organizationSlug: "acme", projectId: "p1" }}
      segmentId="a-1"
      sourcePath="a.json"
      targetLocale="de"
      filter="all"
      onFilterChange={() => {}}
    />
  );
  renderWithContentEditorProviders(
    taskScope ? (
      <ContentEditorTaskScopeProvider value={taskScope}>{history}</ContentEditorTaskScopeProvider>
    ) : (
      history
    ),
  );
  return client;
}

const count = (name: string) => screen.queryAllByRole("button", { name }).length;

afterEach(cleanup);

describe("a string's history for someone here through a task", () => {
  it("offers Restore and Undo on every earlier version to someone on the project's team", async () => {
    renderHistory(null);

    await screen.findAllByRole("button", { name: "Restore this version" });
    expect(count("Restore this version")).toBe(4);
    expect(count("Undo this change everywhere")).toBeGreaterThan(0);
  });

  it("offers Restore on every earlier version through a task, and no Undo", async () => {
    const client = renderHistory({ taskScoped: true });

    await screen.findAllByRole("button", { name: "Restore this version" });
    expect(count("Restore this version")).toBe(4);
    expect(count("Undo this change everywhere")).toBe(0);
    expect(client.cat.activityLogs).not.toHaveBeenCalled();
  });
});

describe("a string whose source text waits for review", () => {
  it("says why a version can't be restored", async () => {
    renderHistory(null);

    const [restore] = await screen.findAllByRole("button", { name: "Restore this version" });
    await userEvent.click(restore!);
    const notice = await screen.findByRole("alert");
    expect(notice.closest("li")).toContainElement(restore!);
    expect(notice).toHaveTextContent(
      "Couldn't restore the versionThe source text waits for review. You can restore a version once it's approved.",
    );
  });

  it("lists the translations an undo left alone", async () => {
    renderHistory(null);

    const [undo] = await screen.findAllByRole("button", { name: "Undo this change everywhere" });
    await userEvent.click(undo!);
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    const left = await screen.findByText("2 translations were left as they are");
    expect(left.closest("li")).toContainElement(undo!);
    expect(screen.getByText("cart.total").closest("li")).toHaveTextContent(
      "Source text waits for approval",
    );
  });
});
