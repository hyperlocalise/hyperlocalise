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
import {
  CalendarBlankIcon,
  FlagCheckeredIcon,
  StackIcon,
  FileTextIcon,
  SealCheckIcon,
  TranslateIcon,
  UserIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { TranslationMemoriesIcon } from "@/components/ui/app-icons";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { formatFileSize } from "@/components/ui/format-file-size";
import { Language } from "@/components/ui/language";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ExactTime } from "@/components/ui/relative-time";
import { Text, Title } from "@/components/ui/typography";
import { memoryImportOptionsFieldsMessages as optionMessages } from "@/packages/memories/importing-entries/memory-import-options-fields.messages";

import type { MemoryImport } from "../memory-import";
import { memoryImportReportMessages as messages } from "../memory-import-report.messages";
import { readMemoryImportLocaleMapping } from "../memory-import-review";

/** Why an import or export failed. */
export function ImportFailure({
  operation,
  failureCode,
  failureMessage,
}: {
  operation: "import" | "export";
  failureCode: string | null;
  failureMessage?: string | null;
}) {
  return (
    <Alert intent="destructive" announce="polite">
      <AlertTitle>
        <FormattedMessage
          {...(operation === "export" ? messages.exportFailedTitle : messages.importFailedTitle)}
        />
      </AlertTitle>
      <AlertDescription>
        {failureMessage?.trim() || failureCode || (
          <FormattedMessage {...messages.failedWithoutReason} />
        )}
      </AlertDescription>
    </Alert>
  );
}

function Fact({
  icon: FactIcon,
  label,
  children,
}: {
  icon: Icon;
  label: MessageDescriptor;
  children: ReactNode;
}) {
  return (
    <DescriptionItem
      label={
        // On the baseline, so the label lines up with its value and not the icon.
        <Row tagName="span" spacing="1u" alignY="baseline" constrainChildren={false} width="auto">
          <FactIcon className="size-4 shrink-0 self-center" aria-hidden />
          <Text tagName="span" size="inherit" tone="inherit">
            <FormattedMessage {...label} />
          </Text>
        </Row>
      }
    >
      <Text tagName="span" size="inherit" tone="inherit" breakBehavior="anywhere">
        {children}
      </Text>
    </DescriptionItem>
  );
}

/** Which language of the memory each language of the file went to. */
export function ImportedLanguages({ memoryImport }: { memoryImport: MemoryImport }) {
  const intl = useIntl();
  const mapping = Object.entries(readMemoryImportLocaleMapping(memoryImport.options) ?? {});
  if (mapping.length === 0) return null;
  return (
    <Rows tagName="section" spacing="1.5u" aria-label={intl.formatMessage(messages.languages)}>
      <Title tagName="h2" typographyRole="label-title">
        <FormattedMessage {...messages.languages} />
      </Title>
      <List spacing="1u">
        {mapping.map(([from, to]) => (
          <ListItem key={from}>
            <Row spacing="1u" alignX="spaceBetween" alignY="baseline" constrainChildren={false}>
              <Text tagName="span" size="small" minWidth="0">
                <Language locale={to ?? from} wraps />
              </Text>
              {to === from ? null : (
                <Text tagName="span" size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...(to ? messages.languageFrom : messages.languageLeftOut)}
                    values={{ code: from }}
                  />
                </Text>
              )}
            </Row>
          </ListItem>
        ))}
      </List>
    </Rows>
  );
}

/** Who ran it, when, on which file and with which choices. */
export function ImportDetails({
  memoryImport,
  memoryName,
}: {
  memoryImport: MemoryImport;
  memoryName: string;
}) {
  const intl = useIntl();
  const { format, sourceByteSize, headerSrclang, completedAt, options } = memoryImport;
  const isExport = memoryImport.operation === "export";
  const { reviewStatus, conflictMode } = options;
  return (
    <Rows tagName="section" spacing="1.5u" aria-label={intl.formatMessage(messages.details)}>
      <Title tagName="h2" typographyRole="label-title">
        <FormattedMessage {...messages.details} />
      </Title>
      <DescriptionList>
        <Fact icon={TranslationMemoriesIcon} label={messages.translationMemory}>
          {memoryName}
        </Fact>
        <Fact icon={UserIcon} label={isExport ? messages.exportedBy : messages.actor}>
          {memoryImport.actorDisplayName || intl.formatMessage(messages.systemActor)}
        </Fact>
        <Fact icon={CalendarBlankIcon} label={messages.started}>
          <ExactTime value={memoryImport.createdAt} />
        </Fact>
        {completedAt ? (
          <Fact icon={FlagCheckeredIcon} label={messages.completedAt}>
            <ExactTime value={completedAt} />
          </Fact>
        ) : null}
        <Fact icon={FileTextIcon} label={messages.file}>
          {[
            format.toUpperCase(),
            sourceByteSize === null ? null : formatFileSize(intl, sourceByteSize),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Fact>
        {/* A TMX file may say "*all*" instead of one language. */}
        {headerSrclang &&
        !headerSrclang.includes("*") &&
        !readMemoryImportLocaleMapping(options) ? (
          <Fact icon={TranslateIcon} label={messages.sourceLanguage}>
            <Language locale={headerSrclang} show="name" wraps />
          </Fact>
        ) : null}
        {reviewStatus === "pending" || reviewStatus === "approved" ? (
          <Fact icon={SealCheckIcon} label={optionMessages.importReviewStatusLabel}>
            <FormattedMessage
              {...(reviewStatus === "approved"
                ? optionMessages.importReviewStatusApproved
                : optionMessages.importReviewStatusPending)}
            />
          </Fact>
        ) : null}
        {conflictMode === "add" || conflictMode === "overwrite" ? (
          <Fact icon={StackIcon} label={messages.existingEntries}>
            <FormattedMessage
              {...(conflictMode === "overwrite"
                ? messages.existingReplaced
                : messages.existingKept)}
            />
          </Fact>
        ) : null}
      </DescriptionList>
    </Rows>
  );
}
