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
import { CoinsIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { isOutOfCredit, NoAiCredit, type AiCost } from "@/components/ui/ai-cost";
import { Estimate, NumberSource } from "@/components/ui/estimate";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { estimatingCostsMessages as messages } from "./estimating-costs.messages";

const USD = { style: "currency", currency: "USD" } as const;
const SMALLEST_SHOWN_USD = 0.01;

function Cost({ usd }: { usd: number }) {
  const intl = useIntl();
  return usd < SMALLEST_SHOWN_USD ? (
    <FormattedMessage
      {...messages.under}
      values={{ cost: intl.formatNumber(SMALLEST_SHOWN_USD, USD) }}
    />
  ) : (
    <Estimate value={usd} precision="exact" format={USD} />
  );
}

/**
 * What an automation costs. It runs without anyone pressing a button, so a month says more than one
 * run. Nothing for people who may not see amounts, unless no credit is left and it can't run.
 */
export function AutomationCost({
  cost,
  runs,
  runsPerMonth,
  translates = false,
}: {
  /** What one run costs, and the credit left. */
  cost: AiCost;
  /** How many past runs that is from. */
  runs: number;
  /** Null when nobody can say, such as for one that people start themselves. */
  runsPerMonth: number | null;
  /** It also makes translations, which are not part of the cost. */
  translates?: boolean;
}) {
  const intl = useIntl();
  if (cost.state !== "ready") return null;
  if (isOutOfCredit(cost)) {
    return (
      <Text tagName="div" size="small">
        <NoAiCredit cost={cost} />
      </Text>
    );
  }
  const { costUsd, credit } = cost;
  if (costUsd === undefined) return null;
  const monthUsd = costUsd !== null && runsPerMonth ? costUsd * runsPerMonth : null;
  const leftUsd = credit?.leftUsd;
  const isShort = monthUsd !== null && leftUsd != null && monthUsd > leftUsd;
  return (
    <Rows spacing="0.25u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <CoinsIcon aria-hidden weight="fill" className="size-4 text-primary" />
        <Text tagName="span" size="small" weight="medium">
          <FormattedMessage {...messages.title} />
        </Text>
        <Text tagName="span" size="small">
          {costUsd === null ? (
            <FormattedMessage {...messages.unknown} />
          ) : monthUsd === null ? (
            <FormattedMessage {...messages.run} values={{ cost: <Cost usd={costUsd} /> }} />
          ) : (
            <FormattedMessage
              {...messages.runAndMonth}
              values={{ cost: <Cost usd={costUsd} />, month: <Cost usd={monthUsd} /> }}
            />
          )}
        </Text>
        {credit?.level === "left" && leftUsd != null ? (
          <Text tagName="span" size="small" tone={isShort ? "warn" : "subtle"}>
            <FormattedMessage
              {...messages.left}
              values={{ amount: intl.formatNumber(leftUsd, USD) }}
            />
          </Text>
        ) : null}
      </Row>
      {costUsd === null ? null : (
        <Box paddingStart="3u">
          <NumberSource kind="estimated">
            <FormattedMessage {...messages.fromRuns} values={{ count: runs }} />
            {translates ? (
              <>
                {". "}
                <FormattedMessage {...messages.withoutTranslations} />
              </>
            ) : null}
          </NumberSource>
        </Box>
      )}
    </Rows>
  );
}
