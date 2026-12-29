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
import { FormattedMessage } from "react-intl";

import { FileDropArea } from "@/components/ui/file-drop-area";
import { FormDialog } from "@/components/ui/form-dialog";

import { capturesMessages as messages } from "./captures.messages";

/** Uploads a new version of one HTML preview or video. */
export function ReplaceCaptureDialog({
  name,
  isVideo,
  onReplace,
  onClose,
}: {
  name: string;
  isVideo: boolean;
  onReplace: (file: File) => void;
  onClose: () => void;
}) {
  return (
    <FormDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={<FormattedMessage {...messages.replaceTitle} values={{ name }} />}
      description={<FormattedMessage {...messages.replaceDescription} />}
      showDescription
      closeOnly={<FormattedMessage {...messages.cancel} />}
    >
      <FileDropArea
        accept={isVideo ? ".mp4,video/mp4" : ".zip,application/zip"}
        title={
          <FormattedMessage {...(isVideo ? messages.replaceVideoDrop : messages.replaceHtmlDrop)} />
        }
        hint={
          <FormattedMessage {...(isVideo ? messages.replaceVideoHint : messages.replaceHtmlHint)} />
        }
        onFiles={([file]) => {
          if (!file) return;
          onReplace(file);
          onClose();
        }}
      />
    </FormDialog>
  );
}
