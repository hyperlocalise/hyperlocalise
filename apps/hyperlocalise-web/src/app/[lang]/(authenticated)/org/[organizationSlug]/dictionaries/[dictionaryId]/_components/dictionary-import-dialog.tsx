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
import { IconTile } from "@/components/ui/icon-tile";
import { useRef, useState } from "react";
import { FileTextIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { Box } from "@/components/ui/layout/box";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Text } from "@/components/ui/typography";

import type { DictionaryImportSummary } from "../store/dictionary-detail-store";
import { dictionaryImportMessages as messages } from "./dictionary-import.messages";
import {
  DictionaryImportProgress,
  useDictionaryImportRun,
  type DictionaryImportRunner,
} from "./dictionary-import-run";
import {
  DICTIONARY_IMPORT_MAX_BYTES,
  buildImportChunks,
  countEntriesByLocale,
  importFileFormat,
  parseDictionaryImportFile,
  type DictionaryImportChunk,
  type DictionaryImportFile,
} from "./dictionary-word-input";

type ChosenFile = { name: string; parsed: DictionaryImportFile };

export function DictionaryImportDialog({
  open,
  onOpenChange,
  locale,
  existingLocales,
  run,
  onDone,
  onPartlySaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locale: string;
  /** Locales the dictionary already has words in. */
  existingLocales: readonly string[];
  /** Sends one request with origin "file" and the file name. */
  run: (fileName: string) => DictionaryImportRunner;
  onDone: (summary: DictionaryImportSummary, fileName: string) => void;
  /** Some words were saved before a failure or a stop. The dialog stays open. */
  onPartlySaved: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent size="lg">
        {open ? (
          <ImportForm
            locale={locale}
            existingLocales={existingLocales}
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

function ImportForm({
  locale,
  existingLocales,
  run,
  submitting,
  setSubmitting,
  onCancel,
  onDone,
  onPartlySaved,
}: {
  locale: string;
  existingLocales: readonly string[];
  run: (fileName: string) => DictionaryImportRunner;
  submitting: boolean;
  setSubmitting: (value: boolean) => void;
  onCancel: () => void;
  onDone: (summary: DictionaryImportSummary, fileName: string) => void;
  /** Some words were saved before a failure or a stop. The dialog stays open. */
  onPartlySaved: () => void;
}) {
  const intl = useIntl();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<ChosenFile | null>(null);
  const [useFileLocales, setUseFileLocales] = useState(true);
  /** Why the chosen file can't be imported. */
  const [error, setError] = useState<string | null>(null);
  const [stoppedMessage, setStoppedMessage] = useState<string | null>(null);
  /** What the import in progress sends. */
  const [chunks, setChunks] = useState<readonly DictionaryImportChunk[]>([]);
  const { save, importRun } = useDictionaryImportRun();
  const localeCounts = file?.parsed.hasLocaleColumn
    ? countEntriesByLocale(file.parsed.entries, locale)
    : [];

  /** A file that can't be imported replaces the last one, so that one is not submitted by mistake. */
  function refuse(reason: MessageDescriptor) {
    setFile(null);
    setError(intl.formatMessage(reason));
  }

  async function choose(selected: File) {
    setError(null);
    setStoppedMessage(null);
    const format = importFileFormat(selected.name);
    if (!format) {
      refuse(messages.unsupportedFile);
      return;
    }
    if (selected.size > DICTIONARY_IMPORT_MAX_BYTES) {
      refuse(messages.fileTooLarge);
      return;
    }
    try {
      const parsed = parseDictionaryImportFile(format, await selected.text());
      if (parsed.entries.length === 0) {
        refuse(messages.emptyFile);
        return;
      }
      setFile({ name: selected.name, parsed });
      setUseFileLocales(parsed.hasLocaleColumn);
    } catch {
      refuse(messages.fileUnreadable);
    }
  }

  async function submit() {
    if (!file) return;
    setSubmitting(true);
    setError(null);
    setStoppedMessage(null);
    const fileChunks = buildImportChunks(
      file.parsed.entries,
      locale,
      file.parsed.hasLocaleColumn && useFileLocales,
    );
    setChunks(fileChunks);
    const { summary, unfinished } = await save(
      fileChunks,
      run(file.name),
      intl.formatMessage(messages.importFailed),
    );
    setSubmitting(false);
    if (unfinished === null) {
      onDone(summary, file.name);
      return;
    }
    if (unfinished.isError) {
      // The file is fine, so this is a notification. The form keeps the file and locale choice.
      const title = intl.formatMessage(messages.importFailed);
      if (summary.imported > 0 || unfinished.message === title) toast.error(unfinished.message);
      else toast.error(title, { description: unfinished.message });
    } else {
      setStoppedMessage(unfinished.message);
    }
    if (summary.imported > 0) onPartlySaved();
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
        hidden
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (selected) void choose(selected);
        }}
      />
      {file ? (
        <Box
          display="flex"
          alignY="center"
          spacing="1.5u"
          borderRadius="medium"
          border="standard"
          background="muted"
          padding="1.5u"
        >
          <IconTile tone="primary" size="lg">
            <FileTextIcon aria-hidden className="size-4.5" />
          </IconTile>
          <Box display="grid" minWidth="0" flexSize="grow">
            <Text tagName="span" lineClamp={1} size="small" weight="semibold">
              {file.name}
            </Text>
            <Text tagName="span" size="xsmall" tone="subtle">
              {intl.formatMessage(messages.fileSummary, { count: file.parsed.lineCount })}
              {file.parsed.hasLocaleColumn
                ? ` · ${intl.formatMessage(messages.fileColumns)}`
                : null}
            </Text>
          </Box>
          <Button
            type="button"
            variant="link"
            size="sm"
            disabled={submitting}
            onClick={() => inputRef.current?.click()}
          >
            <FormattedMessage {...messages.replaceFile} />
          </Button>
        </Box>
      ) : (
        <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
          <FileTextIcon data-icon="inline-start" />
          <FormattedMessage {...messages.chooseFile} />
        </Button>
      )}
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...messages.supportedFiles} />
      </Text>

      {file?.parsed.hasLocaleColumn ? (
        <RadioGroup
          label={<FormattedMessage {...messages.importInto} />}
          variant="card"
          value={useFileLocales ? "all" : "one"}
          disabled={submitting}
          onValueChange={(value) => setUseFileLocales(value === "all")}
        >
          <RadioGroupItem
            value="one"
            description={intl.formatMessage(messages.localeOnlyHelp, { locale })}
          >
            {intl.formatMessage(messages.localeOnly, { locale })}
          </RadioGroupItem>
          <RadioGroupItem
            value="all"
            description={localeCounts
              .map((entry) =>
                intl.formatMessage(
                  existingLocales.includes(entry.locale)
                    ? messages.localeSummary
                    : messages.newLocale,
                  { locale: entry.locale, count: intl.formatNumber(entry.count) },
                ),
              )
              .join(" · ")}
          >
            {intl.formatMessage(messages.allLocales)}
          </RadioGroupItem>
        </RadioGroup>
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
      <DialogFooter>
        <Button type="button" variant="outline" disabled={submitting} onClick={onCancel}>
          <FormattedMessage {...messages.cancel} />
        </Button>
        <Button type="submit" pending={submitting} disabled={!file}>
          <FormattedMessage {...messages.importWords} />
        </Button>
      </DialogFooter>
    </form>
  );
}
