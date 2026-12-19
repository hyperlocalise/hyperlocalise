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
import { useCallback, useLayoutEffect, useState } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/primitives/cn";

import { ContentEditorEditorIssuesSection } from "@/components/content-editor/issues/content-editor-editor-issues-section";
import { ContentEditorSegmentKeyMeta } from "@/components/content-editor/segment/content-editor-segment-key-meta";
import { contentEditorWorkspaceSkeletonMessages } from "./content-editor-workspace-skeleton.messages";
import type { ContentEditorWorkspaceViewProps } from "@/components/content-editor/shared/dependencies";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { contentEditorWorkspaceMessages } from "@/components/content-editor/shared/content-editor.messages";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { ContentEditorWorkspaceGlossaryGuidance } from "./content-editor-workspace-glossary-guidance";
import { ContentEditorWorkspaceTmMatchShortcuts } from "./content-editor-workspace-tm-match-shortcuts";
import { contentEditorWorkspaceViewMessages } from "./content-editor-workspace.messages";
import { ContentEditorWorkspaceHost } from "./content-editor-workspace-host";
import { ContentEditorCompactWorkspaceSkeleton } from "./content-editor-workspace-skeleton";
import type { ContentEditorCompactPanel } from "./store/content-editor-workspace-view-inputs-store";
import {
  CONTENT_EDITOR_COMPACT_LAYOUT,
  CONTENT_EDITOR_FILE_LAYOUT,
} from "./views/content-editor-view-layouts";
import { ContentEditorLayoutPane } from "./views/content-editor-view-outlet";
import {
  selectDetailsSegment,
  selectEditorNavigation,
  selectIssueStringLink,
  selectWorkspacePermissions,
} from "./views/content-editor-workspace-view-model";

const COMPACT_WORKSPACE_QUERY = "(max-width: 1023px)";
/** Narrower than this, in rem, the docked panels don't fit and the workspace uses its tabs. */
const DOCKED_WORKSPACE_MIN_WIDTH_REM = 41;

function useIsCompactWorkspace() {
  const [isCompact, setIsCompact] = useState(false);
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const workspaceRef = useCallback((node: HTMLDivElement | null) => setElement(node), []);
  useLayoutEffect(() => {
    const mediaQuery = window.matchMedia(COMPACT_WORKSPACE_QUERY);
    const sync = () => {
      const rootRem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const minimumWidth = DOCKED_WORKSPACE_MIN_WIDTH_REM * rootRem;
      const width = element?.getBoundingClientRect().width ?? 0;
      setIsCompact(mediaQuery.matches || (width > 0 && width < minimumWidth));
    };
    sync();
    const resizeObserver = new ResizeObserver(sync);
    if (element) resizeObserver.observe(element);
    mediaQuery.addEventListener("change", sync);
    return () => {
      resizeObserver.disconnect();
      mediaQuery.removeEventListener("change", sync);
    };
  }, [element]);
  return { isCompact, workspaceRef };
}

/** Keep the same panel geometry while the project and then the file load. */
export const ContentEditorWorkspaceSkeleton = observer(function ContentEditorWorkspaceSkeleton() {
  const intl = useIntl();
  const { isCompact, workspaceRef } = useIsCompactWorkspace();
  const { ui } = useContentEditorWorkspace();
  return (
    <div
      ref={workspaceRef}
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background"
      aria-busy="true"
      aria-label={intl.formatMessage(contentEditorWorkspaceSkeletonMessages.loadingWorkspace)}
      data-density={ui.density}
    >
      {isCompact ? (
        <ContentEditorCompactWorkspaceSkeleton />
      ) : (
        <ContentEditorWorkspaceHost loading />
      )}
    </div>
  );
});

/**
 * Lays out the workspace's views for its width: docked panels when wide, tabs when narrow.
 * The views read what they show from the workspace stores; this component only syncs the
 * page's inputs into them and decides which views go where.
 */
export const ContentEditorWorkspaceView = observer(function ContentEditorWorkspaceView({
  className,
  ...inputs
}: ContentEditorWorkspaceViewProps) {
  const store = useContentEditorWorkspace();
  const views = store.viewInputs;
  // The loading panels already observe the store. Publish inputs before paint, outside render.
  useLayoutEffect(() => {
    views.showCompactPanel("edit");
  }, [views]);
  useLayoutEffect(() => {
    views.sync(inputs);
  });

  const { selectedSegment } = inputs;
  const density = store.ui.density;
  const oneLine = store.ui.oneLine ? "true" : undefined;
  const { isCompact, workspaceRef } = useIsCompactWorkspace();
  useLayoutEffect(() => {
    views.setCompact(isCompact);
  }, [views, isCompact]);
  const activePanel = views.compactPanel;

  // Wide workspaces always dock their panels; the narrow one keeps its tabs, or shows the
  // file preview for the files whose docked layout centres on it.
  const isDocked = !isCompact;
  const showsFilePane = store.compactShowsFilePane;

  const showTranslationViewSkeleton = store.ui.translationViewLoading;
  const workspaceClassName = cn(
    "flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background",
    className,
  );

  if (!views.isReady) {
    return <div ref={workspaceRef} className={workspaceClassName} />;
  }

  const queuePane = <ContentEditorLayoutPane views={CONTENT_EDITOR_COMPACT_LAYOUT.panes.queue} />;

  if (!selectedSegment) {
    return (
      <div
        ref={workspaceRef}
        data-density={density}
        data-one-line={oneLine}
        className={workspaceClassName}
      >
        {showTranslationViewSkeleton ? (
          isCompact ? (
            <ContentEditorCompactWorkspaceSkeleton />
          ) : (
            <ContentEditorWorkspaceHost loading />
          )
        ) : (
          queuePane
        )}
      </div>
    );
  }

  const editorPane = <ContentEditorLayoutPane views={CONTENT_EDITOR_COMPACT_LAYOUT.panes.editor} />;
  const detailsPane = (
    <ContentEditorLayoutPane views={CONTENT_EDITOR_COMPACT_LAYOUT.panes.intelligence} />
  );
  const filePane = <ContentEditorLayoutPane views={CONTENT_EDITOR_FILE_LAYOUT.panes.editor} />;

  return (
    <div
      ref={workspaceRef}
      data-density={density}
      data-one-line={oneLine}
      className={workspaceClassName}
    >
      {isDocked ? (
        <ContentEditorWorkspaceHost />
      ) : showsFilePane ? (
        filePane
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <ContentEditorCompactSegmentHeader segment={selectedSegment} />

          <Tabs
            value={activePanel}
            onValueChange={(value) => views.showCompactPanel(value as ContentEditorCompactPanel)}
            className="min-h-0 flex-1 gap-0 overflow-hidden"
          >
            <TabsList className="mx-4 mt-3 grid h-10 w-auto grid-cols-3">
              <TabsTrigger value="edit">
                <FormattedMessage {...contentEditorWorkspaceMessages.tabEdit} />
              </TabsTrigger>
              <TabsTrigger value="queue">
                <FormattedMessage {...contentEditorWorkspaceMessages.tabQueue} />
              </TabsTrigger>
              <TabsTrigger value="ai">
                <FormattedMessage {...contentEditorWorkspaceMessages.tabAi} />
              </TabsTrigger>
            </TabsList>
            <TabsContent
              value="edit"
              className="mt-3 min-h-0 flex-1 overflow-hidden data-[state=active]:flex data-[state=active]:flex-col"
            >
              {editorPane}
            </TabsContent>
            <TabsContent
              value="queue"
              className="mt-3 min-h-0 flex-1 overflow-hidden data-[state=active]:flex data-[state=active]:flex-col"
            >
              {queuePane}
            </TabsContent>
            <TabsContent
              value="ai"
              className="mt-3 min-h-0 flex-1 overflow-hidden data-[state=active]:flex data-[state=active]:flex-col"
            >
              {activePanel === "ai" ? detailsPane : null}
            </TabsContent>
          </Tabs>
        </div>
      )}
      <ContentEditorWorkspaceSegmentExtras />
    </div>
  );
});

/** The selected string's position and key, above the tabs of the narrow workspace. */
const ContentEditorCompactSegmentHeader = observer(function ContentEditorCompactSegmentHeader({
  segment,
}: {
  segment: ContentEditorSegment;
}) {
  const store = useContentEditorWorkspace();
  const { segmentPosition, totalSegments } = selectEditorNavigation(store);

  return (
    <div className="shrink-0 border-b border-border px-4 py-3">
      <div className="min-w-0 space-y-1">
        <p className="font-mono text-xs text-muted-foreground tabular-nums">
          {totalSegments != null ? (
            <FormattedMessage
              {...contentEditorWorkspaceViewMessages.segmentPosition}
              values={{
                position: String(segmentPosition).padStart(2, "0"),
                total: String(totalSegments).padStart(2, "0"),
              }}
            />
          ) : (
            <FormattedMessage
              {...contentEditorWorkspaceViewMessages.segmentPositionOpenEnded}
              values={{
                position: String(segmentPosition).padStart(2, "0"),
              }}
            />
          )}
        </p>
        <ContentEditorSegmentKeyMeta
          segmentKey={segment.key}
          sourcePath={segment.sourcePath}
          keyClassName="text-sm font-medium text-foreground"
        />
      </div>
    </div>
  );
});

/** Glossary guidance and native issues for the string the Details tools follow. */
const ContentEditorWorkspaceSegmentExtras = observer(
  function ContentEditorWorkspaceSegmentExtras() {
    const store = useContentEditorWorkspace();
    const inputs = store.viewInputs.inputs;
    const segment = inputs ? selectDetailsSegment(store) : null;
    if (!inputs || !segment) {
      return null;
    }

    const { shell, organizationSlug, projectId } = inputs;
    const { canAddComment } = selectWorkspacePermissions(store);
    const issue = selectIssueStringLink(store, segment);

    return (
      <>
        <ContentEditorWorkspaceGlossaryGuidance segment={segment} variant="floating" />
        <ContentEditorWorkspaceTmMatchShortcuts segment={segment} />
        {issue.showNativeIssues && organizationSlug && projectId ? (
          <ContentEditorEditorIssuesSection
            organizationSlug={organizationSlug}
            projectId={projectId}
            translationKeyId={issue.translationKeyId}
            targetLocale={shell.fileContext.targetLocale}
            stringLink={issue.stringLink}
            canCreate={canAddComment}
            open={store.viewInputs.isIssuePanelOpen}
            onOpenChange={(open) => store.viewInputs.setIssuePanelOpen(open)}
            onOpenIssueCountChange={(openIssueCount) => {
              store.applySegmentOpenIssueCount(segment.id, openIssueCount);
            }}
          />
        ) : null}
      </>
    );
  },
);
