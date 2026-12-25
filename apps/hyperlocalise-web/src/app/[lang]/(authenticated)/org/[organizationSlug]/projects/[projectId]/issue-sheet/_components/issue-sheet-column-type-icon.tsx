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
import { ListIcon, TextAlignLeftIcon, TextTIcon, UserIcon } from "@phosphor-icons/react";

const ICONS = {
  text: TextTIcon,
  long_text: TextAlignLeftIcon,
  select: ListIcon,
  user: UserIcon,
  enrichment: TextAlignLeftIcon,
};

/** What a column of the queries holds, beside the name of its type. */
export function IssueSheetColumnTypeIcon({ type }: { type: string }) {
  const Icon = type in ICONS ? ICONS[type as keyof typeof ICONS] : null;
  return Icon ? <Icon aria-hidden className="size-3.5" /> : null;
}
