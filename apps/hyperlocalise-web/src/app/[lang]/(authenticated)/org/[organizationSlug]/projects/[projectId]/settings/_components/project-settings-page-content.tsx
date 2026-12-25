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
import { type FormEvent, useEffect, useRef, useState, type ReactNode } from "react";
import {
  TranslateIcon,
  LinkIcon,
  PenNibIcon,
  FloppyDiskIcon,
  GearIcon,
} from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Textarea } from "@/components/ui/textarea";
import { TypographyP } from "@/components/ui/typography";
import { Language, LanguageList } from "@/components/ui/language";
import { apiClient } from "@/lib/api-client-instance";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isEncodedProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { preferredScrollBehavior } from "@/lib/primitives/scroll-behavior";
import { sanitizeExternalUrl } from "@/lib/security/safe-external-url";

import {
  applyProjectSettingsSection,
  createProjectFormFromRow,
  mergeProjectSettingsSectionErrors,
  projectFormHasErrors,
  projectSettingsSectionIsDirty,
  reconcileProjectForm,
  toProjectSectionPayload,
  validateProjectSettingsSection,
  type ProjectFormErrors,
  type ProjectFormValues,
  type ProjectSettingsSection,
} from "@/packages/projects/editing-projects/project-form";
import { useUnsavedChangesLeaveGuard } from "../../../../_components/unsaved-changes-leave-guard";
import { WorkspaceProjectAvatar } from "../../../_components/workspace-project-avatar";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";
import {
  ProjectSourceLocalePicker,
  ProjectTargetLocalesPicker,
} from "@/packages/projects/editing-projects/project-locale-picker";
import {
  ProjectPageShell,
  ProjectSectionHeader,
  translationProjectQueryKey,
  useProjectPageQuery,
} from "../../_components/project-page-shell";
import { ProjectAiSwitch } from "./project-ai-switch";
import { ProjectIconSetting } from "./project-icon-setting";
import { ProjectIssueTemplatesPanel } from "./project-issue-templates-panel";
import { ProjectTranslationMemoriesPanel } from "./project-translation-memories-panel";
import { ProjectNativeConnectCliPanel } from "./project-native-connect-cli-panel";
import { ProjectIssueColumnsSettings } from "./project-issue-columns-settings";
import { ProjectContentEditorBehaviorSettings } from "./project-content-editor-behavior-settings";
import { ProjectPretranslationSettings } from "./project-pretranslation-settings";
import { ProjectLivePreviewSettings } from "./project-live-preview-settings";
import { ProjectPlaceholderPatternsSettings } from "./project-placeholder-patterns-settings";
import { ProjectContentSyncPanel } from "./project-content-sync-panel";
import { ProjectDefaultJobTemplateSettings } from "./project-default-job-template-settings";
import { ProjectRepositoriesPanel } from "./project-repositories-panel";
import { ProjectSettingsNav, type ProjectSettingsNavItemId } from "./project-settings-nav";
import { projectSettingsPageContentMessages } from "./project-settings-page-content.messages";
import { ProjectPeoplePanel } from "./project-people-panel";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";
import { removedTargetLocales } from "./project-target-locale-removal";
import { ProjectTargetLocaleRemovalDialog } from "./project-target-locale-removal-dialog";

const SECTION_SEARCH_PARAM = "section";

const providerLabels: Record<NonNullable<ProjectListRow["externalProviderKind"]>, string> = {
  crowdin: "Crowdin",
  smartling: "Smartling",
  phrase: "Phrase",
  lokalise: "Lokalise",
};

const projectsQueryKey = (organizationSlug: string) => ["translation-projects", organizationSlug];

async function readProjectError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);

  if (body && typeof body === "object") {
    if ("message" in body && typeof body.message === "string") {
      return body.message;
    }
    if ("error" in body && typeof body.error === "string") {
      return body.error;
    }
  }

  return fallback;
}

const PROJECT_FORM_FIELD_ORDER: (keyof ProjectFormValues)[] = [
  "name",
  "identifier",
  "description",
  "translationContext",
  "sourceLocale",
  "targetLocales",
];

const PROJECT_FORM_FIELD_FOCUS_IDS: Partial<Record<keyof ProjectFormValues, string>> = {
  name: "project-name",
  identifier: "project-identifier",
  description: "project-description",
  translationContext: "translation-context",
};

/** Stable fingerprint of server-backed form fields so refetches do not wipe edits. */
function projectFormFingerprint(project: ProjectListRow) {
  return [
    project.id,
    project.updated,
    project.name,
    project.identifier,
    project.descriptionValue,
    project.translationContextValue,
    project.sourceLocale ?? "",
    (project.targetLocales ?? []).join(","),
  ].join("\0");
}

function focusFirstProjectFormError(errors: ProjectFormErrors) {
  for (const key of PROJECT_FORM_FIELD_ORDER) {
    if (!errors[key]) {
      continue;
    }

    const fieldId = PROJECT_FORM_FIELD_FOCUS_IDS[key];
    if (fieldId) {
      const element = document.getElementById(fieldId);
      if (element) {
        element.focus({ preventScroll: true });
        element.scrollIntoView({ behavior: preferredScrollBehavior(), block: "center" });
        return;
      }
    }

    const alert = document.querySelector<HTMLElement>("[data-slot=field-error]");
    alert?.scrollIntoView({ behavior: preferredScrollBehavior(), block: "center" });
    return;
  }
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  const intl = useIntl();

  return (
    <Rows spacing="0.5u" minWidth="0">
      <TypographyP capitalization="label" size="xsmall" weight="medium" tone="subtle">
        {label}
      </TypographyP>
      <TypographyP lineClamp={1} size="small" tone="subtlest">
        {value ?? intl.formatMessage(projectSettingsPageContentMessages.emptyValue)}
      </TypographyP>
    </Rows>
  );
}

function ProjectSettingsSectionSave({
  isSaving,
  done,
  disabled,
  ariaLabel,
}: {
  isSaving: boolean;
  done: ReactNode;
  disabled: boolean;
  ariaLabel: string;
}) {
  return (
    <Box display="flex" alignX="end" border="top" paddingTop="2u">
      <Button
        type="submit"
        size="sm"
        pending={isSaving}
        done={done}
        pendingLabel={<FormattedMessage {...projectSettingsPageContentMessages.saving} />}
        disabled={disabled}
        aria-label={ariaLabel}
      >
        <FloppyDiskIcon className="size-4" data-icon="inline-start" />
        <FormattedMessage {...projectSettingsPageContentMessages.saveSettings} />
      </Button>
    </Box>
  );
}

function ProjectSourceDetails({ project }: { project: ProjectListRow }) {
  const intl = useIntl();

  if (project.source === "native") {
    return null;
  }

  const providerUrl = sanitizeExternalUrl(project.externalProjectUrl);

  return (
    <Box tagName="section" borderRadius="medium" border="standard" background="muted" padding="2u">
      <ProjectSettingsSectionHeading
        icon={LinkIcon}
        tone="beam"
        title={<FormattedMessage {...projectSettingsPageContentMessages.sourceConnectionTitle} />}
        description={
          <FormattedMessage {...projectSettingsPageContentMessages.sourceConnectionDescription} />
        }
        actions={
          project.externalProviderKind ? (
            <Badge variant="outline">{providerLabels[project.externalProviderKind]}</Badge>
          ) : null
        }
      />
      <Box paddingTop="2u">
        <Grid columns={{ base: 1, medium: 2 }} spacing="2u">
          <DetailRow
            label={intl.formatMessage(projectSettingsPageContentMessages.externalProjectId)}
            value={project.externalProjectId}
          />
          <DetailRow
            label={intl.formatMessage(projectSettingsPageContentMessages.providerProjectStatus)}
            value={intl.formatMessage(
              project.isActive
                ? projectSettingsPageContentMessages.providerProjectActive
                : projectSettingsPageContentMessages.providerProjectInactive,
            )}
          />
        </Grid>
      </Box>
      {providerUrl ? (
        <Box paddingTop="2u">
          <Button
            type="button"
            variant="outline"
            size="sm"
            render={<a href={providerUrl} target="_blank" rel="noopener noreferrer" />}
          >
            <FormattedMessage {...projectSettingsPageContentMessages.openInProvider} />
          </Button>
        </Box>
      ) : null}
    </Box>
  );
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
  const [values, setValues] = useState<ProjectFormValues | null>(null);
  const [baseline, setBaseline] = useState<ProjectFormValues | null>(null);
  const [errors, setErrors] = useState<ProjectFormErrors>({});
  const [syncedFingerprint, setSyncedFingerprint] = useState<string | null>(null);
  const [pendingSections, setPendingSections] = useState<ReadonlySet<ProjectSettingsSection>>(
    () => new Set(),
  );
  const [issueTemplatesDirty, setIssueTemplatesDirty] = useState(false);
  const [syncDirty, setSyncDirty] = useState(false);
  const [repositoriesDirty, setRepositoriesDirty] = useState(false);
  // Target locales a pending locales save would remove, awaiting confirmation.
  const [pendingLocaleRemoval, setPendingLocaleRemoval] = useState<string[]>([]);
  const valuesRef = useRef(values);
  const baselineRef = useRef(baseline);
  const pendingSectionsRef = useRef(pendingSections);
  valuesRef.current = values;
  baselineRef.current = baseline;
  pendingSectionsRef.current = pendingSections;

  function setSectionPending(section: ProjectSettingsSection, pending: boolean) {
    const current = pendingSectionsRef.current;
    if (pending === current.has(section)) {
      return;
    }

    const next = new Set(current);
    if (pending) {
      next.add(section);
    } else {
      next.delete(section);
    }

    pendingSectionsRef.current = next;
    setPendingSections(next);
  }

  function isSavingSection(section: ProjectSettingsSection) {
    return pendingSections.has(section);
  }

  useEffect(() => {
    if (!project) {
      return;
    }

    const fingerprint = projectFormFingerprint(project);
    if (fingerprint === syncedFingerprint) {
      return;
    }

    const currentValues = valuesRef.current;
    const currentBaseline = baselineRef.current;
    if (currentValues && currentBaseline) {
      const reconciled = reconcileProjectForm(currentValues, currentBaseline, project);
      setValues(reconciled.values);
      setBaseline(reconciled.baseline);
    } else {
      const next = createProjectFormFromRow(project);
      setValues(next);
      setBaseline(next);
      setErrors({});
    }
    setSyncedFingerprint(fingerprint);
  }, [project, syncedFingerprint]);

  const iconFailure = useFailureNotice();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [failedSection, setFailedSection] = useState<ProjectSettingsSection | null>(null);
  const updateProject = useMutation({
    mutationFn: async ({
      nextValues,
      section,
    }: {
      nextValues: ProjectFormValues;
      section: ProjectSettingsSection;
    }) => {
      if (!project) {
        throw new Error("Project is not loaded yet");
      }

      const payload = toProjectSectionPayload(nextValues, section, {
        identifierOnly: project.source !== "native",
      });

      if (project.source === "native") {
        try {
          return await goSvcClient.project.update(organizationSlug, projectId, payload);
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, "Couldn't update the project settings"), {
            cause: error,
          });
        }
      }

      const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"].$patch({
        param: { organizationSlug, projectId },
        json: payload,
      });

      if (!response.ok) {
        throw new Error(await readProjectError(response, "Couldn't update the project settings"));
      }

      return response.json();
    },
  });

  async function saveSection(section: ProjectSettingsSection, nextValues: ProjectFormValues) {
    setSectionPending(section, true);
    failure.clear();

    try {
      await updateProject.mutateAsync({ nextValues, section });
      setValues((current) =>
        current ? applyProjectSettingsSection(current, nextValues, section) : current,
      );
      setBaseline((current) =>
        current ? applyProjectSettingsSection(current, nextValues, section) : current,
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: translationProjectQueryKey(organizationSlug, projectId),
        }),
        queryClient.invalidateQueries({ queryKey: projectsQueryKey(organizationSlug) }),
      ]);
      done.show(intl.formatMessage(doneMarkMessages.saved), section);
    } catch (error) {
      setFailedSection(section);
      failure.show(intl.formatMessage(projectSettingsPageContentMessages.saveFailed), error);
    } finally {
      setSectionPending(section, false);
    }
  }

  const metadataEditable = project?.source === "native";

  function updateField<K extends keyof ProjectFormValues>(field: K, value: ProjectFormValues[K]) {
    setValues((current) => (current ? { ...current, [field]: value } : current));
    setErrors((current) => {
      if (!current[field]) {
        return current;
      }
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function handleSectionSubmit(section: ProjectSettingsSection) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!values || !project || !baseline || pendingSectionsRef.current.has(section)) {
        return;
      }

      const identifierOnly = project.source !== "native";
      if (!projectSettingsSectionIsDirty(section, values, baseline, { identifierOnly })) {
        return;
      }

      const nextErrors = validateProjectSettingsSection(section, values, {
        requireIdentifier: true,
        intl,
      });
      setErrors((current) => mergeProjectSettingsSectionErrors(current, section, nextErrors));

      if (projectFormHasErrors(nextErrors)) {
        focusFirstProjectFormError(nextErrors);
        return;
      }

      if (section === "locales") {
        const removed = removedTargetLocales(baseline.targetLocales, values.targetLocales);
        if (removed.length > 0) {
          setPendingLocaleRemoval(removed);
          return;
        }
      }

      void saveSection(section, values);
    };
  }

  function confirmLocaleRemoval() {
    setPendingLocaleRemoval([]);
    if (values && !pendingSectionsRef.current.has("locales")) {
      void saveSection("locales", values);
    }
  }

  const identifierOnly = !metadataEditable;
  const generalDirty =
    values !== null &&
    baseline !== null &&
    projectSettingsSectionIsDirty("general", values, baseline, { identifierOnly });
  const styleGuideDirty =
    values !== null &&
    baseline !== null &&
    projectSettingsSectionIsDirty("styleGuide", values, baseline);
  const localesDirty =
    values !== null &&
    baseline !== null &&
    projectSettingsSectionIsDirty("locales", values, baseline);
  // One guard for the page: only one can be active at a time.
  const { leaveGuardDialog } = useUnsavedChangesLeaveGuard(
    generalDirty ||
      styleGuideDirty ||
      localesDirty ||
      issueTemplatesDirty ||
      syncDirty ||
      repositoriesDirty,
  );

  if (projectQuery.isLoading || !values || !baseline) {
    return (
      <ProjectPageShell>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...projectSettingsPageContentMessages.loading} />
        </TypographyP>
      </ProjectPageShell>
    );
  }

  if (projectQuery.isError || !project) {
    return (
      <ProjectPageShell>
        <TypographyP tone="critical" size="small">
          <FormattedMessage {...projectSettingsPageContentMessages.loadError} />
        </TypographyP>
      </ProjectPageShell>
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
    visibleNavItems.add("sync");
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
  if (styleGuideDirty) dirtyNavItems.add("style-guide");
  if (localesDirty) dirtyNavItems.add("locales");
  if (issueTemplatesDirty) dirtyNavItems.add("issue-templates");
  if (syncDirty) dirtyNavItems.add("sync");
  if (repositoriesDirty) dirtyNavItems.add("repositories");
  const activeNavItem = [...visibleNavItems].find((item) => item === requestedNavItem) ?? "general";

  function selectNavItem(item: ProjectSettingsNavItemId) {
    setRequestedNavItem(item);
    const url = new URL(window.location.href);
    url.searchParams.set(SECTION_SEARCH_PARAM, item);
    window.history.replaceState(null, "", url);
  }

  return (
    <ProjectPageShell data-testid="page-project-settings">
      <ProjectSectionHeader section="Settings" />

      <Row spacing="3u" alignY="start" collapseBelow="medium" width="auto">
        <ProjectSettingsNav
          visibleItems={visibleNavItems}
          activeItem={activeNavItem}
          dirtyItems={dirtyNavItems}
          onSelect={selectNavItem}
        />

        <Box display="grid" maxWidth="article" flexSize="grow" spacing="3u">
          {activeNavItem === "general" ? (
            <>
              <Box
                tagName="section"
                display="grid"
                spacing="2u"
                borderRadius="medium"
                border="standard"
                background="muted"
                padding="2u"
              >
                <form onSubmit={handleSectionSubmit("general")} className="grid gap-4">
                  <ProjectSettingsSectionHeading
                    icon={GearIcon}
                    tone="dew"
                    title={
                      <FormattedMessage {...projectSettingsPageContentMessages.generalTitle} />
                    }
                    description={
                      <FormattedMessage
                        {...projectSettingsPageContentMessages.generalDescription}
                      />
                    }
                    actions={
                      !metadataEditable ? (
                        <Badge variant="outline">
                          <FormattedMessage {...projectSettingsPageContentMessages.readOnly} />
                        </Badge>
                      ) : null
                    }
                  />
                  <Field density="compact">
                    <FieldLabel htmlFor="project-name">
                      <FormattedMessage {...projectSettingsPageContentMessages.nameLabel} />
                    </FieldLabel>
                    <Row spacing="1u" alignY="center" width="auto">
                      {metadataEditable ? (
                        <ProjectIconSetting
                          organizationSlug={organizationSlug}
                          project={project}
                          failure={iconFailure}
                        />
                      ) : (
                        <WorkspaceProjectAvatar project={project} />
                      )}
                      <Input
                        id="project-name"
                        value={values.name}
                        disabled={isSavingSection("general") || !metadataEditable}
                        onChange={(event) => updateField("name", event.target.value)}
                        aria-invalid={Boolean(errors.name)}
                      />
                    </Row>
                    <FieldError errors={errors.name ? [{ message: errors.name }] : undefined} />
                    {iconFailure.notice}
                  </Field>
                  <Field density="compact">
                    <FieldLabel htmlFor="project-identifier">
                      <FormattedMessage {...projectSettingsPageContentMessages.identifierLabel} />
                    </FieldLabel>
                    <Input
                      id="project-identifier"
                      value={values.identifier}
                      disabled={isSavingSection("general")}
                      font="mono"
                      onChange={(event) =>
                        updateField("identifier", event.target.value.toUpperCase())
                      }
                      aria-invalid={Boolean(errors.identifier)}
                    />
                    <FieldDescription>
                      <FormattedMessage {...projectSettingsPageContentMessages.identifierHelp} />
                    </FieldDescription>
                    <FieldError
                      errors={errors.identifier ? [{ message: errors.identifier }] : undefined}
                    />
                  </Field>
                  <Field density="compact">
                    <FieldLabel htmlFor="project-description">
                      <FormattedMessage {...projectSettingsPageContentMessages.descriptionLabel} />
                    </FieldLabel>
                    <Textarea
                      id="project-description"
                      value={values.description}
                      disabled={isSavingSection("general") || !metadataEditable}
                      onChange={(event) => updateField("description", event.target.value)}
                      aria-invalid={Boolean(errors.description)}
                      minHeight="medium"
                    />
                    <FieldDescription>
                      <FormattedMessage {...projectSettingsPageContentMessages.descriptionHelp} />
                    </FieldDescription>
                    <FieldError
                      errors={errors.description ? [{ message: errors.description }] : undefined}
                    />
                  </Field>
                  <ProjectSettingsSectionSave
                    isSaving={isSavingSection("general")}
                    done={done.labelAt("general")}
                    disabled={!generalDirty}
                    ariaLabel={intl.formatMessage(
                      projectSettingsPageContentMessages.saveGeneralSettings,
                    )}
                  />
                  {failedSection === "general" ? failure.notice : null}
                </form>
              </Box>
              {metadataEditable ? (
                <ProjectDefaultJobTemplateSettings
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  defaultJobTemplateId={project.defaultJobTemplateId ?? null}
                />
              ) : null}
              <ProjectSourceDetails project={project} />
            </>
          ) : null}

          {activeNavItem === "style-guide" ? (
            <Box
              tagName="section"
              display="grid"
              spacing="2u"
              borderRadius="medium"
              border="standard"
              background="muted"
              padding="2u"
            >
              <form onSubmit={handleSectionSubmit("styleGuide")} className="grid gap-4">
                <ProjectSettingsSectionHeading
                  icon={PenNibIcon}
                  tone="grove"
                  title={
                    <FormattedMessage {...projectSettingsPageContentMessages.styleGuideTitle} />
                  }
                  description={
                    <FormattedMessage
                      {...projectSettingsPageContentMessages.styleGuideDescription}
                    />
                  }
                />
                <Field density="compact" invalid={Boolean(errors.translationContext)}>
                  <MarkdownEditor
                    id="translation-context"
                    value={values.translationContext}
                    disabled={isSavingSection("styleGuide")}
                    onChange={(translationContext) =>
                      updateField("translationContext", translationContext)
                    }
                    ariaLabel={intl.formatMessage(
                      projectSettingsPageContentMessages.styleGuideLabel,
                    )}
                    placeholder={intl.formatMessage(
                      projectSettingsPageContentMessages.styleGuidePlaceholder,
                    )}
                    className="[&_.tiptap]:min-h-36"
                  />
                  <FieldError
                    errors={
                      errors.translationContext
                        ? [{ message: errors.translationContext }]
                        : undefined
                    }
                  />
                </Field>
                <ProjectSettingsSectionSave
                  isSaving={isSavingSection("styleGuide")}
                  done={done.labelAt("styleGuide")}
                  disabled={!styleGuideDirty}
                  ariaLabel={intl.formatMessage(
                    projectSettingsPageContentMessages.saveStyleGuideSettings,
                  )}
                />
                {failedSection === "styleGuide" ? failure.notice : null}
              </form>
            </Box>
          ) : null}

          {activeNavItem === "locales" ? (
            <Box
              tagName="section"
              display="grid"
              spacing="2u"
              borderRadius="medium"
              border="standard"
              background="muted"
              padding="2u"
            >
              <form onSubmit={handleSectionSubmit("locales")} className="grid gap-4">
                <ProjectSettingsSectionHeading
                  icon={TranslateIcon}
                  tone="spruce"
                  title={<FormattedMessage {...projectSettingsPageContentMessages.localesTitle} />}
                  description={
                    localesEditable ? (
                      <FormattedMessage
                        {...projectSettingsPageContentMessages.localesEditableDescription}
                      />
                    ) : (
                      <FormattedMessage
                        {...projectSettingsPageContentMessages.localesReadOnlyDescription}
                      />
                    )
                  }
                  actions={
                    !localesEditable ? (
                      <Badge variant="outline">
                        <FormattedMessage {...projectSettingsPageContentMessages.readOnly} />
                      </Badge>
                    ) : null
                  }
                />
                {localesEditable ? (
                  <>
                    <ProjectSourceLocalePicker
                      value={values.sourceLocale}
                      onChange={(sourceLocale) => updateField("sourceLocale", sourceLocale)}
                      disabled={isSavingSection("locales") || project.sourceLocaleLocked === true}
                      error={errors.sourceLocale}
                      description={
                        project.sourceLocaleLocked ? (
                          <FormattedMessage
                            {...projectSettingsPageContentMessages.sourceLocaleLockedDescription}
                          />
                        ) : undefined
                      }
                    />
                    <ProjectTargetLocalesPicker
                      value={values.targetLocales}
                      sourceLocale={values.sourceLocale}
                      onChange={(targetLocales) => updateField("targetLocales", targetLocales)}
                      disabled={isSavingSection("locales")}
                      error={errors.targetLocales}
                    />
                    <ProjectTargetLocaleRemovalDialog
                      removedLocales={pendingLocaleRemoval}
                      onCancel={() => setPendingLocaleRemoval([])}
                      onConfirm={confirmLocaleRemoval}
                    />
                    <ProjectSettingsSectionSave
                      isSaving={isSavingSection("locales")}
                      done={done.labelAt("locales")}
                      disabled={!localesDirty}
                      ariaLabel={intl.formatMessage(
                        projectSettingsPageContentMessages.saveLocalesSettings,
                      )}
                    />
                    {failedSection === "locales" ? failure.notice : null}
                  </>
                ) : (
                  <Grid columns={{ base: 1, medium: 2 }} spacing="2u">
                    <DetailRow
                      label={intl.formatMessage(
                        projectSettingsPageContentMessages.sourceLocaleDetail,
                      )}
                      value={
                        project.sourceLocale ? <Language locale={project.sourceLocale} /> : null
                      }
                    />
                    <DetailRow
                      label={intl.formatMessage(
                        projectSettingsPageContentMessages.targetLocalesDetail,
                      )}
                      value={
                        project.targetLocales?.length > 0 ? (
                          <LanguageList locales={project.targetLocales} limit={4} />
                        ) : null
                      }
                    />
                  </Grid>
                )}
              </form>
            </Box>
          ) : null}

          {metadataEditable && activeNavItem === "general" ? (
            <ProjectAiSwitch
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManage={canManageCatBehavior}
            />
          ) : null}

          {hasPersistedProjectRow ? (
            <Box hidden={activeNavItem !== "issue-templates"}>
              <ProjectIssueTemplatesPanel
                organizationSlug={organizationSlug}
                projectId={projectId}
                onDirtyChange={setIssueTemplatesDirty}
              />
            </Box>
          ) : null}

          {activeNavItem === "issue-columns" ? (
            <ProjectIssueColumnsSettings
              organizationSlug={organizationSlug}
              projectId={projectId}
            />
          ) : null}

          {activeNavItem === "content-editor" ? (
            <Box display="grid" spacing="3u">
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
              />
              {metadataEditable ? (
                <ProjectPlaceholderPatternsSettings
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  canManage={canManageCatBehavior}
                />
              ) : null}
            </Box>
          ) : null}

          {metadataEditable ? (
            <Box hidden={activeNavItem !== "repositories"}>
              <ProjectRepositoriesPanel
                organizationSlug={organizationSlug}
                projectId={projectId}
                canManage={canManageSync}
                onDirtyChange={setRepositoriesDirty}
              />
            </Box>
          ) : null}

          {metadataEditable ? (
            <Box hidden={activeNavItem !== "sync"}>
              <ProjectContentSyncPanel
                organizationSlug={organizationSlug}
                projectId={projectId}
                canManage={canManageSync}
                active={activeNavItem === "sync"}
                onDirtyChange={setSyncDirty}
              />
            </Box>
          ) : null}

          {activeNavItem === "cli" ? (
            <ProjectNativeConnectCliPanel
              organizationSlug={organizationSlug}
              projectId={projectId}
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
        </Box>
      </Row>

      {leaveGuardDialog}
    </ProjectPageShell>
  );
}
