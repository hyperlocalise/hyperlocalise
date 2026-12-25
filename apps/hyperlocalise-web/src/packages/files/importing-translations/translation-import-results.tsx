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
"use client";

import { FileLabel } from "@/components/ui/file-label";
import { ContentEditorIcon, DoneIcon, FailedIcon } from "@/components/ui/app-icons";
import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import {
  isTranslationFileImportFinished,
  type TranslationFileImportState,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { List, ListItem } from "@/components/ui/list";
import { Language } from "@/components/ui/language";

import { importTranslationsDialogMessages as messages } from "./import-translations-dialog.messages";

/** An import the dialog started, or tried to start. */
export type StartedTranslationImport = {
  key: string;
  sourcePath: string;
  locale: string;
  importId: string | null;
  startError: string | null;
};

/** A started import, and where it stands once that is known. */
export type TranslationImportResult = StartedTranslationImport & {
  state: TranslationFileImportState | null;
};

export type TranslationImportsPhase = "working" | "done" | "failed";

/** Whether imports still run, and if not, whether all of them worked. */
export function translationImportsPhase(
  results: readonly TranslationImportResult[],
): TranslationImportsPhase {
  const isFinished = ({ startError, state }: TranslationImportResult) =>
    Boolean(startError) || (state !== null && isTranslationFileImportFinished(state));
  if (!results.every(isFinished)) return "working";
  return results.some(({ startError, state }) => startError || state?.status === "failed")
    ? "failed"
    : "done";
}

function failureMessage(state: Extract<TranslationFileImportState, { status: "failed" }>) {
  switch (state.error) {
    case "source_ingest_failed":
      return messages.failedSourceIngest;
    case "source_ingest_timeout":
      return messages.failedSourceTimeout;
    case "file_not_utf8":
      return messages.failedNotUtf8;
    case "import_failed":
      return messages.failedImport;
  }
}

function RowStatus({ row }: { row: TranslationImportResult }) {
  if (row.startError) {
    return (
      <Box tagName="p" textSize="xsmall" textTone="critical" paddingTop="0.5u">
        {row.startError}
      </Box>
    );
  }
  const { state } = row;
  if (!state || state.status === "queued" || state.status === "importing") {
    return (
      <Box
        tagName="p"
        display="flex"
        alignY="center"
        spacing="1u"
        textSize="xsmall"
        textTone="subtle"
        paddingTop="0.5u"
      >
        <Spinner size="xs" />
        <FormattedMessage {...messages.importing} />
      </Box>
    );
  }
  if (state.status === "waiting_for_source") {
    return (
      <Box
        tagName="p"
        display="flex"
        alignY="center"
        spacing="1u"
        textSize="xsmall"
        textTone="subtle"
        paddingTop="0.5u"
      >
        <Spinner size="xs" />
        <FormattedMessage {...messages.waitingForSource} />
      </Box>
    );
  }
  if (state.status === "failed") {
    return (
      <Box tagName="p" textSize="xsmall" textTone="critical" paddingTop="0.5u">
        <FormattedMessage {...failureMessage(state)} />
      </Box>
    );
  }
  const protectedCount =
    (state.hidden ?? 0) +
    (state.locked ?? 0) +
    (state.equalToSource ?? 0) +
    (state.keptApproved ?? 0);
  return (
    <Box paddingTop="0.5u">
      <Row
        tagName="p"
        spacing="2u"
        spacingY="0.5u"
        wrap="wrap"
        constrainChildren={false}
        textSize="small"
      >
        <Text tagName="span" size="inherit">
          <FormattedMessage {...messages.importedCount} values={{ count: state.imported }} />
        </Text>
        {state.unchanged ? (
          <Text tagName="span" tone="subtle" size="inherit">
            <FormattedMessage {...messages.unchangedCount} values={{ count: state.unchanged }} />
          </Text>
        ) : null}
        {state.empty > 0 ? (
          <Text tagName="span" tone="subtle" size="inherit">
            <FormattedMessage {...messages.emptyCount} values={{ count: state.empty }} />
          </Text>
        ) : null}
        {protectedCount > 0 ? (
          <Text tagName="span" tone="subtle" size="inherit">
            <FormattedMessage {...messages.protectedCount} values={{ count: protectedCount }} />
          </Text>
        ) : null}
        {state.qaMustFix ? (
          <Text tagName="span" tone="warn" size="inherit">
            <FormattedMessage {...messages.qaMustFixCount} values={{ count: state.qaMustFix }} />
          </Text>
        ) : null}
        {state.unmatched > 0 ? (
          <Text tagName="span" tone="warn" size="inherit">
            <FormattedMessage {...messages.unmatchedCount} values={{ count: state.unmatched }} />
          </Text>
        ) : null}
      </Row>
    </Box>
  );
}

/** One line per started import: progress while it runs, then what it saved. */
export function TranslationImportResults({
  results,
  renderEditorLink,
}: {
  results: readonly TranslationImportResult[];
  /** The link that opens the imported translations. */
  renderEditorLink: (result: TranslationImportResult) => ReactElement;
}) {
  return (
    <List variant="divided" aria-live="polite">
      {results.map((row) => {
        const imported = row.state?.status === "imported";
        return (
          <ListItem key={row.key}>
            <Row spacing="1.5u" alignX="spaceBetween" alignY="start">
              <Box minWidth="0" paddingY="0.5u">
                <FileLabel path={row.sourcePath}>
                  <Text tagName="span" size="small">
                    <Language locale={row.locale} show="name" />
                  </Text>
                  <RowStatus row={row} />
                </FileLabel>
              </Box>
              {imported ? (
                <Button size="sm" variant="outline" render={renderEditorLink(row)}>
                  <ContentEditorIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.openInEditor} />
                </Button>
              ) : null}
            </Row>
          </ListItem>
        );
      })}
    </List>
  );
}

export function TranslationImportsTitleIcon({ phase }: { phase: TranslationImportsPhase }) {
  if (phase === "working") return <Spinner />;
  if (phase === "failed") {
    return <FailedIcon className="size-4 text-destructive" aria-hidden="true" />;
  }
  return <DoneIcon className="size-4 text-success" aria-hidden="true" />;
}
