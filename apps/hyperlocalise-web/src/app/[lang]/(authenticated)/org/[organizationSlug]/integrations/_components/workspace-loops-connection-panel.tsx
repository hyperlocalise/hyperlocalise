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

import { LOOPS_PIPES_SLUG } from "@/lib/loops/constants";
import { LoopsConnectionPanel } from "@/packages/integrations/connecting-marketing-tools/loops-connection-panel";
import { loopsConnectionPanelMessages as messages } from "@/packages/integrations/connecting-marketing-tools/loops-connection-panel.messages";

import {
  useKeyedServiceConnection,
  type ServiceConnectionPanelProps,
} from "./use-service-connection";

export function WorkspaceLoopsConnectionPanel(props: ServiceConnectionPanelProps) {
  const intl = useIntl();
  const { panel, save } = useKeyedServiceConnection({
    ...props,
    provider: LOOPS_PIPES_SLUG,
    disconnectFailed: intl.formatMessage(messages.disconnectFailed),
    saveFailed: intl.formatMessage(messages.saveFailed),
  });
  return (
    <LoopsConnectionPanel
      {...panel}
      onSave={({ apiKey, ...rest }) => save({ ...rest, secret: apiKey })}
    />
  );
}
