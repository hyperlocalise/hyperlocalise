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
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { FILE_KIND_STYLES, fileKindOf } from "./file-kind";
import { fileKindMessages } from "./file-kind.messages";

export type FileKindIconProps = {
  /** The file's name or path. */
  path: string;
  /** What a translation platform calls the format, for a file whose name doesn't say. */
  format?: string | null;
  /** `small` is 16px, `medium` 20px, `large` 32px. */
  size?: "small" | "medium" | "large";
  /** The text beside it already names the kind. */
  decorative?: boolean;
};

/**
 * What a file is, as a colored tile: app text, a document, a PDF, slides, a spreadsheet, a web
 * page, subtitles, an image or a video. Put it in front of the file's name. The file tree draws the
 * same tiles.
 */
export function FileKindIcon({
  path,
  format,
  size = "medium",
  decorative = false,
}: FileKindIconProps) {
  const intl = useIntl();
  const kind = fileKindOf(path, format);
  const { color, background, glyph } = FILE_KIND_STYLES[kind];
  return (
    <svg
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": intl.formatMessage(fileKindMessages[kind]) })}
      data-slot="file-kind-icon"
      data-kind={kind}
      viewBox="0 0 20 20"
      className={cn(
        "shrink-0",
        size === "small" ? "size-4" : size === "medium" ? "size-5" : "size-8",
      )}
    >
      <rect width="20" height="20" rx="5" fill={background} />
      <path transform="translate(2.8 2.8) scale(.0563)" fill={color} d={glyph} />
    </svg>
  );
}
