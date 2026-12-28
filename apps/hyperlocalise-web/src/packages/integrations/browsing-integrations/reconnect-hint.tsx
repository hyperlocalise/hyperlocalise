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
"use client";

import { FormattedMessage } from "react-intl";

import { TypographyP } from "@/components/ui/typography";

import { reconnectHintMessages } from "./reconnect-hint.messages";

/** Says that a product stopped accepting the connection. */
export function ReconnectHint({ name }: { name: string }) {
  return (
    <TypographyP size="small" tone="subtle">
      <FormattedMessage {...reconnectHintMessages.reconnectHint} values={{ providerName: name }} />
    </TypographyP>
  );
}
