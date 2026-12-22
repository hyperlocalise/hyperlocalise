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
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DownloadSimpleIcon, UploadSimpleIcon } from "@phosphor-icons/react";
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
import type {
  MemoryExportReviewStatus,
  MemoryImportConflictMode,
  MemoryImportReviewStatus,
} from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  memoryImportFormatFromFilename,
  normalizeMemoryImportUploadBytes,
} from "@/lib/memory/decode-import-file";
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

import { TmEntryLocaleField } from "./tm-entry-locale-field";
import { tmImportAttemptsQueryKey } from "./tm-import-history";
import { buildTmEntryLocaleOptions } from "./tm-entry-list-state";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "./tm-entry-search";
import { tmImportExportPanelMessages as messages } from "./tm-import-export-panel.messages";

// Safe defaults: a file of unknown origin is reviewed before it is used, and it never
// replaces existing entries unless the user asks. Exports hold approved entries only.
const DEFAULT_IMPORT_REVIEW_STATUS: MemoryImportReviewStatus = "pending";
const DEFAULT_IMPORT_CONFLICT_MODE: MemoryImportConflictMode = "add";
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

function OptionToggle<Value extends string>({
  label,
  value,
  options,
  disabled,
  onValueChange,
}: {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  disabled?: boolean;
  onValueChange: (value: Value) => void;
}) {
  return (
    <div className="grid gap-2" role="group" aria-label={label}>
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant={value === option.value ? "default" : "outline"}
            aria-pressed={value === option.value}
            disabled={disabled}
            onClick={() => onValueChange(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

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
      <span>
        <FormattedMessage {...message} values={{ ...values, count: query.data }} />
      </span>
    );
  }
  return (
    <span>
      <FormattedMessage
        {...(query.isError ? messages.exportEstimateFailed : messages.exportEstimateLoading)}
      />
    </span>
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
  const fileInputRef = useRef<HTMLInputElement>(null);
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
  const [importReviewStatus, setImportReviewStatus] = useState<MemoryImportReviewStatus>(
    DEFAULT_IMPORT_REVIEW_STATUS,
  );
  const [importConflictMode, setImportConflictMode] = useState<MemoryImportConflictMode>(
    DEFAULT_IMPORT_CONFLICT_MODE,
  );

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

  // Lambda-backed import: upload the file to object storage, queue preview, then
  // navigate to the report page. The report polls until preview completes.
  const startImport = useMutation({
    mutationFn: async (file: File) => {
      const format = memoryImportFormatFromFilename(file.name);
      if (!format) {
        throw new Error(intl.formatMessage(messages.unsupportedImportFormat));
      }
      if (file.size <= 0 || file.size > MEMORY_IMPORT_MAX_BYTES) {
        throw new Error(
          intl.formatMessage(messages.importFileTooLarge, {
            maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES,
          }),
        );
      }
      // The Lambda parses stored bytes as UTF-8, so normalize encodings
      // (e.g. UTF-16 CSV or XML) before upload. Re-encoded CJK text can grow,
      // so re-check the limit against the bytes actually uploaded.
      const uploadBytes = normalizeMemoryImportUploadBytes(
        new Uint8Array(await file.arrayBuffer()),
        format,
      );
      if (uploadBytes.byteLength <= 0 || uploadBytes.byteLength > MEMORY_IMPORT_MAX_BYTES) {
        throw new Error(
          intl.formatMessage(messages.importFileTooLarge, {
            maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES,
          }),
        );
      }
      let upload;
      try {
        upload = await goSvcClient.memory.entries.createImportUpload(organizationSlug, memoryId, {
          format,
          sourceFilename: file.name,
          contentType: file.type || "application/octet-stream",
          byteSize: uploadBytes.byteLength,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.importFailed)), {
          cause: error,
        });
      }
      const headers = new Headers();
      for (const [name, values] of Object.entries(upload.upload.headers)) {
        headers.set(name, values.join(","));
      }
      // Fail the upload session if the PUT or the queue request fails, so a
      // stale upload_pending attempt does not linger in import history.
      const cancelUploadSession = () => {
        void goSvcClient.memory.entries
          .cancelImport(organizationSlug, memoryId, { attemptId: upload.attemptId })
          .catch(() => undefined);
      };
      const uploaded = await fetch(upload.upload.url, {
        method: upload.upload.method,
        headers,
        // BodyInit takes ArrayBuffer but not Uint8Array under this TS DOM lib.
        body: uploadBytes.slice().buffer,
      }).catch((error: unknown) => {
        cancelUploadSession();
        throw error;
      });
      if (!uploaded.ok) {
        cancelUploadSession();
        throw new Error(intl.formatMessage(messages.uploadFailed));
      }
      try {
        // The preview counts what these options would do; applying it keeps them.
        return await goSvcClient.memory.entries.queueImport(organizationSlug, memoryId, {
          attemptId: upload.attemptId,
          mode: "preview",
          reviewStatus: importReviewStatus,
          conflictMode: importConflictMode,
        });
      } catch (error) {
        cancelUploadSession();
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.importFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: (queued) => {
      setImportOpen(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      void queryClient.invalidateQueries({
        queryKey: tmImportAttemptsQueryKey(organizationSlug, memoryId),
      });
      void onImported();
      router.push(
        `/org/${organizationSlug}/translation-memories/${memoryId}/imports/${queued.attemptId}`,
      );
    },
    onError: (error) => toast.error(error.message),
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
    <div className="flex flex-wrap items-center gap-2">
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
          if (!open && fileInputRef.current) fileInputRef.current.value = "";
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.importDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.importDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <OptionToggle
              label={intl.formatMessage(messages.importReviewStatusLabel)}
              value={importReviewStatus}
              disabled={startImport.isPending}
              onValueChange={setImportReviewStatus}
              options={[
                {
                  value: "pending",
                  label: intl.formatMessage(messages.importReviewStatusPending),
                },
                {
                  value: "approved",
                  label: intl.formatMessage(messages.importReviewStatusApproved),
                },
              ]}
            />
            <OptionToggle
              label={intl.formatMessage(messages.importConflictModeLabel)}
              value={importConflictMode}
              disabled={startImport.isPending}
              onValueChange={setImportConflictMode}
              options={[
                { value: "add", label: intl.formatMessage(messages.importConflictModeAdd) },
                {
                  value: "overwrite",
                  label: intl.formatMessage(messages.importConflictModeOverwrite),
                },
              ]}
            />
            <input
              ref={fileInputRef}
              id="translation-memory-file-import"
              type="file"
              accept={MEMORY_IMPORT_ACCEPT}
              className="sr-only"
              aria-label={intl.formatMessage(messages.importLabel)}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file && !startImport.isPending) startImport.mutate(file);
                event.currentTarget.value = "";
              }}
            />
            <label
              htmlFor="translation-memory-file-import"
              className="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 px-6 py-8 text-center transition-colors hover:bg-muted/40 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
              aria-busy={startImport.isPending}
            >
              {startImport.isPending ? (
                <span className="size-5 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
              ) : (
                <UploadSimpleIcon className="size-5" />
              )}
              <span className="text-sm font-medium text-foreground">
                {startImport.isPending ? (
                  <FormattedMessage {...messages.preparingImport} />
                ) : (
                  <FormattedMessage {...messages.selectImportFile} />
                )}
              </span>
              <span className="text-xs text-muted-foreground">
                <FormattedMessage
                  {...messages.importFormats}
                  values={{ maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES }}
                />
              </span>
            </label>
          </div>
        </DialogContent>
      </Dialog>
      {!renderActions ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setExportOpen(true)}>
          <FormattedMessage {...messages.exportTmx} />
        </Button>
      ) : null}

      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.exportTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.exportDescription} />
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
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
            <p className="text-xs text-muted-foreground">
              <FormattedMessage {...exportFormatNoteMessages[exportFormat]} />
            </p>
          </div>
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
          <div className="grid gap-3 md:grid-cols-2">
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
          </div>
          <fieldset className="grid gap-2" disabled={exportMemory.isPending}>
            <legend className="mb-2 text-sm font-medium text-foreground">
              <FormattedMessage {...messages.exportMetadataLabel} />
            </legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {MEMORY_EXPORT_METADATA_FIELDS.map((field) => (
                <div key={field} className="flex items-center gap-2">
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
                  <Label htmlFor={`tm-export-metadata-${field}`} className="text-sm font-normal">
                    <FormattedMessage {...exportMetadataMessages[field]} />
                  </Label>
                </div>
              ))}
            </div>
            {!exportMetadata.has("keys") || !exportMetadata.has("context") ? (
              <p className="text-xs text-muted-foreground">
                <FormattedMessage {...messages.exportMetadataIdentityNote} />
              </p>
            ) : null}
          </fieldset>
          <div className="grid gap-1 text-sm text-muted-foreground" role="status">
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
          </div>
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
    </div>
  );
}
