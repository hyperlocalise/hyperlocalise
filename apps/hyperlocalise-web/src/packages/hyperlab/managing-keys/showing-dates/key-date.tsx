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
import { keyWordsMessages } from "../key-words.messages";
import { RelativeTime } from "@/components/ui/relative-time";

export function KeyDate({ value }: { value: string | null }) {
  return (
    <RelativeTime value={value} fallback={<FormattedMessage {...keyWordsMessages.neverUsed} />} />
  );
}
