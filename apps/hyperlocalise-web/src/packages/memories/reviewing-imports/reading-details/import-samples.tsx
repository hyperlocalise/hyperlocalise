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

import { Language } from "@/components/ui/language";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Section } from "@/components/ui/section";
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
    <Section title={<FormattedMessage {...messages.sampleEntries} />}>
      <List variant="divided" frame="outline">
        {samples.map((sample, index) => (
          <ListItem key={`${sample.sourceLocale}-${sample.targetLocale}-${index}`}>
            <Rows spacing="0.5u">
              <SampleLine locale={sample.sourceLocale} text={sample.sourceText} />
              <SampleLine locale={sample.targetLocale} text={sample.targetText} isTranslation />
            </Rows>
          </ListItem>
        ))}
      </List>
    </Section>
  );
}

function SampleLine({
  locale,
  text,
  isTranslation = false,
}: {
  locale: string;
  text: string;
  isTranslation?: boolean;
}) {
  return (
    <Columns spacing="1.5u" alignY="baseline">
      {locale ? (
        <Column width="7rem">
          <Text tagName="span" size="small" tone="subtle">
            <Language locale={locale} show="code" />
          </Text>
        </Column>
      ) : null}
      <Column width="fluid">
        <Text
          tagName="span"
          size="small"
          weight={isTranslation ? "regular" : "medium"}
          dir="auto"
          lang={contentLang(locale)}
          breakBehavior="anywhere"
        >
          <MessageText text={text} />
        </Text>
      </Column>
    </Columns>
  );
}
