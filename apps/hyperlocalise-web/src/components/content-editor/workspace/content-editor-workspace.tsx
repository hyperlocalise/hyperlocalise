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
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage } from "react-intl";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/primitives/cn";

import { ContentEditorGlossaryGuidance } from "@/components/content-editor/intelligence/content-editor-glossary-guidance";
import { ContentEditorEditorIssuesSection } from "@/components/content-editor/issues/content-editor-editor-issues-section";
import { ContentEditorSegmentKeyMeta } from "@/components/content-editor/segment/content-editor-segment-key-meta";
import { ContentEditorSideBySidePanelSkeleton } from "@/components/content-editor/side-by-side/content-editor-side-by-side-panel";
import type { ContentEditorWorkspaceViewProps } from "@/components/content-editor/shared/dependencies";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { contentEditorWorkspaceMessages } from "@/components/content-editor/shared/content-editor.messages";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import type { ContentEditorWorkspacePersona } from "./content-editor-workspace-persona";
import { contentEditorWorkspaceViewMessages } from "./content-editor-workspace.messages";
import { ContentEditorWorkspaceHost } from "./content-editor-workspace-host";
import { ContentEditorComfortableResizableLayout } from "./content-editor-workspace-resizable-layout";
import {
  ContentEditorCompactWorkspaceSkeleton,
  ContentEditorEditorPanelSkeleton,
} from "./content-editor-workspace-skeleton";
import type { ContentEditorCompactPanel } from "./store/content-editor-workspace-view-inputs-store";
import {
  CONTENT_EDITOR_COMFORTABLE_LAYOUT,
  CONTENT_EDITOR_FILE_LAYOUT,
  CONTENT_EDITOR_MULTILINGUAL_LAYOUT,
  CONTENT_EDITOR_SIDE_BY_SIDE_LAYOUT,
  isContentEditorDetailsViewId,
} from "./views/content-editor-view-layouts";
import { ContentEditorLayoutPane } from "./views/content-editor-view-outlet";
import {
  selectDetailsSegment,
  selectEditorNavigation,
  selectIssueStringLink,
  selectSegmentIntelligence,
  selectWorkspacePermissions,
} from "./views/content-editor-workspace-view-model";

const COMPACT_WORKSPACE_QUERY = "(max-width: 1023px)";

function useIsCompactWorkspace(viewMode: string) {
  const [isCompact, setIsCompact] = useState(false);
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const workspaceRef = useCallback((node: HTMLDivElement | null) => setElement(node), []);
  useEffect(() => {
    const mediaQuery = window.matchMedia(COMPACT_WORKSPACE_QUERY);
    const sync = () => {
      const rootRem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const minimumWidth = (viewMode === "comfortable" ? 55 : 41) * rootRem;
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
  }, [element, viewMode]);
  return { isCompact, workspaceRef };
}

/**
 * Reads the segment's fields itself, so typing re-renders the glossary guidance
 * and not the whole workspace view around it.
 */
const SegmentGlossaryGuidance = observer(function SegmentGlossaryGuidance({
  segment,
  ...props
}: Omit<
  ComponentProps<typeof ContentEditorGlossaryGuidance>,
  | "segmentId"
  | "sourceText"
  | "targetText"
  | "sourceLocale"
  | "targetLocale"
  | "isTranslationLocked"
> & { segment: ContentEditorSegment }) {
  return (
    <ContentEditorGlossaryGuidance
      {...props}
      segmentId={segment.id}
      sourceText={segment.sourceText}
      targetText={segment.targetText}
      sourceLocale={segment.sourceLocale}
      targetLocale={segment.targetLocale}
      isTranslationLocked={Boolean(segment.isLocked)}
    />
  );
});

/**
 * Lays out the workspace's views for the current view mode and width. The views read
 * what they show from the workspace stores; this component only syncs the page's
 * inputs into them and decides which views go where.
 */
export const ContentEditorWorkspaceView = observer(function ContentEditorWorkspaceView({
  className,
  ...inputs
}: ContentEditorWorkspaceViewProps) {
  const store = useContentEditorWorkspace();
  const views = store.viewInputs;
  const isAdaptiveEnabled = store.ui.adaptiveWorkspaceEnabled;
  // Views mount in this same pass, so they need the inputs before the first render.
  useState(() => {
    views.sync(inputs);
    views.showCompactPanel(isAdaptiveEnabled && store.ui.isReviewerPersona ? "queue" : "edit");
    return null;
  });
  useLayoutEffect(() => {
    views.sync(inputs);
  });

  const { multilingual, selectedSegment, onIntelligencePanelVisible, onLoadSegmentConcordance } =
    inputs;
  const viewMode = store.ui.viewMode;
  const density = store.ui.density;
  const oneLine = store.ui.oneLine ? "true" : undefined;
  const resolvedPersona = store.ui.resolvedPersona;
  const { isCompact, workspaceRef } = useIsCompactWorkspace(viewMode);
  useLayoutEffect(() => {
    views.setCompact(isCompact);
  }, [views, isCompact]);
  const activePanel = views.compactPanel;
  const prevPersonaRef = useRef<ContentEditorWorkspacePersona | null>(null);

  useEffect(() => {
    if (!isAdaptiveEnabled) {
      prevPersonaRef.current = null;
      return;
    }

    const currentPersona = store.ui.resolvedPersona;
    if (prevPersonaRef.current !== currentPersona) {
      const prevPersona = prevPersonaRef.current;
      prevPersonaRef.current = currentPersona;
      if (currentPersona === "reviewer") {
        views.showCompactPanel("queue");
        store.setSelectionMode(true, { persist: false });
      } else {
        if (currentPersona === "translator") {
          views.showCompactPanel("edit");
        }
        if (prevPersona === "reviewer") {
          store.setSelectionMode(false, { persist: false });
        }
      }
    }
  }, [isAdaptiveEnabled, store, views, store.ui.resolvedPersona]);

  const isDocked = store.ui.dockingWorkspaceEnabled && !isCompact && viewMode !== "multilingual";
  const isSideBySideDesktop = viewMode === "side-by-side" && !isCompact && !isDocked;
  const isFileView = viewMode === "file";
  const selectedSegmentIdForIntelligence = store.intelligenceSegmentId;
  const isDockedDetailsVisible =
    isDocked &&
    store.layout.visibleViews.some(
      (view) => isContentEditorDetailsViewId(view) || view === "qa" || view === "comments",
    );
  const isIntelligencePanelVisible = Boolean(
    selectedSegmentIdForIntelligence &&
    (isDocked
      ? isDockedDetailsVisible
      : (!isCompact || activePanel === "ai") &&
        !isSideBySideDesktop &&
        viewMode !== "multilingual"),
  );
  const shouldLoadGlossaryConcordance = Boolean(
    selectedSegmentIdForIntelligence && viewMode !== "multilingual",
  );

  useEffect(() => {
    if (!selectedSegmentIdForIntelligence) {
      return;
    }

    if (!isIntelligencePanelVisible && !isSideBySideDesktop) {
      return;
    }

    onIntelligencePanelVisible?.(selectedSegmentIdForIntelligence);
  }, [
    isIntelligencePanelVisible,
    isSideBySideDesktop,
    onIntelligencePanelVisible,
    selectedSegmentIdForIntelligence,
  ]);

  useEffect(() => {
    if (!shouldLoadGlossaryConcordance) {
      return;
    }

    onLoadSegmentConcordance?.(selectedSegmentIdForIntelligence);
  }, [onLoadSegmentConcordance, selectedSegmentIdForIntelligence, shouldLoadGlossaryConcordance]);

  const showTranslationViewSkeleton = store.ui.translationViewLoading;
  const workspaceClassName = cn(
    "flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background",
    className,
  );

  if (viewMode === "multilingual" && multilingual) {
    return (
      <div
        ref={workspaceRef}
        data-density={density}
        data-one-line={oneLine}
        className={cn("flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden", className)}
      >
        <ContentEditorLayoutPane views={CONTENT_EDITOR_MULTILINGUAL_LAYOUT.panes.editor} />
      </div>
    );
  }

  const queuePane = (
    <ContentEditorLayoutPane views={CONTENT_EDITOR_COMFORTABLE_LAYOUT.panes.queue} />
  );

  if (!selectedSegment) {
    if (showTranslationViewSkeleton) {
      if (isCompact) {
        return (
          <div
            ref={workspaceRef}
            data-density={density}
            data-one-line={oneLine}
            className={workspaceClassName}
          >
            <ContentEditorCompactWorkspaceSkeleton />
          </div>
        );
      }

      if (isFileView) {
        return (
          <div
            ref={workspaceRef}
            data-density={density}
            data-one-line={oneLine}
            className={workspaceClassName}
          >
            <ContentEditorEditorPanelSkeleton />
          </div>
        );
      }

      if (isSideBySideDesktop || isDocked) {
        return (
          <div
            ref={workspaceRef}
            data-density={density}
            data-one-line={oneLine}
            className={workspaceClassName}
          >
            <ContentEditorSideBySidePanelSkeleton
              className="min-h-0 flex-1"
              sourceLocale={store.fileContext.sourceLocale}
              targetLocale={store.fileContext.targetLocale}
            />
          </div>
        );
      }

      return (
        <div
          ref={workspaceRef}
          data-density={density}
          data-one-line={oneLine}
          className={workspaceClassName}
        >
          <ContentEditorComfortableResizableLayout
            queue={queuePane}
            editor={<ContentEditorEditorPanelSkeleton />}
            intelligence={
              <div className="flex h-full min-h-0 flex-col bg-background lg:border-l lg:border-border" />
            }
            intelligenceCollapsed={store.ui.detailsPanelCollapsed}
          />
        </div>
      );
    }

    return (
      <div
        ref={workspaceRef}
        data-density={density}
        data-one-line={oneLine}
        className={workspaceClassName}
      >
        {queuePane}
      </div>
    );
  }

  const editorPane = (
    <ContentEditorLayoutPane views={CONTENT_EDITOR_COMFORTABLE_LAYOUT.panes.editor} />
  );
  const detailsPane = (
    <ContentEditorLayoutPane views={CONTENT_EDITOR_COMFORTABLE_LAYOUT.panes.intelligence} />
  );
  const filePane = <ContentEditorLayoutPane views={CONTENT_EDITOR_FILE_LAYOUT.panes.editor} />;

  return (
    <div
      ref={workspaceRef}
      data-workspace-persona={isAdaptiveEnabled ? resolvedPersona : undefined}
      data-density={density}
      data-one-line={oneLine}
      className={workspaceClassName}
    >
      {isDocked ? (
        <ContentEditorWorkspaceHost />
      ) : isCompact ? (
        isFileView ? (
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
        )
      ) : isFileView ? (
        filePane
      ) : isSideBySideDesktop ? (
        <ContentEditorLayoutPane views={CONTENT_EDITOR_SIDE_BY_SIDE_LAYOUT.panes.editor} />
      ) : (
        <ContentEditorComfortableResizableLayout
          queue={queuePane}
          editor={editorPane}
          intelligence={detailsPane}
          intelligenceCollapsed={store.ui.detailsPanelCollapsed}
          onIntelligenceCollapsedChange={(collapsed) =>
            store.ui.setDetailsPanelCollapsed(collapsed)
          }
        />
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
    const { canAddComment, isNativeProject } = selectWorkspacePermissions(store);
    const issue = selectIssueStringLink(store, segment);

    return (
      <>
        <SegmentGlossaryGuidance
          segment={segment}
          intelligence={selectSegmentIntelligence(store, segment.id)}
          isLoading={store.isLoadingConcordance}
          organizationSlug={organizationSlug}
          projectId={projectId}
          teamGlossaries={shell.fileContext.teamGlossaries}
          contributorTeams={shell.fileContext.contributorTeams}
          projectTeamId={shell.fileContext.projectTeamId}
          canContributeTeamGlossary={
            Boolean(shell.fileContext.canContributeTeamGlossary) && isNativeProject
          }
          teamName={shell.fileContext.teamName}
          projectTeamSlug={shell.fileContext.projectTeamSlug}
          canEditTranslations={shell.fileContext.canEditTranslations !== false}
          onGlossaryTermAdded={() => inputs.onReloadConcordance?.(segment.id)}
        />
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
