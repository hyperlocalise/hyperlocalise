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
import { toast } from "sonner";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import {
  ContentEditorTaskScopeProvider,
  type ContentEditorTaskScope,
} from "@/components/content-editor/shared/content-editor-task-scope-context";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { SegmentRevisions } from "./content-editor-segment-revisions";

function revision(id: string, status: string, isCurrent = false) {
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
    createdAt: "2026-11-16T00:00:00.000Z",
    actor: { kind: "user", displayName: "Ada", userId: "user-1" },
  };
}

function renderHistory(taskScope: ContentEditorTaskScope | null) {
  const client = {
    cat: {
      segmentRevisions: vi.fn(async () => ({
        revisions: [
          revision("current", "draft", true),
          revision("approved", "approved"),
          revision("rejected", "rejected"),
          revision("draft", "draft"),
          revision("machine", "needs_review"),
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
      })),
    },
  };
  const history = (
    <SegmentRevisions
      scope={{ client: client as never, organizationSlug: "acme", projectId: "p1" }}
      segmentId="a-1"
      sourcePath="a.json"
      targetLocale="de"
    />
  );
  renderWithContentEditorProviders(
    taskScope ? (
      <ContentEditorTaskScopeProvider value={taskScope}>{history}</ContentEditorTaskScopeProvider>
    ) : (
      history
    ),
  );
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
    renderHistory({ taskScoped: true });

    await screen.findAllByRole("button", { name: "Restore this version" });
    expect(count("Restore this version")).toBe(4);
    expect(count("Undo this change everywhere")).toBe(0);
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

  it("counts the strings an undo left alone", async () => {
    const success = vi.spyOn(toast, "success");
    renderHistory(null);

    const [undo] = await screen.findAllByRole("button", { name: "Undo this change everywhere" });
    await userEvent.click(undo!);
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await vi.waitFor(() =>
      expect(success).toHaveBeenCalledWith(expect.any(String), {
        description: expect.stringMatching(/^2 strings were left as they are/),
      }),
    );
  });
});
