"use client";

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
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";

import type { ActivityLogItem } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-log-list";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";

import type { SegmentActivityFilter } from "./content-editor-segment-activity-model";
import { ContentEditorSegmentActivityList } from "./content-editor-segment-activity-list";

function filterProps() {
  return { filter: "all" as const, onFilterChange: () => {} };
}

const NOW = Date.parse("2026-12-08T10:00:00Z");

function entry(
  id: string,
  eventType: ActivityLogItem["eventType"],
  createdAt: string,
  payload: Record<string, unknown> = {},
): ActivityLogItem {
  return {
    id,
    eventType,
    createdAt,
    payload: { fileName: "en-US.json", ...payload },
    actor: { credentialId: null, displayName: "Minh", kind: "user", userId: "user-1" },
    target: { displayName: "en-US.json", href: null, kind: "string_segment" },
  };
}

function revision(id: string, text: string): CatSegmentRevision {
  return {
    id,
    text,
    status: "needs_review",
    provenance: "manual",
    origin: "human",
    sourceJobId: null,
    operationId: null,
    restoredFromRevisionId: null,
    isCurrent: false,
    createdAt: "2026-12-01T00:00:00Z",
    actor: { kind: "user", displayName: "Minh", userId: "user-1" },
  };
}

const activity = [
  entry("edit", "string_segment_translation_updated", "2026-12-07T10:00:00Z", {
    revisionId: "r2",
  }),
  entry("approve", "string_segment_approved", "2026-12-01T10:00:00Z"),
  entry("comment", "string_segment_commented", "2026-11-30T10:00:00Z"),
];

describe("ContentEditorSegmentActivityList", () => {
  it("shows the approval status and flags the edit made after it", () => {
    renderWithContentEditorProviders(
      <ContentEditorSegmentActivityList activityLogs={activity} now={NOW} {...filterProps()} />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Approved by Minh · 7 days ago");
    expect(screen.getAllByText("Edited after approval").length).toBeGreaterThan(0);
    expect(screen.queryByText(/en-US\.json/)).not.toBeInTheDocument();
  });

  it("shows what an edit changed without a click", () => {
    renderWithContentEditorProviders(
      <ContentEditorSegmentActivityList
        {...filterProps()}
        activityLogs={activity}
        now={NOW}
        revisions={[revision("r2", "Bonjour le monde"), revision("r1", "Bonjour monde")]}
        revisionsComplete
      />,
    );

    const change = screen.getByLabelText("Change");
    expect(change.querySelector("ins")).toHaveTextContent("le");
    expect(screen.getByText("Person")).toBeInTheDocument();
  });

  it("labels each kind and filters to one", async () => {
    const user = userEvent.setup();
    function Controlled() {
      const [filter, setFilter] = useState<SegmentActivityFilter>("all");
      return (
        <ContentEditorSegmentActivityList
          activityLogs={activity}
          now={NOW}
          filter={filter}
          onFilterChange={setFilter}
        />
      );
    }
    renderWithContentEditorProviders(<Controlled />);

    expect(document.querySelectorAll("[data-activity-kind]")).toHaveLength(3);
    expect(document.querySelector('[data-activity-kind="approval"]')).toHaveTextContent("Approved");

    await user.click(screen.getByRole("button", { name: "Comments" }));

    expect(document.querySelectorAll("[data-activity-kind]")).toHaveLength(1);
    expect(document.querySelector('[data-activity-kind="comment"]')).toBeInTheDocument();
  });
});
