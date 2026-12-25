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
import { useEffect, useState } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";

import { parseSlackConversationId } from "@/lib/agents/slack/channel-query";
import { createApiClient } from "@/lib/api-client";
import {
  SlackChannelField,
  type SlackChannelLookup,
} from "@/packages/automations/choosing-channels/slack-channel-field";

const api = createApiClient();
const SLACK_CHANNEL_VERIFY_DEBOUNCE_MS = 400;

type VerifiedSlackChannel = { id: string; name: string; private: boolean };

async function fetchVerifiedSlackChannel(input: {
  channelId: string;
  organizationSlug: string;
}): Promise<VerifiedSlackChannel | null> {
  const response = await api.api.orgs[":organizationSlug"]["agent-slack"].channels.verify.$get({
    param: { organizationSlug: input.organizationSlug },
    query: { channelId: input.channelId },
  });
  if (response.status === 404) {
    // Slack not being connected is also a 404, and says nothing about the channel.
    const body = await response.json();
    if ("error" in body && body.error === "slack_channel_not_found") {
      return null;
    }
    throw new Error("Couldn't verify Slack channel");
  }
  if (response.status !== 200) {
    throw new Error("Couldn't verify Slack channel");
  }
  const body = await response.json();
  return body.channel as VerifiedSlackChannel;
}

function slackChannelVerifyQueryOptions(organizationSlug: string, channelId: string) {
  return {
    queryKey: ["slack-channel-verify", organizationSlug, channelId],
    queryFn: () => fetchVerifiedSlackChannel({ channelId, organizationSlug }),
  };
}

/**
 * Whether Slack says the channel does not exist, asked before a save. It shares the field's own
 * lookup, so a channel the field has just checked is not asked about twice. A lookup that fails
 * is not an answer, and does not count.
 */
export async function isSlackChannelMissing(input: {
  channelId: string;
  organizationSlug: string;
  queryClient: QueryClient;
}): Promise<boolean> {
  const parsedChannelId = parseSlackConversationId(input.channelId);
  if (!parsedChannelId) {
    return false;
  }
  try {
    const channel = await input.queryClient.fetchQuery({
      ...slackChannelVerifyQueryOptions(input.organizationSlug, parsedChannelId),
      // A save does not wait on retries.
      retry: false,
    });
    return channel === null;
  } catch {
    return false;
  }
}

function toLookup(
  draft: string,
  parsedChannelId: string | null,
  query: { isLoading: boolean; isError: boolean; data?: VerifiedSlackChannel | null },
): SlackChannelLookup {
  if (!parsedChannelId) {
    return { status: draft.trim() ? "malformed" : "unknown" };
  }
  if (query.isLoading) {
    return { status: "checking" };
  }
  if (query.isError) {
    return { status: "failed" };
  }
  if (query.data === null) {
    return { status: "not_found" };
  }
  return query.data
    ? { status: "found", name: query.data.name, private: query.data.private }
    : { status: "unknown" };
}

/** Asks Slack about the channel once typing pauses. */
export function SlackChannelSelect({
  disabled,
  error,
  onChange,
  organizationSlug,
  slackConnected,
  value,
}: {
  disabled?: boolean;
  error?: string;
  onChange: (channelId: string) => void;
  organizationSlug: string;
  slackConnected: boolean;
  value: string;
}) {
  const [draft, setDraft] = useState(value);
  const [debouncedDraft, setDebouncedDraft] = useState(value);
  const [lastValue, setLastValue] = useState(value);

  if (value !== lastValue) {
    setLastValue(value);
    // Typing has already put this value in the draft. Anything else (undo, discard, the
    // assistant) replaces the draft at once, with no pause before it is checked.
    if (value !== draft.trim()) {
      setDraft(value);
      setDebouncedDraft(value);
    }
  }

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedDraft(draft);
    }, SLACK_CHANNEL_VERIFY_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [draft]);

  const parsedChannelId = parseSlackConversationId(debouncedDraft.trim());
  const verifyQuery = useQuery({
    ...slackChannelVerifyQueryOptions(organizationSlug, parsedChannelId ?? ""),
    enabled: slackConnected && Boolean(parsedChannelId),
  });

  return (
    <SlackChannelField
      value={draft}
      lookup={
        slackConnected
          ? toLookup(debouncedDraft, parsedChannelId, verifyQuery)
          : { status: "unknown" }
      }
      error={error}
      disabled={disabled || !slackConnected}
      onChange={(nextValue) => {
        setDraft(nextValue);
        onChange(nextValue.trim());
      }}
    />
  );
}
