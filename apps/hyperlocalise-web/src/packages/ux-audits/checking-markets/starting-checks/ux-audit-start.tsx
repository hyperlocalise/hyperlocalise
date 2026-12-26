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
import { ArrowRightIcon } from "@phosphor-icons/react";
import { useId, useRef, useState, type FormEvent } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { LanguageFlag } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import { parseSiteUrl } from "../site-url";
import type { UxAuditMarket } from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";

export type UxAuditStartInput = { siteUrl: string; marketIds: string[] };

export type UxAuditStartProps = {
  /** Every market that can be checked. */
  markets: readonly UxAuditMarket[];
  /** The most markets for one audit. */
  maxMarkets: number;
  /** The site of the workspace, when it has linked one. */
  initialSite?: string;
  /** Ticked from the start, such as the markets of the linked site. */
  initialMarketIds?: readonly string[];
  /** Finds likely markets for a site that someone typed. Choices people made themselves stay. */
  onSuggestMarkets?: (siteUrl: string) => Promise<readonly string[]>;
  /** Done once the audit has started. */
  onStart: (input: UxAuditStartInput) => Promise<unknown>;
};

/** The first screen of a UX audit: the website, its markets, and one button. */
export function UxAuditStart({
  markets,
  maxMarkets,
  initialSite = "",
  initialMarketIds = [],
  onSuggestMarkets,
  onStart,
}: UxAuditStartProps) {
  const intl = useIntl();
  const titleId = useId();
  const failure = useFailureNotice();
  const [site, setSite] = useState(initialSite);
  const [marketIds, setMarketIds] = useState<readonly string[]>(initialMarketIds);
  const [showsErrors, setShowsErrors] = useState(false);
  const choseMarkets = useRef(false);
  const suggestedFor = useRef(parseSiteUrl(initialSite));

  const suggest = useAction({
    run: async (siteUrl: string) => (await onSuggestMarkets?.(siteUrl)) ?? [],
    onDone: (suggested, siteUrl) => {
      // People may have picked markets or typed another site in the meantime.
      if (choseMarkets.current || suggestedFor.current !== siteUrl || !suggested.length) return;
      setMarketIds(suggested.slice(0, maxMarkets));
    },
  });
  const start = useAction({
    onStart: failure.clear,
    run: onStart,
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.startFailed), error),
  });

  const siteUrl = parseSiteUrl(site);
  const chosen = marketIds.flatMap((id) => markets.find((market) => market.id === id) ?? []);
  const tooMany = chosen.length > maxMarkets;

  const suggestMarkets = () => {
    if (!onSuggestMarkets || !siteUrl || suggestedFor.current === siteUrl) return;
    suggestedFor.current = siteUrl;
    if (!choseMarkets.current) suggest.start(siteUrl);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!siteUrl || !chosen.length || tooMany) {
      setShowsErrors(true);
      return;
    }
    start.start({ siteUrl, marketIds: chosen.map(({ id }) => id) });
  };

  return (
    <Box maxWidth="form" width="full" centered>
      <form noValidate onSubmit={submit} aria-labelledby={titleId}>
        <Rows spacing="4u">
          <Rows spacing="0.5u">
            <Title id={titleId} tagName="h2" typographyRole="section-title">
              <FormattedMessage {...messages.startTitle} />
            </Title>
            <Text size="small" tone="subtle" wrapStyle="pretty">
              <FormattedMessage {...messages.startDescription} />
            </Text>
          </Rows>
          <Rows spacing="2u">
            <Field density="compact">
              <FieldLabel>
                <FormattedMessage {...messages.siteLabel} />
              </FieldLabel>
              <Input
                type="url"
                inputMode="url"
                autoComplete="url"
                dir="ltr"
                placeholder={intl.formatMessage(messages.sitePlaceholder)}
                value={site}
                disabled={start.isPending}
                onChange={(event) => setSite(event.currentTarget.value)}
                onBlur={suggestMarkets}
              />
              {showsErrors && !siteUrl ? (
                <FieldError>
                  <FormattedMessage {...messages.siteInvalid} />
                </FieldError>
              ) : null}
            </Field>
            <Field density="compact">
              <FieldLabel>
                <FormattedMessage {...messages.marketsLabel} />
              </FieldLabel>
              <Combobox
                multiple
                items={markets}
                itemToValue={(market) => market.id}
                itemToLabel={(market) => market.name}
                itemToKeywords={(market) => [market.locale]}
                value={chosen}
                disabled={start.isPending}
                onValueChange={(next) => {
                  choseMarkets.current = true;
                  setMarketIds(next.map(({ id }) => id));
                }}
              >
                <ComboboxChips>
                  <ComboboxValue>
                    {chosen.map((market) => (
                      <ComboboxChip
                        key={market.id}
                        value={market}
                        removeLabel={intl.formatMessage(messages.removeMarket, {
                          market: market.name,
                        })}
                      >
                        <LanguageFlag locale={market.locale} />
                        {market.name}
                      </ComboboxChip>
                    ))}
                  </ComboboxValue>
                  <ComboboxChipsInput
                    placeholder={
                      chosen.length ? undefined : intl.formatMessage(messages.marketsPlaceholder)
                    }
                  />
                </ComboboxChips>
                <ComboboxContent>
                  <ComboboxEmpty>
                    <FormattedMessage {...messages.noMarketFound} />
                  </ComboboxEmpty>
                  <ComboboxList>
                    {(market: UxAuditMarket) => (
                      <ComboboxItem key={market.id} value={market}>
                        <LanguageFlag locale={market.locale} />
                        {market.name}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
              {tooMany ? (
                <FieldError>
                  <FormattedMessage {...messages.tooManyMarkets} values={{ count: maxMarkets }} />
                </FieldError>
              ) : showsErrors && !chosen.length ? (
                <FieldError>
                  <FormattedMessage {...messages.marketsMissing} />
                </FieldError>
              ) : (
                <FieldDescription>
                  {suggest.isPending ? (
                    <FormattedMessage {...messages.suggestingMarkets} />
                  ) : (
                    <FormattedMessage {...messages.marketsHelp} />
                  )}
                </FieldDescription>
              )}
            </Field>
          </Rows>
          {failure.notice}
          <Rows spacing="1u" alignX="start">
            <Button type="submit" disabled={start.isPending}>
              <FormattedMessage {...messages.start} />
              <ArrowRightIcon data-icon="inline-end" className="rtl:rotate-180" />
            </Button>
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.publicPagesOnly} />
            </Text>
          </Rows>
        </Rows>
      </form>
    </Box>
  );
}
