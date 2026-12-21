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

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { startTmsUserOAuth } from "@/components/app-shell/tms-user-connect-button";
import { JobModelField } from "@/components/model-picker/model-picker";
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
import { Text } from "@/components/ui/typography";
import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import type { AiCreditMeter } from "@/lib/billing/plan-usage";
import { buildPlanUsageHref } from "@/lib/billing/plan-usage";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type { TmsUserConnectProviderKind } from "@/lib/providers/credentials/tms-user-connection-shared";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";

import type { ProjectListRow } from "../../_components/project-list";

import { projectOverviewPanelsMessages as messages } from "./project-overview-panels.messages";
import { FieldList } from "./project-overview-sheets";
import { queueAgentTranslationJobs, selectAgentTranslatableFiles } from "./agent-translation-jobs";
import { useProjectFiles } from "./use-project-overview-data";

export type TranslateTarget = { locale: string; words: number };

/**
 * Confirms agent translation for one language, all of them, or a selection. One job per
 * source file covers every chosen language.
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
  onBack: () => void;
  onStarted: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [model, setModel] = useState<ModelChoice | null>(null);
  useEffect(() => {
    if (open) setModel(null);
  }, [open]);
  const filesQuery = useProjectFiles(organizationSlug, projectId, { enabled: open, branch });
  const files = useMemo(
    () => selectAgentTranslatableFiles(filesQuery.data ?? []),
    [filesQuery.data],
  );
  const totalWords = targets.reduce((sum, target) => sum + target.words, 0);
  const targetLocales = targets.map((target) => target.locale);
  const failedMessage = intl.formatMessage(messages.translationFailed);

  const start = useMutation({
    mutationFn: () =>
      queueAgentTranslationJobs(
        files,
        async (file) => {
          const response = await apiClient.api.orgs[":organizationSlug"].projects[
            ":projectId"
          ].jobs.$post({
            param: { organizationSlug, projectId },
            json: {
              type: "file",
              assignToAgent: true,
              ...(model ? { model } : {}),
              fileInput: {
                sourceFileId: file.storedFileId,
                fileFormat: file.fileFormat,
                sourceLocale,
                targetLocales,
                ignoreTranslationMemory: true,
                ...(branch ? { branch } : {}),
              },
            },
          });
          if (!response.ok) {
            const failure = await readApiResponseError(response, failedMessage);
            return { ok: false, message: failure.message };
          }
          return { ok: true };
        },
        failedMessage,
      ),
    onSuccess: async ({ createdCount, totalCount, errorMessage }) => {
      if (createdCount > 0) {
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
      if (createdCount === 0) {
        toast.error(errorMessage ?? failedMessage);
        return;
      }
      if (errorMessage) {
        toast.warning(
          intl.formatMessage(messages.translationPartial, {
            created: createdCount,
            total: totalCount,
            error: errorMessage,
          }),
        );
      } else {
        toast.success(intl.formatMessage(messages.translationStarted, { count: createdCount }));
      }
      onStarted();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : failedMessage),
  });

  const filesValue = filesQuery.isLoading ? (
    <FormattedMessage {...messages.loadingFilesDialog} />
  ) : (
    <FormattedMessage {...messages.filesValue} values={{ count: files.length }} />
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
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
            <Text size="small" tone="critical">
              {filesQuery.error.message}
            </Text>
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
              disabled={start.isPending}
            />
          ) : null}
        </Rows>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => (fromSelection ? onBack() : onOpenChange(false))}
          >
            <FormattedMessage {...(fromSelection ? messages.backToSelection : messages.cancel)} />
          </Button>
          <Button
            type="button"
            disabled={start.isPending || files.length === 0 || targets.length === 0}
            onClick={() => start.mutate()}
          >
            <FormattedMessage
              {...(start.isPending ? messages.starting : messages.startTranslation)}
            />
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
      <DialogContent className="sm:max-w-md">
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
            <Button nativeButton={false} render={<Link href={editorHref} />} variant="outline">
              <FormattedMessage {...messages.openEditor} />
            </Button>
          ) : null}
          <Button
            nativeButton={false}
            render={<Link href={buildPlanUsageHref(organizationSlug)} />}
          >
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
      <DialogContent className="sm:max-w-md">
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
              nativeButton={false}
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
