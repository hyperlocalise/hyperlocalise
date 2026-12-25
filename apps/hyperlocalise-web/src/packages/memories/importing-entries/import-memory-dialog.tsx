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
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { FileDropArea } from "@/components/ui/file-drop-area";
import { FormDialog } from "@/components/ui/form-dialog";
import { useAction } from "@/hooks/use-action";
import {
  MEMORY_IMPORT_ACCEPT,
  MEMORY_IMPORT_MAX_BYTES,
  MEMORY_IMPORT_MAX_MEGABYTES,
} from "@/lib/memory/interchange-formats";

import { importMemoryDialogMessages as messages } from "./import-memory-dialog.messages";

/** Takes a file for a memory. People choose its languages and review the changes after that. */
export function ImportMemoryDialog({
  open,
  onImport,
  onClose,
}: {
  open: boolean;
  /** Uploads the file. Reject with an `Error` whose message says why it did not work. */
  onImport: (file: File) => Promise<unknown>;
  onClose: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const uploading = useAction({
    onStart: failure.clear,
    run: onImport,
    onDone: onClose,
    onFail: (_, error) => failure.show(intl.formatMessage(messages.importFailed), error),
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (uploading.isPending) return;
        failure.clear();
        if (!nextOpen) onClose();
      }}
      title={<FormattedMessage {...messages.importDialogTitle} />}
      description={<FormattedMessage {...messages.importDialogDescription} />}
      failure={failure.notice}
      note={<FormattedMessage {...messages.importNote} />}
      closeOnly={<FormattedMessage {...messages.importCancel} />}
    >
      <FileDropArea
        accept={MEMORY_IMPORT_ACCEPT}
        maxSize={MEMORY_IMPORT_MAX_BYTES}
        busy={uploading.isPending}
        title={uploading.isPending ? <FormattedMessage {...messages.preparingImport} /> : undefined}
        hint={
          <FormattedMessage
            {...messages.importFormats}
            values={{ maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES }}
          />
        }
        onFiles={([file]) => {
          if (file) uploading.start(file);
        }}
      />
    </FormDialog>
  );
}
