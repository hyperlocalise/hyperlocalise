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
import { useId, useRef, useState } from "react";
import { FileTextIcon } from "@phosphor-icons/react";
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
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";

import type { DictionaryImportRunner } from "./dictionary-add-many-dialog";
import { dictionaryImportMessages as messages } from "./dictionary-import.messages";
import {
  DICTIONARY_IMPORT_MAX_BYTES,
  buildImportChunks,
  countEntriesByLocale,
  importFileFormat,
  mergeImportResults,
  parseDictionaryImportFile,
  type DictionaryImportFile,
  type DictionaryImportSummary,
} from "./dictionary-word-input";

type ChosenFile = { name: string; parsed: DictionaryImportFile };

export function DictionaryImportDialog({
  open,
  onOpenChange,
  locale,
  existingLocales,
  run,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locale: string;
  /** Locales the dictionary already has words in. */
  existingLocales: readonly string[];
  /** Sends one request with origin "file" and the file name. */
  run: (fileName: string) => DictionaryImportRunner;
  onDone: (summary: DictionaryImportSummary, fileName: string) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        {open ? (
          <ImportForm
            locale={locale}
            existingLocales={existingLocales}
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

function ImportForm({
  locale,
  existingLocales,
  run,
  submitting,
  setSubmitting,
  onCancel,
  onDone,
}: {
  locale: string;
  existingLocales: readonly string[];
  run: (fileName: string) => DictionaryImportRunner;
  submitting: boolean;
  setSubmitting: (value: boolean) => void;
  onCancel: () => void;
  onDone: (summary: DictionaryImportSummary, fileName: string) => void;
}) {
  const intl = useIntl();
  const inputRef = useRef<HTMLInputElement>(null);
  const groupId = useId();
  const [file, setFile] = useState<ChosenFile | null>(null);
  const [useFileLocales, setUseFileLocales] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const localeCounts = file?.parsed.hasLocaleColumn
    ? countEntriesByLocale(file.parsed.entries, locale)
    : [];

  async function choose(selected: File) {
    setError(null);
    const format = importFileFormat(selected.name);
    if (!format) {
      setError(intl.formatMessage(messages.unsupportedFile));
      return;
    }
    if (selected.size > DICTIONARY_IMPORT_MAX_BYTES) {
      setError(intl.formatMessage(messages.fileTooLarge));
      return;
    }
    try {
      const parsed = parseDictionaryImportFile(format, await selected.text());
      if (parsed.entries.length === 0) {
        setError(intl.formatMessage(messages.emptyFile));
        return;
      }
      setFile({ name: selected.name, parsed });
      setUseFileLocales(parsed.hasLocaleColumn);
    } catch {
      setError(intl.formatMessage(messages.fileUnreadable));
    }
  }

  async function submit() {
    if (!file) return;
    setSubmitting(true);
    setError(null);
    try {
      const chunks = buildImportChunks(
        file.parsed.entries,
        locale,
        file.parsed.hasLocaleColumn && useFileLocales,
      );
      const runner = run(file.name);
      const results = [];
      for (const chunk of chunks) {
        results.push({ chunk, result: await runner(chunk, { dryRun: false }) });
      }
      onDone(mergeImportResults(results), file.name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : intl.formatMessage(messages.importFailed));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          <FormattedMessage {...messages.importTitle} />
        </DialogTitle>
        <DialogDescription>
          <FormattedMessage {...messages.importDescription} />
        </DialogDescription>
      </DialogHeader>
      <input
        ref={inputRef}
        type="file"
        accept=".txt,.csv,.dic,text/plain,text/csv"
        className="hidden"
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (selected) void choose(selected);
        }}
      />
      {file ? (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-muted px-3.5 py-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-primary-muted text-primary">
            <FileTextIcon aria-hidden className="size-4.5" />
          </span>
          <div className="grid min-w-0 flex-1">
            <span className="truncate text-sm font-semibold">{file.name}</span>
            <span className="text-xs text-muted-foreground">
              {intl.formatMessage(messages.fileSummary, { count: file.parsed.lineCount })}
              {file.parsed.hasLocaleColumn
                ? ` · ${intl.formatMessage(messages.fileColumns)}`
                : null}
            </span>
          </div>
          <Button
            type="button"
            variant="link"
            size="sm"
            disabled={submitting}
            onClick={() => inputRef.current?.click()}
          >
            <FormattedMessage {...messages.replaceFile} />
          </Button>
        </div>
      ) : (
        <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
          <FileTextIcon data-icon="inline-start" />
          <FormattedMessage {...messages.chooseFile} />
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        <FormattedMessage {...messages.supportedFiles} />
      </p>

      {file?.parsed.hasLocaleColumn ? (
        <fieldset className="grid gap-2" aria-labelledby={groupId}>
          <legend id={groupId} className="mb-1 text-sm font-semibold">
            <FormattedMessage {...messages.importInto} />
          </legend>
          <ImportChoice
            name={groupId}
            checked={!useFileLocales}
            onSelect={() => setUseFileLocales(false)}
            title={intl.formatMessage(messages.localeOnly, { locale })}
            detail={intl.formatMessage(messages.localeOnlyHelp, { locale })}
          />
          <ImportChoice
            name={groupId}
            checked={useFileLocales}
            onSelect={() => setUseFileLocales(true)}
            title={intl.formatMessage(messages.allLocales)}
            detail={localeCounts
              .map((entry) =>
                intl.formatMessage(
                  existingLocales.includes(entry.locale)
                    ? messages.localeSummary
                    : messages.newLocale,
                  { locale: entry.locale, count: intl.formatNumber(entry.count) },
                ),
              )
              .join(" · ")}
          />
        </fieldset>
      ) : null}

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={submitting} onClick={onCancel}>
          <FormattedMessage {...messages.cancel} />
        </Button>
        <Button type="submit" disabled={submitting || !file}>
          {submitting ? <Spinner data-icon="inline-start" /> : null}
          <FormattedMessage {...messages.importWords} />
        </Button>
      </DialogFooter>
    </form>
  );
}

function ImportChoice({
  name,
  checked,
  onSelect,
  title,
  detail,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  title: string;
  detail: string;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3",
        checked ? "border-primary bg-primary-muted" : "border-border",
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onSelect}
        className="mt-1 size-4 accent-primary"
      />
      <span className="grid gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
}
