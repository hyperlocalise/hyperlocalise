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
import { JobModelField } from "@/components/model-picker/model-picker";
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

export type TranslateTarget = { locale: string; words: number };

/** One job to create: a whole source file, or only the strings that changed in it. */
type JobUnit =
  | { id: string; file: AgentTranslatableFile }
  | { id: string; change: ProjectSourceChangesFile };

/** The changed files the agent has something to translate in, in any of the languages. */
function changedFileUnits(
  changes: ProjectSourceChanges,
  targetLocales: readonly string[],
): JobUnit[] {
  return changes.files
    .filter(
      (change) =>
        inferSupportedTranslationFileFormat(change.sourcePath) &&
        change.untranslatedLocales.some((locale) => targetLocales.includes(locale)),
    )
    .map((change) => ({ id: change.sourcePath, change }));
}

/**
 * Confirms agent translation for one language, all of them, or a selection. One job per
 * source file covers every chosen language. With `changes`, the jobs hold only the strings the
 * last content sync or upload added or changed.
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
  changes?: ProjectSourceChanges | null;
  onBack: () => void;
  onStarted: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [model, setModel] = useState<ModelChoice | null>(null);
  // Files whose job started before another one failed or the person stopped.
  const [startedFileIds, setStartedFileIds] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!open) return;
    setModel(null);
    setStartedFileIds(new Set());
  }, [open]);
  const filesQuery = useProjectFiles(organizationSlug, projectId, {
    enabled: open && !changes,
    branch,
  });
  const totalWords = targets.reduce((sum, target) => sum + target.words, 0);
  const targetLocales = useMemo(() => targets.map((target) => target.locale), [targets]);
  const files = useMemo(
    () =>
      (changes
        ? changedFileUnits(changes, targetLocales)
        : selectAgentTranslatableFiles(filesQuery.data ?? []).map((file): JobUnit => ({
            id: file.storedFileId,
            file,
          }))
      ).filter((unit) => !startedFileIds.has(unit.id)),
    [changes, filesQuery.data, startedFileIds, targetLocales],
  );
  const failedMessage = intl.formatMessage(messages.translationFailed);

  const startRun = useBulkRun<"start">();
  const progress = startRun.progress;

  const createJob = async (unit: JobUnit) => {
    const response = await apiClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post({
      param: { organizationSlug, projectId },
      json:
        "change" in unit
          ? {
              type: "keys",
              kind: "translation",
              assignToAgent: true,
              title: intl.formatMessage(messages.changesJobTitle, {
                file: sourceFileName(unit.change.sourcePath),
              }),
              ...(model ? { model } : {}),
              keysInput: {
                sourceLocale,
                targetLocales: targetLocales.filter((locale) =>
                  unit.change.untranslatedLocales.includes(locale),
                ),
                sourceVersionIds: unit.change.versionIds,
                ...(branch ? { branch } : {}),
              },
            }
          : {
              type: "file",
              assignToAgent: true,
              ...(model ? { model } : {}),
              fileInput: {
                sourceFileId: unit.file.storedFileId,
                fileFormat: unit.file.fileFormat,
                sourceLocale,
                targetLocales,
                ignoreTranslationMemory: true,
                ...(branch ? { branch } : {}),
              },
            },
    });
    if (!response.ok) throw await readApiResponseError(response, failedMessage);
  };

  const start = async () => {
    const result = await startRun.run("start", {
      items: files,
      run: ([file]) => createJob(file),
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
    // The dialog stays open on the files without a job, so Start makes only theirs.
    setStartedFileIds(
      (current) => new Set([...current, ...result.succeeded.map((unit) => unit.id)]),
    );
  };

  const filesValue = filesQuery.isLoading ? (
    <FormattedMessage {...messages.loadingFilesDialog} />
  ) : (
    <FormattedMessage {...messages.filesValue} values={{ count: files.length }} />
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
                value: formatLocaleDisplayName(intl, sourceLocale),
              },
              ...(branch
                ? [{ label: <FormattedMessage {...messages.fieldBranch} />, value: branch }]
                : []),
              { label: <FormattedMessage {...messages.fieldFiles} />, value: filesValue },
              ...targets.map((target) => ({
                label: formatLocaleDisplayName(intl, target.locale),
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
          ) : !filesQuery.isLoading && files.length === 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.noTranslatableFiles} />
            </Text>
          ) : null}
          {files.length > 0 ? (
            <JobModelField
              organizationSlug={organizationSlug}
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
            disabled={files.length === 0 || targets.length === 0}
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
