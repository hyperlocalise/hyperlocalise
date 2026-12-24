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

import { ContentEditorIcon, DoneIcon, FailedIcon } from "@/components/ui/app-icons";
import Link from "next/link";
import { useQueries } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { FormattedMessage, type IntlShape } from "react-intl";
import { toast } from "sonner";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  isTranslationFileImportFinished,
  type TranslationFileImportRecord,
  type TranslationFileImportState,
} from "@/lib/projects/files/translation-file-import-state-schema";
import {
  fetchTranslationImport,
  translationImportQueryKey,
} from "@/lib/projects/files/translation-import-client";
import { buildProjectSourceFileContentEditorHref } from "@/lib/projects/project-file-content-editor-routing";
import { List, ListItem } from "@/components/ui/list";
import { Language } from "@/components/ui/language";

import { importTranslationsDialogMessages as messages } from "./import-translations-dialog.messages";

/** How often a running import is read again. */
const IMPORT_POLL_INTERVAL_MS = 2_000;
/** A closed dialog keeps watching its imports this long before it stops. */
const BACKGROUND_WATCH_LIMIT_MS = 15 * 60 * 1_000;

/** An import the dialog started, or tried to start. */
export type StartedTranslationImport = {
  key: string;
  sourcePath: string;
  locale: string;
  importId: string | null;
  startError: string | null;
};

export type TranslationImportRow = {
  started: StartedTranslationImport;
  record: TranslationFileImportRecord | null;
};

export type TranslationImportsPhase = "working" | "done" | "failed";

function basename(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Polls each started import until it finishes. */
export function useTranslationImportRows(input: {
  organizationSlug: string;
  projectId: string;
  imports: readonly StartedTranslationImport[];
}): { rows: TranslationImportRow[]; phase: TranslationImportsPhase } {
  const { client: goSvcClient } = useGoSvcClient();
  const queries = useQueries({
    queries: input.imports.map((started) => ({
      queryKey: translationImportQueryKey(
        input.organizationSlug,
        input.projectId,
        started.importId ?? started.key,
      ),
      queryFn: () =>
        fetchTranslationImport(goSvcClient, {
          organizationSlug: input.organizationSlug,
          projectId: input.projectId,
          importId: started.importId as string,
        }),
      enabled: Boolean(started.importId),
      refetchInterval: (query: { state: { data?: TranslationFileImportRecord } }) =>
        query.state.data && isTranslationFileImportFinished(query.state.data.state)
          ? false
          : IMPORT_POLL_INTERVAL_MS,
    })),
  });

  const rows = input.imports.map((started, index) => ({
    started,
    record: queries[index]?.data ?? null,
  }));
  const failed = rows.some(
    (row) => row.started.startError || row.record?.state.status === "failed",
  );
  const finished = rows.every(
    (row) =>
      row.started.startError || (row.record && isTranslationFileImportFinished(row.record.state)),
  );
  return { rows, phase: finished ? (failed ? "failed" : "done") : "working" };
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

function RowStatus({ row }: { row: TranslationImportRow }) {
  if (row.started.startError) {
    return (
      <Box tagName="p" textSize="xsmall" textTone="critical" paddingTop="0.5u">
        {row.started.startError}
      </Box>
    );
  }
  const state = row.record?.state;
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
  organizationSlug,
  projectId,
  branch,
  rows,
  onNavigate,
}: {
  organizationSlug: string;
  projectId: string;
  branch?: string | null;
  rows: readonly TranslationImportRow[];
  onNavigate?: () => void;
}) {
  return (
    <List variant="divided" aria-live="polite">
      {rows.map((row) => {
        const imported = row.record?.state.status === "imported";
        return (
          <ListItem key={row.started.key}>
            <Row spacing="1.5u" alignX="spaceBetween" alignY="start">
              <Box minWidth="0" paddingY="0.5u">
                <Text tagName="div" size="small" weight="medium">
                  <MiddleCutText>{row.started.sourcePath}</MiddleCutText>
                </Text>
                <Text tagName="div" size="small">
                  <Language locale={row.started.locale} show="name" />
                </Text>
                <RowStatus row={row} />
              </Box>
              {imported ? (
                <Button
                  size="sm"
                  variant="outline"
                  render={
                    <Link
                      href={buildProjectSourceFileContentEditorHref(
                        organizationSlug,
                        projectId,
                        row.started.sourcePath,
                        row.started.locale,
                        branch ?? null,
                      )}
                      onClick={onNavigate}
                    />
                  }
                >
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

/**
 * Keeps watching imports after their dialog closed and says how each one ended. Plain polling
 * rather than React state, so it outlives the dialog.
 */
export function watchTranslationImportsInBackground(input: {
  client: Pick<GoSvcClient, "project">;
  organizationSlug: string;
  projectId: string;
  imports: readonly StartedTranslationImport[];
  intl: IntlShape;
  onFinished: () => void;
}) {
  const startedAt = Date.now();
  const pending = new Map(
    input.imports
      .filter((started) => started.importId)
      .map((started) => [started.importId as string, started]),
  );

  const tick = async () => {
    for (const [importId, started] of pending) {
      const record = await fetchTranslationImport(input.client, {
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        importId,
      }).catch(() => null);
      if (!record || !isTranslationFileImportFinished(record.state)) continue;

      pending.delete(importId);
      const values = { locale: started.locale, filename: basename(started.sourcePath) };
      if (record.state.status === "imported") {
        toast.success(
          input.intl.formatMessage(messages.notifyImported, {
            ...values,
            count: record.state.imported,
          }),
        );
      } else {
        toast.error(input.intl.formatMessage(messages.notifyFailed, values));
      }
      input.onFinished();
    }
    if (pending.size > 0 && Date.now() - startedAt < BACKGROUND_WATCH_LIMIT_MS) {
      setTimeout(() => void tick(), IMPORT_POLL_INTERVAL_MS);
    }
  };

  if (pending.size > 0) {
    setTimeout(() => void tick(), IMPORT_POLL_INTERVAL_MS);
  }
}
