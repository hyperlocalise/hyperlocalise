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
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogTextFrame } from "@/components/ui/form-dialog";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { ResultList, type ResultLine } from "@/components/ui/result-list";
import { Spinner } from "@/components/ui/spinner";

import type { DictionaryImportSummary } from "../store/dictionary-detail-store";
import { dictionaryImportMessages as messages } from "./dictionary-import.messages";
import { SkippedLineRow } from "./dictionary-import-result";
import {
  DictionaryImportProgress,
  useDictionaryImportRun,
  type DictionaryImportRunner,
} from "./dictionary-import-run";
import {
  DICTIONARY_ADD_MANY_MAX,
  buildImportChunks,
  mergeImportResults,
  splitPastedWords,
  type DictionaryImportChunk,
} from "./dictionary-word-input";

const PREVIEW_DELAY_MS = 350;
const SHOWN_INVALID_LINES = 5;

async function previewChunks(
  chunks: readonly DictionaryImportChunk[],
  run: DictionaryImportRunner,
): Promise<DictionaryImportSummary> {
  const results = [];
  for (const chunk of chunks) {
    results.push({ chunk, result: await run(chunk, { dryRun: true }) });
  }
  return mergeImportResults(results);
}

type DictionaryAddManyDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dictionaryId: string;
  locale: string;
  /** Sends one request with origin "paste". */
  run: DictionaryImportRunner;
  onDone: (summary: DictionaryImportSummary) => void;
  /** Some words were saved before a failure or a stop. The dialog stays open. */
  onPartlySaved: () => void;
};

/** Adds pasted words to one locale, and says before that which of them are new. */
export function DictionaryAddManyDialog(props: DictionaryAddManyDialogProps) {
  // Each time it opens it starts afresh, and keeps what it shows while it fades out.
  const [opened, setOpened] = useState({ open: props.open, count: 0 });
  if (opened.open !== props.open) {
    setOpened({ open: props.open, count: opened.count + (props.open ? 1 : 0) });
  }
  return <AddManyForm key={opened.count} {...props} />;
}

function AddManyForm({
  open,
  onOpenChange,
  dictionaryId,
  locale,
  run,
  onDone,
  onPartlySaved,
}: DictionaryAddManyDialogProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { save, importRun } = useDictionaryImportRun();
  const [text, setText] = useState("");
  const [debounced, setDebounced] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const failure = useFailureNotice();
  const [stoppedMessage, setStoppedMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(text), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  const allEntries = useMemo(() => splitPastedWords(debounced), [debounced]);
  const chunks = useMemo(
    () => buildImportChunks(allEntries.slice(0, DICTIONARY_ADD_MANY_MAX), locale, false),
    [allEntries, locale],
  );
  const contentKey = chunks.map((chunk) => chunk.content).join("\u0000");

  const preview = useQuery({
    queryKey: ["dictionary-add-many-preview", dictionaryId, locale, contentKey],
    enabled: chunks.length > 0,
    staleTime: 30_000,
    queryFn: () => previewChunks(chunks, run),
  });

  const pending = text !== debounced || preview.isFetching;
  const previewFailed = chunks.length > 0 && !pending && preview.isError;
  // An earlier result doesn't count once checking the same words again has failed.
  const summary = chunks.length > 0 && !preview.isError ? preview.data : undefined;
  const alreadyCount = summary?.duplicates ?? 0;
  const invalidLines =
    summary?.skippedLines.filter(
      (entry) => entry.reason !== "already_in_dictionary" && entry.reason !== "duplicate_in_file",
    ) ?? [];
  const addCount = summary?.imported ?? 0;

  async function submit() {
    setSubmitting(true);
    failure.clear();
    setStoppedMessage(null);
    const { summary: saved, unfinished } = await save(
      chunks,
      run,
      intl.formatMessage(messages.addManyFailed),
    );
    setSubmitting(false);
    if (unfinished === null) {
      onDone(saved);
      return;
    }
    if (unfinished.isError) {
      failure.show(
        intl.formatMessage(saved.imported > 0 ? messages.importIncomplete : messages.addManyFailed),
        unfinished.message,
      );
    } else {
      setStoppedMessage(unfinished.message);
    }
    if (saved.imported > 0) {
      onPartlySaved();
      // The words just saved are no longer new.
      void queryClient.invalidateQueries({
        queryKey: ["dictionary-add-many-preview", dictionaryId],
      });
    }
  }

  const tooMany = allEntries.length > DICTIONARY_ADD_MANY_MAX;
  const checked = summary && !pending ? summary : null;
  const lines: ResultLine[] = checked
    ? [
        {
          id: "new",
          status: "done",
          text: intl.formatMessage(messages.newCount, { count: intl.formatNumber(addCount) }),
        },
        ...(alreadyCount > 0
          ? [
              {
                id: "already",
                status: "stopped" as const,
                text: intl.formatMessage(messages.alreadyCount, {
                  count: intl.formatNumber(alreadyCount),
                }),
              },
            ]
          : []),
        ...(checked.invalid > 0
          ? [
              {
                id: "invalid",
                status: "failed" as const,
                text: intl.formatMessage(messages.invalidCount, {
                  count: intl.formatNumber(checked.invalid),
                }),
              },
            ]
          : []),
      ]
    : [];

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!submitting) onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.addManyTitle} />}
      description={
        <FormattedMessage
          {...messages.addManyDescription}
          values={{ locale: <Language locale={locale} show="code" /> }}
        />
      }
      submitLabel={<FormattedMessage {...messages.addCount} values={{ count: addCount }} />}
      submitDisabled={pending || addCount === 0}
      pending={submitting}
      failure={failure.notice}
      warning={
        stoppedMessage ??
        (tooMany
          ? intl.formatMessage(messages.tooManyWords, {
              max: intl.formatNumber(DICTIONARY_ADD_MANY_MAX),
            })
          : null)
      }
      progress={
        submitting ? <DictionaryImportProgress chunks={chunks} importRun={importRun} /> : null
      }
      note={
        previewFailed ? (
          <FormattedMessage {...messages.checkFirst} />
        ) : chunks.length > 0 && !checked ? (
          <Row spacing="1u" alignY="center" width="auto">
            <Spinner size="xs" />
            <FormattedMessage {...messages.checking} />
          </Row>
        ) : checked && checked.invalid > 0 ? (
          <FormattedMessage {...messages.invalidSkipped} />
        ) : null
      }
      onSubmit={() => void submit()}
    >
      <FormDialogTextFrame
        heading={
          <Box paddingX="1u">
            <Language locale={locale} />
          </Box>
        }
        label={intl.formatMessage(messages.wordsLabel)}
        placeholder={intl.formatMessage(messages.addManyHelp, {
          max: intl.formatNumber(DICTIONARY_ADD_MANY_MAX),
        })}
        lang={locale}
        autoFocus
        value={text}
        disabled={submitting}
        onValueChange={setText}
      />
      {previewFailed ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.previewFailed} />}
          onRetry={() => void preview.refetch()}
        />
      ) : null}
      {lines.length > 0 ? <ResultList lines={lines} /> : null}
      {checked && invalidLines.length > 0 ? (
        <List variant="divided" frame="outline">
          {invalidLines.slice(0, SHOWN_INVALID_LINES).map((entry) => (
            <SkippedLineRow key={entry.line} entry={entry} />
          ))}
        </List>
      ) : null}
    </FormDialog>
  );
}
