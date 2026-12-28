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

import { HUBSPOT_PIPES_SLUG } from "@/lib/hubspot/constants";
import { HubspotConnectionPanel } from "@/packages/integrations/connecting-marketing-tools/hubspot-connection-panel";
import { hubspotConnectionPanelMessages as messages } from "@/packages/integrations/connecting-marketing-tools/hubspot-connection-panel.messages";

import {
  signInUrl,
  useServiceConnection,
  type ServiceConnectionPanelProps,
} from "./use-service-connection";
import { useSignInWindow } from "./use-sign-in-window";

export function WorkspaceHubspotConnectionPanel(props: ServiceConnectionPanelProps) {
  const intl = useIntl();
  const { panel, client, refresh } = useServiceConnection({
    ...props,
    provider: HUBSPOT_PIPES_SLUG,
    disconnectFailed: intl.formatMessage(messages.disconnectFailed),
  });
  const signIn = useSignInWindow(HUBSPOT_PIPES_SLUG, () => {
    void refresh().then(() => panel.onExpandedChange(true));
  });
  return (
    <HubspotConnectionPanel
      {...panel}
      onConnect={() =>
        signIn(() =>
          signInUrl(
            client,
            props.organizationSlug,
            HUBSPOT_PIPES_SLUG,
            intl.formatMessage(messages.authorizeUrlFailedToast),
          ),
        )
      }
    />
  );
}
