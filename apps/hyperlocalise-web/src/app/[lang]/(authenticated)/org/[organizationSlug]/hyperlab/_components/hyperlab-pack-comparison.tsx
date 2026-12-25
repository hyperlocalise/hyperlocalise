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
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Field, FieldLabel } from "@/components/ui/field";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text, TypographyP } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { apiClient } from "@/lib/api-client-instance";

import { hyperlabMessages as sharedMessages } from "./hyperlab.messages";
import { hyperlabExperimentMessages as messages } from "./hyperlab-experiment.messages";
import {
  localeCoverage,
  type PackSummary,
} from "@/packages/hyperlab/running-experiments/experiment-state";
import { readHyperlabJson } from "./hyperlab-api";
import {
  HyperlabLoadError,
  HyperlabLoadingRows,
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "./hyperlab-ui";

export type ComparedVariant = {
  key: string;
  isControl: boolean;
  pack: (PackSummary & { distributionId: string; projectId: string }) | null;
};

type PackComparison = {
  base: { sequence: number } | null;
  other: { sequence: number } | null;
  locales: { locale: string; differences: number }[];
  differences: {
    locale: string;
    file: string;
    key: string;
    base: string | null;
    other: string | null;
  }[];
  truncated: boolean;
};

/** The control's live translations against another version's, and the languages each one has. */
export function HyperlabPackComparison({
  organizationSlug,
  variants,
}: {
  organizationSlug: string;
  variants: readonly ComparedVariant[];
}) {
  const intl = useIntl();
  const linked = variants.filter((variant) => variant.pack !== null);
  const base = linked.find((variant) => variant.isControl) ?? linked[0];
  const others = linked.filter(
    (variant) => variant !== base && variant.pack?.distributionId !== base?.pack?.distributionId,
  );
  const [otherKey, setOtherKey] = useState<string | null>(null);
  const [locale, setLocale] = useState<string | null>(null);
  const other = others.find((variant) => variant.key === otherKey) ?? others[0];
  const coverage = localeCoverage(linked).filter((entry) => entry.missingFrom.length > 0);

  const basePack = base?.pack ?? null;
  const otherPack = other?.pack ?? null;
  const comparisonQuery = useQuery({
    // The release numbers make a new release a new comparison.
    queryKey: [
      "hyperlab-pack-comparison",
      organizationSlug,
      basePack?.distributionId,
      basePack?.releaseSequence,
      otherPack?.distributionId,
      otherPack?.releaseSequence,
    ],
    enabled: basePack !== null && otherPack !== null,
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
        "ota-distributions"
      ][":distributionId"].compare[":otherDistributionId"].$get({
        param: {
          organizationSlug,
          projectId: basePack?.projectId ?? "",
          distributionId: basePack?.distributionId ?? "",
          otherDistributionId: otherPack?.distributionId ?? "",
        },
      });
      const body = await readHyperlabJson<{ comparison: PackComparison }>(
        response,
        intl.formatMessage(sharedMessages.loadError),
      );
      return body.comparison;
    },
  });

  const comparison = comparisonQuery.data;
  const activeLocale =
    comparison?.locales.find((entry) => entry.locale === locale)?.locale ??
    comparison?.locales.find((entry) => entry.differences > 0)?.locale ??
    comparison?.locales[0]?.locale;
  const rows = comparison?.differences.filter((row) => row.locale === activeLocale) ?? [];
  const localeItems =
    comparison?.locales.map((entry) => ({
      value: entry.locale,
      label: intl.formatMessage(messages.comparisonLocaleOption, {
        locale: entry.locale,
        count: entry.differences,
      }),
    })) ?? [];
  const otherItems = others.map((variant) => ({ value: variant.key, label: variant.key }));

  return (
    <Rows spacing="1.5u">
      <Rows spacing="0.5u">
        <TypographyP weight="medium">
          <FormattedMessage {...messages.comparisonTitle} />
        </TypographyP>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...(other ? messages.comparisonHint : messages.comparisonNone)} />
        </TypographyP>
      </Rows>
      {other ? (
        <>
          <Row spacing="1.5u" wrap="wrap" constrainChildren={false}>
            {others.length > 1 ? (
              <PickField
                id="hyperlab-compare-with"
                label={intl.formatMessage(messages.comparisonAgainst)}
                items={otherItems}
                value={other.key}
                onChange={setOtherKey}
              />
            ) : null}
            {activeLocale ? (
              <PickField
                id="hyperlab-compare-locale"
                label={intl.formatMessage(messages.comparisonLocale)}
                items={localeItems}
                value={activeLocale}
                onChange={setLocale}
              />
            ) : null}
          </Row>
          {comparisonQuery.isPending ? <HyperlabLoadingRows rows={2} /> : null}
          {comparisonQuery.isError ? (
            <HyperlabLoadError
              size="compact"
              error={comparisonQuery.error}
              onRetry={() => void comparisonQuery.refetch()}
            />
          ) : null}
          {comparison && (!comparison.base || !comparison.other) ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.comparisonNotLive} />
            </TypographyP>
          ) : null}
          {comparison?.base && comparison.other ? (
            rows.length === 0 && !comparison.truncated ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.comparisonEmpty} />
              </TypographyP>
            ) : (
              <>
                {rows.length > 0 ? (
                  <HyperlabTable
                    headers={[
                      intl.formatMessage(messages.comparisonKey),
                      base?.key ?? "",
                      other.key,
                    ]}
                  >
                    {rows.map((row) => (
                      <HyperlabTableRow key={`${row.file}\0${row.key}`}>
                        <HyperlabTableCell>
                          <code className="block text-xs break-all">{row.key}</code>
                          <Text
                            tagName="span"
                            display="block"
                            size="xsmall"
                            breakBehavior="all"
                            tone="subtle"
                          >
                            {row.file}
                          </Text>
                        </HyperlabTableCell>
                        <HyperlabTableCell>
                          <ComparedText text={row.base} locale={row.locale} />
                        </HyperlabTableCell>
                        <HyperlabTableCell>
                          <ComparedText text={row.other} locale={row.locale} />
                        </HyperlabTableCell>
                      </HyperlabTableRow>
                    ))}
                  </HyperlabTable>
                ) : null}
                {comparison.truncated ? (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage
                      {...messages.comparisonTruncated}
                      values={{ count: comparison.differences.length }}
                    />
                  </TypographyP>
                ) : null}
              </>
            )
          ) : null}
        </>
      ) : null}
      {linked.length > 1 ? (
        <Rows spacing="0.5u">
          <TypographyP size="small" weight="medium">
            <FormattedMessage {...messages.coverageTitle} />
          </TypographyP>
          {coverage.length === 0 ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.coverageAll} />
            </TypographyP>
          ) : (
            <List size="small" tone="subtle" spacing="0.5u">
              {coverage.map((entry) => (
                <ListItem key={entry.locale}>
                  <FormattedMessage
                    {...messages.coverageMissing}
                    values={{
                      locale: <Language locale={entry.locale} show="code" />,
                      versions: intl.formatList(entry.missingFrom, { type: "conjunction" }),
                    }}
                  />
                </ListItem>
              ))}
            </List>
          )}
        </Rows>
      ) : null}
    </Rows>
  );
}

function ComparedText({ text, locale }: { text: string | null; locale: string }) {
  return text === null ? (
    <Text tagName="span" size="inherit" fontStyle="italic" tone="subtle">
      <FormattedMessage {...messages.comparisonMissing} />
    </Text>
  ) : (
    <Text
      tagName="span"
      lang={locale}
      dir="auto"
      breakBehavior="word"
      preserveWhitespace
      size="inherit"
    >
      {text}
    </Text>
  );
}

function PickField({
  id,
  label,
  items,
  value,
  onChange,
}: {
  id: string;
  label: string;
  items: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field width="md">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={value}
        items={items}
        onValueChange={(next) => {
          if (next) {
            onChange(next);
          }
        }}
      >
        <SelectTrigger id={id} width="full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value} label={item.label}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}
