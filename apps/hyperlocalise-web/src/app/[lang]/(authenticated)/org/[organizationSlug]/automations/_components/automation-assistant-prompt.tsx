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
import { ArrowUpIcon } from "@phosphor-icons/react";
import { useState, type Ref } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { AUTOMATION_ASSISTANT_TEXT_MAX_CHARS } from "@/api/routes/workspace-automation/automation-assistant.schema";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/packages/chatting-with-ai/prompt-input";
import { UpgradePlanButton } from "@/components/billing/upgrade-plan-button";
import type { AiFeaturesAccessStatus } from "@/lib/billing/use-ai-features-access";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { automationAssistantPromptMessages } from "./automation-assistant-prompt.messages";

/**
 * The box where a person describes the automation they want the assistant to set up. A plan
 * without AI features gets an upgrade notice in its place.
 */
export function AutomationAssistantPrompt({
  aiFeaturesStatus,
  inputRef,
  onSubmitPrompt,
  organizationSlug,
  pending = false,
  label,
  placeholder,
  submitLabel,
  compact = false,
}: {
  aiFeaturesStatus: AiFeaturesAccessStatus;
  inputRef?: Ref<HTMLTextAreaElement>;
  onSubmitPrompt: (text: string) => void;
  organizationSlug: string;
  /** The request was sent and the setup page is opening. */
  pending?: boolean;
  /** Wording for a place other than the automations page, where the box starts a setup. */
  label?: string;
  placeholder?: string;
  submitLabel?: string;
  /** A shorter box, for the panel beside the form. */
  compact?: boolean;
}) {
  const intl = useIntl();
  const [prompt, setPrompt] = useState("");
  const submitText =
    submitLabel ?? intl.formatMessage(automationAssistantPromptMessages.submitPrompt);
  const disabled = aiFeaturesStatus !== "allowed" || pending;

  if (aiFeaturesStatus === "denied") {
    return (
      <Box
        display="flex"
        flexDirection="column"
        alignY="start"
        spacing="1.5u"
        borderRadius="panel"
        border="standard"
        background="muted"
        paddingX="2u"
        paddingY="2u"
        textSize="small"
      >
        <Text tone="subtle" size="inherit">
          <FormattedMessage {...automationAssistantPromptMessages.aiFeaturesRequired} />
        </Text>
        <UpgradePlanButton organizationSlug={organizationSlug} />
      </Box>
    );
  }

  return (
    <PromptInput
      onSubmit={({ text }) => {
        const trimmed = text.trim();
        if (trimmed && !disabled) {
          onSubmitPrompt(trimmed);
          // The box empties itself once sent; this keeps the send button in step with it.
          setPrompt("");
        }
      }}
      className="overflow-hidden rounded-xl border border-border bg-muted-faint text-foreground shadow-resting [&_[data-slot=input-group]]:h-auto [&_[data-slot=input-group]]:rounded-xl [&_[data-slot=input-group]]:border-0 [&_[data-slot=input-group]]:bg-transparent"
    >
      <PromptInputBody>
        <PromptInputTextarea
          ref={inputRef}
          aria-label={label ?? intl.formatMessage(automationAssistantPromptMessages.promptLabel)}
          disabled={disabled}
          maxLength={AUTOMATION_ASSISTANT_TEXT_MAX_CHARS}
          onChange={(event) => setPrompt(event.currentTarget.value)}
          className={cn("max-h-60 px-4 py-3 text-sm leading-6", compact ? "min-h-14" : "min-h-24")}
          placeholder={
            placeholder ?? intl.formatMessage(automationAssistantPromptMessages.promptPlaceholder)
          }
          rows={compact ? 2 : 3}
        />
      </PromptInputBody>
      <PromptInputFooter className="justify-end border-0 bg-transparent px-2 pb-2">
        <PromptInputSubmit
          size="sm"
          aria-label={submitText}
          disabled={disabled || !prompt.trim()}
          className="shrink-0 rounded-full bg-primary-solid text-primary-foreground hover:bg-primary-solid-hover"
        >
          <ArrowUpIcon />
          {submitText}
        </PromptInputSubmit>
      </PromptInputFooter>
    </PromptInput>
  );
}
