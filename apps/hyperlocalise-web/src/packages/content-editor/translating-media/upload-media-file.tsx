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
import { useState, type ReactNode } from "react";
import { UploadSimpleIcon } from "@phosphor-icons/react";

import { FilePickerButton, FileRow } from "@/components/ui/file-drop-area";
import { Box } from "@/components/ui/layout/box";
import type { SentBytes } from "@/components/ui/upload-dropzone";
import { useFileProgress } from "@/hooks/use-file-progress";

/** Sends the image or video that replaces a string's translation. */
export type UploadMediaFile = (file: File, onSent?: SentBytes) => void | Promise<void>;

/**
 * A button for the row of actions under a translated image or video. While the file uploads, how far
 * it is goes on a line of its own below them. What went wrong is for the caller to show.
 */
export function UploadMediaButton({
  accept,
  disabled,
  onUpload,
  children,
}: {
  accept: string;
  disabled?: boolean;
  onUpload: UploadMediaFile;
  children: ReactNode;
}) {
  const { progress, track } = useFileProgress<File>();
  const [sending, setSending] = useState<File | null>(null);

  async function upload(file: File) {
    setSending(file);
    try {
      await track(file, async (onSent) => onUpload(file, onSent));
    } catch {
      // The string says why.
    } finally {
      setSending(null);
    }
  }

  return (
    <>
      <FilePickerButton
        accept={accept}
        size="xs"
        disabled={disabled || sending !== null}
        onFiles={([file]) => {
          if (file) void upload(file);
        }}
      >
        <UploadSimpleIcon aria-hidden data-icon="inline-start" />
        {children}
      </FilePickerButton>
      {sending ? (
        <Box width="full">
          <FileRow file={sending} progress={progress.get(sending)} />
        </Box>
      ) : null}
    </>
  );
}
