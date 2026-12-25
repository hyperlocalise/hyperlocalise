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
import { Fragment } from "react";

import { Row } from "@/components/ui/layout/row";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";

import type { AutomationTemplateStep } from "./automation-template";

/** What a template does, step by step, as icons with their names. */
export function AutomationTemplateFlow({ steps }: { steps: readonly AutomationTemplateStep[] }) {
  const summary = steps.map((step) => step.label).join(" → ");

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div
            role="img"
            className="flex flex-wrap items-center gap-1.5 text-muted-foreground"
            aria-label={summary}
          />
        }
      >
        {steps.map((step, index) => (
          <Fragment key={`${step.label}-${index}`}>
            {index > 0 ? (
              <Text tagName="span" aria-hidden size="xsmall">
                →
              </Text>
            ) : null}
            <Row tagName="span" spacing="1u" alignY="center" width="auto">
              {step.icon}
              <span className="text-xs whitespace-nowrap">{step.label}</span>
            </Row>
          </Fragment>
        ))}
      </TooltipTrigger>
      <TooltipContent>{summary}</TooltipContent>
    </Tooltip>
  );
}
