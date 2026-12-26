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
import { contentLang } from "@/lib/i18n/content-language";
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { memoryImportReportMessages as messages } from "../memory-import-report.messages";

export type MemoryImportSample = {
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
};

export function memoryImportSamples(attempt: {
  counts: Record<string, unknown> | null;
}): MemoryImportSample[] {
  const raw = attempt.counts?.samples;
  if (!Array.isArray(raw)) return [];
  const samples: MemoryImportSample[] = [];
  for (const item of raw.slice(0, 5)) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.sourceText !== "string" || typeof record.targetText !== "string") continue;
    samples.push({
      sourceLocale: typeof record.sourceLocale === "string" ? record.sourceLocale : "",
      targetLocale: typeof record.targetLocale === "string" ? record.targetLocale : "",
      sourceText: record.sourceText,
      targetText: record.targetText,
    });
  }
  return samples;
}

/** A few entries of the file. */
export function ImportSamples({ samples }: { samples: readonly MemoryImportSample[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle typographyRole="section-title">
          <FormattedMessage {...messages.sampleEntries} />
        </CardTitle>
      </CardHeader>
      <CardContent>
        <List variant="divided" frame="outline">
          {samples.map((sample, index) => (
            <Box
              tagName="li"
              key={`${sample.sourceLocale}-${sample.targetLocale}-${index}`}
              padding="1.5u"
              display="flex"
              flexDirection="column"
              spacing="0.5u"
            >
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                {sample.sourceLocale ? (
                  <Badge variant="secondary">
                    <Language locale={sample.sourceLocale} show="code" />
                  </Badge>
                ) : null}
                <Text
                  tagName="span"
                  size="small"
                  tone="content"
                  dir="auto"
                  lang={contentLang(sample.sourceLocale)}
                >
                  <MessageText text={sample.sourceText} />
                </Text>
              </Row>
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                {sample.targetLocale ? (
                  <Badge variant="secondary">
                    <Language locale={sample.targetLocale} show="code" />
                  </Badge>
                ) : null}
                <Text
                  tagName="span"
                  size="small"
                  tone="subtle"
                  dir="auto"
                  lang={contentLang(sample.targetLocale)}
                >
                  <MessageText text={sample.targetText} />
                </Text>
              </Row>
            </Box>
          ))}
        </List>
      </CardContent>
    </Card>
  );
}
