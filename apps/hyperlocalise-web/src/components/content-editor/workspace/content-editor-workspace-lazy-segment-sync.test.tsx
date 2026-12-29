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
import { render } from "@testing-library/react";
import { autorun } from "mobx";
import { IntlProvider } from "react-intl";
import { expect, it, vi } from "vite-plus/test";

import { projectFileCatSegmentCommentsQueryKey } from "@/components/content-editor/project-file/content-editor-segment-comments-key";
import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";

import { ContentEditorWorkspaceContext } from "./content-editor-workspace-context";
import { ContentEditorWorkspaceLazySegmentSync } from "./content-editor-workspace-lazy-segment-sync";
import { createCatWorkspace } from "./content-editor-workspace-orchestrator";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({ useGoSvcClient: () => ({}) }));

it("reads cached comments again when another file of the same language opens", () => {
  const queryClient = new QueryClient();
  const scope = { organizationSlug: "acme", projectId: "proj_1", targetLocale: "fr" };
  queryClient.setQueryData(
    projectFileCatSegmentCommentsQueryKey({
      ...scope,
      sourcePath: "a.json",
      externalStringId: "one",
    }),
    [
      {
        externalCommentId: "c1",
        type: "issue",
        status: "open",
        text: "Too long",
        createdAt: "2026-07-04T00:00:00.000Z",
        locale: "fr",
        author: null,
      },
    ],
  );
  const store = createCatWorkspace(
    createContentEditorWorkspaceState({
      selectedSegmentId: "two",
      queueSegments: ["one", "two"].map((id, index) => ({ id, index, key: id, sourceText: id })),
      segments: undefined,
    }),
  );
  const editor = (sourcePath: string) => (
    <IntlProvider locale="en" onError={() => {}}>
      <QueryClientProvider client={queryClient}>
        <ContentEditorWorkspaceContext.Provider value={store}>
          <ContentEditorWorkspaceLazySegmentSync
            {...scope}
            sourcePath={sourcePath}
            contentEditorFile={null}
            enabled={false}
          />
        </ContentEditorWorkspaceContext.Provider>
      </QueryClientProvider>
    </IntlProvider>
  );
  const view = render(editor("b.json"));
  // Read before the file changes, as the list's filters do.
  let hasOpenIssues: boolean | undefined;
  const stop = autorun(() => {
    hasOpenIssues = store.segmentHasOpenIssues("one");
  });
  expect(hasOpenIssues).toBe(false);

  view.rerender(editor("a.json"));

  expect(hasOpenIssues).toBe(true);
  stop();
});
