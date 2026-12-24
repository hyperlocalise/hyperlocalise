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
import { StatusDot } from "@/components/ui/status-dot";
import { useEffect, useId, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { List } from "@/components/ui/list";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { LoadError } from "@/components/ui/load-error";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";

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

export function DictionaryAddManyDialog({
  open,
  onOpenChange,
  dictionaryId,
  locale,
  run,
  onDone,
  onPartlySaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dictionaryId: string;
  locale: string;
  /** Sends one request with origin "paste". */
  run: DictionaryImportRunner;
  onDone: (summary: DictionaryImportSummary) => void;
  /** Some words were saved before a failure or a stop. The dialog stays open. */
  onPartlySaved: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent size="lg">
        {open ? (
          <AddManyForm
            dictionaryId={dictionaryId}
            locale={locale}
            run={run}
            submitting={submitting}
            setSubmitting={setSubmitting}
            onCancel={() => onOpenChange(false)}
            onDone={onDone}
            onPartlySaved={onPartlySaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AddManyForm({
  dictionaryId,
  locale,
  run,
  submitting,
  setSubmitting,
  onCancel,
  onDone,
  onPartlySaved,
}: {
  dictionaryId: string;
  locale: string;
  run: DictionaryImportRunner;
  submitting: boolean;
  setSubmitting: (value: boolean) => void;
  onCancel: () => void;
  onDone: (summary: DictionaryImportSummary) => void;
  /** Some words were saved before a failure or a stop. The dialog stays open. */
  onPartlySaved: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { save, importRun } = useDictionaryImportRun();
  const textareaId = useId();
  const helpId = useId();
  const [text, setText] = useState("");
  const [debounced, setDebounced] = useState("");
  const [error, setError] = useState<string | null>(null);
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
    setError(null);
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
    if (unfinished.isError) setError(unfinished.message);
    else setStoppedMessage(unfinished.message);
    if (saved.imported > 0) {
      onPartlySaved();
      // The words just saved are no longer new.
      void queryClient.invalidateQueries({
        queryKey: ["dictionary-add-many-preview", dictionaryId],
      });
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (addCount > 0 && !pending) void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          <FormattedMessage {...messages.addManyTitle} />
        </DialogTitle>
        <DialogDescription>
          <FormattedMessage
            {...messages.addManyDescription}
            values={{ locale: <Language locale={locale} show="code" /> }}
          />
        </DialogDescription>
      </DialogHeader>
      <Box display="grid" spacing="1u">
        <Label htmlFor={textareaId}>
          <FormattedMessage {...messages.wordsLabel} />
        </Label>
        <Textarea
          id={textareaId}
          value={text}
          autoFocus
          rows={7}
          readOnly={submitting}
          aria-describedby={helpId}
          onChange={(event) => setText(event.target.value)}
          font="mono"
        />
        <Text id={helpId} size="xsmall" tone="subtle">
          {allEntries.length > DICTIONARY_ADD_MANY_MAX
            ? intl.formatMessage(messages.tooManyWords, {
                max: intl.formatNumber(DICTIONARY_ADD_MANY_MAX),
              })
            : intl.formatMessage(messages.addManyHelp, {
                max: intl.formatNumber(DICTIONARY_ADD_MANY_MAX),
              })}
        </Text>
      </Box>

      {previewFailed ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.previewFailed} />}
          onRetry={() => void preview.refetch()}
        />
      ) : chunks.length > 0 ? (
        <Box overflow="hidden" borderRadius="medium" border="standard" aria-live="polite">
          <Box
            display="flex"
            flexWrap="wrap"
            alignY="center"
            spacing="2u"
            background="muted"
            paddingX="2u"
            paddingY="1u"
            textSize="xsmall"
            textWeight="semibold"
          >
            {summary && !pending ? (
              <>
                <Box tagName="span" display="inline-flex" alignY="center" spacing="1u">
                  <StatusDot tone="success" size="small" />
                  {intl.formatMessage(messages.newCount, { count: intl.formatNumber(addCount) })}
                </Box>
                <Box
                  tagName="span"
                  display="inline-flex"
                  alignY="center"
                  spacing="1u"
                  textTone="subtle"
                >
                  <StatusDot size="small" />
                  {intl.formatMessage(messages.alreadyCount, {
                    count: intl.formatNumber(alreadyCount),
                  })}
                </Box>
                {summary.invalid > 0 ? (
                  <Box
                    tagName="span"
                    display="inline-flex"
                    alignY="center"
                    spacing="1u"
                    textTone="critical"
                  >
                    <StatusDot tone="destructive" size="small" />
                    {intl.formatMessage(messages.invalidCount, {
                      count: intl.formatNumber(summary.invalid),
                    })}
                  </Box>
                ) : null}
              </>
            ) : (
              <Box
                tagName="span"
                display="inline-flex"
                alignY="center"
                spacing="1u"
                textTone="subtle"
              >
                <Spinner size="xs" />
                <FormattedMessage {...messages.checking} />
              </Box>
            )}
          </Box>
          {summary && !pending && invalidLines.length > 0 ? (
            <List variant="divided">
              {invalidLines.slice(0, SHOWN_INVALID_LINES).map((entry) => (
                <SkippedLineRow key={entry.line} entry={entry} />
              ))}
            </List>
          ) : null}
        </Box>
      ) : null}

      {submitting ? <DictionaryImportProgress chunks={chunks} importRun={importRun} /> : null}
      {stoppedMessage ? (
        <Text role="status" size="small">
          {stoppedMessage}
        </Text>
      ) : null}
      {error ? (
        <Text role="alert" size="small" tone="critical">
          {error}
        </Text>
      ) : null}
      <DialogFooter align="spaceBetween">
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...(previewFailed ? messages.checkFirst : messages.invalidSkipped)} />
        </Text>
        <Row spacing="1u" width="auto">
          <Button type="button" variant="outline" disabled={submitting} onClick={onCancel}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button type="submit" pending={submitting} disabled={pending || addCount === 0}>
            <FormattedMessage {...messages.addCount} values={{ count: addCount }} />
          </Button>
        </Row>
      </DialogFooter>
    </form>
  );
}
