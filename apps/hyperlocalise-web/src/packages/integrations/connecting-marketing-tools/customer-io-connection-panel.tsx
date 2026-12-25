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
  CUSTOMER_IO_REGIONS,
  customerIoRegionOptionLabel,
  type CustomerIoRegion,
} from "@/lib/customer-io/constants";

import { customerIoConnectionPanelMessages as messages } from "./customer-io-connection-panel.messages";
import { KeyedConnectionRow, type KeyedConnectionProps } from "./pasting-keys/keyed-connection-row";
import { RegionField } from "./pasting-keys/region-field";

/** Connects Customer.io with an API key and the region of the account. */
export function CustomerIoConnectionPanel({
  savedRegion,
  onSave,
  ...props
}: KeyedConnectionProps & {
  /** Null while it is unknown. */
  savedRegion: CustomerIoRegion | null;
  /** `apiKey` is left out when only the region changed. Rejects with the reason. */
  onSave: (change: { apiKey?: string; region: CustomerIoRegion }) => Promise<void>;
}) {
  return (
    <KeyedConnectionRow<CustomerIoRegion>
      {...props}
      messages={messages}
      server={{
        saved: savedRegion,
        renderField: (field) => (
          <RegionField
            {...field}
            label={messages.regionLabel}
            hint={messages.regionHint}
            regions={CUSTOMER_IO_REGIONS}
            regionLabel={customerIoRegionOptionLabel}
          />
        ),
      }}
      onSave={async ({ apiKey, server: region }) => {
        if (region) await onSave({ region, ...(apiKey ? { apiKey } : {}) });
      }}
    />
  );
}
