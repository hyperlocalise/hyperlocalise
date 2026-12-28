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

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { createApiClient } from "@/lib/api-client";
import { SlackIntegrationRow } from "@/packages/integrations/connecting-conversations/slack-integration-row";

import { readApiFailure } from "./read-api-failure";

const slackApi = createApiClient().api.orgs[":organizationSlug"]["agent-slack"];

export function WorkspaceSlackIntegrationRow({
  organizationSlug,
  userCanManage,
}: {
  organizationSlug: string;
  userCanManage: boolean;
}) {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const param = { organizationSlug };
  const [expanded, setExpanded] = useState(false);
  const [justConnected, setJustConnected] = useState(false);
  const slackAgentQuery = useQuery({
    queryKey: ["slack-agent", organizationSlug],
    queryFn: async () => {
      const response = await slackApi.$get({ param });
      if (!response.ok) {
        throw new Error("Couldn't load Slack agent settings");
      }
      return (await response.json()).slackAgent;
    },
  });

  // Slack sends people back with this in the address.
  const isConnectedNow = searchParams?.get("slack_connected") === "1";
  const handledRef = useRef(false);
  useEffect(() => {
    if (!isConnectedNow || handledRef.current) return;
    handledRef.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("slack_connected");
    window.history.replaceState(null, "", url.toString());
    void queryClient.invalidateQueries({ queryKey: ["slack-agent", organizationSlug] }).then(() => {
      setExpanded(true);
      setJustConnected(true);
    });
  }, [isConnectedNow, organizationSlug, queryClient]);

  return (
    <SlackIntegrationRow
      logo={<IntegrationLogo src="/images/slack-logo.svg" />}
      slackAgent={slackAgentQuery.data}
      isLoading={slackAgentQuery.isLoading}
      isError={slackAgentQuery.isError}
      canManage={userCanManage}
      justConnected={justConnected}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onConnect={async () => {
        const response = await slackApi["install-url"].$get({ param });
        if (!response.ok) {
          throw new Error("Couldn't get Slack install URL");
        }
        window.location.href = (await response.json()).url;
      }}
      onEnabledChange={async (enabled) => {
        const response = await slackApi.$patch({ param, json: { enabled } });
        if (!response.ok) {
          throw new Error((await readApiFailure(response)).error ?? "update_failed");
        }
        await queryClient.invalidateQueries({ queryKey: ["slack-agent", organizationSlug] });
      }}
    />
  );
}
