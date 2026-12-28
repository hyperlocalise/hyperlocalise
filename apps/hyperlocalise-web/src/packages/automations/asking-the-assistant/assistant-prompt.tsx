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
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/packages/ai/chatting-with-ai/prompt-input";

import { askingTheAssistantMessages as messages } from "./asking-the-assistant.messages";

/** Wording for a place other than the automations page, where the box starts a setup. */
export type AssistantPromptWords = {
  label?: string;
  placeholder?: string;
  submitLabel?: string;
  /** A shorter box, for the panel beside the form. */
  compact?: boolean;
};

/** The box where a person describes the automation they want the assistant to set up. */
export function AssistantPrompt({
  disabled = false,
  inputRef,
  maxLength,
  label,
  placeholder,
  submitLabel,
  compact = false,
  onSubmitPrompt,
}: AssistantPromptWords & {
  disabled?: boolean;
  inputRef?: Ref<HTMLTextAreaElement>;
  maxLength: number;
  onSubmitPrompt: (text: string) => void;
}) {
  const intl = useIntl();
  const [prompt, setPrompt] = useState("");
  const submitText = submitLabel ?? intl.formatMessage(messages.submitPrompt);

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
    >
      <PromptInputBody>
        <PromptInputTextarea
          ref={inputRef}
          aria-label={label ?? intl.formatMessage(messages.promptLabel)}
          disabled={disabled}
          maxLength={maxLength}
          onChange={(event) => setPrompt(event.currentTarget.value)}
          minHeight={compact ? "small" : "medium"}
          maxHeight="large"
          placeholder={placeholder ?? intl.formatMessage(messages.promptPlaceholder)}
          rows={compact ? 2 : 3}
        />
      </PromptInputBody>
      <PromptInputFooter>
        <Box pushToEnd>
          <PromptInputSubmit
            size="sm"
            aria-label={submitText}
            disabled={disabled || !prompt.trim()}
          >
            <ArrowUpIcon />
            {submitText}
          </PromptInputSubmit>
        </Box>
      </PromptInputFooter>
    </PromptInput>
  );
}
