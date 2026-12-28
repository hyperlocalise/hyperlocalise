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
import type { IntlShape } from "react-intl";

import { formatFileSizeMessages as messages } from "./format-file-size.messages";

const UNITS = [messages.unitB, messages.unitKB, messages.unitMB, messages.unitGB] as const;

/** Formats a file size for people, such as `1.5 MB`. One KB is 1,024 bytes. */
export function formatFileSize(intl: IntlShape, bytes: number) {
  // Part of a small file can be less than one byte.
  if (bytes < 1) return intl.formatMessage(messages.zeroBytes);
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
  return intl.formatMessage(messages.byteSize, {
    value: Number((bytes / 1024 ** unitIndex).toFixed(1)),
    unit: intl.formatMessage(UNITS[unitIndex]!),
  });
}
