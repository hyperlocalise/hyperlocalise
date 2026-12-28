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

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { apiClient } from "@/lib/api-client-instance";
import { resolveContentfulIntegrationConfig } from "@/lib/integrations/workspace-integrations";
import {
  ContentfulConnectionPanel,
  type ContentfulConnectionForm,
} from "@/packages/integrations/connecting-content-systems/contentful-connection-panel";
import { contentfulConnectionPanelMessages as messages } from "@/packages/integrations/connecting-content-systems/contentful-connection-panel.messages";

import { useAccountSyncs } from "./use-account-syncs";
import { integrationsPageContentMessages } from "./integrations-page-content.messages";
import { readApiFailure } from "./read-api-failure";

const connectionsApi = apiClient.api.orgs[":organizationSlug"]["contentful-connections"];
const DEFAULT_ENVIRONMENT = "master";

export function WorkspaceContentfulConnectionPanel({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const syncs = useAccountSyncs(organizationSlug, "contentful");
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { name, detail, logo } = resolveContentfulIntegrationConfig(intl);
  const emptyForm: ContentfulConnectionForm = {
    displayName: intl.formatMessage(
      integrationsPageContentMessages.contentfulHelpCenterDefaultName,
    ),
    spaceId: "",
    environmentId: DEFAULT_ENVIRONMENT,
    contentTypeIds: [],
    accessToken: "",
  };
  const [expanded, setExpanded] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [webhookSecret, setWebhookSecret] = useState("");
  const queryKey = ["contentful-connections", organizationSlug];
  const connectionsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await connectionsApi.$get({ param: { organizationSlug } });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.fetchConnectionsFailed));
      }
      return (await response.json()).contentfulConnections;
    },
  });
  const connection = connectionsQuery.data?.[0] ?? null;
  const spaceId = form.spaceId.trim();
  const environmentId = form.environmentId.trim() || DEFAULT_ENVIRONMENT;
  const accessToken = form.accessToken.trim();

  const contentTypesQuery = useQuery({
    queryKey: [
      "contentful-space-discovery",
      organizationSlug,
      spaceId,
      environmentId,
      connection?.id ?? null,
      accessToken || "stored",
    ],
    enabled: expanded && spaceId !== "" && (accessToken !== "" || connection !== null),
    queryFn: async () => {
      const response = await connectionsApi.discover.$post({
        param: { organizationSlug },
        json: {
          spaceId,
          environmentId,
          ...(accessToken ? { accessToken } : {}),
          ...(connection ? { connectionId: connection.id } : {}),
        },
      });
      if (!response.ok) {
        const { error, message } = await readApiFailure(response);
        throw new Error(
          message || error?.replaceAll("_", " ") || intl.formatMessage(messages.loadMetadataFailed),
        );
      }
      return (await response.json()).contentfulSpaceDiscovery.contentTypes;
    },
  });

  return (
    <ContentfulConnectionPanel
      syncs={syncs}
      service={{ name, detail, logo: <IntegrationLogo src={logo} /> }}
      connection={connection}
      isLoading={connectionsQuery.isLoading}
      canManage={!disabled}
      expanded={expanded}
      form={form}
      contentTypes={{
        isLoading: contentTypesQuery.isFetching,
        error: contentTypesQuery.error,
        data: contentTypesQuery.data,
      }}
      webhookSecret={webhookSecret}
      onFormChange={setForm}
      onExpandedChange={(nextExpanded) => {
        setExpanded(nextExpanded);
        if (nextExpanded) {
          setForm(
            connection
              ? {
                  displayName: connection.displayName,
                  spaceId: connection.spaceId,
                  environmentId: connection.environmentId,
                  contentTypeIds: connection.contentTypeIds,
                  accessToken: "",
                }
              : emptyForm,
          );
        }
      }}
      onSave={async () => {
        const json = {
          displayName: form.displayName.trim(),
          spaceId,
          environmentId,
          contentTypeIds: form.contentTypeIds,
          fieldConfig: { fieldMode: "auto" as const, overwriteDraftLocales: false },
          enabled: true,
        };
        const response = connection
          ? await connectionsApi[":connectionId"].$patch({
              param: { organizationSlug, connectionId: connection.id },
              json: { ...json, ...(accessToken ? { accessToken } : {}) },
            })
          : await connectionsApi.$post({
              param: { organizationSlug },
              json: { ...json, accessToken },
            });
        if (!response.ok) {
          const { message } = await readApiFailure(response);
          throw new Error(message || intl.formatMessage(messages.saveConnectionFailed));
        }
        const saved = await response.json();
        await queryClient.invalidateQueries({ queryKey });
        setForm((current) => ({ ...current, accessToken: "" }));
        setWebhookSecret(saved.webhookSecret ?? "");
      }}
      onDisconnect={async () => {
        if (!connection) return;
        const response = await connectionsApi[":connectionId"].$delete({
          param: { organizationSlug, connectionId: connection.id },
        });
        if (!response.ok) {
          throw new Error(intl.formatMessage(messages.disconnectFailed));
        }
        setWebhookSecret("");
        await queryClient.invalidateQueries({ queryKey });
      }}
    />
  );
}
