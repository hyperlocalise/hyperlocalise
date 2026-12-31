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

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import {
  INTERCOM_PIPES_SLUG,
  intercomRestEndpointLabel,
  isIntercomRestEndpoint,
} from "@/lib/intercom/constants";
import { IntercomConnectionPanel } from "@/packages/integrations/connecting-marketing-tools/intercom-connection-panel";
import { intercomConnectionPanelMessages as messages } from "@/packages/integrations/connecting-marketing-tools/intercom-connection-panel.messages";

import {
  signInUrl,
  useServiceConnection,
  type ServiceConnectionPanelProps,
} from "./use-service-connection";

export function WorkspaceIntercomConnectionPanel(props: ServiceConnectionPanelProps) {
  const { organizationSlug } = props;
  const intl = useIntl();
  const { panel, client, isReady } = useServiceConnection({
    ...props,
    provider: INTERCOM_PIPES_SLUG,
    disconnectFailed: intl.formatMessage(messages.disconnectFailed),
  });
  const details = useQuery({
    queryKey: ["intercom-help-centers", organizationSlug],
    enabled: panel.expanded && panel.connection.isConnected && isReady,
    queryFn: async ({ signal }) => {
      try {
        const body = await client.cms.listIntercomHelpCenters(organizationSlug, { signal });
        return {
          region: isIntercomRestEndpoint(body.restEndpoint)
            ? intercomRestEndpointLabel(body.restEndpoint)
            : null,
          helpCenters: body.helpCenters,
        };
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.helpCentersFailed)));
      }
    },
  });
  return (
    <IntercomConnectionPanel
      {...panel}
      details={details}
      automationsLink={<OrgNavLink href={buildAutomationsPath(organizationSlug)} />}
      onConnect={async () => {
        window.location.href = await signInUrl(
          client,
          organizationSlug,
          INTERCOM_PIPES_SLUG,
          intl.formatMessage(messages.authorizeUrlFailedToast),
        );
      }}
    />
  );
}
