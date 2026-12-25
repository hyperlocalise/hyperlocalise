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
import { useState } from "react";
import { FloppyDiskIcon, PlusIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { LanguageFlag } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import {
  OptionCheckbox,
  OptionEntry,
  OptionInput,
  OptionRow,
  OptionText,
} from "@/components/ui/option-row";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { COMMON_LOCALES } from "@/lib/i18n/locales";
import {
  normalizeImportSettings,
  sourcePathImportKind,
  type RepositorySourceFileImportSettings,
} from "@/lib/projects/files/source-file-import-settings-schema";

import {
  EXCEL_COLUMNS,
  HTML_LISTS,
  importSettingsDraft,
  JSON_LISTS,
  readImportSettingsDraft,
  type ImportSettingsDraft,
  type ImportSettingsProblem,
  type NameList,
} from "./import-settings-draft";
import { projectFileImportSettingsDialogMessages as messages } from "./project-file-import-settings-dialog.messages";

/** What each list is called, with an example in the field and a line below it. */
const LISTS = {
  excludedElements: {
    label: messages.htmlExcludedLabel,
    placeholder: messages.htmlExcludedPlaceholder,
    hint: messages.htmlExcludedHint,
  },
  excludedAttributes: {
    label: messages.htmlExcludedAttributesLabel,
    placeholder: messages.htmlExcludedAttributesPlaceholder,
    hint: messages.htmlExcludedAttributesHint,
  },
  metaNames: {
    label: messages.htmlMetaNamesLabel,
    placeholder: messages.htmlMetaNamesPlaceholder,
    hint: messages.htmlMetaNamesHint,
  },
  keyPaths: {
    label: messages.keyPathsLabel,
    placeholder: messages.keyPathsPlaceholder,
    hint: messages.keyPathsHint,
  },
  excludeKeyPaths: { label: messages.excludeKeyPathsLabel, placeholder: null, hint: null },
  contextFields: {
    label: messages.contextFieldsLabel,
    placeholder: messages.contextFieldsPlaceholder,
    hint: messages.contextFieldsHint,
  },
  characterLimitFields: {
    label: messages.limitFieldsLabel,
    placeholder: messages.limitFieldsPlaceholder,
    hint: null,
  },
} as const;

const COLUMN_LABELS = {
  identifier: messages.excelIdentifierLabel,
  source: messages.excelSourceLabel,
  context: messages.excelContextLabel,
  maxLength: messages.excelMaxLengthLabel,
} as const;

function importSettingsApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files["import-settings"];
}

export function ProjectFileImportSettingsDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePath,
  branch,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  branch?: string | null;
  onSaved?: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const failure = useFailureNotice();
  const kind = sourcePathImportKind(sourcePath);
  /** Null until people change something. */
  const [edited, setEdited] = useState<ImportSettingsDraft | null>(null);
  const [triedToSave, setTriedToSave] = useState(false);
  const queryKey = [
    "project-file-import-settings",
    organizationSlug,
    projectId,
    sourcePath,
    branch,
  ];

  const settingsQuery = useQuery({
    queryKey,
    enabled: open,
    queryFn: async () => {
      const fallback = intl.formatMessage(messages.loadFailed);
      try {
        const response = await importSettingsApi().$get({
          param: { organizationSlug, projectId },
          query: { sourcePath, ...(branch?.trim() ? { branch: branch.trim() } : {}) },
        });
        if (response.status !== 200) {
          throw await readApiResponseError(response, fallback);
        }
        const body = await response.json();
        return normalizeImportSettings(body.importSettings);
      } catch (error) {
        if (error instanceof ApiResponseError) {
          throw error;
        }
        throw new Error(fallback, { cause: error instanceof Error ? error : undefined });
      }
    },
  });

  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (value: RepositorySourceFileImportSettings) => {
      const response = await importSettingsApi().$patch({
        param: { organizationSlug, projectId },
        json: {
          sourcePath,
          importSettings: value,
          ...(branch?.trim() ? { branch: branch.trim() } : {}),
        },
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.saveFailed));
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        // The file is read again, so the tree shows it ingesting and polls until it is done.
        queryClient.invalidateQueries({ queryKey: ["project-files", organizationSlug, projectId] }),
        queryClient.invalidateQueries({
          queryKey: ["project-file-detail", organizationSlug, projectId, sourcePath],
        }),
      ]);
      onOpenChange(false);
      onSaved?.();
    },
    onError: (error: Error) => {
      failure.show(intl.formatMessage(messages.saveFailed), error);
    },
  });

  const draft = edited ?? (settingsQuery.data ? importSettingsDraft(settingsQuery.data) : null);
  const read = draft && kind ? readImportSettingsDraft(draft, kind) : null;
  const problems = triedToSave && read ? read.problems : {};
  const disabled = saveMutation.isPending;
  const languageName = (locale: string) => formatLocaleDisplayName(intl, locale);

  function problemText(problem: ImportSettingsProblem | undefined) {
    switch (problem?.kind) {
      case undefined:
        return null;
      case "tooMany":
        return intl.formatMessage(messages.tooMany, { limit: problem.limit });
      case "tooLong":
        return intl.formatMessage(messages.tooLong, { name: problem.name, limit: problem.limit });
      case "notAName":
        return intl.formatMessage(messages.notAName, { name: problem.name });
      case "notAColumn":
        return intl.formatMessage(messages.notAColumn);
      case "columnMissing":
        return intl.formatMessage(messages.columnMissing, {
          language: languageName(problem.locale),
        });
    }
  }

  const wrongFields = [
    ...[...HTML_LISTS, ...JSON_LISTS]
      .filter((field) => problems[field])
      .map((field) => LISTS[field].label),
    ...EXCEL_COLUMNS.filter((field) => problems[field]).map((field) => COLUMN_LABELS[field]),
    ...(problems.targets ? [messages.excelTargetsLabel] : []),
  ].map((label) => intl.formatMessage(label));

  function save() {
    if (!read) return;
    setTriedToSave(true);
    if (Object.keys(read.problems).length === 0) saveMutation.mutate(read.settings);
  }

  function listRow(current: ImportSettingsDraft, field: NameList) {
    const { label, placeholder, hint } = LISTS[field];
    const error = problemText(problems[field]);
    return (
      <OptionRow
        key={field}
        label={<FormattedMessage {...label} />}
        help={hint ? <FormattedMessage {...hint} /> : null}
        error={error}
      >
        <OptionText
          label={intl.formatMessage(label)}
          value={current.lists[field]}
          placeholder={placeholder ? intl.formatMessage(placeholder) : undefined}
          font="mono"
          dir="ltr"
          spellCheck={false}
          disabled={disabled}
          invalid={Boolean(error)}
          onValueChange={(value) =>
            setEdited({ ...current, lists: { ...current.lists, [field]: value } })
          }
        />
      </OptionRow>
    );
  }

  function checkboxRow(
    current: ImportSettingsDraft,
    field: "htmlIcu" | "jsonIcu" | "jsonHtml",
    label: typeof messages.icuSubfilterLabel,
    text: typeof messages.icuSubfilterHint,
  ) {
    return (
      <OptionRow label={<FormattedMessage {...label} />}>
        <OptionCheckbox
          checked={current[field]}
          disabled={disabled}
          onCheckedChange={(checked) => setEdited({ ...current, [field]: checked })}
        >
          <FormattedMessage {...text} />
        </OptionCheckbox>
      </OptionRow>
    );
  }

  function excelRows(current: ImportSettingsDraft) {
    const hasHeader = current.firstLineContainsHeader !== false;
    const setTargetColumn = (locale: string, column: string) =>
      setEdited({
        ...current,
        targets: current.targets.map((target) =>
          target.locale === locale ? { locale, column } : target,
        ),
      });
    const chosen = current.targets.map(({ locale }) => locale);
    return (
      <>
        <OptionRow label={<FormattedMessage {...messages.excelHeaderLabel} />}>
          <OptionCheckbox
            checked={hasHeader}
            disabled={disabled}
            onCheckedChange={(checked) =>
              setEdited({ ...current, firstLineContainsHeader: checked })
            }
          >
            <FormattedMessage {...messages.excelHeaderHint} />
          </OptionCheckbox>
        </OptionRow>
        {EXCEL_COLUMNS.map((field) => {
          const error = problemText(problems[field]);
          return (
            <OptionRow
              key={field}
              label={<FormattedMessage {...COLUMN_LABELS[field]} />}
              help={
                field === EXCEL_COLUMNS.at(-1) ? (
                  <FormattedMessage {...messages.excelColumnHint} />
                ) : null
              }
              error={error}
            >
              <OptionInput
                label={intl.formatMessage(COLUMN_LABELS[field])}
                value={current.columns[field]}
                placeholder={intl.formatMessage(messages.excelColumnPlaceholder)}
                width="code"
                maxLength={3}
                disabled={disabled}
                invalid={Boolean(error)}
                onValueChange={(value) =>
                  setEdited({
                    ...current,
                    columns: { ...current.columns, [field]: value.toUpperCase() },
                  })
                }
              />
            </OptionRow>
          );
        })}
        <OptionRow
          label={<FormattedMessage {...messages.excelTargetsLabel} />}
          help={
            <FormattedMessage
              {...(hasHeader ? messages.excelTargetsHint : messages.excelTargetsNoHeader)}
            />
          }
          error={problemText(problems.targets)}
        >
          {current.targets.map(({ locale, column }) => (
            <OptionEntry
              key={locale}
              icon={<LanguageFlag locale={locale} />}
              name={languageName(locale)}
              removeLabel={intl.formatMessage(messages.removeTarget, {
                language: languageName(locale),
              })}
              disabled={disabled}
              onRemove={() =>
                setEdited({
                  ...current,
                  targets: current.targets.filter((target) => target.locale !== locale),
                })
              }
            >
              <OptionInput
                label={intl.formatMessage(messages.targetColumn, {
                  language: languageName(locale),
                })}
                value={column}
                width="code"
                maxLength={3}
                autoFocus={column === "" && locale === chosen.at(-1)}
                disabled={disabled}
                invalid={
                  triedToSave && read?.settings.excel.columns.targets?.[locale] === undefined
                }
                onValueChange={(value) => setTargetColumn(locale, value.toUpperCase())}
              />
            </OptionEntry>
          ))}
          <LocaleMenu
            name={intl.formatMessage(messages.excelTargetsLabel)}
            value={null}
            placeholder={intl.formatMessage(messages.addTarget)}
            icon={<PlusIcon />}
            locales={COMMON_LOCALES.filter((locale) => !chosen.includes(locale))}
            allowOther
            disabled={disabled}
            onValueChange={(locale) => {
              if (chosen.includes(locale)) return;
              setEdited({ ...current, targets: [...current.targets, { locale, column: "" }] });
            }}
          />
        </OptionRow>
      </>
    );
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      submitLabel={<FormattedMessage {...messages.save} />}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitDisabled={!read}
      pending={saveMutation.isPending}
      failure={failure.notice}
      errors={
        wrongFields.length > 0
          ? [
              intl.formatMessage(messages.checkFields, {
                fields: intl.formatList(wrongFields, { type: "conjunction" }),
              }),
            ]
          : undefined
      }
      note={read ? <FormattedMessage {...messages.saveNote} /> : null}
      onSubmit={save}
    >
      {kind === null ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.unsupported} />
        </Text>
      ) : settingsQuery.isError && !draft ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          description={settingsQuery.error.message}
          onRetry={() => void settingsQuery.refetch()}
          retrying={settingsQuery.isFetching}
        />
      ) : !draft ? (
        <Skeleton height={16} width="full" />
      ) : (
        <Box>
          {kind === "html" ? (
            <>
              {HTML_LISTS.map((field) => listRow(draft, field))}
              {checkboxRow(draft, "htmlIcu", messages.icuSubfilterLabel, messages.icuSubfilterHint)}
            </>
          ) : null}
          {kind === "json" ? (
            <>
              {JSON_LISTS.map((field) => listRow(draft, field))}
              {checkboxRow(
                draft,
                "jsonHtml",
                messages.htmlSubfilterLabel,
                messages.htmlSubfilterHint,
              )}
              {checkboxRow(draft, "jsonIcu", messages.icuSubfilterLabel, messages.icuSubfilterHint)}
            </>
          ) : null}
          {kind === "excel" ? excelRows(draft) : null}
        </Box>
      )}
    </FormDialog>
  );
}
