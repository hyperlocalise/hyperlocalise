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
import { useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { FieldTitle } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RemovableChip } from "@/components/ui/removable-chip";
import { Text } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import type { UxAuditMarket } from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";

/** The countries to visit: chips for the ones that are chosen, and a list to tick more. */
export function MarketPicker({
  markets,
  suggestedIds,
  chosenIds,
  maxMarkets,
  disabled,
  invalid,
  help,
  onChange,
}: {
  markets: readonly UxAuditMarket[];
  /** Shown first in the list. */
  suggestedIds: readonly string[];
  chosenIds: readonly string[];
  maxMarkets: number;
  disabled: boolean;
  invalid: boolean;
  /** What to know about the choice, or what is wrong with it. */
  help: React.ReactNode;
  onChange: (marketIds: string[]) => void;
}) {
  const intl = useIntl();
  const labelId = useId();
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  const chosen = chosenIds.flatMap((id) => markets.find((market) => market.id === id) ?? []);
  const isFull = chosen.length >= maxMarkets;
  const groups = [
    {
      key: "suggested",
      heading: messages.suggestedMarkets,
      items: markets.filter(({ id }) => suggestedIds.includes(id)),
    },
    {
      key: "all",
      heading: messages.allCountries,
      items: markets.filter(({ id }) => !suggestedIds.includes(id)),
    },
  ].filter(({ items }) => items.length > 0);

  const languageNames = (market: UxAuditMarket) =>
    intl.formatList(
      market.languages.map((language) => formatLocaleDisplayName(intl, language)),
      { type: "unit", style: "short" },
    );
  const searchOf = (market: UxAuditMarket) => ({
    label: market.name,
    keywords: [languageNames(market)],
  });
  const toggle = (id: string) =>
    onChange(chosenIds.includes(id) ? chosenIds.filter((item) => item !== id) : [...chosenIds, id]);

  return (
    <Rows spacing="1u" role="group" aria-labelledby={labelId}>
      <FieldTitle id={labelId}>
        <FormattedMessage {...messages.marketsLabel} />
      </FieldTitle>
      <Popover>
        <Box
          ref={setFrame}
          background="field"
          border="standard"
          borderTone={invalid ? "critical" : "field"}
          borderRadius="medium"
          padding="0.5u"
        >
          <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
            {chosen.map((market) => (
              <RemovableChip
                key={market.id}
                tone="secondary"
                size="large"
                disabled={disabled}
                removeLabel={intl.formatMessage(messages.removeMarket, { market: market.name })}
                onRemove={() => toggle(market.id)}
              >
                {market.name}
              </RemovableChip>
            ))}
            <PopoverTrigger
              render={<Button type="button" variant="quiet" size="compact" disabled={disabled} />}
            >
              <FormattedMessage {...messages.addMarket} />
            </PopoverTrigger>
          </Row>
        </Box>
        <PopoverContent anchor={frame} width="anchor" align="start" padding="0" overflow="hidden">
          <Command>
            <CommandInput placeholder={intl.formatMessage(messages.searchCountries)} />
            <CommandList>
              <CommandItems items={groups} search={({ items }) => items.map(searchOf)}>
                {({ key, heading, items }) => (
                  <CommandGroup key={key} heading={<FormattedMessage {...heading} />}>
                    <CommandItems items={items} search={searchOf}>
                      {(market) => {
                        const checked = chosenIds.includes(market.id);
                        return (
                          <CommandItem
                            key={market.id}
                            value={market.id}
                            checked={checked}
                            checkPosition="start"
                            disabled={!checked && isFull}
                            onSelect={() => toggle(market.id)}
                          >
                            <Text tagName="span" size="small" weight="medium">
                              {market.name}
                            </Text>
                            <Box pushToEnd minWidth="0">
                              <Text
                                tagName="span"
                                display="block"
                                size="xsmall"
                                tone="subtle"
                                lineClamp={1}
                              >
                                {languageNames(market)}
                              </Text>
                            </Box>
                          </CommandItem>
                        );
                      }}
                    </CommandItems>
                  </CommandGroup>
                )}
              </CommandItems>
            </CommandList>
            <CommandEmpty>
              <FormattedMessage {...messages.noMarketFound} />
            </CommandEmpty>
          </Command>
        </PopoverContent>
      </Popover>
      {help}
    </Rows>
  );
}
