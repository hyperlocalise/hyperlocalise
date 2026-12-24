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
import { z } from "zod";

import { getSlackBotTokenForOrganization } from "@/lib/agents/slack/post-channel-message";
import { createLogger } from "@/lib/log";

const logger = createLogger("slack-thread");

const REQUEST_TIMEOUT_MS = 5_000;

const permalinkResponseSchema = z.object({
  ok: z.literal(true),
  permalink: z.url({ protocol: /^https$/ }),
});

/** Splits `slack:<channel>:<ts>`, as the Slack adapter names a thread. */
export function parseSlackThreadId(threadId: string | null | undefined) {
  const [, channelId, threadTs] = /^slack:([^:]+):([^:]+)$/.exec(threadId ?? "") ?? [];
  return channelId && threadTs ? { channelId, threadTs } : null;
}

/**
 * A link that opens the thread in Slack. Slack is asked for it, since the address has the
 * workspace's own domain. When it does not answer, this is the address without that domain,
 * which Slack forwards for people who are signed in.
 */
export async function getSlackThreadUrl(input: {
  organizationId: string;
  threadId: string;
}): Promise<string | null> {
  const thread = parseSlackThreadId(input.threadId);
  if (!thread) return null;

  try {
    const token = await getSlackBotTokenForOrganization(input.organizationId);
    if (token) {
      const url = new URL("https://slack.com/api/chat.getPermalink");
      url.searchParams.set("channel", thread.channelId);
      url.searchParams.set("message_ts", thread.threadTs);
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const answer = permalinkResponseSchema.safeParse(await response.json());
      if (answer.success) return answer.data.permalink;
    }
  } catch (error) {
    logger.warn(
      {
        organizationId: input.organizationId,
        error: error instanceof Error ? error.name : "unknown",
      },
      "slack thread link lookup failed",
    );
  }
  const channel = encodeURIComponent(thread.channelId);
  return `https://slack.com/archives/${channel}/p${thread.threadTs.replace(".", "")}`;
}
