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

import {
  ITERABLE_REGIONS,
  iterableRegionOptionLabel,
  type IterableRegion,
} from "@/lib/iterable/constants";

import { iterableConnectionPanelMessages as messages } from "./iterable-connection-panel.messages";
import { KeyedConnectionRow, type KeyedConnectionProps } from "./pasting-keys/keyed-connection-row";
import { RegionField } from "./pasting-keys/region-field";

/** Connects Iterable with an API key and the region of the account. */
export function IterableConnectionPanel({
  savedRegion,
  onSave,
  ...props
}: KeyedConnectionProps & {
  /** Null while it is unknown. */
  savedRegion: IterableRegion | null;
  /** `apiKey` is left out when only the region changed. Rejects with the reason. */
  onSave: (change: { apiKey?: string; region: IterableRegion }) => Promise<void>;
}) {
  return (
    <KeyedConnectionRow<IterableRegion>
      {...props}
      messages={messages}
      server={{
        saved: savedRegion,
        renderField: (field) => (
          <RegionField
            {...field}
            label={messages.regionLabel}
            hint={messages.regionHint}
            regions={ITERABLE_REGIONS}
            regionLabel={iterableRegionOptionLabel}
          />
        ),
      }}
      onSave={async ({ apiKey, server: region }) => {
        if (region) await onSave({ region, ...(apiKey ? { apiKey } : {}) });
      }}
    />
  );
}
