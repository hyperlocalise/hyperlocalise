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

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorQaHistory } from "./content-editor-qa-history";

const segmentHistoryMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      qaReport: {
        project: { segmentHistory: (...args: unknown[]) => segmentHistoryMock(...args) },
      },
    },
    loading: false,
  }),
}));

const KEY_ID = "0b6f5f7e-3c1e-4f39-9d4c-7a3b6f2e1d10";

describe("ContentEditorQaHistory", () => {
  it("shows scans and saves grouped by version, and filters to issues", async () => {
    const user = userEvent.setup();
    segmentHistoryMock.mockResolvedValue({
      history: {
        translationKeyId: KEY_ID,
        targetLocale: "fr",
        nextCursor: null,
        runs: [
          {
            id: "run-2",
            source: "scheduled",
            sourceRef: null,
            startedAt: "2026-12-04T00:00:00Z",
            completedAt: "2026-12-04T00:05:00Z",
            coverage: "passed",
            notCheckedReason: null,
            findings: [],
          },
          {
            id: "run-1",
            source: "manual",
            sourceRef: null,
            startedAt: "2026-12-02T00:00:00Z",
            completedAt: "2026-12-02T00:05:00Z",
            coverage: "issues",
            notCheckedReason: null,
            findings: [
              {
                id: "finding-1",
                checkType: "placeholder_mismatch",
                severity: "error",
                status: "open",
                message: "Missing {name}",
                origin: "automatic",
                targetText: "Bonjour",
                ignoreReason: null,
                reviewedBy: null,
                reviewedAt: null,
                mqmDimension: null,
                mqmSubcategory: null,
                mqmSeverity: null,
              },
            ],
          },
        ],
        revisions: [
          {
            id: "rev-2",
            text: "Bonjour {name}",
            status: "draft",
            provenance: "manual",
            origin: "human",
            actorKind: "user",
            actor: "Ada Lovelace",
            jobId: null,
            createdAt: "2026-12-03T00:00:00Z",
            qaCheck: {
              version: 1,
              checkedBy: "server",
              trigger: "editor_save",
              modes: [],
              failed: [],
              overridden: false,
            },
          },
          {
            id: "rev-1",
            text: "Bonjour",
            status: "draft",
            provenance: "import",
            origin: "human",
            actorKind: "system",
            actor: null,
            jobId: null,
            createdAt: "2026-12-01T00:00:00Z",
            qaCheck: null,
          },
        ],
      },
    });

    renderWithContentEditorProviders(
      <ContentEditorQaHistory
        organizationSlug="acme"
        projectId="project-1"
        translationKeyId={KEY_ID}
        targetLocale="fr"
      />,
    );

    expect(await screen.findByText("Daily scan passed")).toBeInTheDocument();
    expect(screen.getByText("Checks passed on save")).toBeInTheDocument();
    expect(screen.getByText("Manual scan found 1 issue")).toBeInTheDocument();
    expect(screen.getByText("Saved without a QA check")).toBeInTheDocument();
    expect(screen.getByText("Current version")).toBeInTheDocument();
    expect(segmentHistoryMock).toHaveBeenCalledWith(
      "acme",
      "project-1",
      KEY_ID,
      { locale: "fr", cursor: undefined, limit: "20" },
      { signal: expect.any(AbortSignal) },
    );

    await user.click(screen.getByRole("button", { name: "Issues" }));
    expect(screen.queryByText("Daily scan passed")).not.toBeInTheDocument();
    expect(screen.getByText("Manual scan found 1 issue")).toBeInTheDocument();
  });
});
