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
import { Column } from "@/components/ui/layout/column";
import { useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { multilingualMessages as messages } from "../all-languages.messages";

import { Meter } from "@/components/ui/meter";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Language } from "@/components/ui/language";

/** A language above its column, with how much of the project is done in it. */
export function LocaleColumnHeader({
  locale,
  isSource,
  progress,
}: {
  locale: string;
  isSource: boolean;
  progress?: { translated: number; approved: number };
}) {
  const intl = useIntl();

  const approved = progress ? Math.min(progress.approved, progress.translated) : 0;
  const progressLabel = progress
    ? intl.formatMessage(messages.localeProgress, {
        translated: intl.formatNumber(progress.translated / 100, { style: "percent" }),
        approved: intl.formatNumber(progress.approved / 100, { style: "percent" }),
      })
    : null;
  return (
    <Box display="flex" minWidth="0" flexSize="grow" alignY="center" spacing="1u">
      <Text tagName="span" minWidth="0" size="xsmall" weight="medium" tone="content">
        <Language locale={locale} show="code" />
      </Text>
      {isSource ? (
        <Badge variant="secondary" size="xs" capitalization="uppercase">
          {intl.formatMessage(messages.sourceTag)}
        </Badge>
      ) : null}
      {progress && progressLabel ? (
        <Tooltip>
          <TooltipTrigger
            render={<Box pushToEnd display="flex" flexSize="fixed" alignY="center" spacing="1u" />}
          >
            <Column tagName="span" width="3rem" alignY="center">
              <Meter
                size="small"
                label={progressLabel}
                segments={[
                  { value: approved, tone: "positive" },
                  { value: progress.translated - approved, tone: "primary" },
                ]}
              />
            </Column>
            <Text
              tagName="span"
              aria-hidden
              size="xxsmall"
              weight="regular"
              tone="subtle"
              numeric="tabular"
            >
              {intl.formatNumber(progress.translated / 100, {
                style: "percent",
                maximumFractionDigits: 0,
              })}
            </Text>
          </TooltipTrigger>
          <TooltipContent>{progressLabel}</TooltipContent>
        </Tooltip>
      ) : null}
    </Box>
  );
}
