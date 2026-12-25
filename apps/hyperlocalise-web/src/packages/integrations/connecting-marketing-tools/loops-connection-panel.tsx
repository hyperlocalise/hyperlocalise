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

import { loopsConnectionPanelMessages as messages } from "./loops-connection-panel.messages";
import { KeyedConnectionRow, type KeyedConnectionProps } from "./pasting-keys/keyed-connection-row";

/** Connects Loops with an API key. */
export function LoopsConnectionPanel({
  onSave,
  ...props
}: KeyedConnectionProps & {
  /** Rejects with the reason. */
  onSave: (change: { apiKey: string }) => Promise<void>;
}) {
  return (
    <KeyedConnectionRow
      {...props}
      messages={messages}
      onSave={async ({ apiKey }) => {
        if (apiKey) await onSave({ apiKey });
      }}
    />
  );
}
