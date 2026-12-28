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
import type { ComponentProps } from "react";
import { FormattedMessage } from "react-intl";

import { fetchFullToolOutput } from "@/components/app-shell/chat-dock/chat-run-api";
import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { PlanButton } from "@/components/billing/plan-button";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { capturePostHogClientException } from "@/lib/analytics/posthog-client";
import { apiClient } from "@/lib/api-client-instance";
import { ConversationMessageList } from "@/packages/inbox/following-conversations/conversation-message-list";

function reportReplyError(error: unknown) {
  capturePostHogClientException(error, {
    source: "component_error_boundary",
    feature: "ai_element",
  });
}

/** The messages of a conversation. It loads whole tool results, and offers a plan change once the AI credit is used up. */
export function WorkspaceConversationMessageList({
  organizationSlug,
  ...props
}: Omit<
  ComponentProps<typeof ConversationMessageList>,
  "creditExhaustedNotice" | "loadFullToolOutput" | "onRenderError"
> & { organizationSlug: string }) {
  return (
    <ConversationMessageList
      {...props}
      loadFullToolOutput={(call) => fetchFullToolOutput(apiClient, { organizationSlug, ...call })}
      creditExhaustedNotice={
        <Rows spacing="1u" alignX="start">
          <Text role="alert" size="small" tone="critical">
            <FormattedMessage {...aiCreditExhaustedMessages.exhausted} />
          </Text>
          <PlanButton
            organizationSlug={organizationSlug}
            feature="ai_tokens"
            variant="outline"
            size="xs"
          />
        </Rows>
      }
      onRenderError={reportReplyError}
    />
  );
}
