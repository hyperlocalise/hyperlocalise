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
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { MemoryExportReviewStatus } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  MEMORY_EXPORT_METADATA_FIELDS,
  MEMORY_IMPORT_ACCEPT,
  MEMORY_IMPORT_MAX_BYTES,
  MEMORY_IMPORT_MAX_MEGABYTES,
  MEMORY_INTERCHANGE_FORMATS,
  memoryExportMetadataParam,
  type MemoryExportMetadataField,
  type MemoryInterchangeFormat,
} from "@/lib/memory/interchange-formats";
import { Grid } from "@/components/ui/layout/grid";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { TmEntryLocaleField } from "./tm-entry-locale-field";
import { tmImportAttemptsQueryKey } from "./tm-import-history";
import { buildTmEntryLocaleOptions } from "../store/tm-entry-list-state";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "./tm-entry-search";
import { tmImportExportPanelMessages as messages } from "./tm-import-export-panel.messages";
import {
  DEFAULT_TM_IMPORT_OPTIONS,
  OptionToggle,
  TmImportOptionsFields,
} from "./tm-import-options";
import { useTmImport } from "./use-tm-import";

// Exports hold approved entries only.
const DEFAULT_EXPORT_REVIEW_STATUS: MemoryExportReviewStatus = "approved";
// What TMX exports held before the choice existed. Project names are left for the user to add.
const DEFAULT_EXPORT_METADATA: MemoryExportMetadataField[] = ["keys", "context", "author", "dates"];

const exportFormatMessages = {
  tmx: messages.exportFormatTmx,
  xliff: messages.exportFormatXliff,
  xlsx: messages.exportFormatXlsx,
  csv: messages.exportFormatCsv,
} satisfies Record<MemoryInterchangeFormat, unknown>;

const exportFormatNoteMessages = {
  tmx: messages.exportFormatTmxNote,
  xliff: messages.exportFormatXliffNote,
  xlsx: messages.exportFormatXlsxNote,
  csv: messages.exportFormatCsvNote,
} satisfies Record<MemoryInterchangeFormat, unknown>;

const exportMetadataMessages = {
  keys: messages.exportMetadataKeys,
  context: messages.exportMetadataContext,
  project: messages.exportMetadataProject,
  author: messages.exportMetadataAuthor,
  dates: messages.exportMetadataDates,
} satisfies Record<MemoryExportMetadataField, unknown>;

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

function ExportEstimate({
  query,
  message,
  values,
}: {
  query: { data?: number; isError: boolean };
  message: MessageDescriptor;
  values?: Record<string, string>;
}) {
  if (query.data !== undefined) {
    return (
      <Text tagName="span" size="inherit">
        <FormattedMessage {...message} values={{ ...values, count: query.data }} />
      </Text>
    );
  }
  return (
    <Text tagName="span" size="inherit">
      <FormattedMessage
        {...(query.isError ? messages.exportEstimateFailed : messages.exportEstimateLoading)}
      />
    </Text>
  );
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
  const [exportSourceLocale, setExportSourceLocale] = useState(localeCoverage[0] ?? "en-US");
  const [exportTargetLocale, setExportTargetLocale] = useState(localeCoverage[1] ?? "fr-FR");
  const [exportReviewStatus, setExportReviewStatus] = useState<MemoryExportReviewStatus>(
    DEFAULT_EXPORT_REVIEW_STATUS,
  );
  const [exportMetadata, setExportMetadata] = useState<ReadonlySet<MemoryExportMetadataField>>(
    () => new Set(DEFAULT_EXPORT_METADATA),
  );
  const [importOptions, setImportOptions] = useState(DEFAULT_TM_IMPORT_OPTIONS);

  const exportSource = exportSourceLocale.trim();
  const exportTarget = exportTargetLocale.trim();
  const hasExportPair = exportSource !== "" && exportTarget !== "";
  // An XLIFF 2.0 file names one source and one target language.
  const exportNeedsPair = exportFormat === "xliff";
  const pairEstimate = useExportEstimate({
    organizationSlug,
    memoryId,
    reviewStatus: exportReviewStatus,
    sourceLocale: exportSource,
    targetLocale: exportTarget,
    enabled: exportOpen && hasExportPair,
  });
  const allEstimate = useExportEstimate({
    organizationSlug,
    memoryId,
    reviewStatus: exportReviewStatus,
    enabled: exportOpen && !exportNeedsPair,
  });

  const startImport = useTmImport({
    organizationSlug,
    memoryId,
    onQueued: () => {
      setImportOpen(false);
      void onImported();
    },
  });

  const exportMemory = useMutation({
    mutationFn: async (input?: { sourceLocale: string; targetLocale: string }) => {
      try {
        return await goSvcClient.memory.entries.createExport(organizationSlug, memoryId, {
          format: exportFormat,
          reviewStatus: exportReviewStatus,
          metadata: memoryExportMetadataParam(exportMetadata),
          ...input,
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
    onError: (error) => toast.error(error.message),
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
            <TmImportOptionsFields
              value={importOptions}
              disabled={startImport.isPending}
              onValueChange={setImportOptions}
            />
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
                if (file) startImport.mutate({ file, ...importOptions });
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

      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.exportTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.exportDescription} />
            </DialogDescription>
          </DialogHeader>
          <Box display="grid" spacing="1u">
            <OptionToggle
              label={intl.formatMessage(messages.exportFormatLabel)}
              value={exportFormat}
              disabled={exportMemory.isPending}
              onValueChange={setExportFormat}
              options={MEMORY_INTERCHANGE_FORMATS.map((format) => ({
                value: format,
                label: intl.formatMessage(exportFormatMessages[format]),
              }))}
            />
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...exportFormatNoteMessages[exportFormat]} />
            </Text>
          </Box>
          <OptionToggle
            label={intl.formatMessage(messages.exportReviewStatusLabel)}
            value={exportReviewStatus}
            disabled={exportMemory.isPending}
            onValueChange={setExportReviewStatus}
            options={[
              {
                value: "approved",
                label: intl.formatMessage(messages.exportReviewStatusApproved),
              },
              { value: "all", label: intl.formatMessage(messages.exportReviewStatusAll) },
            ]}
          />
          <Grid columns={{ medium: 2, base: 1 }} spacing="1.5u">
            <TmEntryLocaleField
              label={intl.formatMessage(messages.sourceLocaleLabel)}
              value={exportSourceLocale}
              locales={buildTmEntryLocaleOptions({
                localeCoverage,
                selected: exportSourceLocale,
              })}
              onValueChange={setExportSourceLocale}
            />
            <TmEntryLocaleField
              label={intl.formatMessage(messages.targetLocaleLabel)}
              value={exportTargetLocale}
              locales={buildTmEntryLocaleOptions({
                localeCoverage,
                selected: exportTargetLocale,
              })}
              onValueChange={setExportTargetLocale}
            />
          </Grid>
          <fieldset className="grid gap-2" disabled={exportMemory.isPending}>
            <legend className="mb-2 text-sm font-medium text-foreground">
              <FormattedMessage {...messages.exportMetadataLabel} />
            </legend>
            <Row spacing="2u" spacingY="1u" wrap="wrap" constrainChildren={false} width="auto">
              {MEMORY_EXPORT_METADATA_FIELDS.map((field) => (
                <Row key={field} spacing="1u" alignY="center" width="auto">
                  <Checkbox
                    id={`tm-export-metadata-${field}`}
                    checked={exportMetadata.has(field)}
                    disabled={exportMemory.isPending}
                    onCheckedChange={(checked) =>
                      setExportMetadata((current) => {
                        const next = new Set(current);
                        if (checked === true) next.add(field);
                        else next.delete(field);
                        return next;
                      })
                    }
                  />
                  <Label htmlFor={`tm-export-metadata-${field}`} weight="regular">
                    <FormattedMessage {...exportMetadataMessages[field]} />
                  </Label>
                </Row>
              ))}
            </Row>
            {!exportMetadata.has("keys") || !exportMetadata.has("context") ? (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.exportMetadataIdentityNote} />
              </Text>
            ) : null}
          </fieldset>
          <Box display="grid" spacing="0.5u" textSize="small" textTone="subtle" role="status">
            {hasExportPair ? (
              <ExportEstimate
                query={pairEstimate}
                message={messages.exportEstimatePair}
                values={{ source: exportSource, target: exportTarget }}
              />
            ) : null}
            {!exportNeedsPair ? (
              <ExportEstimate query={allEstimate} message={messages.exportEstimateAll} />
            ) : null}
          </Box>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={exportNeedsPair || exportMemory.isPending}
              onClick={() => exportMemory.mutate(undefined)}
            >
              <DownloadSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.exportAll} />
            </Button>
            <Button
              type="button"
              disabled={!hasExportPair || exportMemory.isPending}
              onClick={() =>
                exportMemory.mutate({ sourceLocale: exportSource, targetLocale: exportTarget })
              }
            >
              <DownloadSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.exportPair} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Row>
  );
}
