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
import { useIntl } from "react-intl";

import { aiCostHint, isOutOfCredit, NoAiCredit } from "@/components/ui/ai-cost";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useSmallAiCost } from "@/packages/ai/pricing-small-actions/small-ai-costs";

import { suggestionsMessages } from "./suggestions.messages";

/** Asks for a suggestion for identical strings that have different translations. */
export function GenerateAiSuggestionButton({
  isLoading,
  onClick,
}: {
  isLoading?: boolean;
  onClick?: () => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(suggestionsMessages.generateAiSuggestion);
  const cost = useSmallAiCost("suggestion");

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onClick}
              disabled={!onClick || isLoading || isOutOfCredit(cost)}
              aria-label={label}
            />
          }
        >
          {isLoading ? <Spinner /> : <UnicornIcon aria-hidden />}
        </TooltipTrigger>
        <TooltipContent>
          <Rows spacing="0.25u">
            {label}
            {aiCostHint(cost)}
          </Rows>
        </TooltipContent>
      </Tooltip>
      <Text tagName="div" size="xsmall">
        <NoAiCredit cost={cost} />
      </Text>
    </>
  );
}
