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

import { formatPercentDone, percentOf } from "@/lib/primitives/percent-done";

import type { FileProgress } from "./file-progress";
import { fileProgressTextMessages as messages } from "./file-progress-text.messages";
import { formatFileSize } from "./format-file-size";

/** Whether the file is on its way, so that `FileProgressText` has something to say. */
export function isOnItsWay(progress: FileProgress | undefined): progress is FileProgress {
  return progress !== undefined && progress.state !== "picked" && progress.state !== "failed";
}

/**
 * What a `FileProgressIcon` shows, in words: "7.5 MB of 11 MB \u00b7 68%". It says nothing about a
 * file that was only picked or that failed. A failure belongs in `problem` of `FileRow`.
 */
export function FileProgressText({
  size: bytes,
  progress,
}: {
  size: number;
  progress: FileProgress;
}) {
  const intl = useIntl();
  const size = formatFileSize(intl, bytes);
  switch (progress.state) {
    case "waiting":
      return <FormattedMessage {...messages.waiting} values={{ size }} />;
    case "sending":
      return (
        <span className="tabular-nums">
          <FormattedMessage
            {...messages.sending}
            values={{
              sent: formatFileSize(intl, progress.sent * bytes),
              size,
              percent: formatPercentDone(intl, percentOf(progress.sent * bytes, bytes)),
            }}
          />
        </span>
      );
    case "finishing":
      return <FormattedMessage {...messages.finishing} values={{ size }} />;
    case "done":
      return <FormattedMessage {...messages.done} values={{ size }} />;
    case "picked":
    case "failed":
      return null;
  }
}
