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

import { BRAZE_PIPES_SLUG, isBrazeRestEndpoint } from "@/lib/braze/constants";
import { BrazeConnectionPanel } from "@/packages/integrations/connecting-marketing-tools/braze-connection-panel";
import { brazeConnectionPanelMessages as messages } from "@/packages/integrations/connecting-marketing-tools/braze-connection-panel.messages";

import {
  useKeyedServiceConnection,
  type ServiceConnectionPanelProps,
} from "./use-service-connection";

export function WorkspaceBrazeConnectionPanel(props: ServiceConnectionPanelProps) {
  const intl = useIntl();
  const { panel, savedSetting, save } = useKeyedServiceConnection({
    ...props,
    provider: BRAZE_PIPES_SLUG,
    disconnectFailed: intl.formatMessage(messages.disconnectFailed),
    saveFailed: intl.formatMessage(messages.saveFailed),
    setting: {
      name: "restEndpoint",
      is: isBrazeRestEndpoint,
      loadFailed: intl.formatMessage(messages.loadFailed),
    },
  });
  return (
    <BrazeConnectionPanel
      {...panel}
      savedEndpoint={savedSetting}
      onSave={({ apiKey, ...rest }) => save({ ...rest, secret: apiKey })}
    />
  );
}
