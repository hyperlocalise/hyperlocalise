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
import { RemovableChip } from "@/components/ui/removable-chip";
import { Grid } from "@/components/ui/layout/grid";
import { LoadError } from "@/components/ui/load-error";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useEffect, useMemo, useState } from "react";
import { isComposing } from "@ui-sdk/core";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";

import {
  addBranchPattern,
  AUTOMATION_WEEKDAY_OPTIONS,
  createAutomationFormStateFromSettings,
  type GithubRepositoryAutomationFieldErrors,
  type GithubRepositoryAutomationFormState,
  formStateToAutomationSettingsPayload,
  formatAutomationNextRunAt,
  hasAnyAutomationWorkflowEnabled,
  mapAutomationApiErrorToFieldErrors,
  validateAutomationFormState,
} from "./github-repository-automation-view-model";
import { AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE } from "./github-repository-automation-view-model.messages";
import { repositoryAutomationSettingsPanelMessages } from "./repository-automation-settings-panel.messages";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { FieldError } from "@/components/ui/field";
import { createApiClient } from "@/lib/api-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { AutomationTimeZoneSelect } from "@/components/automation/automation-time-zone-select";
import type { GithubRepositoryAutomationSettings } from "@/lib/agents/github/github-repository-automation-settings";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";

const api = createApiClient();

type ProjectOption = {
  id: string;
  name: string;
};

type GithubRepositoryAutomationRecord = {
  githubRepositoryId: string;
  settings: GithubRepositoryAutomationSettings;
  configVersion: number;
  nextRunAt: string | null;
};

type RepositoryAutomationSettingsPanelProps = {
  organizationSlug: string;
  githubRepositoryId: string;
  repositoryFullName: string;
  repositoryEnabled: boolean;
  repositoryArchived: boolean;
  userCanManage: boolean;
  showFullPageLink?: boolean;
  onSaved?: () => void;
};

function SectionHeading({ title, description }: { title: string; description: string }) {
  return (
    <Rows spacing="0.25u">
      <Title tagName="h3" typographyRole="group-title" tone="content">
        {title}
      </Title>
      <Text size="small" tone="subtle">
        {description}
      </Text>
    </Rows>
  );
}

function ProjectSelectField({
  id,
  label,
  description,
  placeholder,
  value,
  projects,
  disabled,
  error,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  placeholder: string;
  value: string;
  projects: ProjectOption[];
  disabled: boolean;
  error?: string;
  onChange: (projectId: string) => void;
}) {
  return (
    <Rows spacing="1u">
      <Label htmlFor={id}>{label}</Label>
      <Text size="xsmall" tone="subtle">
        {description}
      </Text>
      <Select
        value={value || null}
        onValueChange={(nextValue) => {
          if (nextValue) {
            onChange(nextValue);
          }
        }}
        disabled={disabled}
      >
        <SelectTrigger id={id} width="full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {projects.map((project) => (
            <SelectItem key={project.id} value={project.id} label={project.name}>
              {project.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError size="xsmall">{error}</FieldError>
    </Rows>
  );
}

export function RepositoryAutomationSettingsPanel({
  organizationSlug,
  githubRepositoryId,
  repositoryFullName,
  repositoryEnabled,
  repositoryArchived,
  userCanManage,
  showFullPageLink = false,
  onSaved,
}: RepositoryAutomationSettingsPanelProps) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [form, setForm] = useState<GithubRepositoryAutomationFormState | null>(null);
  const [fieldErrors, setFieldErrors] = useState<GithubRepositoryAutomationFieldErrors>({});
  const [branchInput, setBranchInput] = useState("");
  const [branchInputError, setBranchInputError] = useState<string | undefined>();
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [metadata, setMetadata] = useState<{ configVersion: number; nextRunAt: string | null }>({
    configVersion: 0,
    nextRunAt: null,
  });

  const automationPath = `/org/${organizationSlug}/integrations/github/repositories/${githubRepositoryId}/automation`;

  const settingsQuery = useQuery({
    queryKey: ["github-repository-automation-settings", organizationSlug, githubRepositoryId],
    queryFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["github-installation"].repositories[
        ":githubRepositoryId"
      ]["automation-settings"].$get({
        param: { organizationSlug, githubRepositoryId },
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "load_failed" }));
        throw new Error(
          "error" in error
            ? String(error.error)
            : intl.formatMessage(repositoryAutomationSettingsPanelMessages.loadSettingsFailed),
        );
      }

      const data = await res.json();
      return data.githubRepositoryAutomationSettings as GithubRepositoryAutomationRecord;
    },
    enabled: userCanManage && repositoryEnabled && !repositoryArchived,
  });

  const projectsQuery = useQuery({
    queryKey: ["org-projects", organizationSlug],
    queryFn: async () => {
      try {
        const data = await goSvcClient.project.list(organizationSlug);
        return data.projects.map((project) => ({
          id: project.id,
          name: project.name,
        }));
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(repositoryAutomationSettingsPanelMessages.loadProjectsFailed),
          ),
          { cause: error },
        );
      }
    },
    enabled: userCanManage,
  });

  useEffect(() => {
    if (!settingsQuery.data) {
      return;
    }

    setMetadata({
      configVersion: settingsQuery.data.configVersion,
      nextRunAt: settingsQuery.data.nextRunAt,
    });
  }, [settingsQuery.data]);

  useEffect(() => {
    if (!settingsQuery.data || form !== null) {
      return;
    }

    setForm(createAutomationFormStateFromSettings(settingsQuery.data.settings));
    setFieldErrors({});
    setBranchInput("");
    setBranchInputError(undefined);
  }, [settingsQuery.data, form]);

  const saveSettings = useMutation({
    onMutate: failure.clear,
    mutationFn: async (nextForm: GithubRepositoryAutomationFormState) => {
      const res = await api.api.orgs[":organizationSlug"]["github-installation"].repositories[
        ":githubRepositoryId"
      ]["automation-settings"].$put({
        param: { organizationSlug, githubRepositoryId },
        json: {
          settings: formStateToAutomationSettingsPayload(nextForm),
        },
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "save_failed" }));
        const code = "error" in error ? String(error.error) : "save_failed";
        const message =
          "message" in error && typeof error.message === "string" ? error.message : undefined;
        return { ok: false as const, code, message };
      }

      const data = await res.json();
      return {
        ok: true as const,
        record: data.githubRepositoryAutomationSettings as GithubRepositoryAutomationRecord,
      };
    },
    onSuccess: (result) => {
      if (!result.ok) {
        setFieldErrors(mapAutomationApiErrorToFieldErrors(intl, result.code, result.message));
        failure.show(
          intl.formatMessage(repositoryAutomationSettingsPanelMessages.saveFailedToast),
          result.message,
        );
        return;
      }

      setForm(createAutomationFormStateFromSettings(result.record.settings));
      setMetadata({
        configVersion: result.record.configVersion,
        nextRunAt: result.record.nextRunAt,
      });
      setFieldErrors({});
      queryClient.setQueryData(
        ["github-repository-automation-settings", organizationSlug, githubRepositoryId],
        result.record,
      );
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
      onSaved?.();
    },
    onError: (error) => {
      failure.show(
        intl.formatMessage(repositoryAutomationSettingsPanelMessages.saveFailedToast),
        error,
      );
    },
  });

  const resetSettings = useMutation({
    mutationFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["github-installation"].repositories[
        ":githubRepositoryId"
      ]["automation-settings"].$delete({
        param: { organizationSlug, githubRepositoryId },
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "reset_failed" }));
        throw new Error(
          "error" in error
            ? String(error.error)
            : intl.formatMessage(repositoryAutomationSettingsPanelMessages.resetFailed),
        );
      }

      const data = await res.json();
      return data.githubRepositoryAutomationSettings as GithubRepositoryAutomationRecord;
    },
    onSuccess: (record) => {
      setForm(createAutomationFormStateFromSettings(record.settings));
      setMetadata({
        configVersion: record.configVersion,
        nextRunAt: record.nextRunAt,
      });
      setFieldErrors({});
      setResetDialogOpen(false);
      queryClient.setQueryData(
        ["github-repository-automation-settings", organizationSlug, githubRepositoryId],
        record,
      );
      done.show(intl.formatMessage(doneMarkMessages.reset), "reset");
      onSaved?.();
    },
  });

  const projects = projectsQuery.data ?? [];
  const readOnly = !userCanManage;
  const formDisabled =
    readOnly || !repositoryEnabled || repositoryArchived || saveSettings.isPending;
  const workflowsEnabled = form ? hasAnyAutomationWorkflowEnabled(form) : false;
  const formattedNextRun = formatAutomationNextRunAt(metadata.nextRunAt, intl);

  const triggerChoices = useMemo(
    () => [
      {
        value: "none",
        label: intl.formatMessage(repositoryAutomationSettingsPanelMessages.triggerOff),
      },
      {
        value: "push",
        label: intl.formatMessage(repositoryAutomationSettingsPanelMessages.triggerOnPush),
      },
      {
        value: "scheduled",
        label: intl.formatMessage(repositoryAutomationSettingsPanelMessages.triggerScheduled),
      },
    ],
    [intl],
  );

  function updateForm(patch: Partial<GithubRepositoryAutomationFormState>) {
    setForm((current) => (current ? { ...current, ...patch } : current));
    setFieldErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) {
        delete next[key as keyof GithubRepositoryAutomationFieldErrors];
      }
      return next;
    });
  }

  function handleSave() {
    if (!form) {
      return;
    }

    const errors = validateAutomationFormState(intl, form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    saveSettings.mutate(form);
  }

  function handleAddBranchPattern() {
    if (!form) {
      return;
    }

    const result = addBranchPattern(intl, form.pushBranches, branchInput);
    if (result.error) {
      setBranchInputError(result.error);
      return;
    }

    updateForm({ pushBranches: result.branches });
    setBranchInput("");
    setBranchInputError(undefined);
  }

  if (!userCanManage) {
    return null;
  }

  if (!repositoryEnabled) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...repositoryAutomationSettingsPanelMessages.enableRepositoryHint} />
      </Text>
    );
  }

  if (repositoryArchived) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...repositoryAutomationSettingsPanelMessages.archivedRepositoryHint} />
      </Text>
    );
  }

  // Before the skeleton, which waits for a form that a failed load never fills in.
  if (settingsQuery.isError && !form) {
    return (
      <LoadError
        title={
          settingsQuery.error instanceof Error
            ? settingsQuery.error.message
            : intl.formatMessage(repositoryAutomationSettingsPanelMessages.loadError)
        }
        onRetry={() => void settingsQuery.refetch()}
      />
    );
  }

  if (settingsQuery.isLoading || !form) {
    return (
      <Rows spacing="1.5u">
        <Skeleton height={8} width="2/3" />
        <Skeleton height={24} width="full" />
        <Skeleton height={24} width="full" />
      </Rows>
    );
  }

  return (
    <>
      <Rows spacing="3u">
        <Rows spacing="1u">
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...repositoryAutomationSettingsPanelMessages.intro}
              values={{
                repositoryFullName,
                repositoryName: (chunks) => (
                  <Text tagName="span" weight="medium" tone="content" size="inherit">
                    {chunks}
                  </Text>
                ),
              }}
            />
          </Text>
          {showFullPageLink ? (
            <Link
              href={automationPath}
              className="text-xs text-primary underline-offset-4 hover:underline"
            >
              <FormattedMessage {...repositoryAutomationSettingsPanelMessages.openFullPageEditor} />
            </Link>
          ) : null}
          {fieldErrors.form ? <FieldError size="xsmall">{fieldErrors.form}</FieldError> : null}
        </Rows>

        <Box
          tagName="section"
          display="flex"
          flexDirection="column"
          spacing="2u"
          borderRadius="medium"
          border="standard"
          padding="2u"
        >
          <SectionHeading
            title={intl.formatMessage(repositoryAutomationSettingsPanelMessages.workflowsTitle)}
            description={intl.formatMessage(
              repositoryAutomationSettingsPanelMessages.workflowsDescription,
            )}
          />

          <Rows spacing="2u">
            <Row spacing="2u" alignX="spaceBetween" alignY="start">
              <Rows spacing="0.5u">
                <Label htmlFor="push-source-enabled">
                  <FormattedMessage
                    {...repositoryAutomationSettingsPanelMessages.pushSourceLabel}
                  />
                </Label>
                <Text size="small" tone="subtle">
                  <FormattedMessage
                    {...repositoryAutomationSettingsPanelMessages.pushSourceDescription}
                  />
                </Text>
              </Rows>
              <Switch
                id="push-source-enabled"
                checked={form.pushSourceEnabled}
                disabled={formDisabled}
                onCheckedChange={(checked) => updateForm({ pushSourceEnabled: checked })}
              />
            </Row>
            {form.pushSourceEnabled ? (
              <ProjectSelectField
                id="push-source-project"
                label={intl.formatMessage(
                  repositoryAutomationSettingsPanelMessages.hyperlocaliseProjectLabel,
                )}
                description={intl.formatMessage(
                  repositoryAutomationSettingsPanelMessages.pushSourceProjectDescription,
                )}
                placeholder={intl.formatMessage(
                  repositoryAutomationSettingsPanelMessages.selectProjectPlaceholder,
                )}
                value={form.pushSourceProjectId}
                projects={projects}
                disabled={formDisabled || projectsQuery.isLoading}
                error={fieldErrors.pushSourceProjectId}
                onChange={(projectId) => updateForm({ pushSourceProjectId: projectId })}
              />
            ) : null}

            <Row spacing="2u" alignX="spaceBetween" alignY="start">
              <Rows spacing="0.5u">
                <Label htmlFor="pull-translations-enabled">
                  <FormattedMessage
                    {...repositoryAutomationSettingsPanelMessages.pullTranslationsLabel}
                  />
                </Label>
                <Text size="small" tone="subtle">
                  <FormattedMessage
                    {...repositoryAutomationSettingsPanelMessages.pullTranslationsDescription}
                  />
                </Text>
              </Rows>
              <Switch
                id="pull-translations-enabled"
                checked={form.pullTranslationsEnabled}
                disabled={formDisabled}
                onCheckedChange={(checked) => updateForm({ pullTranslationsEnabled: checked })}
              />
            </Row>
            {form.pullTranslationsEnabled ? (
              <ProjectSelectField
                id="pull-translations-project"
                label={intl.formatMessage(
                  repositoryAutomationSettingsPanelMessages.hyperlocaliseProjectLabel,
                )}
                description={intl.formatMessage(
                  repositoryAutomationSettingsPanelMessages.pullTranslationsProjectDescription,
                )}
                placeholder={intl.formatMessage(
                  repositoryAutomationSettingsPanelMessages.selectProjectPlaceholder,
                )}
                value={form.pullTranslationsProjectId}
                projects={projects}
                disabled={formDisabled || projectsQuery.isLoading}
                error={fieldErrors.pullTranslationsProjectId}
                onChange={(projectId) => updateForm({ pullTranslationsProjectId: projectId })}
              />
            ) : null}

            <Row spacing="2u" alignX="spaceBetween" alignY="start">
              <Rows spacing="0.5u">
                <Label htmlFor="validation-enabled">
                  <FormattedMessage
                    {...repositoryAutomationSettingsPanelMessages.validationLabel}
                  />
                </Label>
                <Text size="small" tone="subtle">
                  <FormattedMessage
                    {...repositoryAutomationSettingsPanelMessages.validationDescription}
                    values={{
                      command: (chunks) => <code className="text-xs">{chunks}</code>,
                    }}
                  />
                </Text>
              </Rows>
              <Switch
                id="validation-enabled"
                checked={form.validationEnabled}
                disabled={formDisabled}
                onCheckedChange={(checked) => updateForm({ validationEnabled: checked })}
              />
            </Row>
            {form.validationEnabled ? (
              <Box
                display="flex"
                alignY="start"
                alignX="spaceBetween"
                spacing="2u"
                paddingStart="1u"
              >
                <Rows spacing="0.5u">
                  <Label htmlFor="validation-block">
                    <FormattedMessage
                      {...repositoryAutomationSettingsPanelMessages.validationBlockLabel}
                    />
                  </Label>
                  <Text size="small" tone="subtle">
                    <FormattedMessage
                      {...repositoryAutomationSettingsPanelMessages.validationBlockDescription}
                    />
                  </Text>
                </Rows>
                <Switch
                  id="validation-block"
                  checked={form.validationBlockOnFailure}
                  disabled={formDisabled}
                  onCheckedChange={(checked) => updateForm({ validationBlockOnFailure: checked })}
                />
              </Box>
            ) : null}
          </Rows>
        </Box>

        <Box
          tagName="section"
          display="flex"
          flexDirection="column"
          spacing="2u"
          borderRadius="medium"
          border="standard"
          padding="2u"
        >
          <SectionHeading
            title={intl.formatMessage(repositoryAutomationSettingsPanelMessages.triggerTitle)}
            description={intl.formatMessage(
              repositoryAutomationSettingsPanelMessages.triggerDescription,
            )}
          />

          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            {triggerChoices.map((choice) => (
              <Button
                key={choice.value}
                type="button"
                size="sm"
                variant={form.triggerMode === choice.value ? "default" : "outline"}
                disabled={formDisabled || (!workflowsEnabled && choice.value !== "none")}
                onClick={() =>
                  updateForm({
                    triggerMode: choice.value as GithubRepositoryAutomationFormState["triggerMode"],
                  })
                }
              >
                {choice.label}
              </Button>
            ))}
          </Row>
          <FieldError size="xsmall">{fieldErrors.trigger}</FieldError>

          {form.triggerMode === "push" ? (
            <Rows spacing="1.5u">
              <Label htmlFor="branch-pattern-input">
                <FormattedMessage
                  {...repositoryAutomationSettingsPanelMessages.branchPatternsLabel}
                />
              </Label>
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...repositoryAutomationSettingsPanelMessages.branchPatternsDescription}
                  values={{
                    mainExample: (chunks) => <code className="text-xs">{chunks}</code>,
                    releaseExample: (chunks) => <code className="text-xs">{chunks}</code>,
                  }}
                />
              </Text>
              <Row spacing="1u">
                <input
                  id="branch-pattern-input"
                  value={branchInput}
                  onChange={(event) => {
                    setBranchInput(event.target.value);
                    setBranchInputError(undefined);
                  }}
                  disabled={formDisabled}
                  placeholder={intl.formatMessage(
                    repositoryAutomationSettingsPanelMessages.branchPatternPlaceholder,
                  )}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary/40 focus:ring-[3px] focus:ring-inset focus:ring-primary/20"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !isComposing(event)) {
                      event.preventDefault();
                      handleAddBranchPattern();
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={formDisabled}
                  onClick={handleAddBranchPattern}
                >
                  <FormattedMessage
                    {...repositoryAutomationSettingsPanelMessages.addBranchPattern}
                  />
                </Button>
              </Row>
              <FieldError size="xsmall">{branchInputError ?? fieldErrors.pushBranches}</FieldError>
              {form.pushBranches.length > 0 ? (
                <Row spacing="1u" wrap="wrap" constrainChildren={false}>
                  {form.pushBranches.map((branch) => (
                    <RemovableChip
                      key={branch}
                      tone="neutral"
                      disabled={formDisabled}
                      removeLabel={intl.formatMessage(
                        repositoryAutomationSettingsPanelMessages.removeBranchPatternAriaLabel,
                        { branch },
                      )}
                      onRemove={() =>
                        updateForm({
                          pushBranches: form.pushBranches.filter((value) => value !== branch),
                        })
                      }
                    >
                      {branch}
                    </RemovableChip>
                  ))}
                </Row>
              ) : null}
            </Rows>
          ) : null}

          {form.triggerMode === "scheduled" ? (
            <Grid columns={{ small: 2, base: 1 }} spacing="2u">
              <Rows spacing="1u">
                <Label htmlFor="scheduled-cadence">
                  <FormattedMessage {...repositoryAutomationSettingsPanelMessages.cadenceLabel} />
                </Label>
                <Select
                  value={form.scheduledCadence}
                  onValueChange={(value) =>
                    updateForm({
                      scheduledCadence:
                        value as GithubRepositoryAutomationFormState["scheduledCadence"],
                    })
                  }
                  disabled={formDisabled}
                >
                  <SelectTrigger id="scheduled-cadence">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hourly">
                      <FormattedMessage
                        {...repositoryAutomationSettingsPanelMessages.cadenceHourly}
                      />
                    </SelectItem>
                    <SelectItem value="daily">
                      <FormattedMessage
                        {...repositoryAutomationSettingsPanelMessages.cadenceDaily}
                      />
                    </SelectItem>
                    <SelectItem value="weekly">
                      <FormattedMessage
                        {...repositoryAutomationSettingsPanelMessages.cadenceWeekly}
                      />
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Rows>

              {form.scheduledCadence !== "hourly" ? (
                <Rows spacing="1u">
                  <Label htmlFor="scheduled-hour">
                    <FormattedMessage
                      {...repositoryAutomationSettingsPanelMessages.scheduledHourLabel}
                    />
                  </Label>
                  <Select
                    value={String(form.scheduledHourUtc)}
                    onValueChange={(value) => updateForm({ scheduledHourUtc: Number(value) })}
                    disabled={formDisabled}
                  >
                    <SelectTrigger id="scheduled-hour">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 24 }, (_, hour) => (
                        <SelectItem key={hour} value={String(hour)}>
                          {intl.formatMessage(
                            repositoryAutomationSettingsPanelMessages.scheduledHourOption,
                            { hour: String(hour).padStart(2, "0") },
                          )}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Rows>
              ) : null}

              {form.scheduledCadence === "weekly" ? (
                <div className="flex flex-col gap-2 sm:col-span-2">
                  <Label htmlFor="scheduled-day">
                    <FormattedMessage
                      {...repositoryAutomationSettingsPanelMessages.scheduledDayLabel}
                    />
                  </Label>
                  <Select
                    value={String(form.scheduledDayOfWeek)}
                    onValueChange={(value) => updateForm({ scheduledDayOfWeek: Number(value) })}
                    disabled={formDisabled}
                  >
                    <SelectTrigger id="scheduled-day">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AUTOMATION_WEEKDAY_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={String(option.value)}>
                          {intl.formatMessage(AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE[option.value])}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError size="xsmall">{fieldErrors.scheduledDayOfWeek}</FieldError>
                </div>
              ) : null}

              <div className="flex flex-col gap-2 sm:col-span-2">
                <Label htmlFor="scheduled-timezone">
                  <FormattedMessage
                    {...repositoryAutomationSettingsPanelMessages.scheduledTimezoneLabel}
                  />
                </Label>
                <AutomationTimeZoneSelect
                  id="scheduled-timezone"
                  value={form.scheduledTimezone}
                  onValueChange={(value) => updateForm({ scheduledTimezone: value })}
                  disabled={formDisabled}
                  width="full"
                />
                <FieldError size="xsmall">{fieldErrors.scheduledTimezone}</FieldError>
              </div>
            </Grid>
          ) : null}
        </Box>

        <Box
          tagName="section"
          display="flex"
          flexDirection="column"
          spacing="2u"
          borderRadius="medium"
          border="standard"
          padding="2u"
        >
          <SectionHeading
            title={intl.formatMessage(repositoryAutomationSettingsPanelMessages.statusCheckTitle)}
            description={intl.formatMessage(
              repositoryAutomationSettingsPanelMessages.statusCheckDescription,
            )}
          />

          <Row spacing="2u" alignX="spaceBetween" alignY="start">
            <Rows spacing="0.5u">
              <Label htmlFor="status-check-enabled">
                <FormattedMessage
                  {...repositoryAutomationSettingsPanelMessages.statusCheckEnabledLabel}
                />
              </Label>
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...repositoryAutomationSettingsPanelMessages.statusCheckEnabledDescription}
                />
              </Text>
            </Rows>
            <Switch
              id="status-check-enabled"
              checked={form.statusCheckEnabled}
              disabled={formDisabled}
              onCheckedChange={(checked) => updateForm({ statusCheckEnabled: checked })}
            />
          </Row>

          {form.statusCheckEnabled ? (
            <Rows spacing="1u">
              <Label htmlFor="status-check-mode">
                <FormattedMessage
                  {...repositoryAutomationSettingsPanelMessages.statusCheckModeLabel}
                />
              </Label>
              <Select
                value={form.statusCheckMode}
                onValueChange={(value) =>
                  updateForm({
                    statusCheckMode:
                      value as GithubRepositoryAutomationFormState["statusCheckMode"],
                  })
                }
                disabled={formDisabled}
              >
                <SelectTrigger id="status-check-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="advisory">
                    <FormattedMessage
                      {...repositoryAutomationSettingsPanelMessages.statusCheckAdvisory}
                    />
                  </SelectItem>
                  <SelectItem value="blocking">
                    <FormattedMessage
                      {...repositoryAutomationSettingsPanelMessages.statusCheckBlocking}
                    />
                  </SelectItem>
                </SelectContent>
              </Select>
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...repositoryAutomationSettingsPanelMessages.statusCheckBlockingDescription}
                  values={{
                    link: (chunks) => (
                      <a
                        href="https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/defining-the-mergeability-of-pull-requests/about-status-checks"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline-offset-4 hover:underline"
                      >
                        {chunks}
                      </a>
                    ),
                  }}
                />
              </Text>
            </Rows>
          ) : null}
        </Box>

        {(metadata.configVersion > 0 || formattedNextRun) && (
          <Box
            border="standard"
            borderStyle="dashed"
            borderRadius="medium"
            background="faint"
            paddingX="2u"
            paddingY="1.5u"
            textSize="xsmall"
            textTone="subtle"
          >
            {metadata.configVersion > 0 ? (
              <Text size="inherit">
                <FormattedMessage
                  {...repositoryAutomationSettingsPanelMessages.configVersion}
                  values={{
                    configVersion: metadata.configVersion,
                    version: (chunks) => (
                      <Text tagName="span" weight="medium" tone="content" size="inherit">
                        {chunks}
                      </Text>
                    ),
                  }}
                />
              </Text>
            ) : null}
            {formattedNextRun ? (
              <Box tagName="p" paddingTop={metadata.configVersion > 0 ? "0.5u" : undefined}>
                <FormattedMessage
                  {...repositoryAutomationSettingsPanelMessages.nextScheduledRun}
                  values={{
                    nextRunAt: formattedNextRun,
                    time: (chunks) => (
                      <Text tagName="span" weight="medium" tone="content" size="inherit">
                        {chunks}
                      </Text>
                    ),
                  }}
                />
              </Box>
            ) : null}
          </Box>
        )}

        <Box
          display="flex"
          flexWrap="wrap"
          alignY="center"
          alignX="spaceBetween"
          spacing="1.5u"
          border="top"
          paddingTop="2u"
        >
          <Button
            type="button"
            variant="outline"
            disabled={formDisabled || resetSettings.isPending}
            done={done.labelAt("reset")}
            onClick={() => setResetDialogOpen(true)}
          >
            <FormattedMessage {...repositoryAutomationSettingsPanelMessages.resetSettings} />
          </Button>
          <Button
            type="button"
            pending={saveSettings.isPending}
            done={done.labelAt("save")}
            pendingLabel={
              <FormattedMessage {...repositoryAutomationSettingsPanelMessages.savingSettings} />
            }
            disabled={formDisabled}
            onClick={handleSave}
          >
            <FormattedMessage {...repositoryAutomationSettingsPanelMessages.saveSettings} />
          </Button>
        </Box>
        {failure.notice}
      </Rows>

      <ConfirmDialog
        open={resetDialogOpen}
        onOpenChange={(open) => {
          setResetDialogOpen(open);
          if (!open) resetSettings.reset();
        }}
        title={<FormattedMessage {...repositoryAutomationSettingsPanelMessages.resetDialogTitle} />}
        description={
          <FormattedMessage {...repositoryAutomationSettingsPanelMessages.resetDialogDescription} />
        }
        cancelLabel={<FormattedMessage {...repositoryAutomationSettingsPanelMessages.cancel} />}
        confirmLabel={
          <FormattedMessage {...repositoryAutomationSettingsPanelMessages.resetSettings} />
        }
        icon={ArrowCounterClockwiseIcon}
        destructive
        pending={resetSettings.isPending}
        error={
          resetSettings.isError
            ? intl.formatMessage(repositoryAutomationSettingsPanelMessages.resetFailed)
            : undefined
        }
        onConfirm={() => resetSettings.mutate()}
      />
    </>
  );
}
