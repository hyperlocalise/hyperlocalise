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
import { FileDropArea } from "@/components/ui/file-drop-area";
import { useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DownloadSimpleIcon, GlobeIcon, TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { TranslationMemoriesIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { StatusIcon } from "@/components/ui/status-panel";
import type { MemoryExportReviewStatus } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  MEMORY_IMPORT_ACCEPT,
  MEMORY_IMPORT_MAX_BYTES,
  MEMORY_IMPORT_MAX_MEGABYTES,
  memoryExportMetadataParam,
  type MemoryExportMetadataField,
  type MemoryInterchangeFormat,
} from "@/lib/memory/interchange-formats";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { tmImportAttemptsQueryKey } from "./tm-import-history";
import { buildTmEntryLocaleOptions } from "../store/tm-entry-list-state";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "./tm-entry-search";
import {
  DEFAULT_EXPORT_METADATA,
  TmExportFormatField,
  TmExportMetadataField,
  tmExportMetadataWarning,
} from "./tm-export-fields";
import { tmImportExportPanelMessages as messages } from "./tm-import-export-panel.messages";
import { useTmImport } from "./use-tm-import";

// Exports hold approved entries only.
const DEFAULT_EXPORT_REVIEW_STATUS: MemoryExportReviewStatus = "approved";
/** How many entries an export would hold now, for the whole memory or one locale pair. */
function useExportEstimate({
  organizationSlug,
  memoryId,
  reviewStatus,
  sourceLocale,
  targetLocale,
  enabled,
}: {
  organizationSlug: string;
  memoryId: string;
  reviewStatus: MemoryExportReviewStatus;
  sourceLocale?: string;
  targetLocale?: string;
  enabled: boolean;
}) {
  const { client, loading } = useGoSvcClient();
  return useQuery({
    // Under the entries key, so an entry change refreshes the estimate too.
    queryKey: [
      TM_ENTRY_SEARCH_QUERY_KEY,
      organizationSlug,
      memoryId,
      "export-estimate",
      reviewStatus,
      sourceLocale ?? null,
      targetLocale ?? null,
    ],
    enabled: enabled && !loading,
    queryFn: async ({ signal }) => {
      const page = await client.memory.entries.list(
        organizationSlug,
        memoryId,
        {
          limit: 1,
          ...(sourceLocale ? { sourceLocale } : {}),
          ...(targetLocale ? { targetLocale } : {}),
          ...(reviewStatus === "all" ? {} : { reviewStatus }),
        },
        { signal },
      );
      return page.total;
    },
  });
}

export function TmImportExportPanel({
  organizationSlug,
  memoryId,
  localeCoverage,
  canEdit,
  onImported,
  renderActions,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  canEdit: boolean;
  onImported: () => Promise<void> | void;
  renderActions?: (actions: { openImport: () => void; openExport: () => void }) => ReactNode;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { client: goSvcClient } = useGoSvcClient();
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<MemoryInterchangeFormat>("tmx");
  // The pair is kept while all locales are chosen, so going back to it brings it back.
  const [exportAllLocales, setExportAllLocales] = useState(true);
  const [exportSourceLocale, setExportSourceLocale] = useState(localeCoverage[0] ?? "en-US");
  const [exportTargetLocale, setExportTargetLocale] = useState(localeCoverage[1] ?? "fr-FR");
  const [exportReviewStatus, setExportReviewStatus] = useState<MemoryExportReviewStatus>(
    DEFAULT_EXPORT_REVIEW_STATUS,
  );
  const [exportMetadata, setExportMetadata] = useState<ReadonlySet<MemoryExportMetadataField>>(
    () => new Set(DEFAULT_EXPORT_METADATA),
  );

  // An XLIFF 2.0 file names one source and one target language.
  const exportPair =
    exportFormat === "xliff" || !exportAllLocales
      ? { sourceLocale: exportSourceLocale, targetLocale: exportTargetLocale }
      : null;
  const estimate = useExportEstimate({
    organizationSlug,
    memoryId,
    reviewStatus: exportReviewStatus,
    ...exportPair,
    enabled: exportOpen,
  });

  const exportLocales = buildTmEntryLocaleOptions({ localeCoverage, selected: exportSourceLocale });

  const startImport = useTmImport({
    organizationSlug,
    memoryId,
    onQueued: () => {
      setImportOpen(false);
      void onImported();
    },
  });

  const exportFailure = useFailureNotice();
  const exportMemory = useMutation({
    onMutate: exportFailure.clear,
    mutationFn: async () => {
      try {
        return await goSvcClient.memory.entries.createExport(organizationSlug, memoryId, {
          format: exportFormat,
          reviewStatus: exportReviewStatus,
          metadata: memoryExportMetadataParam(exportMetadata),
          ...exportPair,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.exportFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: ({ attemptId }) => {
      setExportOpen(false);
      void queryClient.invalidateQueries({
        queryKey: tmImportAttemptsQueryKey(organizationSlug, memoryId),
      });
      router.push(`/org/${organizationSlug}/translation-memories/${memoryId}/imports/${attemptId}`);
    },
    onError: (error) => exportFailure.show(intl.formatMessage(messages.exportFailed), error),
  });

  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      {renderActions ? (
        renderActions({
          openImport: () => setImportOpen(true),
          openExport: () => setExportOpen(true),
        })
      ) : canEdit ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={startImport.isPending}
          onClick={() => setImportOpen(true)}
        >
          <FormattedMessage {...messages.import} />
        </Button>
      ) : null}

      <Dialog
        open={canEdit && importOpen}
        onOpenChange={(open) => {
          if (startImport.isPending) return;
          setImportOpen(open);
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.importDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.importDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <Box display="grid" spacing="1.5u">
            <FileDropArea
              accept={MEMORY_IMPORT_ACCEPT}
              maxSize={MEMORY_IMPORT_MAX_BYTES}
              busy={startImport.isPending}
              title={
                startImport.isPending ? (
                  <FormattedMessage {...messages.preparingImport} />
                ) : undefined
              }
              hint={
                <FormattedMessage
                  {...messages.importFormats}
                  values={{ maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES }}
                />
              }
              onFiles={([file]) => {
                if (file) startImport.mutate({ file });
              }}
            />
          </Box>
        </DialogContent>
      </Dialog>
      {!renderActions ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setExportOpen(true)}>
          <FormattedMessage {...messages.exportTmx} />
        </Button>
      ) : null}

      <FormDialog
        open={exportOpen}
        onOpenChange={(open) => {
          exportFailure.clear();
          setExportOpen(open);
        }}
        failure={exportFailure.notice}
        title={<FormattedMessage {...messages.exportTitle} />}
        description={<FormattedMessage {...messages.exportDescription} />}
        submitLabel={<FormattedMessage {...messages.exportDownload} />}
        submitIcon={<DownloadSimpleIcon data-icon="inline-start" />}
        pending={exportMemory.isPending}
        warning={tmExportMetadataWarning(exportMetadata)}
        note={
          estimate.data === undefined ? (
            <FormattedMessage
              {...(estimate.isError
                ? messages.exportEstimateFailed
                : messages.exportEstimateLoading)}
            />
          ) : (
            <FormattedMessage {...messages.exportEstimate} values={{ count: estimate.data }} />
          )
        }
        onSubmit={() => exportMemory.mutate()}
      >
        <Box>
          <TmExportFormatField
            value={exportFormat}
            disabled={exportMemory.isPending}
            onValueChange={setExportFormat}
          />
          <OptionRow label={<FormattedMessage {...messages.exportLocalesLabel} />}>
            <LocaleMenu
              showCaret
              allowOther
              name={intl.formatMessage(messages.sourceLocaleLabel)}
              icon={<GlobeIcon />}
              value={exportPair?.sourceLocale ?? null}
              locales={exportLocales}
              all={
                exportFormat === "xliff"
                  ? undefined
                  : {
                      label: intl.formatMessage(messages.exportLocalesAll),
                      onSelect: () => setExportAllLocales(true),
                    }
              }
              disabled={exportMemory.isPending}
              onValueChange={(locale) => {
                setExportSourceLocale(locale);
                setExportAllLocales(false);
              }}
            />
            {exportPair ? (
              <>
                <Text tagName="span" size="inherit" tone="subtle">
                  <FormattedMessage {...messages.exportLocalesTo} />
                </Text>
                <LocaleMenu
                  showCaret
                  allowOther
                  name={intl.formatMessage(messages.targetLocaleLabel)}
                  icon={<TranslateIcon />}
                  value={exportPair.targetLocale}
                  locales={exportLocales}
                  disabled={exportMemory.isPending}
                  onValueChange={setExportTargetLocale}
                />
              </>
            ) : null}
          </OptionRow>
          <OptionRow label={<FormattedMessage {...messages.exportReviewStatusLabel} />}>
            <OptionSelect
              label={intl.formatMessage(messages.exportReviewStatusLabel)}
              value={exportReviewStatus}
              disabled={exportMemory.isPending}
              onValueChange={setExportReviewStatus}
              options={[
                {
                  value: "approved",
                  label: intl.formatMessage(messages.exportReviewStatusApproved),
                  icon: <StatusIcon status="passed" />,
                },
                {
                  value: "all",
                  label: intl.formatMessage(messages.exportReviewStatusAll),
                  icon: <TranslationMemoriesIcon className="size-4" aria-hidden />,
                },
              ]}
            />
          </OptionRow>
          <TmExportMetadataField
            value={exportMetadata}
            disabled={exportMemory.isPending}
            onValueChange={setExportMetadata}
          />
        </Box>
      </FormDialog>
    </Row>
  );
}
