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

import { AUTOMATION_ASSISTANT_TEXT_MAX_CHARS } from "@/api/routes/workspace-automation/automation-assistant.schema";
import { AiSwitchedOffNotice } from "@/components/ai-switch/ai-switched-off-notice";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { MissingPlanFeature } from "@/components/billing/plan-button";
import { Box } from "@/components/ui/layout/box";
import type { AiFeaturesAccessStatus } from "@/lib/billing/use-ai-features-access";
import { AssistantPrompt } from "@/packages/automations/asking-the-assistant/assistant-prompt";

/** The assistant's box, with a notice in its place where the workspace can't use AI. */
export function AutomationAssistantPrompt({
  aiFeaturesStatus,
  organizationSlug,
  pending = false,
  ...prompt
}: Omit<ComponentProps<typeof AssistantPrompt>, "disabled" | "maxLength"> & {
  aiFeaturesStatus: AiFeaturesAccessStatus;
  organizationSlug: string;
  /** The request was sent and the setup page is opening. */
  pending?: boolean;
}) {
  if (aiFeaturesStatus === "switched_off") {
    return (
      <Box borderRadius="panel" border="standard" background="muted" paddingX="2u" paddingY="2u">
        <AiSwitchedOffNotice disabledBy="workspace" />
      </Box>
    );
  }
  if (aiFeaturesStatus === "denied") {
    return (
      <Box borderRadius="panel" border="standard" background="muted" paddingX="2u" paddingY="2u">
        <MissingPlanFeature
          organizationSlug={organizationSlug}
          feature="ai_features"
          icon={<UnicornIcon />}
        />
      </Box>
    );
  }
  return (
    <AssistantPrompt
      {...prompt}
      disabled={aiFeaturesStatus !== "allowed" || pending}
      maxLength={AUTOMATION_ASSISTANT_TEXT_MAX_CHARS}
    />
  );
}
