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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OperationProgress } from "@/components/ui/operation-progress";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  MEMORY_INTERCHANGE_FORMATS,
  memoryExportMetadataParam,
  type MemoryInterchangeFormat,
} from "@/lib/memory/interchange-formats";

import type { TmEntryBulkTarget } from "./tm-entry-review";
import {
  DEFAULT_EXPORT_METADATA,
  TmExportFormatField,
  TmExportMetadataFields,
} from "./tm-export-fields";
import { exportTmSelection } from "./tm-export-selection";
import { tmExportSelectionDialogMessages as messages } from "./tm-export-selection-dialog.messages";
import { tmImportAttemptsQueryKey } from "./tm-import-history";

const FORMATS_FOR_MANY_PAIRS = MEMORY_INTERCHANGE_FORMATS.filter((format) => format !== "xliff");

export type TmExportSelection = {
  target: TmEntryBulkTarget;
  count: number;
  /** All entries have one source and one target locale, which an XLIFF file needs. */
  onePair: boolean;
};

/** Downloads the selected entries. The selection stays, so they can be deleted afterwards. */
export function TmExportSelectionDialog({
  organizationSlug,
  memoryId,
  selection,
  onClose,
}: {
  organizationSlug: string;
  memoryId: string;
  selection: TmExportSelection;
  onClose: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [format, setFormat] = useState<MemoryInterchangeFormat>("tmx");
  const [metadata, setMetadata] = useState(
    () => new Set(DEFAULT_EXPORT_METADATA) as ReadonlySet<(typeof DEFAULT_EXPORT_METADATA)[number]>,
  );
  const abortRef = useRef<AbortController | null>(null);

  const exportSelection = useMutation({
    mutationFn: () => {
      const controller = new AbortController();
      abortRef.current = controller;
      return exportTmSelection({
        client,
        organizationSlug,
        memoryId,
        target: selection.target,
        format,
        metadata: memoryExportMetadataParam(metadata),
        fallbackMessage: intl.formatMessage(messages.failed),
        signal: controller.signal,
      });
    },
    onSuccess: ({ count, ...file }) => {
      if (abortRef.current?.signal.aborted) return;
      saveGoSvcDownload(file, file.filename);
      toast.success(intl.formatMessage(messages.done, { count }));
      onClose();
    },
    onError: (error) => {
      if (!abortRef.current?.signal.aborted) toast.error(error.message);
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: tmImportAttemptsQueryKey(organizationSlug, memoryId),
      }),
  });
  const pending = exportSelection.isPending;
  const close = () => {
    abortRef.current?.abort();
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} values={{ count: selection.count }} />
          </DialogDescription>
        </DialogHeader>
        <TmExportFormatField
          value={format}
          formats={selection.onePair ? MEMORY_INTERCHANGE_FORMATS : FORMATS_FOR_MANY_PAIRS}
          notes={{ xliff: messages.xliffNote }}
          disabled={pending}
          onValueChange={setFormat}
        />
        <TmExportMetadataFields value={metadata} disabled={pending} onValueChange={setMetadata} />
        {pending ? (
          <OperationProgress
            label={<FormattedMessage {...messages.preparing} />}
            slowHint={<FormattedMessage {...messages.preparingHint} />}
          />
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button type="button" disabled={pending} onClick={() => exportSelection.mutate()}>
            <DownloadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.submit} values={{ count: selection.count }} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
