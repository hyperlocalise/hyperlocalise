"use client";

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
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client-instance";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { WebhookProjectOption } from "@/packages/workspace/sending-webhooks/create-webhook-dialog";
import { WebhookDeliveries } from "@/packages/workspace/sending-webhooks/webhook-deliveries";
import { WebhooksPageView } from "@/packages/workspace/sending-webhooks/webhooks-page-view";

const endpointsQueryKey = (organizationSlug: string) => ["webhook-endpoints", organizationSlug];
const deliveriesQueryKey = (organizationSlug: string, endpointId: string) => [
  "webhook-endpoints",
  organizationSlug,
  endpointId,
  "deliveries",
];

function useWebhookProjects(organizationSlug: string) {
  return useQuery({
    queryKey: ["translation-projects", organizationSlug],
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects.$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        // An empty list would be kept as the workspace's projects, which other pages read too.
        throw new Error(`Projects could not be loaded (${response.status})`);
      }
      return ((await response.json()).projects ?? []) as WebhookProjectOption[];
    },
  });
}

/** Loads and saves the webhooks of a workspace. */
export function WebhooksSettingsPageContent({ organizationSlug }: { organizationSlug: string }) {
  const queryClient = useQueryClient();
  const { client, loading: sessionLoading } = useGoSvcClient();
  const projectsQuery = useWebhookProjects(organizationSlug);
  const endpointsQuery = useQuery({
    queryKey: endpointsQueryKey(organizationSlug),
    enabled: !sessionLoading,
    queryFn: ({ signal }) => client.settings.listWebhookEndpoints(organizationSlug, { signal }),
  });

  return (
    <WebhooksPageView
      endpoints={endpointsQuery.data}
      isPending={endpointsQuery.isPending}
      isError={endpointsQuery.isError}
      projects={projectsQuery.data ?? []}
      renderDeliveries={(endpoint) => (
        <EndpointDeliveries
          organizationSlug={organizationSlug}
          endpointId={endpoint.id}
          endpointEnabled={endpoint.enabled}
        />
      )}
      onRetry={() => void endpointsQuery.refetch()}
      onReload={() =>
        queryClient.invalidateQueries({ queryKey: endpointsQueryKey(organizationSlug) })
      }
      onCreate={(input) =>
        withGoSvcErrorReason(client.settings.createWebhookEndpoint(organizationSlug, input))
      }
      onSetEnabled={async (endpointId, enabled) => {
        await withGoSvcErrorReason(
          client.settings.updateWebhookEndpoint(organizationSlug, endpointId, { enabled }),
        );
      }}
      onSendTest={async (endpointId) => {
        const response = await apiClient.api.orgs[":organizationSlug"]["webhook-endpoints"][
          ":endpointId"
        ].test.$post({ param: { organizationSlug, endpointId } });
        // Without a message the page says its own words.
        if (!response.ok) throw new Error("");
        const { webhookDelivery } = await response.json();
        void queryClient.invalidateQueries({
          queryKey: deliveriesQueryKey(organizationSlug, endpointId),
        });
        return webhookDelivery;
      }}
      // No grace period given: the old secret keeps signing for the default day.
      onRotateSecret={(endpointId) =>
        withGoSvcErrorReason(client.settings.rotateWebhookSecret(organizationSlug, endpointId))
      }
      onDelete={(endpointId) =>
        withGoSvcErrorReason(client.settings.deleteWebhookEndpoint(organizationSlug, endpointId))
      }
    />
  );
}

function EndpointDeliveries({
  organizationSlug,
  endpointId,
  endpointEnabled,
}: {
  organizationSlug: string;
  endpointId: string;
  endpointEnabled: boolean;
}) {
  const queryClient = useQueryClient();
  const { client, loading: sessionLoading } = useGoSvcClient();
  const deliveriesQuery = useQuery({
    queryKey: deliveriesQueryKey(organizationSlug, endpointId),
    enabled: !sessionLoading,
    queryFn: ({ signal }) =>
      client.settings.listWebhookDeliveries(organizationSlug, endpointId, { signal }),
  });

  return (
    <WebhookDeliveries
      deliveries={deliveriesQuery.data ?? []}
      isPending={deliveriesQuery.isPending}
      isError={deliveriesQuery.isError}
      endpointEnabled={endpointEnabled}
      onRedeliver={async (deliveryId) => {
        await withGoSvcErrorReason(
          client.settings.redeliverWebhookDelivery(organizationSlug, endpointId, deliveryId),
        );
        await queryClient.invalidateQueries({
          queryKey: deliveriesQueryKey(organizationSlug, endpointId),
        });
      }}
    />
  );
}
