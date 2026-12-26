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
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { readAutomationAssistantPageEdits } from "@/lib/agents/automation-assistant-editors";
import { useAiFeaturesAccess } from "@/lib/billing/use-ai-features-access";
import {
  AssistantLayout,
  AssistantSidePanel,
} from "@/packages/automations/asking-the-assistant/assistant-layout";
import { AssistantOpenButton } from "@/packages/automations/asking-the-assistant/assistant-open-button";
import { AssistantPanel } from "@/packages/automations/asking-the-assistant/assistant-panel";

import { AutomationAssistantPrompt } from "./automation-assistant-prompt";
import { automationAssistantMessages as messages } from "./automation-assistant.messages";
import {
  useAutomationAssistant,
  type AutomationAssistantFailure,
  type AutomationAssistantValue,
} from "./automation-assistant-provider";
import { describeAssistantEdit, describeAssistantReply } from "./automation-assistant-words";
import { useAutomationAssistantShortcut } from "./use-automation-assistant-shortcut";

const FAILURE_MESSAGES = {
  turn_in_progress: messages.turnInProgress,
  out_of_date: messages.sessionOutOfDate,
  ai_credit_exhausted: aiCreditExhaustedMessages.exhausted,
  failed: messages.errorGeneric,
} satisfies Record<AutomationAssistantFailure["reason"], unknown>;

function ConnectedPanel({ assistant }: { assistant: AutomationAssistantValue }) {
  const intl = useIntl();
  const aiFeatures = useAiFeaturesAccess();
  const { failure, streaming } = assistant;
  return (
    <AssistantPanel
      mode={assistant.mode}
      automationName={assistant.automationName}
      conversation={assistant.messages.map((message) =>
        message.senderType === "user"
          ? {
              id: message.id,
              from: "person",
              text: message.text,
              ownEdits: readAutomationAssistantPageEdits(message.parts).map((edit) =>
                describeAssistantEdit(intl, edit),
              ),
              failure:
                failure?.messageId === message.id
                  ? intl.formatMessage(FAILURE_MESSAGES[failure.reason])
                  : undefined,
            }
          : {
              id: message.id,
              from: "assistant",
              parts: describeAssistantReply(
                intl,
                message.parts ?? [{ type: "text", text: message.text }],
              ),
            },
      )}
      streaming={streaming ? describeAssistantReply(intl, streaming.parts) : null}
      loading={assistant.status === "loading"}
      working={assistant.working}
      // Counted by the page from what it applied, so it is there only while it is true.
      hasChangesOnPage={assistant.appliedCallCount > 0}
      referenceLabel={assistant.referenceLabel}
      renderPrompt={(words) => (
        <AutomationAssistantPrompt
          {...words}
          aiFeaturesStatus={aiFeatures.status}
          organizationSlug={assistant.organizationSlug}
          pending={assistant.status !== "idle"}
          onSubmitPrompt={assistant.send}
        />
      )}
      onStartOver={assistant.session ? assistant.startOver : undefined}
      onClose={() => assistant.setOpen(false)}
    />
  );
}

/** The conversation for this page. Renders nothing where the assistant is not offered. */
export function AutomationAssistantPanel() {
  const assistant = useAutomationAssistant();
  return assistant ? <ConnectedPanel assistant={assistant} /> : null;
}

/** Opens and closes the assistant. Renders nothing where the assistant is not offered. */
export function AutomationAssistantOpenButton() {
  const assistant = useAutomationAssistant();
  useAutomationAssistantShortcut(Boolean(assistant));
  return assistant ? (
    <AssistantOpenButton open={assistant.open} onOpenChange={assistant.setOpen} />
  ) : null;
}

const CLOSED = { open: false, onOpenChange: () => {} };

function useSidePanel() {
  const assistant = useAutomationAssistant();
  return assistant
    ? {
        open: assistant.open,
        onOpenChange: assistant.setOpen,
        panel: <ConnectedPanel assistant={assistant} />,
      }
    : CLOSED;
}

/** The assistant attached to the right edge of the row it is placed in. */
export function AutomationAssistantSidePanel({ minRowWidth }: { minRowWidth: number }) {
  return <AssistantSidePanel minRowWidth={minRowWidth} {...useSidePanel()} />;
}

/** An automation page as two panes: the form, and the assistant while it is open. */
export function AutomationAssistantLayout({ children }: { children: ReactNode }) {
  return <AssistantLayout {...useSidePanel()}>{children}</AssistantLayout>;
}
