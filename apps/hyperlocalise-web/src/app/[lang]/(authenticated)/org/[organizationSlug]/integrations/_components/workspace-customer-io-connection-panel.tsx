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

import { useIntl } from "react-intl";

import { CUSTOMER_IO_PIPES_SLUG, isCustomerIoRegion } from "@/lib/customer-io/constants";
import { CustomerIoConnectionPanel } from "@/packages/integrations/connecting-marketing-tools/customer-io-connection-panel";
import { customerIoConnectionPanelMessages as messages } from "@/packages/integrations/connecting-marketing-tools/customer-io-connection-panel.messages";

import {
  useKeyedServiceConnection,
  type ServiceConnectionPanelProps,
} from "./use-service-connection";

export function WorkspaceCustomerIoConnectionPanel(props: ServiceConnectionPanelProps) {
  const intl = useIntl();
  const { panel, savedSetting, save } = useKeyedServiceConnection({
    ...props,
    provider: CUSTOMER_IO_PIPES_SLUG,
    disconnectFailed: intl.formatMessage(messages.disconnectFailed),
    saveFailed: intl.formatMessage(messages.saveFailed),
    setting: {
      name: "region",
      is: isCustomerIoRegion,
      loadFailed: intl.formatMessage(messages.loadFailed),
    },
  });
  return (
    <CustomerIoConnectionPanel
      {...panel}
      savedRegion={savedSetting}
      onSave={({ apiKey, ...rest }) => save({ ...rest, secret: apiKey })}
    />
  );
}
