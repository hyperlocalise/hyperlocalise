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
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Switch } from "@/components/ui/switch";
import { Text, Title } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import { parseSiteUrl } from "../site-url";
import type { UxAuditMarket } from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";
import { MarketPicker } from "./market-picker";

export type UxAuditStartInput = {
  siteUrl: string;
  marketIds: string[];
  includesCheckout: boolean;
  repeatsWeekly: boolean;
};

export type UxAuditStartProps = {
  /** Every market that can be checked. */
  markets: readonly UxAuditMarket[];
  /** The most markets for one audit. */
  maxMarkets: number;
  /** The most pages for one audit. */
  maxPages: number;
  /** The site of the workspace, when it has linked one. */
  initialSite?: string;
  /** Chosen from the start, such as the markets of the linked site. */
  initialMarketIds?: readonly string[];
  /** Whether the workspace has verified `initialSite`. */
  initialSiteVerified?: boolean;
  initialIncludesCheckout?: boolean;
  /**
   * Tells whether the workspace has verified a site that someone typed. Only then can an audit go
   * through the checkout, so only then is it offered.
   */
  onCheckVerified?: (siteUrl: string) => Promise<boolean>;
  /** Shows the choice to repeat the audit every week. */
  offersSchedule?: boolean;
  /** On for a first audit. */
  initialRepeatsWeekly?: boolean;
  /** Finds likely markets for a site that someone typed. Choices people made themselves stay. */
  onSuggestMarkets?: (siteUrl: string) => Promise<readonly string[]>;
  /** Done once the audit has started. */
  onStart: (input: UxAuditStartInput) => Promise<unknown>;
};

/** A choice in a frame, with its switch at the end. */
function SwitchCard({
  title,
  description,
  checked,
  disabled,
  onCheckedChange,
}: {
  title: ReactNode;
  description: ReactNode;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Box border="standard" borderRadius="panel" paddingX="2u" paddingY="1.5u">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel>{title}</FieldLabel>
          <FieldDescription>{description}</FieldDescription>
        </FieldContent>
        <Switch checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
      </Field>
    </Box>
  );
}

/** The first screen of a UX audit: the website, its markets, and one button. */
export function UxAuditStart({
  markets,
  maxMarkets,
  maxPages,
  initialSite = "",
  initialMarketIds = [],
  initialSiteVerified = false,
  initialIncludesCheckout = false,
  onCheckVerified,
  offersSchedule = false,
  initialRepeatsWeekly = true,
  onSuggestMarkets,
  onStart,
}: UxAuditStartProps) {
  const intl = useIntl();
  const titleId = useId();
  const failure = useFailureNotice();
  const [site, setSite] = useState(initialSite);
  const [suggestedIds, setSuggestedIds] = useState<readonly string[]>(initialMarketIds);
  const [marketIds, setMarketIds] = useState<readonly string[]>(initialMarketIds);
  const [includesCheckout, setIncludesCheckout] = useState(initialIncludesCheckout);
  const [repeatsWeekly, setRepeatsWeekly] = useState(offersSchedule && initialRepeatsWeekly);
  const [verifiedSite, setVerifiedSite] = useState(
    initialSiteVerified ? parseSiteUrl(initialSite) : null,
  );
  const [showsErrors, setShowsErrors] = useState(false);
  const choseMarkets = useRef(false);
  const suggestedFor = useRef(parseSiteUrl(initialSite));

  const suggest = useAction({
    run: async (siteUrl: string) => (await onSuggestMarkets?.(siteUrl)) ?? [],
    onDone: (suggested, siteUrl) => {
      if (suggestedFor.current !== siteUrl || !suggested.length) return;
      setSuggestedIds(suggested);
      if (!choseMarkets.current) setMarketIds(suggested.slice(0, maxMarkets));
    },
  });
  const verify = useAction({
    run: async (siteUrl: string) => (await onCheckVerified?.(siteUrl)) ?? false,
    onDone: (verified, siteUrl) => {
      if (verified && suggestedFor.current === siteUrl) setVerifiedSite(siteUrl);
    },
  });
  const start = useAction({
    onStart: failure.clear,
    run: onStart,
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.startFailed), error),
  });

  const siteUrl = parseSiteUrl(site);

  const offersCheckout = siteUrl !== null && verifiedSite === siteUrl;

  const lookUpSite = () => {
    if (!siteUrl || suggestedFor.current === siteUrl) return;
    suggestedFor.current = siteUrl;
    if (onSuggestMarkets) suggest.start(siteUrl);
    if (onCheckVerified) verify.start(siteUrl);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!siteUrl || !marketIds.length) {
      setShowsErrors(true);
      return;
    }
    start.start({
      siteUrl,
      marketIds: [...marketIds],
      includesCheckout: offersCheckout && includesCheckout,
      repeatsWeekly,
    });
  };

  const missesMarkets = showsErrors && !marketIds.length;
  return (
    <Box maxWidth="setup" width="full" centered paddingY={{ base: "1u", medium: "4u" }}>
      <form noValidate onSubmit={submit} aria-labelledby={titleId}>
        <Rows spacing="3u">
          <Rows spacing="0.5u">
            <Title id={titleId} tagName="h1" typographyRole="page-title" wrapStyle="balance">
              <FormattedMessage {...messages.startTitle} />
            </Title>
            <Text size="small" tone="subtle" wrapStyle="pretty">
              <FormattedMessage {...messages.startDescription} />
            </Text>
          </Rows>
          <Field density="compact">
            <FieldLabel>
              <FormattedMessage {...messages.siteLabel} />
            </FieldLabel>
            <Input
              type="url"
              inputMode="url"
              autoComplete="url"
              dir="ltr"
              size="lg"
              placeholder={intl.formatMessage(messages.sitePlaceholder)}
              value={site}
              disabled={start.isPending}
              onChange={(event) => setSite(event.currentTarget.value)}
              onBlur={lookUpSite}
            />
            {showsErrors && !siteUrl ? (
              <FieldError>
                <FormattedMessage {...messages.siteInvalid} />
              </FieldError>
            ) : null}
          </Field>
          <MarketPicker
            markets={markets}
            suggestedIds={suggestedIds}
            chosenIds={marketIds}
            maxMarkets={maxMarkets}
            disabled={start.isPending}
            invalid={missesMarkets}
            onChange={(next) => {
              choseMarkets.current = true;
              setMarketIds(next);
            }}
            help={
              <Text
                size="small"
                tone={missesMarkets ? "critical" : "subtle"}
                role={missesMarkets ? "alert" : undefined}
              >
                {missesMarkets ? (
                  <FormattedMessage {...messages.marketsMissing} />
                ) : suggest.isPending ? (
                  <FormattedMessage {...messages.suggestingMarkets} />
                ) : (
                  <FormattedMessage {...messages.marketsHelp} values={{ count: maxMarkets }} />
                )}
              </Text>
            }
          />
          {offersCheckout || offersSchedule ? (
            <Rows spacing="1u">
              {offersCheckout ? (
                <SwitchCard
                  title={<FormattedMessage {...messages.checkoutTitle} />}
                  description={<FormattedMessage {...messages.checkoutDescription} />}
                  checked={includesCheckout}
                  disabled={start.isPending}
                  onCheckedChange={setIncludesCheckout}
                />
              ) : null}
              {offersSchedule ? (
                <SwitchCard
                  title={<FormattedMessage {...messages.weeklyTitle} />}
                  description={<FormattedMessage {...messages.weeklyDescription} />}
                  checked={repeatsWeekly}
                  disabled={start.isPending}
                  onCheckedChange={setRepeatsWeekly}
                />
              ) : null}
            </Rows>
          ) : null}
          {failure.notice}
          <Rows spacing="1.5u" alignX="start">
            <Button type="submit" size="lg" disabled={start.isPending}>
              <FormattedMessage {...messages.runAudit} />
            </Button>
            <Text size="small" tone="subtle" wrapStyle="pretty">
              <FormattedMessage {...messages.auditSize} values={{ count: maxPages }} />
            </Text>
          </Rows>
        </Rows>
      </form>
    </Box>
  );
}
