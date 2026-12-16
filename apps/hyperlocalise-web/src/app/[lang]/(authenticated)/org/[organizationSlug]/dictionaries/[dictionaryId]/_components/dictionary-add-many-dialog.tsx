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
import { useEffect, useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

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
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

import { dictionaryImportMessages as messages } from "./dictionary-import.messages";
import { SkippedLineRow } from "./dictionary-import-result";
import {
  DICTIONARY_ADD_MANY_MAX,
  buildImportChunks,
  mergeImportResults,
  splitPastedWords,
  type DictionaryImportChunk,
  type DictionaryImportChunkResult,
  type DictionaryImportSummary,
} from "./dictionary-word-input";

const PREVIEW_DELAY_MS = 350;
const SHOWN_INVALID_LINES = 5;

export type DictionaryImportRunner = (
  chunk: DictionaryImportChunk,
  options: { dryRun: boolean },
) => Promise<DictionaryImportChunkResult>;

async function runChunks(
  chunks: readonly DictionaryImportChunk[],
  run: DictionaryImportRunner,
  dryRun: boolean,
): Promise<DictionaryImportSummary> {
  const results = [];
  for (const chunk of chunks) {
    results.push({ chunk, result: await run(chunk, { dryRun }) });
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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dictionaryId: string;
  locale: string;
  /** Sends one request with origin "paste". */
  run: DictionaryImportRunner;
  onDone: (summary: DictionaryImportSummary) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        {open ? (
          <AddManyForm
            dictionaryId={dictionaryId}
            locale={locale}
            run={run}
            submitting={submitting}
            setSubmitting={setSubmitting}
            onCancel={() => onOpenChange(false)}
            onDone={onDone}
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
}: {
  dictionaryId: string;
  locale: string;
  run: DictionaryImportRunner;
  submitting: boolean;
  setSubmitting: (value: boolean) => void;
  onCancel: () => void;
  onDone: (summary: DictionaryImportSummary) => void;
}) {
  const intl = useIntl();
  const textareaId = useId();
  const helpId = useId();
  const [text, setText] = useState("");
  const [debounced, setDebounced] = useState("");
  const [error, setError] = useState<string | null>(null);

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
    queryFn: () => runChunks(chunks, run, true),
  });

  const summary = chunks.length > 0 ? preview.data : undefined;
  const alreadyCount = summary?.duplicates ?? 0;
  const invalidLines =
    summary?.skippedLines.filter(
      (entry) => entry.reason !== "already_in_dictionary" && entry.reason !== "duplicate_in_file",
    ) ?? [];
  const pending = text !== debounced || preview.isFetching;
  const addCount = summary?.imported ?? 0;

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      onDone(await runChunks(chunks, run, false));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : intl.formatMessage(messages.addManyFailed));
    } finally {
      setSubmitting(false);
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
          <FormattedMessage {...messages.addManyDescription} values={{ locale }} />
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor={textareaId}>
          <FormattedMessage {...messages.wordsLabel} />
        </Label>
        <Textarea
          id={textareaId}
          value={text}
          autoFocus
          rows={7}
          aria-describedby={helpId}
          onChange={(event) => setText(event.target.value)}
          className="font-mono text-sm"
        />
        <p id={helpId} className="text-xs text-muted-foreground">
          {allEntries.length > DICTIONARY_ADD_MANY_MAX
            ? intl.formatMessage(messages.tooManyWords, {
                max: intl.formatNumber(DICTIONARY_ADD_MANY_MAX),
              })
            : intl.formatMessage(messages.addManyHelp, {
                max: intl.formatNumber(DICTIONARY_ADD_MANY_MAX),
              })}
        </p>
      </div>

      {chunks.length > 0 ? (
        <div className="overflow-hidden rounded-lg border border-border" aria-live="polite">
          <div className="flex flex-wrap items-center gap-4 bg-muted px-4 py-2 text-xs font-semibold">
            {summary && !pending ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="size-1.5 rounded-full bg-success" />
                  {intl.formatMessage(messages.newCount, { count: intl.formatNumber(addCount) })}
                </span>
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <span aria-hidden className="size-1.5 rounded-full bg-muted-foreground/60" />
                  {intl.formatMessage(messages.alreadyCount, {
                    count: intl.formatNumber(alreadyCount),
                  })}
                </span>
                {summary.invalid > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-destructive">
                    <span aria-hidden className="size-1.5 rounded-full bg-destructive" />
                    {intl.formatMessage(messages.invalidCount, {
                      count: intl.formatNumber(summary.invalid),
                    })}
                  </span>
                ) : null}
              </>
            ) : (
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                <Spinner className="size-3" />
                <FormattedMessage {...messages.checking} />
              </span>
            )}
          </div>
          {summary && !pending && invalidLines.length > 0 ? (
            <ul className="divide-y divide-border">
              {invalidLines.slice(0, SHOWN_INVALID_LINES).map((entry) => (
                <SkippedLineRow key={entry.line} entry={entry} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <DialogFooter className="items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          <FormattedMessage {...messages.invalidSkipped} />
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={submitting} onClick={onCancel}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button type="submit" disabled={submitting || pending || addCount === 0}>
            {submitting ? <Spinner data-icon="inline-start" /> : null}
            <FormattedMessage {...messages.addCount} values={{ count: addCount }} />
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
