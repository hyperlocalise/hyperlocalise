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
import { Fragment, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableGroupRow,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { contentLang } from "@/lib/i18n/content-language";

import type { SamplePart, SampleString } from "./sample";
import { RiskyNote, SampleErrorLine, SampleTranslation } from "./sample-string-text";
import { sampleStringsMessages as messages } from "./sample-strings.messages";

/** Rows drawn at a time. All 2,000 strings of a large sample at once take over a second. */
const PAGE = 200;

const PARTS: readonly SamplePart[] = ["random", "risky"];

/** The strings of a finished sample with the errors beside them. Opens on the ones with errors. */
export function SampleStrings({
  strings,
  sourceLocale,
  targetLocale,
}: {
  strings: readonly SampleString[];
  sourceLocale: string;
  targetLocale: string;
}) {
  const intl = useIntl();
  const withErrors = strings.filter((string) => string.errors.length > 0);
  const [show, setShow] = useState<"errors" | "all">(withErrors.length > 0 ? "errors" : "all");
  const [folded, setFolded] = useState<Record<SamplePart, boolean>>({
    random: false,
    risky: false,
  });
  const [limit, setLimit] = useState(PAGE);
  const shown = show === "errors" ? withErrors : strings;
  const open = PARTS.flatMap((part) =>
    folded[part] ? [] : shown.filter((string) => string.part === part),
  );
  const drawn = new Set(open.slice(0, limit));

  return (
    <Rows spacing="1.5u">
      <SegmentedControl
        aria-label={intl.formatMessage(messages.show)}
        size="compact"
        value={show}
        onValueChange={(next) => {
          setShow(next);
          setLimit(PAGE);
        }}
      >
        <SegmentedControlItem value="errors">
          <FormattedMessage {...messages.withErrors} />
        </SegmentedControlItem>
        <SegmentedControlItem value="all">
          <FormattedMessage {...messages.all} />
        </SegmentedControlItem>
      </SegmentedControl>
      {shown.length === 0 ? (
        <Text size="small">
          <FormattedMessage {...messages.noErrors} />
        </Text>
      ) : (
        <Table frame="card" layout="fixed" stackBelow="small">
          <TableHeader>
            <TableRow>
              <TableHead>
                <Language locale={sourceLocale} show="name" />
              </TableHead>
              <TableHead>
                <Language locale={targetLocale} show="name" />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {PARTS.map((part) => {
              const rows = shown.filter((string) => string.part === part);
              if (rows.length === 0) return null;
              return (
                <Fragment key={part}>
                  <TableGroupRow
                    colSpan={2}
                    count={rows.length}
                    collapsed={folded[part]}
                    onToggle={() => setFolded((now) => ({ ...now, [part]: !now[part] }))}
                  >
                    <FormattedMessage {...messages[part]} />
                  </TableGroupRow>
                  {rows
                    .filter((string) => drawn.has(string))
                    .map((string) => (
                      <TableRow key={string.id} alignY="top">
                        <TableCell overflow="wrap">
                          <Rows spacing="0.5u">
                            <Text
                              size="small"
                              lang={contentLang(sourceLocale)}
                              dir="auto"
                              breakBehavior="anywhere"
                              preserveWhitespace
                            >
                              {string.source}
                            </Text>
                            {string.part === "risky" && string.estimate !== null ? (
                              <RiskyNote estimate={string.estimate} />
                            ) : null}
                            {string.checked ? null : (
                              <StatusBadge status="queued">
                                <FormattedMessage {...messages.notChecked} />
                              </StatusBadge>
                            )}
                          </Rows>
                        </TableCell>
                        <TableCell overflow="wrap">
                          <Rows spacing="1u">
                            <SampleTranslation string={string} locale={targetLocale} size="small" />
                            {string.errors.map((error) => (
                              <SampleErrorLine
                                key={error.id}
                                target={string.target}
                                locale={targetLocale}
                                error={error}
                              />
                            ))}
                          </Rows>
                        </TableCell>
                      </TableRow>
                    ))}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      )}
      {open.length > limit ? (
        <Box>
          <Button size="sm" variant="outline" onClick={() => setLimit(limit + PAGE)}>
            <FormattedMessage
              {...messages.showMore}
              values={{ count: Math.min(PAGE, open.length - limit) }}
            />
          </Button>
        </Box>
      ) : null}
    </Rows>
  );
}
