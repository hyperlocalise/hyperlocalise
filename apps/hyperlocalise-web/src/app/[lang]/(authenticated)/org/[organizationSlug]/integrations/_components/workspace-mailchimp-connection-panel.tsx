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

import { MAILCHIMP_PIPES_SLUG } from "@/lib/mailchimp/constants";
import { MailchimpConnectionPanel } from "@/packages/integrations/connecting-marketing-tools/mailchimp-connection-panel";
import { mailchimpConnectionPanelMessages as messages } from "@/packages/integrations/connecting-marketing-tools/mailchimp-connection-panel.messages";

import {
  signInUrl,
  useServiceConnection,
  type ServiceConnectionPanelProps,
} from "./use-service-connection";
import { useSignInWindow } from "./use-sign-in-window";

export function WorkspaceMailchimpConnectionPanel(props: ServiceConnectionPanelProps) {
  const intl = useIntl();
  const { panel, client, refresh } = useServiceConnection({
    ...props,
    provider: MAILCHIMP_PIPES_SLUG,
    disconnectFailed: intl.formatMessage(messages.disconnectFailed),
  });
  const signIn = useSignInWindow(MAILCHIMP_PIPES_SLUG, () => {
    void refresh().then(() => panel.onExpandedChange(true));
  });
  return (
    <MailchimpConnectionPanel
      {...panel}
      onConnect={() =>
        signIn(() =>
          signInUrl(
            client,
            props.organizationSlug,
            MAILCHIMP_PIPES_SLUG,
            intl.formatMessage(messages.authorizeUrlFailedToast),
          ),
        )
      }
    />
  );
}
