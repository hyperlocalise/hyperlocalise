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
import type { ReactNode } from "react";
import { ArrowRightIcon, WarningIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Language } from "@/components/ui/language";
import { List, ListItem } from "@/components/ui/list";
import { OptionRow } from "@/components/ui/option-row";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { choosingContentMessages as messages } from "./choosing-content.messages";
import { OptionNote } from "./option-note";

export type LanguageMatch = {
  /** The project's language. */
  locale: string;
  /** What the service calls the same language. Left out when the service doesn't have it. */
  match?: ReactNode;
  /** Why the language is skipped, or what else to know about it. */
  problem?: string;
};

/** Which language of the service each language of the project goes to, and which ones are skipped. */
export function LanguageMatches({
  matches,
  hint,
  error,
  loading = false,
  unavailable,
}: {
  matches: readonly LanguageMatch[];
  hint?: ReactNode;
  error?: ReactNode;
  /** What is loading, in words. */
  loading?: ReactNode;
  /** Says why there are no languages to match yet. */
  unavailable?: ReactNode;
}) {
  const label = useIntl().formatMessage(messages.translations);
  return (
    <OptionRow label={label} help={hint} error={error}>
      {unavailable ? (
        <OptionNote>{unavailable}</OptionNote>
      ) : loading ? (
        <OptionNote state="loading">{loading}</OptionNote>
      ) : matches.length > 0 ? (
        <Box paddingX="1u" paddingY="0.5u" minWidth="0">
          <List spacing="1u" aria-label={label}>
            {matches.map(({ locale, match, problem }) => (
              <ListItem key={locale}>
                <Row spacing="1u" spacingY="0" alignY="center" wrap="wrap">
                  <Language locale={locale} />
                  {match ? (
                    <>
                      <ArrowRightIcon
                        aria-hidden
                        className="size-3 shrink-0 text-muted-foreground rtl:rotate-180"
                      />
                      <Text tagName="span" size="small">
                        {match}
                      </Text>
                    </>
                  ) : null}
                  {problem ? (
                    <Row tagName="span" width="content" spacing="0.5u" alignY="center">
                      <Text tagName="span" size="inherit" tone="warn">
                        <WarningIcon weight="fill" aria-hidden />
                      </Text>
                      <Text tagName="span" size="small">
                        {problem}
                      </Text>
                    </Row>
                  ) : null}
                </Row>
              </ListItem>
            ))}
          </List>
        </Box>
      ) : null}
    </OptionRow>
  );
}
