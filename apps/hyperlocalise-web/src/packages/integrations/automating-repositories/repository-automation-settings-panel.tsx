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
"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { AutomationTimeZoneSelect } from "@/components/automation/automation-time-zone-select";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { RemovableChip } from "@/components/ui/removable-chip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Text, Title } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import {
  DEFAULT_SYNC_COMMIT_MESSAGE,
  SYNC_COMMIT_MESSAGE_MAX_LENGTH,
} from "@/lib/agents/content-sync/content-sync-types";
import type { GithubRepositoryAutomationSettings } from "@/lib/agents/github/github-repository-automation-settings";

import {
  addBranchPattern,
  AUTOMATION_WEEKDAY_OPTIONS,
  createAutomationFormStateFromSettings,
  type GithubRepositoryAutomationFieldErrors,
  type GithubRepositoryAutomationFormState,
  formatAutomationNextRunAt,
  hasAnyAutomationWorkflowEnabled,
  mapAutomationApiErrorToFieldErrors,
  validateAutomationFormState,
} from "./github-repository-automation-view-model";
import { AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE } from "./github-repository-automation-view-model.messages";
import { repositoryAutomationSettingsPanelMessages } from "./repository-automation-settings-panel.messages";

type ProjectOption = {
  id: string;
  name: string;
};

export type RepositoryAutomation = {
  settings: GithubRepositoryAutomationSettings;
  /** Counts the saves. 0 means that nobody has changed the settings. */
  configVersion: number;
  nextRunAt: string | null;
};

/** What the server did not accept. Its code says which field that is about. */
export class RepositoryAutomationRefused extends Error {
  constructor(
    readonly code: string,
    /** The server's own words, if it had any. */
    readonly reason?: string,
  ) {
    super(reason ?? code);
  }
}

type RepositoryAutomationSettingsPanelProps = {
  repositoryFullName: string;
  repositoryEnabled: boolean;
  repositoryArchived: boolean;
  /** Null while it loads. */
  automation: RepositoryAutomation | null;
  /** Why it did not load. */
  loadError: Error | null;
  onRetry: () => void;
  projects: readonly ProjectOption[];
  isLoadingProjects: boolean;
  /** The link to these settings on a page of their own. */
  renderFullPageLink?: (link: { className: string; children: ReactNode }) => ReactNode;
  /** Rejects with `RepositoryAutomationRefused`, or with the reason. */
  onSave: (settings: GithubRepositoryAutomationFormState) => Promise<RepositoryAutomation>;
  /** Goes back to the settings a new repository has. Rejects with the reason. */
  onReset: () => Promise<RepositoryAutomation>;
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
  projects: readonly ProjectOption[];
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

/** What happens by itself with the translations of a repository: when, for which projects. */
export function RepositoryAutomationSettingsPanel({
  automation,
  loadError,
  onRetry,
  repositoryEnabled,
  repositoryArchived,
  ...form
}: RepositoryAutomationSettingsPanelProps) {
  const intl = useIntl();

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

  if (automation) {
    return <RepositoryAutomationForm automation={automation} {...form} />;
  }

  if (loadError) {
    return (
      <LoadError
        title={
          loadError.message ||
          intl.formatMessage(repositoryAutomationSettingsPanelMessages.loadError)
        }
        onRetry={onRetry}
      />
    );
  }

  return (
    <Rows spacing="1.5u">
      <Skeleton height={8} width="2/3" />
      <Skeleton height={24} width="full" />
      <Skeleton height={24} width="full" />
    </Rows>
  );
}

function RepositoryAutomationForm({
  repositoryFullName,
  automation,
  projects,
  isLoadingProjects,
  renderFullPageLink,
  onSave,
  onReset,
}: Omit<
  RepositoryAutomationSettingsPanelProps,
  "automation" | "loadError" | "onRetry" | "repositoryEnabled" | "repositoryArchived"
> & { automation: RepositoryAutomation }) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  // What people typed stays when the settings load again behind it.
  const [form, setForm] = useState(() =>
    createAutomationFormStateFromSettings(automation.settings),
  );
  const [fieldErrors, setFieldErrors] = useState<GithubRepositoryAutomationFieldErrors>({});
  const [branchInput, setBranchInput] = useState("");
  const [branchInputError, setBranchInputError] = useState<string | undefined>();
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: ({ settings }) => {
      setForm(createAutomationFormStateFromSettings(settings));
      setFieldErrors({});
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
    },
    onFail: (_form, error) => {
      const title = intl.formatMessage(repositoryAutomationSettingsPanelMessages.saveFailedToast);
      if (error instanceof RepositoryAutomationRefused) {
        setFieldErrors(mapAutomationApiErrorToFieldErrors(intl, error.code, error.reason));
        failure.show(title, error.reason);
      } else {
        failure.show(title, error);
      }
    },
  });
  const reset = useAction({
    run: () => onReset(),
    onDone: ({ settings }, _input: void) => {
      setForm(createAutomationFormStateFromSettings(settings));
      setFieldErrors({});
      setResetDialogOpen(false);
      done.show(intl.formatMessage(doneMarkMessages.reset), "reset");
    },
  });

  const formDisabled = save.isPending;
  const workflowsEnabled = hasAnyAutomationWorkflowEnabled(form);
  const formattedNextRun = formatAutomationNextRunAt(automation.nextRunAt, intl);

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
    setForm((current) => ({ ...current, ...patch }));
    setFieldErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) {
        delete next[key as keyof GithubRepositoryAutomationFieldErrors];
      }
      return next;
    });
  }

  function handleSave() {
    const errors = validateAutomationFormState(intl, form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    save.start(form);
  }

  function handleAddBranchPattern() {
    const result = addBranchPattern(intl, form.pushBranches, branchInput);
    if (result.error) {
      setBranchInputError(result.error);
      return;
    }

    updateForm({ pushBranches: result.branches });
    setBranchInput("");
    setBranchInputError(undefined);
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
          {renderFullPageLink?.({
            className: "text-xs text-primary underline underline-offset-4",
            children: (
              <FormattedMessage {...repositoryAutomationSettingsPanelMessages.openFullPageEditor} />
            ),
          })}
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
                disabled={formDisabled || isLoadingProjects}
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
              <>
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
                  disabled={formDisabled || isLoadingProjects}
                  error={fieldErrors.pullTranslationsProjectId}
                  onChange={(projectId) => updateForm({ pullTranslationsProjectId: projectId })}
                />
                <Rows spacing="1u">
                  <Label htmlFor="pull-translations-commit-message">
                    <FormattedMessage
                      {...repositoryAutomationSettingsPanelMessages.commitMessageLabel}
                    />
                  </Label>
                  <Text size="xsmall" tone="subtle">
                    <FormattedMessage
                      {...repositoryAutomationSettingsPanelMessages.commitMessageDescription}
                    />
                  </Text>
                  <Input
                    id="pull-translations-commit-message"
                    dir="auto"
                    lang=""
                    maxLength={SYNC_COMMIT_MESSAGE_MAX_LENGTH}
                    value={form.pullTranslationsCommitMessage}
                    placeholder={DEFAULT_SYNC_COMMIT_MESSAGE}
                    disabled={formDisabled}
                    onChange={(event) =>
                      updateForm({ pullTranslationsCommitMessage: event.target.value })
                    }
                  />
                </Rows>
              </>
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

          <SegmentedControl
            variant="outline"
            aria-label={intl.formatMessage(repositoryAutomationSettingsPanelMessages.triggerTitle)}
            value={form.triggerMode}
            onValueChange={(triggerMode) => updateForm({ triggerMode })}
          >
            {triggerChoices.map((choice) => (
              <SegmentedControlItem
                key={choice.value}
                value={choice.value}
                disabled={formDisabled || (!workflowsEnabled && choice.value !== "none")}
              >
                {choice.label}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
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
                        className="text-primary underline underline-offset-4"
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

        {(automation.configVersion > 0 || formattedNextRun) && (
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
            {automation.configVersion > 0 ? (
              <Text size="inherit">
                <FormattedMessage
                  {...repositoryAutomationSettingsPanelMessages.configVersion}
                  values={{
                    configVersion: automation.configVersion,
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
              <Box tagName="p" paddingTop={automation.configVersion > 0 ? "0.5u" : undefined}>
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
            disabled={formDisabled || reset.isPending}
            done={done.labelAt("reset")}
            onClick={() => setResetDialogOpen(true)}
          >
            <FormattedMessage {...repositoryAutomationSettingsPanelMessages.resetSettings} />
          </Button>
          <Button
            type="button"
            pending={save.isPending}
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
          if (!open) reset.clearError();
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
        pending={reset.isPending}
        error={
          reset.error
            ? intl.formatMessage(repositoryAutomationSettingsPanelMessages.resetFailed)
            : undefined
        }
        onConfirm={() => reset.start()}
      />
    </>
  );
}
