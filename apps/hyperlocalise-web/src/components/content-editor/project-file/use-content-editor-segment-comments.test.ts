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
import { QueryClient } from "@tanstack/react-query";
import { autorun } from "mobx";
import { expect, it } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { createCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-orchestrator";

import { projectFileCatSegmentCommentsQueryKey } from "./content-editor-segment-comments-key";
import { createSegmentCommentsQuerySource } from "./use-content-editor-segment-comments";

const scope = { organizationSlug: "acme", projectId: "proj_1", targetLocale: "fr" };
const file = { sourcePath: "en.json" };
const key = (externalStringId: string, targetLocale = "fr") =>
  projectFileCatSegmentCommentsQueryKey({ ...scope, ...file, targetLocale, externalStringId });
const comment = (text: string, type: "comment" | "issue" = "comment") => ({
  externalCommentId: text,
  type,
  status: type === "issue" ? ("open" as const) : null,
  text,
  createdAt: "2026-07-04T00:00:00.000Z",
  locale: "fr",
  author: null,
});

function setup() {
  const queryClient = new QueryClient();
  const store = createCatWorkspace(
    createContentEditorWorkspaceState({
      selectedSegmentId: "a",
      queueSegments: ["a", "b"].map((id, index) => ({ id, index, key: id, sourceText: id })),
      segments: undefined,
    }),
  );
  const seen: (string[] | undefined)[] = [];
  autorun(() => seen.push(store.getSegmentView("b")?.comments?.map(({ text }) => text)));
  const detach = store.attachServerCommentsSource(
    createSegmentCommentsQuerySource(queryClient, { ...scope, identityFor: () => file }),
  );
  return { queryClient, store, seen, detach };
}

it("follows the cached comments of a row that is not selected, without copying them", () => {
  const { queryClient, store, seen, detach } = setup();
  queryClient.setQueryData(key("b"), [comment("First")]);
  queryClient.setQueryData(key("b", "de"), [comment("German")]);
  queryClient.setQueryData(key("b"), [comment("First"), comment("Second", "issue")]);

  expect(seen.at(-1)).toEqual(["First", "Second"]);
  expect(store.segmentHasOpenIssues("b")).toBe(true);
  expect(store.segments.comments.size).toBe(0);
  expect(store.segments.commentsOf("b")).toBe(store.segments.commentsOf("b"));
  detach();
  expect(seen.at(-1)).toBeUndefined();
});

it("shows comments that a query starts with", async () => {
  const { queryClient, seen } = setup();
  queryClient.getQueryCache().build(queryClient, {
    queryKey: key("b"),
    initialData: [comment("From the feed")],
  });
  await Promise.resolve();
  expect(seen.at(-1)).toEqual(["From the feed"]);
});
