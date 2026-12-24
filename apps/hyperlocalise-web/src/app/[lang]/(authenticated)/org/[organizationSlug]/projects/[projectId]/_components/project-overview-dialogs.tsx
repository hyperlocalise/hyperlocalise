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
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { LoadError } from "@/components/ui/load-error";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { startTmsUserOAuth } from "@/components/app-shell/tms-user-connect-button";
import { JobModelField } from "@/components/model-picker/job-model-field";
import { toastBulkResult } from "@/components/ui/bulk-result-toast";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Rows } from "@/components/ui/layout/rows";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Text } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import type { AiCreditMeter } from "@/lib/billing/plan-usage";
import { buildPlanUsageHref } from "@/lib/billing/plan-usage";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type { TmsUserConnectProviderKind } from "@/lib/providers/credentials/tms-user-connection-shared";
import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";
import type {
  ProjectSourceChanges,
  ProjectSourceChangesFile,
} from "@/lib/go-svc/go-svc-project-api";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";

import type { ProjectListRow } from "../../_components/project-list";

import { sourceFileName } from "./project-overview-focus-model";
import { projectOverviewPanelsMessages as messages } from "./project-overview-panels.messages";
import { FieldList } from "./project-overview-sheets";
import { selectAgentTranslatableFiles, type AgentTranslatableFile } from "./agent-translation-jobs";
import { useProjectFiles } from "./use-project-overview-data";

const CREATE_JOB_CONCURRENCY = 4;

export type TranslateTarget = {
  locale: string;
  words: number;
  /** Translate only the strings the last sync or upload changed, not the whole project. */
  changesOnly?: boolean;
};

/** One job to create: a whole source file, or only the strings that changed in it. */
type JobUnit = { id: string; sourcePath: string; targetLocales: string[] } & (
  | { file: AgentTranslatableFile }
  | { change: ProjectSourceChangesFile }
);

/**
 * A file with more changed strings than this is translated whole. A key job holds 5,000 strings
 * (`maxKeyJobStrings`), and also takes the plural forms that the changes do not count.
 */
const MAX_CHANGED_STRINGS_PER_JOB = 4_000;

function isLargeChange(change: ProjectSourceChangesFile) {
  return change.newStrings + change.changedStrings > MAX_CHANGED_STRINGS_PER_JOB;
}

/** The changed files the agent has something to translate in, in any of the languages. */
function changedFileUnits(changes: ProjectSourceChanges | null, targetLocales: readonly string[]) {
  return (changes?.files ?? [])
    .filter((change) => inferSupportedTranslationFileFormat(change.sourcePath))
    .map((change) => ({
      id: `changes:${change.sourcePath}`,
      sourcePath: change.sourcePath,
      targetLocales: targetLocales.filter((locale) => change.untranslatedLocales.includes(locale)),
      change,
    }))
    .filter((unit) => unit.targetLocales.length > 0);
}

/**
 * Confirms agent translation for one language, all of them, or a selection. One job per
 * source file covers every chosen language. Languages marked `changesOnly` get their own jobs, which
 * hold only the strings the last content sync or upload added or changed. A file with too many of
 * them for one job is translated whole.
 */
export function TranslateConfirmDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourceLocale,
  branch,
  targets,
  fromSelection,
  changes = null,
  onBack,
  onStarted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourceLocale: string;
  branch: string | null;
  targets: readonly TranslateTarget[];
  /** The dialog opened from language selection; Back returns to it. */
  fromSelection: boolean;
  /** The changed strings, for the `changesOnly` targets. */
  changes?: ProjectSourceChanges | null;
  onBack: () => void;
  onStarted: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [model, setModel] = useState<ModelChoice | null>(null);
  // Jobs that started before another one failed or the person stopped.
  const [startedUnitIds, setStartedUnitIds] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!open) return;
    setModel(null);
    setStartedUnitIds(new Set());
  }, [open]);
  const wholeFileLocales = useMemo(
    () => targets.filter((target) => !target.changesOnly).map((target) => target.locale),
    [targets],
  );
  const changeUnits = useMemo(
    () =>
      changedFileUnits(
        changes,
        targets.filter((target) => target.changesOnly).map((target) => target.locale),
      ),
    [changes, targets],
  );
  const needsFiles =
    wholeFileLocales.length > 0 || changeUnits.some((unit) => isLargeChange(unit.change));
  const filesQuery = useProjectFiles(organizationSlug, projectId, {
    enabled: open && needsFiles,
    branch,
  });
  const totalWords = targets.reduce((sum, target) => sum + target.words, 0);
  const units = useMemo((): JobUnit[] => {
    const files = needsFiles ? selectAgentTranslatableFiles(filesQuery.data ?? []) : [];
    const filePaths = new Set(files.map((file) => file.sourcePath));
    // Large changes join the whole-file jobs, in the languages where the file has changes to do.
    const largeUnits = new Map(
      changeUnits
        .filter((unit) => isLargeChange(unit.change) && filePaths.has(unit.sourcePath))
        .map((unit) => [unit.sourcePath, unit]),
    );
    return [
      ...changeUnits.filter((unit) => !largeUnits.has(unit.sourcePath)),
      ...files
        .map((file) => ({
          id: file.storedFileId,
          sourcePath: file.sourcePath,
          targetLocales: [
            ...wholeFileLocales,
            ...(largeUnits.get(file.sourcePath)?.targetLocales ?? []),
          ],
          file,
        }))
        .filter((unit) => unit.targetLocales.length > 0),
    ].filter((unit) => !startedUnitIds.has(unit.id));
  }, [changeUnits, filesQuery.data, needsFiles, startedUnitIds, wholeFileLocales]);
  const largeChangeCount = changeUnits.filter((unit) => isLargeChange(unit.change)).length;
  // A file can have a job for its changed strings and one for the rest of the languages.
  const fileCount = new Set(units.map((unit) => unit.sourcePath)).size;
  const failedMessage = intl.formatMessage(messages.translationFailed);

  const startRun = useBulkRun<"start">();
  const progress = startRun.progress;

  const jobInput = (unit: JobUnit) =>
    "change" in unit
      ? {
          type: "keys" as const,
          keysInput: {
            sourceLocale,
            targetLocales: unit.targetLocales,
            sourceVersionIds: unit.change.versionIds,
            ...(branch ? { branch } : {}),
          },
        }
      : {
          type: "file" as const,
          fileInput: {
            sourceFileId: unit.file.storedFileId,
            fileFormat: unit.file.fileFormat,
            sourceLocale,
            targetLocales: unit.targetLocales,
            ignoreTranslationMemory: true,
            ...(branch ? { branch } : {}),
          },
        };

  const createJob = async (unit: JobUnit) => {
    const input = jobInput(unit);
    const response = await apiClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post({
      param: { organizationSlug, projectId },
      json:
        input.type === "keys" && "change" in unit
          ? {
              ...input,
              kind: "translation",
              assignToAgent: true,
              title: intl.formatMessage(messages.changesJobTitle, {
                file: sourceFileName(unit.change.sourcePath),
              }),
              ...(model ? { model } : {}),
            }
          : { ...input, assignToAgent: true, ...(model ? { model } : {}) },
    });
    if (!response.ok) throw await readApiResponseError(response, failedMessage);
  };

  const start = async () => {
    const result = await startRun.run("start", {
      items: units,
      run: ([unit]) => createJob(unit),
      concurrency: CREATE_JOB_CONCURRENCY,
    });
    if (result.succeeded.length > 0) {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["project-overview-jobs", organizationSlug, projectId],
        }),
        queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: ["project-files", organizationSlug, projectId],
        }),
      ]);
    }
    const error = result.firstError instanceof Error ? result.firstError.message : failedMessage;
    toastBulkResult(intl, result, {
      success: (count) => intl.formatMessage(messages.translationStarted, { count }),
      partial: ({ succeeded, total }) =>
        intl.formatMessage(messages.translationPartial, { created: succeeded, total, error }),
      failure: () => error,
      stopped: ({ succeeded, total }) =>
        intl.formatMessage(messages.translationStopped, { created: succeeded, total }),
    });
    if (result.failed.length + result.skipped.length === 0) {
      onStarted();
      return;
    }
    // The dialog stays open on the jobs not made yet, so Start makes only those.
    setStartedUnitIds(
      (current) => new Set([...current, ...result.succeeded.map((unit) => unit.id)]),
    );
  };

  const filesValue = filesQuery.isLoading ? (
    <FormattedMessage {...messages.loadingFilesDialog} />
  ) : (
    <FormattedMessage {...messages.filesValue} values={{ count: fileCount }} />
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next || !startRun.isRunning) onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {targets.length === 1 ? (
              <FormattedMessage
                {...messages.translateTitleOne}
                values={{ language: formatLocaleDisplayName(intl, targets[0]!.locale) }}
              />
            ) : (
              <FormattedMessage
                {...messages.translateTitleMany}
                values={{ count: targets.length }}
              />
            )}
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.translateDescription} />
          </DialogDescription>
        </DialogHeader>

        <Rows spacing="2u">
          <FieldList
            fields={[
              {
                label: <FormattedMessage {...messages.fieldSource} />,
                value: <Language locale={sourceLocale} />,
              },
              ...(branch
                ? [{ label: <FormattedMessage {...messages.fieldBranch} />, value: branch }]
                : []),
              { label: <FormattedMessage {...messages.fieldFiles} />, value: filesValue },
              ...targets.map((target) => ({
                label: <Language locale={target.locale} />,
                value: (
                  <FormattedMessage {...messages.wordsValue} values={{ count: target.words }} />
                ),
              })),
              {
                label: <FormattedMessage {...messages.fieldTotal} />,
                value: <FormattedMessage {...messages.wordsValue} values={{ count: totalWords }} />,
              },
            ]}
          />
          {filesQuery.isError ? (
            <LoadError
              size="compact"
              title={filesQuery.error.message}
              onRetry={() => void filesQuery.refetch()}
            />
          ) : !filesQuery.isLoading && units.length === 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.noTranslatableFiles} />
            </Text>
          ) : null}
          {largeChangeCount > 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...messages.largeChangesNote}
                values={{ count: largeChangeCount }}
              />
            </Text>
          ) : null}
          {units.length > 0 ? (
            <JobModelField
              organizationSlug={organizationSlug}
              projectId={projectId}
              estimateJobs={units.map(jobInput)}
              value={model}
              onChange={setModel}
              disabled={startRun.isRunning}
            />
          ) : null}
          {progress && progress.total > 1 ? (
            <OperationProgress
              label={<FormattedMessage {...messages.startingJobs} />}
              {...progress}
              onStop={startRun.stop}
              isStopping={startRun.isStopping}
            />
          ) : null}
        </Rows>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={startRun.isRunning}
            onClick={() => (fromSelection ? onBack() : onOpenChange(false))}
          >
            <FormattedMessage {...(fromSelection ? messages.backToSelection : messages.cancel)} />
          </Button>
          <Button
            type="button"
            pending={startRun.isRunning}
            pendingLabel={<FormattedMessage {...messages.starting} />}
            // Until the files load, Start would leave out what is translated whole.
            disabled={
              units.length === 0 || targets.length === 0 || (needsFiles && !filesQuery.data)
            }
            onClick={() => void start()}
          >
            <FormattedMessage {...messages.startTranslation} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The workspace has run out of AI credits for the work the person picked. */
export function NoCreditsDialog({
  open,
  onOpenChange,
  organizationSlug,
  meter,
  targets,
  editorHref,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  meter: AiCreditMeter | null;
  targets: readonly TranslateTarget[];
  editorHref: string | null;
}) {
  const intl = useIntl();
  const words = targets.reduce((sum, target) => sum + target.words, 0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.noCreditsTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.noCreditsDescription} />
          </DialogDescription>
        </DialogHeader>
        <FieldList
          fields={[
            {
              label: <FormattedMessage {...messages.fieldAvailableCredit} />,
              value: (
                <FormattedMessage
                  {...messages.creditsValue}
                  values={{ count: meter?.remaining ?? 0 }}
                />
              ),
            },
            {
              label: <FormattedMessage {...messages.fieldSelectedWork} />,
              value: <FormattedMessage {...messages.wordsValue} values={{ count: words }} />,
            },
            {
              label: <FormattedMessage {...messages.fieldScope} />,
              value: intl.formatList(
                targets.map((target) => formatLocaleDisplayName(intl, target.locale)),
              ),
            },
          ]}
        />
        <DialogFooter>
          {editorHref ? (
            <Button render={<Link href={editorHref} />} variant="outline">
              <FormattedMessage {...messages.openEditor} />
            </Button>
          ) : null}
          <Button render={<Link href={buildPlanUsageHref(organizationSlug)} />}>
            <FormattedMessage {...messages.manageCredits} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Explains what a reconnect refreshes, then sends the person to the provider's sign-in. */
export function ReconnectTmsDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  project,
  providerKind,
  providerLabel,
  connectMethod,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  project: ProjectListRow;
  providerKind: TmsUserConnectProviderKind;
  providerLabel: string;
  connectMethod: "oauth" | "pat";
}) {
  const intl = useIntl();
  const values = { provider: providerLabel };
  const connect = useMutation({
    mutationFn: () =>
      startTmsUserOAuth({
        organizationSlug,
        providerKind,
        fallbackMessage: intl.formatMessage(messages.reconnectFailed),
      }),
    onSuccess: (url) => window.location.assign(url),
    onError: () => toast.error(intl.formatMessage(messages.reconnectFailed)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.reconnectTitle} values={values} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.reconnectDescription} values={values} />
          </DialogDescription>
        </DialogHeader>
        <FieldList
          fields={[
            { label: <FormattedMessage {...messages.fieldProject} />, value: project.name },
            {
              label: <FormattedMessage {...messages.fieldLastSync} />,
              value: project.lastSyncedAt
                ? intl.formatDate(project.lastSyncedAt, { dateStyle: "medium", timeStyle: "short" })
                : intl.formatMessage(messages.neverSynced),
            },
            {
              label: <FormattedMessage {...messages.fieldDataToRefresh} />,
              value: <FormattedMessage {...messages.dataToRefreshValue} />,
            },
          ]}
        />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          {connectMethod === "oauth" ? (
            <Button type="button" disabled={connect.isPending} onClick={() => connect.mutate()}>
              <FormattedMessage {...messages.continueToProvider} values={values} />
              <ArrowSquareOutIcon data-icon="inline-end" />
            </Button>
          ) : (
            <Button
              render={<Link href={buildProjectPath(organizationSlug, projectId, "settings")} />}
            >
              <FormattedMessage {...messages.continueToProvider} values={values} />
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
