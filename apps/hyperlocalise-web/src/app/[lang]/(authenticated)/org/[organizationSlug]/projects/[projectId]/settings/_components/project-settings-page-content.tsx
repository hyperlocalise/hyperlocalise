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
import { useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useTextSetting } from "@/components/settings/use-text-setting";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { PageActionsWhileShown } from "@/components/ui/page-actions";
import { PageHeader } from "@/components/ui/page-header";
import { TypographyP } from "@/components/ui/typography";
import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isEncodedProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import {
  createEmptyProjectForm,
  createProjectSettingsForm,
  projectTextProblem,
  toProjectLocalesPayload,
  type ProjectUpdatePayload,
} from "@/packages/projects/editing-projects/project-form";
import { GeneralSettings } from "@/packages/projects/editing-project-settings/general-settings";
import { LocalesSettings } from "@/packages/projects/editing-project-settings/locales-settings";
import { ProjectSourceDetails } from "@/packages/projects/editing-project-settings/project-source-details";
import { StyleGuideSettings } from "@/packages/projects/editing-project-settings/style-guide-settings";
import { useLocalesSetting } from "@/packages/projects/editing-project-settings/use-locales-setting";
import { useUnsavedChangesLeaveGuard } from "../../../../_components/unsaved-changes-leave-guard";
import { WorkspaceProjectAvatar } from "../../../_components/workspace-project-avatar";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";
import {
  translationProjectQueryKey,
  useProjectPageQuery,
} from "../../_components/project-page-shell";
import { ProjectAiSwitch } from "./project-ai-switch";
import { ProjectIconSetting } from "./project-icon-setting";
import { ProjectIssueTemplatesPanel } from "./project-issue-templates-panel";
import { ProjectTranslationMemoriesPanel } from "./project-translation-memories-panel";
import { ProjectNativeConnectCliPanel } from "@/packages/projects/editing-project-settings/project-native-connect-cli-panel";
import { ProjectIssueColumnsSettings } from "./project-issue-columns-settings";
import { ProjectContentEditorBehaviorSettings } from "./project-content-editor-behavior-settings";
import { ProjectLivePreviewSettings } from "./project-live-preview-settings";
import { ProjectPretranslationSettings } from "./project-pretranslation-settings";
import { ProjectPlaceholderPatternsSettings } from "./project-placeholder-patterns-settings";
import { ProjectDefaultJobTemplateSettings } from "./project-default-job-template-settings";
import { ProjectRepositoriesPanel } from "./project-repositories-panel";
import {
  ProjectSettingsNav,
  type ProjectSettingsNavItemId,
} from "@/packages/projects/editing-project-settings/project-settings-nav";
import { projectSettingsNavMessages } from "@/packages/projects/editing-project-settings/project-settings-nav.messages";
import {
  SettingsLayoutFrame,
  SettingsPageBody,
} from "@/packages/workspace/browsing-settings/settings-layout";
import { projectSettingsPageContentMessages } from "@/packages/projects/editing-project-settings/project-settings.messages";
import {
  SettingsMenuSkeleton,
  SettingsPageSkeleton,
} from "@/packages/workspace/loading-pages/page-skeleton";
import { ProjectPeoplePanel } from "./project-people-panel";

const SECTION_SEARCH_PARAM = "section";

const providerLabels: Record<NonNullable<ProjectListRow["externalProviderKind"]>, string> = {
  crowdin: "Crowdin",
  smartling: "Smartling",
  phrase: "Phrase",
  lokalise: "Lokalise",
};

const projectsQueryKey = (organizationSlug: string) => ["translation-projects", organizationSlug];

/** What a project has while it loads. Its fields are not on screen yet. */
const NO_PROJECT_YET = {
  ...createEmptyProjectForm(),
  sourceLocale: "",
  targetLocales: [],
};

/** Codes for an identifier that the server refused, whose message belongs at the field. */
const REFUSED_IDENTIFIER_CODES = new Set(["identifier_taken", "invalid_identifier"]);

function refusedIdentifier(error: unknown) {
  if (!(error instanceof Error)) return null;
  const { code } = (error.cause ?? error) as { code?: unknown };
  return typeof code === "string" && REFUSED_IDENTIFIER_CODES.has(code) ? error.message : null;
}

export function ProjectSettingsPageContent({
  organizationSlug,
  projectId,
  canManageCatBehavior,
  canManageSync = false,
  canManageQueries = false,
}: {
  organizationSlug: string;
  projectId: string;
  canManageCatBehavior: boolean;
  canManageSync?: boolean;
  /** Whether the person may change query columns and templates. go-svc refuses anyone else. */
  canManageQueries?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const [requestedNavItem, setRequestedNavItem] = useState(
    () => searchParams.get(SECTION_SEARCH_PARAM) ?? "general",
  );
  const { client: goSvcClient } = useGoSvcClient();
  const projectQuery = useProjectPageQuery(organizationSlug, projectId);
  const project = projectQuery.data;
  const [patternsDirty, setPatternsDirty] = useState(false);
  const [livePreviewDirty, setLivePreviewDirty] = useState(false);
  const [repositoriesDirty, setRepositoriesDirty] = useState(false);
  const iconFailure = useFailureNotice();

  /** Sends only what changed, so it can't undo what somebody else changed meanwhile. */
  async function updateProject(change: ProjectUpdatePayload) {
    if (project?.source === "native") {
      await withGoSvcErrorReason(goSvcClient.project.update(organizationSlug, projectId, change));
    } else {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"].$patch({
        param: { organizationSlug, projectId },
        json: change,
      });
      if (!response.ok) throw await readApiResponseError(response, "");
    }
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: translationProjectQueryKey(organizationSlug, projectId),
      }),
      queryClient.invalidateQueries({ queryKey: projectsQueryKey(organizationSlug) }),
    ]);
  }

  const saved = project ? createProjectSettingsForm(project) : NO_PROJECT_YET;
  const failed = intl.formatMessage(projectSettingsPageContentMessages.saveFailed);
  const name = useTextSetting({
    saved: saved.name,
    check: (value) => projectTextProblem("name", value, intl),
    onSave: (value) => updateProject({ name: value }),
    failed,
  });
  const identifier = useTextSetting({
    saved: saved.identifier,
    format: (value) => value.toUpperCase(),
    clean: (value) => value.trim().toUpperCase(),
    check: (value) => projectTextProblem("identifier", value, intl),
    onSave: (value) => updateProject({ identifier: value }),
    failed,
    refusal: refusedIdentifier,
  });
  const description = useTextSetting({
    saved: saved.description,
    check: (value) => projectTextProblem("description", value, intl),
    onSave: (value) => updateProject({ description: value }),
    failed,
  });
  const styleGuide = useTextSetting({
    saved: saved.translationContext,
    check: (value) => projectTextProblem("translationContext", value, intl),
    onSave: (value) => updateProject({ translationContext: value }),
    failed,
  });
  const locales = useLocalesSetting({
    saved: { sourceLocale: saved.sourceLocale, targetLocales: saved.targetLocales },
    onSave: (value) => updateProject(toProjectLocalesPayload(value)),
  });

  const metadataEditable = project?.source === "native";

  const generalDirty = name.isDirty || identifier.isDirty || description.isDirty;
  // One guard for the page: only one can be active at a time.
  const { leaveGuardDialog } = useUnsavedChangesLeaveGuard(
    generalDirty ||
      styleGuide.isDirty ||
      locales.isDirty ||
      patternsDirty ||
      livePreviewDirty ||
      repositoriesDirty,
  );

  if (projectQuery.isLoading) {
    return (
      <SettingsLayoutFrame nav={<SettingsMenuSkeleton />}>
        <SettingsPageSkeleton />
      </SettingsLayoutFrame>
    );
  }

  if (!project) {
    return (
      <SettingsMessage>
        <TypographyP tone="critical" size="small">
          <FormattedMessage {...projectSettingsPageContentMessages.loadError} />
        </TypographyP>
      </SettingsMessage>
    );
  }

  const localesEditable = project.source === "native";

  // Live (unsynced) external-TMS projects have no row in `projects` — id is an encoded
  // "ext:provider:externalId" string — so issue templates and CAT policy have nowhere to persist.
  const hasPersistedProjectRow = !isEncodedProviderProjectId(project.id);
  const visibleNavItems = new Set<ProjectSettingsNavItemId>(["general", "locales"]);
  if (canManageQueries) {
    visibleNavItems.add("issue-columns");
  }
  if (metadataEditable) {
    visibleNavItems.add("style-guide");
    visibleNavItems.add("repositories");
    visibleNavItems.add("cli");
  }
  if (hasPersistedProjectRow) {
    visibleNavItems.add("people");
    if (canManageQueries) {
      visibleNavItems.add("issue-templates");
    }
    visibleNavItems.add("content-editor");
    visibleNavItems.add("translation-memories");
  }
  const dirtyNavItems = new Set<ProjectSettingsNavItemId>();
  if (generalDirty) dirtyNavItems.add("general");
  if (styleGuide.isDirty) dirtyNavItems.add("style-guide");
  if (locales.isDirty) dirtyNavItems.add("locales");
  if (patternsDirty || livePreviewDirty) dirtyNavItems.add("content-editor");
  if (repositoriesDirty) dirtyNavItems.add("repositories");
  const activeNavItem = [...visibleNavItems].find((item) => item === requestedNavItem) ?? "general";

  function selectNavItem(item: ProjectSettingsNavItemId) {
    setRequestedNavItem(item);
    const url = new URL(window.location.href);
    url.searchParams.set(SECTION_SEARCH_PARAM, item);
    window.history.replaceState(null, "", url);
  }

  return (
    <SettingsLayoutFrame
      nav={
        <ProjectSettingsNav
          visibleItems={visibleNavItems}
          activeItem={activeNavItem}
          dirtyItems={dirtyNavItems}
          onSelect={selectNavItem}
        />
      }
    >
      <SettingsPageBody width="settings" data-testid="page-project-settings">
        <Rows spacing="4u">
          {activeNavItem === "general" ? (
            <>
              <GeneralSettings
                metadataEditable={metadataEditable}
                icon={
                  metadataEditable ? (
                    <ProjectIconSetting
                      organizationSlug={organizationSlug}
                      project={project}
                      failure={iconFailure}
                    />
                  ) : (
                    <WorkspaceProjectAvatar project={project} />
                  )
                }
                iconFailure={iconFailure.notice}
                name={name}
                identifier={identifier}
                description={description}
              />
              {metadataEditable ? (
                <ProjectDefaultJobTemplateSettings
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  defaultJobTemplateId={project.defaultJobTemplateId ?? null}
                />
              ) : null}
              {metadataEditable ? (
                <ProjectAiSwitch
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  canManage={canManageCatBehavior}
                />
              ) : null}
              <ProjectSourceDetails
                project={project}
                providerName={
                  project.externalProviderKind ? providerLabels[project.externalProviderKind] : null
                }
              />
            </>
          ) : null}

          {activeNavItem === "style-guide" ? <StyleGuideSettings styleGuide={styleGuide} /> : null}

          {activeNavItem === "locales" ? (
            <LocalesSettings
              project={project}
              localesEditable={localesEditable}
              locales={locales}
            />
          ) : null}

          {activeNavItem === "issue-templates" ? (
            <ProjectIssueTemplatesPanel organizationSlug={organizationSlug} projectId={projectId} />
          ) : null}

          {activeNavItem === "issue-columns" ? (
            <ProjectIssueColumnsSettings
              organizationSlug={organizationSlug}
              projectId={projectId}
            />
          ) : null}

          {/* A section with text that isn't saved stays, so that the text does too. */}
          {activeNavItem === "content-editor" || patternsDirty || livePreviewDirty ? (
            <Box hidden={activeNavItem !== "content-editor"}>
              <Rows spacing="4u">
                <PageHeader
                  titleVisibility="visible"
                  title={<FormattedMessage {...projectSettingsNavMessages.contentEditor} />}
                />
                <ProjectContentEditorBehaviorSettings
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  canManage={canManageCatBehavior}
                />
                <ProjectPretranslationSettings
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  canManage={canManageCatBehavior}
                />
                <ProjectLivePreviewSettings
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  canManage={canManageCatBehavior}
                  onDirtyChange={setLivePreviewDirty}
                />
                {metadataEditable ? (
                  <ProjectPlaceholderPatternsSettings
                    organizationSlug={organizationSlug}
                    projectId={projectId}
                    canManage={canManageCatBehavior}
                    onDirtyChange={setPatternsDirty}
                  />
                ) : null}
              </Rows>
            </Box>
          ) : null}

          {activeNavItem === "repositories" || repositoriesDirty ? (
            <Box hidden={activeNavItem !== "repositories"}>
              <PageActionsWhileShown shown={activeNavItem === "repositories"}>
                <ProjectRepositoriesPanel
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  canManage={canManageSync}
                  onDirtyChange={setRepositoriesDirty}
                />
              </PageActionsWhileShown>
            </Box>
          ) : null}

          {activeNavItem === "cli" ? (
            <ProjectNativeConnectCliPanel
              projectId={projectId}
              apiKeysLink={<a href={`/org/${organizationSlug}/settings/api-keys`} />}
              sourceLocale={project.sourceLocale}
              targetLocales={project.targetLocales ?? []}
            />
          ) : null}

          {activeNavItem === "translation-memories" ? (
            <ProjectTranslationMemoriesPanel
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManage={canManageCatBehavior}
            />
          ) : null}

          {activeNavItem === "people" ? (
            <ProjectPeoplePanel organizationSlug={organizationSlug} projectId={projectId} />
          ) : null}
        </Rows>
      </SettingsPageBody>

      {leaveGuardDialog}
    </SettingsLayoutFrame>
  );
}

/** Loading or a failure, where the page will be. */
function SettingsMessage({ children }: { children: ReactNode }) {
  return (
    <SettingsLayoutFrame nav={null}>
      <SettingsPageBody width="settings">{children}</SettingsPageBody>
    </SettingsLayoutFrame>
  );
}
