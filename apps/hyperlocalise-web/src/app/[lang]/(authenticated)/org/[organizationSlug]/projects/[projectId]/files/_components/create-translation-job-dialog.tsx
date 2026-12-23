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
import { JobModelField } from "@/components/model-picker/job-model-field";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";
import { useEffect, useId, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { PretranslationFields } from "@/components/projects/pretranslation-fields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  DEFAULT_PRETRANSLATION_POLICY,
  type PretranslationOverride,
  type PretranslationPolicy,
} from "@/lib/projects/pretranslation-policy";
import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";

import { createTranslationJobDialogMessages as messages } from "./create-translation-job-dialog.messages";
import { PlusIcon } from "@phosphor-icons/react";

type LocaleOption = {
  id: string;
  label: string;
  searchValue: string;
  flag: string | null;
};

function LocaleFlag({ flag }: { flag: string | null }) {
  if (!flag) {
    return null;
  }

  return (
    <Text tagName="span" aria-hidden="true" size="small" lineHeight="none">
      {flag}
    </Text>
  );
}

type CreateTranslationJobDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  file: ProjectFileRecord | null;
  sourceLocale: string;
  targetLocales: string[];
  branch?: string | null;
  onCreated?: (jobId: string) => void;
};

function sortLocaleCodes(locales: string[]) {
  return [...locales].toSorted((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base" }),
  );
}

function TargetLocalesField({
  locales,
  selectedLocales,
  onChange,
  disabled,
}: {
  locales: string[];
  selectedLocales: string[];
  onChange: (locales: string[]) => void;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const localeOptions = useMemo<LocaleOption[]>(
    () =>
      locales.map((locale) => ({
        id: locale,
        label: formatLocaleDisplayName(intl, locale),
        searchValue: formatLocaleOptionLabel(intl, locale),
        flag: getLocaleFlagEmoji(locale),
      })),
    [intl, locales],
  );
  const selectedOptions = useMemo(
    () => localeOptions.filter((option) => selectedLocales.includes(option.id)),
    [localeOptions, selectedLocales],
  );
  const allSelected = locales.length > 0 && selectedLocales.length === locales.length;

  return (
    <Field density="compact">
      <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
        <FieldLabel htmlFor={fieldId}>
          <FormattedMessage {...messages.targetLocalesLabel} />
        </FieldLabel>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto px-1.5 py-0.5 text-xs"
          disabled={disabled || locales.length === 0}
          onClick={() => onChange(allSelected ? [] : locales)}
        >
          <FormattedMessage {...(allSelected ? messages.clear : messages.selectAll)} />
        </Button>
      </Row>
      <Combobox
        items={localeOptions}
        multiple
        value={selectedOptions}
        onValueChange={(next) => onChange(sortLocaleCodes(next.map((option) => option.id)))}
        itemToValue={(option) => option.id}
        itemToLabel={(option) => option.label}
        itemToKeywords={(option) => [option.searchValue]}
        disabled={disabled}
      >
        <ComboboxChips className="max-h-28 w-full overflow-y-auto">
          <ComboboxValue>
            {selectedOptions.map((option) => (
              <Tooltip key={option.id}>
                <TooltipTrigger
                  render={
                    <ComboboxChip
                      data-slot="combobox-chip"
                      value={option}
                      removeLabel={intl.formatMessage(messages.removeLocale, { locale: option.id })}
                    />
                  }
                >
                  <Box tagName="span" display="inline-flex" alignY="center" spacing="0.5u">
                    <LocaleFlag flag={option.flag} />
                    {option.id}
                  </Box>
                </TooltipTrigger>
                <TooltipContent>{option.searchValue}</TooltipContent>
              </Tooltip>
            ))}
          </ComboboxValue>
          <ComboboxChipsInput
            id={fieldId}
            disabled={disabled}
            placeholder={intl.formatMessage(messages.searchLocales)}
          />
        </ComboboxChips>
        <ComboboxContent>
          <ComboboxEmpty>
            <FormattedMessage {...messages.noMatchingLocales} />
          </ComboboxEmpty>
          <ComboboxList>
            {(option: LocaleOption) => (
              <ComboboxItem key={option.id} value={option}>
                <Box
                  tagName="span"
                  display="flex"
                  minWidth="0"
                  flexSize="grow"
                  alignY="center"
                  spacing="1u"
                >
                  <LocaleFlag flag={option.flag} />
                  <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                    <Text tagName="span" display="block" lineClamp={1} size="inherit">
                      {option.label}
                    </Text>
                    <Text tagName="span" display="block" lineClamp={1} size="xsmall" tone="subtle">
                      {option.id}
                    </Text>
                  </Text>
                </Box>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}

export function CreateTranslationJobDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  file,
  sourceLocale,
  targetLocales,
  branch,
  onCreated,
}: CreateTranslationJobDialogProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const forceId = useId();
  const pretranslationId = useId();
  const { client: goSvcClient } = useGoSvcClient();
  const [selectedLocales, setSelectedLocales] = useState<string[]>(targetLocales);
  const [ignoreTranslationMemory, setIgnoreTranslationMemory] = useState(false);
  const [overridePretranslation, setOverridePretranslation] = useState(false);
  const [pretranslationOverride, setPretranslationOverride] = useState<PretranslationOverride>({});
  // The project's settings, shared with the project settings page's query.
  const projectSettingsQuery = useQuery({
    queryKey: ["project-content-editor-behavior", organizationSlug, projectId],
    queryFn: async () =>
      (await goSvcClient.project.contentEditorBehavior(organizationSlug, projectId))
        .contentEditorBehavior,
    enabled: open && overridePretranslation,
  });
  const projectPretranslation: PretranslationPolicy =
    projectSettingsQuery.data?.pretranslation ?? DEFAULT_PRETRANSLATION_POLICY;
  const jobPretranslation = { ...projectPretranslation, ...pretranslationOverride };

  const [model, setModel] = useState<ModelChoice | null>(null);
  useEffect(() => {
    if (open) {
      setModel(null);
      setSelectedLocales(targetLocales);
      setIgnoreTranslationMemory(false);
      setOverridePretranslation(false);
      setPretranslationOverride({});
    }
  }, [open, targetLocales]);

  const storedFileId = file?.storedFileId;
  const fileFormat = file ? inferSupportedTranslationFileFormat(file.sourcePath) : null;
  const fileInput =
    storedFileId && fileFormat && selectedLocales.length > 0
      ? {
          sourceFileId: storedFileId,
          fileFormat,
          sourceLocale,
          targetLocales: selectedLocales,
          ignoreTranslationMemory,
          ...(!ignoreTranslationMemory &&
          overridePretranslation &&
          Object.keys(pretranslationOverride).length > 0
            ? { pretranslation: pretranslationOverride }
            : {}),
          ...(branch?.trim() ? { branch: branch.trim() } : {}),
        }
      : null;

  const createJob = useMutation({
    mutationFn: async () => {
      if (!storedFileId) {
        throw new Error(intl.formatMessage(messages.uploadSourceRequired));
      }

      if (!fileFormat) {
        throw new Error(intl.formatMessage(messages.unsupportedFormat));
      }

      if (!fileInput) {
        throw new Error(intl.formatMessage(messages.localesRequired));
      }

      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].jobs.$post({
        param: { organizationSlug, projectId },
        json: {
          type: "file",
          assignToAgent: true,
          ...(model ? { model } : {}),
          fileInput,
        },
      });

      if (!response.ok) {
        throw await readApiResponseError(response, intl.formatMessage(messages.createFailed));
      }

      const body = (await response.json()) as { job: { id: string } };
      return body.job.id;
    },
    onSuccess: async (jobId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["project-files", organizationSlug, projectId] }),
        queryClient.invalidateQueries({
          queryKey: ["project-overview-jobs", organizationSlug, projectId],
        }),
        queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] }),
      ]);
      toast.success(intl.formatMessage(messages.createSuccess));
      onCreated?.(jobId);
      onOpenChange(false);
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.createFailed),
      );
    },
  });

  const pathLabel = file?.sourcePath ?? intl.formatMessage(messages.thisFile);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" scroll="content">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage
              {...messages.description}
              values={{
                path: (
                  <Text tagName="span" font="mono" tone="content" size="inherit">
                    {pathLabel}
                  </Text>
                ),
              }}
            />
          </DialogDescription>
        </DialogHeader>

        {targetLocales.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.noTargetLocales} />
          </Text>
        ) : (
          <FieldGroup density="compact">
            <Field density="compact">
              <FieldLabel>
                <FormattedMessage {...messages.sourceLocaleLabel} />
              </FieldLabel>
              <Box
                tagName="p"
                display="inline-flex"
                alignY="center"
                spacing="0.75u"
                textSize="small"
                textWeight="medium"
                textTone="content"
              >
                <LocaleFlag flag={getLocaleFlagEmoji(sourceLocale)} />
                {sourceLocale}
              </Box>
            </Field>
            <TargetLocalesField
              locales={targetLocales}
              selectedLocales={selectedLocales}
              onChange={setSelectedLocales}
              disabled={createJob.isPending}
            />
            <Field orientation="horizontal">
              <Checkbox
                id={forceId}
                checked={ignoreTranslationMemory}
                disabled={createJob.isPending}
                onCheckedChange={(checked) => {
                  const force = checked === true;
                  setIgnoreTranslationMemory(force);
                  // Skipping memory leaves no pre-translation to change, so the override goes too.
                  if (force) {
                    setOverridePretranslation(false);
                    setPretranslationOverride({});
                  }
                }}
              />
              <FieldContent>
                <FieldLabel htmlFor={forceId}>
                  <FormattedMessage {...messages.forceUntranslated} />
                </FieldLabel>
                <FieldDescription>
                  <FormattedMessage {...messages.forceUntranslatedDescription} />
                </FieldDescription>
              </FieldContent>
            </Field>
            <Field orientation="horizontal">
              <Checkbox
                id={pretranslationId}
                checked={overridePretranslation}
                disabled={createJob.isPending || ignoreTranslationMemory}
                onCheckedChange={(checked) => {
                  setOverridePretranslation(checked === true);
                  if (checked !== true) setPretranslationOverride({});
                }}
              />
              <FieldContent>
                <FieldLabel htmlFor={pretranslationId}>
                  <FormattedMessage {...messages.pretranslationOverride} />
                </FieldLabel>
                <FieldDescription>
                  <FormattedMessage {...messages.pretranslationOverrideDescription} />
                </FieldDescription>
              </FieldContent>
            </Field>
            {overridePretranslation ? (
              projectSettingsQuery.isLoading ? (
                <Spinner />
              ) : (
                <PretranslationFields
                  idPrefix="job-pretranslation"
                  value={jobPretranslation}
                  disabled={createJob.isPending}
                  hideExactMatchApproval={projectSettingsQuery.data?.canManage !== true}
                  onChange={(change) =>
                    setPretranslationOverride((current) => ({ ...current, ...change }))
                  }
                />
              )
            ) : null}
          </FieldGroup>
        )}

        {targetLocales.length > 0 && (
          <JobModelField
            organizationSlug={organizationSlug}
            projectId={projectId}
            estimateJobs={fileInput ? [{ type: "file", fileInput }] : []}
            value={model}
            onChange={setModel}
            disabled={createJob.isPending}
          />
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            pending={createJob.isPending}
            disabled={
              targetLocales.length === 0 || selectedLocales.length === 0 || !file?.storedFileId
            }
            onClick={() => createJob.mutate()}
          >
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.submit} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
