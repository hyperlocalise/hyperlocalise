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
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { apiClient } from "@/lib/api-client-instance";
import type { ZendeskConnectionSummary } from "@/lib/zendesk/types";

/** What the Zendesk tool can choose from: the sections and languages of the help center. */
export function useZendeskContent({
  organizationSlug,
  form,
  connections,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  connections: ZendeskConnectionSummary[];
}) {
  const connectionId = form.zendeskConnectionId;
  const selectedConnection = connections.find((connection) => connection.id === connectionId);

  const helpCenterQuery = useQuery({
    queryKey: ["zendesk-help-center", organizationSlug, connectionId],
    enabled: Boolean(selectedConnection),
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"]["zendesk-connections"][
        ":connectionId"
      ]["help-center"].$get({ param: { organizationSlug, connectionId } });
      if (!response.ok) {
        throw new Error("Couldn't load the Zendesk help center");
      }
      return (await response.json()).zendeskHelpCenter;
    },
  });

  return { helpCenter: helpCenterQuery.data, helpCenterQuery, selectedConnection };
}

/**
 * Picks the first connection.
 *
 * It runs for as long as the tool is in the list, because its settings are not always on screen.
 */
export function useZendeskDefaults({
  form,
  connections,
  onChange,
}: {
  form: WorkspaceAutomationFormState;
  connections: ZendeskConnectionSummary[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const connectionId = form.zendeskConnectionId;
  const firstConnectionId = connections[0]?.id;
  useEffect(() => {
    if (!connectionId && firstConnectionId) {
      onChange({ ...form, zendeskConnectionId: firstConnectionId });
    }
  }, [connectionId, firstConnectionId, form, onChange]);
}
