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
import { useState } from "react";
import { FilesIcon, TextAaIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FileDropArea, FileRow } from "@/components/ui/file-drop-area";
import { FormDialog } from "@/components/ui/form-dialog";
import { Language, LanguageFlag } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { Text } from "@/components/ui/typography";

import type { DictionaryImportSummary } from "./dictionary-import-summary";
import { dictionaryImportMessages as messages } from "./dictionary-import.messages";
import {
  DictionaryImportProgress,
  useDictionaryImportRun,
} from "./sending-words/dictionary-import-run";
import {
  DICTIONARY_IMPORT_MAX_BYTES,
  buildImportChunks,
  countEntriesByLocale,
  importFileFormat,
  parseDictionaryImportFile,
  type DictionaryImportChunk,
  type DictionaryImportRunner,
  type DictionaryImportFile,
} from "./dictionary-word-input";

type DictionaryImportDialogProps = {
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
};

/** Adds the words of a file to one locale, or to the locales that the file names. */
export function DictionaryImportDialog(props: DictionaryImportDialogProps) {
  // Each time it opens it starts empty, and keeps the file while it fades out.
  const [opened, setOpened] = useState({ open: props.open, count: 0 });
  if (opened.open !== props.open) {
    setOpened({ open: props.open, count: opened.count + (props.open ? 1 : 0) });
  }
  return <DictionaryImportForm key={opened.count} {...props} />;
}

function DictionaryImportForm({
  open,
  onOpenChange,
  locale,
  existingLocales,
  run,
  onDone,
  onPartlySaved,
}: DictionaryImportDialogProps) {
  const intl = useIntl();
  const [file, setFile] = useState<{ source: File; parsed: DictionaryImportFile } | null>(null);
  const [useFileLocales, setUseFileLocales] = useState(true);
  /** Why the last file can't be imported. */
  const [refusal, setRefusal] = useState<MessageDescriptor | null>(null);
  const [stoppedMessage, setStoppedMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** What the import in progress sends. */
  const [chunks, setChunks] = useState<readonly DictionaryImportChunk[]>([]);
  const failure = useFailureNotice();
  const { save, importRun } = useDictionaryImportRun();
  const hasLocaleColumn = file?.parsed.hasLocaleColumn ?? false;
  const intoFileLocales = hasLocaleColumn && useFileLocales;

  function startOver() {
    setFile(null);
    setRefusal(null);
    setStoppedMessage(null);
    failure.clear();
  }

  async function choose(selected: File) {
    startOver();
    const format = importFileFormat(selected.name);
    if (!format) {
      setRefusal(messages.unsupportedFile);
      return;
    }
    if (selected.size > DICTIONARY_IMPORT_MAX_BYTES) {
      setRefusal(messages.fileTooLarge);
      return;
    }
    try {
      const parsed = parseDictionaryImportFile(format, await selected.text());
      if (parsed.entries.length === 0) {
        setRefusal(messages.emptyFile);
        return;
      }
      setFile({ source: selected, parsed });
      setUseFileLocales(parsed.hasLocaleColumn);
    } catch {
      setRefusal(messages.fileUnreadable);
    }
  }

  async function submit() {
    if (!file) return;
    setSubmitting(true);
    failure.clear();
    setStoppedMessage(null);
    const fileChunks = buildImportChunks(file.parsed.entries, locale, intoFileLocales);
    setChunks(fileChunks);
    const { summary, unfinished } = await save(
      fileChunks,
      run(file.source.name),
      intl.formatMessage(messages.importFailed),
    );
    setSubmitting(false);
    if (unfinished === null) {
      onDone(summary, file.source.name);
      return;
    }
    if (unfinished.isError) {
      failure.show(
        intl.formatMessage(
          summary.imported > 0 ? messages.importIncomplete : messages.importFailed,
        ),
        unfinished.message,
      );
    } else {
      setStoppedMessage(unfinished.message);
    }
    if (summary.imported > 0) onPartlySaved();
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!submitting) onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.importTitle} />}
      description={<FormattedMessage {...messages.importDescription} />}
      submitLabel={<FormattedMessage {...messages.importWords} />}
      submitDisabled={!file}
      pending={submitting}
      failure={failure.notice}
      warning={stoppedMessage}
      progress={
        submitting ? <DictionaryImportProgress chunks={chunks} importRun={importRun} /> : null
      }
      note={file ? <FormattedMessage {...messages.importNote} /> : null}
      onSubmit={() => void submit()}
    >
      {file ? (
        <FileRow
          file={file.source}
          detail={
            <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
              <TextAaIcon aria-hidden className="size-3.5" />
              {intl.formatMessage(messages.fileSummary, { count: file.parsed.lineCount })}
            </Row>
          }
          disabled={submitting}
          onRemove={startOver}
        />
      ) : (
        <FileDropArea
          accept=".txt,.csv,.dic,text/plain,text/csv"
          // This dialog says itself what is wrong with a file.
          includeRefused
          hint={<FormattedMessage {...messages.supportedFiles} />}
          error={refusal ? <FormattedMessage {...refusal} /> : null}
          onFiles={([selected]) => {
            if (selected) void choose(selected);
          }}
        />
      )}
      <OptionRow label={<FormattedMessage {...messages.importInto} />}>
        {hasLocaleColumn ? (
          <OptionSelect
            label={intl.formatMessage(messages.importInto)}
            value={useFileLocales ? "all" : "one"}
            disabled={submitting}
            onValueChange={(value) => setUseFileLocales(value === "all")}
            options={[
              {
                value: "all",
                label: intl.formatMessage(messages.allLocales),
                description: intl.formatMessage(messages.allLocalesHelp),
                icon: <FilesIcon className="size-3.5" aria-hidden />,
              },
              {
                value: "one",
                label: intl.formatMessage(messages.localeOnly, { locale }),
                description: intl.formatMessage(messages.localeOnlyHelp, { locale }),
                icon: <LanguageFlag locale={locale} />,
              },
            ]}
          />
        ) : (
          <Box paddingX="1u">
            <Language locale={locale} />
          </Box>
        )}
      </OptionRow>
      {file && intoFileLocales ? (
        <OptionRow label={<FormattedMessage {...messages.wordsPerLocale} />}>
          <Box paddingX="1u" paddingTop="0.5u">
            <List
              direction="row"
              spacing="1.5u"
              aria-label={intl.formatMessage(messages.wordsPerLocale)}
            >
              {countEntriesByLocale(file.parsed.entries, locale).map((entry) => (
                <ListItem key={entry.locale}>
                  <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
                    <Language locale={entry.locale} show="code" />
                    <Text tagName="span" size="inherit" numeric="tabular">
                      {intl.formatNumber(entry.count)}
                    </Text>
                    {existingLocales.includes(entry.locale) ? null : (
                      <Badge variant="outline" size="sm">
                        <FormattedMessage {...messages.newLocale} />
                      </Badge>
                    )}
                  </Row>
                </ListItem>
              ))}
            </List>
          </Box>
        </OptionRow>
      ) : null}
    </FormDialog>
  );
}
