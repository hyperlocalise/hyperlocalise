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
import { isContentEditorSegmentReadOnly } from "@/packages/strings/describing-strings/read-only";
import type { ComponentProps } from "react";
import { observer } from "mobx-react-lite";

import { ContentEditorWorkspaceAddToGlossary } from "@/components/content-editor/intelligence/content-editor-workspace-add-to-glossary";
import { ContentEditorWorkspaceEditGlossaryTerm } from "@/components/content-editor/intelligence/content-editor-workspace-edit-glossary-term";
import { renderGlossaryLink } from "@/components/content-editor/intelligence/render-glossary-link";
import { ContentEditorGlossaryGuidance } from "@/packages/content-editor/using-glossaries/glossary-guidance";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import {
  readViewInputs,
  selectIsConcordanceLoading,
  selectReloadConcordance,
  selectSegmentIntelligence,
  selectWorkspacePermissions,
} from "./views/content-editor-workspace-view-model";

type GlossaryGuidanceProps = ComponentProps<typeof ContentEditorGlossaryGuidance>;

/**
 * Reads the segment's fields itself, so typing re-renders the glossary guidance
 * and not the whole workspace view around it.
 */
const SegmentGlossaryGuidance = observer(function SegmentGlossaryGuidance({
  segment,
  ...props
}: Omit<
  GlossaryGuidanceProps,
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
      isTranslationLocked={isContentEditorSegmentReadOnly(segment)}
    />
  );
});

/** The glossary guidance for a string, wired to the workspace stores. */
export const ContentEditorWorkspaceGlossaryGuidance = observer(
  function ContentEditorWorkspaceGlossaryGuidance({ segment }: { segment: ContentEditorSegment }) {
    const store = useContentEditorWorkspace();
    const inputs = readViewInputs(store);
    const { shell, organizationSlug, projectId } = inputs;
    const { fileContext } = shell;
    const { isNativeProject } = selectWorkspacePermissions(store);

    return (
      <SegmentGlossaryGuidance
        segment={segment}
        intelligence={selectSegmentIntelligence(store, segment.id)}
        isLoading={selectIsConcordanceLoading(store, segment.id)}
        renderAddToGlossary={(form) => (
          <ContentEditorWorkspaceAddToGlossary
            {...form}
            organizationSlug={organizationSlug}
            projectId={projectId}
          />
        )}
        renderEditGlossaryTerm={
          organizationSlug
            ? (dialog) => (
                <ContentEditorWorkspaceEditGlossaryTerm
                  {...dialog}
                  organizationSlug={organizationSlug}
                />
              )
            : undefined
        }
        renderGlossaryLink={renderGlossaryLink}
        teamGlossaries={fileContext.teamGlossaries}
        contributorTeams={fileContext.contributorTeams}
        projectTeamId={fileContext.projectTeamId}
        canContributeTeamGlossary={
          Boolean(fileContext.canContributeTeamGlossary) && isNativeProject
        }
        teamName={fileContext.teamName}
        projectTeamSlug={fileContext.projectTeamSlug}
        canEditTranslations={fileContext.canEditTranslations !== false}
        onGlossaryTermAdded={() => selectReloadConcordance(store, segment.id)?.()}
        onGlossaryTermChanged={() => selectReloadConcordance(store, segment.id)?.()}
      />
    );
  },
);
