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
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";

import type { AgentCapabilityModelSource } from "./ai-engine-agent-capabilities";
import { aiEnginePageContentMessages } from "./ai-engine-page-content.messages";

type AiEngineAgentCapabilityRowProps = {
  name: string;
  description: string;
  effectiveModel: string;
  modelSource?: AgentCapabilityModelSource;
  isLast?: boolean;
};

export function AiEngineAgentCapabilityRow({
  name,
  description,
  effectiveModel,
  modelSource = "workspace-default",
  isLast = false,
}: AiEngineAgentCapabilityRowProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center",
        !isLast && "border-b border-border",
      )}
    >
      <Box display="flex" flexDirection="column" spacing="0.25u" minWidth="0" flexSize="grow">
        <Title tagName="p" size="xsmall" weight="medium" tone="content">
          {name}
        </Title>
        <Text lineHeight="loose" size="small" tone="subtle">
          {description}
        </Text>
      </Box>

      <div className="flex shrink-0 flex-col items-start gap-2 sm:min-w-[14rem] sm:items-end">
        <Text font="mono" size="small" tone="content">
          {effectiveModel}
        </Text>
        <Badge variant="outline" size="sm">
          <FormattedMessage
            {...(modelSource === "included"
              ? aiEnginePageContentMessages.includedBadge
              : aiEnginePageContentMessages.workspaceDefaultBadge)}
          />
        </Badge>
      </div>
    </div>
  );
}
