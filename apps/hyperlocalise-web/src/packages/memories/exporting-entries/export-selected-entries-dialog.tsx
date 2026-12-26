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
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OperationProgress } from "@/components/ui/operation-progress";
import { useAction } from "@/hooks/use-action";
import { MEMORY_INTERCHANGE_FORMATS } from "@/lib/memory/interchange-formats";

import {
  ExportFormatField,
  ExportMetadataField,
  exportMetadataWarning,
} from "./choosing-details/export-fields";
import { exportSelectedEntriesDialogMessages as messages } from "./export-selected-entries-dialog.messages";
import { DEFAULT_EXPORT_METADATA, type MemoryExportFile } from "./memory-export";

const FORMATS_FOR_MANY_PAIRS = MEMORY_INTERCHANGE_FORMATS.filter((format) => format !== "xliff");

/** Downloads the selected entries. The selection stays, so they can be deleted afterwards. */
export function ExportSelectedEntriesDialog({
  count,
  onePair,
  onExport,
  onClose,
}: {
  /** How many entries are selected. */
  count: number;
  /** All entries have one source and one target locale, which an XLIFF file needs. */
  onePair: boolean;
  /**
   * Makes and downloads the file. The signal is aborted when people close the dialog first. Reject
   * with an `Error` whose message says why there is no file.
   */
  onExport: (file: MemoryExportFile, signal: AbortSignal) => Promise<unknown>;
  onClose: () => void;
}) {
  const intl = useIntl();
  const [file, setFile] = useState<MemoryExportFile>({
    format: "tmx",
    metadata: new Set(DEFAULT_EXPORT_METADATA),
  });
  const abortRef = useRef<AbortController | null>(null);

  const failure = useFailureNotice();
  const exporting = useAction({
    onStart: failure.clear,
    run: (chosen: MemoryExportFile) => {
      const controller = new AbortController();
      abortRef.current = controller;
      return onExport(chosen, controller.signal);
    },
    onDone: () => {
      if (!abortRef.current?.signal.aborted) onClose();
    },
    onFail: (_, error) => {
      if (abortRef.current?.signal.aborted) return;
      failure.show(intl.formatMessage(messages.failed), error);
    },
  });
  const pending = exporting.isPending;
  const close = () => {
    abortRef.current?.abort();
    onClose();
  };

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} values={{ count }} />}
      submitLabel={<FormattedMessage {...messages.submit} values={{ count }} />}
      submitIcon={<DownloadSimpleIcon data-icon="inline-start" />}
      pending={pending}
      cancelWhilePending
      failure={failure.notice}
      warning={exportMetadataWarning(file.metadata)}
      onSubmit={() => exporting.start(file)}
    >
      <Box>
        <ExportFormatField
          value={file.format}
          formats={onePair ? MEMORY_INTERCHANGE_FORMATS : FORMATS_FOR_MANY_PAIRS}
          notes={{ xliff: messages.xliffNote }}
          disabled={pending}
          onValueChange={(format) => setFile({ ...file, format })}
        />
        <ExportMetadataField
          value={file.metadata}
          disabled={pending}
          onValueChange={(metadata) => setFile({ ...file, metadata })}
        />
      </Box>
      {pending ? (
        <OperationProgress
          label={<FormattedMessage {...messages.preparing} />}
          slowHint={<FormattedMessage {...messages.preparingHint} />}
        />
      ) : null}
    </FormDialog>
  );
}
