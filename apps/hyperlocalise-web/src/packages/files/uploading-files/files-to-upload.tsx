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
import { useId, type ReactNode } from "react";
import { ArrowsLeftRightIcon, UploadSimpleIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { fileKindAndSize, FileRow } from "@/components/ui/file-drop-area";
import { Language, LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { formatFileSize } from "@/components/ui/format-file-size";
import { formatPercentDone, percentOf } from "@/lib/primitives/percent-done";
import type {
  TranslationImportProtections,
  TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { TranslationImportOptions } from "@/packages/files/importing-translations/translation-import-options";

import { filesToUploadMessages as messages } from "./files-to-upload.messages";
import { bytesToSend, fileProgress, type FileSending } from "./file-sending";
import { fileKey, MAX_PICKED_FILES, sourcePathForFile } from "./picked-files";
import type { TranslatedUpload } from "./translated-upload";

/** A choice for the whole upload. */
export type UploadOption = { checked: boolean; onCheckedChange: (checked: boolean) => void };

/** The translations that some picked files carry, and how to import them. */
export type UploadTranslations = {
  /** By `fileKey`. */
  uploads: ReadonlyMap<string, TranslatedUpload>;
  onIncludeChange: (file: File, include: boolean) => void;
  status: TranslationImportStatus;
  onStatusChange: (status: TranslationImportStatus) => void;
  protections: TranslationImportProtections;
  onProtectionsChange: (protections: TranslationImportProtections) => void;
  /** Whether the person's role may approve translations. */
  canApprove: boolean;
};

/** A file does not always say what language it is in. */
function languageOrUnknown(locale: string | null | undefined) {
  return locale ? <Language locale={locale} show="code" /> : "?";
}

/** The picked files, what the upload does with them, and how it goes. */
export function FilesToUpload({
  files,
  projectSourceLocale,
  wrongSourceLocales,
  checking = false,
  keepApproved,
  deleteMissingKeys,
  translations,
  uploading = false,
  progress = null,
  sending,
  stopping = false,
  onStop,
  result,
  onRemoveFile,
  onUpload,
}: {
  files: readonly File[];
  projectSourceLocale: string;
  /**
   * The source locale of each file whose source language is not the project's, by `fileKey`. Its
   * text is not source text here, so it blocks the upload.
   */
  wrongSourceLocales?: ReadonlyMap<string, string>;
  /** The files' source languages are still being read. The upload waits for them. */
  checking?: boolean;
  /** Keeps approved translations approved. Leave it out where the project does so anyway. */
  keepApproved?: UploadOption;
  /** Deletes the strings that a file no longer has. Leave it out for a connected TMS. */
  deleteMissingKeys?: UploadOption;
  translations?: UploadTranslations;
  uploading?: boolean;
  /** Files uploaded so far. */
  progress?: { completed: number; failed?: number; total: number } | null;
  /**
   * How far each file is, by `fileKey`. A file not in here waits for its turn. Files that failed
   * stay in here after the upload, so that each keeps its reason.
   */
  sending?: ReadonlyMap<string, FileSending>;
  /** The upload ends after the file being sent. */
  stopping?: boolean;
  /** The files left stay in the list. */
  onStop?: () => void;
  /** Why some of the files are still in the list after an upload. */
  result?: ReactNode;
  onRemoveFile: (file: File) => void;
  onUpload: () => void;
}) {
  const intl = useIntl();
  const bytes = bytesToSend(files, sending);
  const hasWrongSource = files.some((file) => wrongSourceLocales?.has(fileKey(file)));

  return (
    <Box tagName="section" borderRadius="medium" border="standard" background="muted" padding="2u">
      <Row spacing="1.5u" alignY="center" alignX="spaceBetween" collapseBelow="small">
        <Rows spacing="0.25u">
          <Title tagName="h2" typographyRole="group-title">
            <FormattedMessage {...messages.readyToUpload} />
          </Title>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...messages.filesSelected}
              values={{ count: files.length, max: MAX_PICKED_FILES }}
            />
          </TypographyP>
        </Rows>
        <Button
          type="button"
          pending={uploading}
          pendingLabel={<FormattedMessage {...messages.uploading} />}
          disabled={checking || hasWrongSource}
          onClick={onUpload}
          width="full-on-mobile"
        >
          <UploadSimpleIcon data-icon="inline-start" />
          <FormattedMessage {...messages.upload} />
        </Button>
      </Row>
      {progress ? (
        <Box paddingTop="1.5u">
          <OperationProgress
            label={
              <FormattedMessage
                {...(bytes.sent < bytes.total ? messages.uploadProgress : messages.finishing)}
                values={{ count: progress.total }}
              />
            }
            completed={bytes.sent}
            total={bytes.total}
            unit="bytes"
            failed={progress.failed}
            onStop={progress.total > 1 ? onStop : undefined}
            isStopping={stopping}
          />
        </Box>
      ) : null}
      {result ? <Box paddingTop="1.5u">{result}</Box> : null}
      {keepApproved ? (
        <UploadOptionCheckbox
          {...keepApproved}
          disabled={uploading}
          label={<FormattedMessage {...messages.keepApprovedTranslations} />}
          help={<FormattedMessage {...messages.keepApprovedTranslationsHelp} />}
        />
      ) : null}
      {deleteMissingKeys ? (
        <UploadOptionCheckbox
          {...deleteMissingKeys}
          disabled={uploading}
          label={<FormattedMessage {...messages.deleteMissingKeys} />}
          help={<FormattedMessage {...messages.deleteMissingKeysHelp} />}
        />
      ) : null}
      <Box paddingTop="1.5u">
        <List variant="divided" density="compact" frame="card">
          {files.map((file) => {
            const translated = translations?.uploads.get(fileKey(file));
            const sent = sending?.get(fileKey(file));
            const wrongSourceLocale = wrongSourceLocales?.get(fileKey(file));
            return (
              <ListItem key={fileKey(file)}>
                <FileRow
                  file={file}
                  path={sourcePathForFile(file)}
                  frame="none"
                  progress={fileProgress(file, sent, uploading)}
                  problem={
                    sent?.state !== "failed" ? null : sent.reason ? (
                      <FormattedMessage
                        {...messages.fileFailedWithReason}
                        values={{ reason: sent.reason }}
                      />
                    ) : (
                      <FormattedMessage {...messages.fileFailed} />
                    )
                  }
                  disabled={uploading}
                  onRemove={() => onRemoveFile(file)}
                  detail={
                    <Row
                      spacing="1u"
                      spacingY="0.5u"
                      alignY="center"
                      wrap="wrap"
                      constrainChildren={false}
                    >
                      {uploading && sent?.state !== "failed" ? (
                        <SendingFile file={file} sending={sent} />
                      ) : (
                        fileKindAndSize(intl, file)
                      )}
                      {translated ? (
                        <Badge intent="info" appearance="muted">
                          <ArrowsLeftRightIcon className="size-3" aria-hidden="true" />
                          {translated.summary.format === "xcstrings" ? (
                            <FormattedMessage
                              {...messages.catalogBadge}
                              values={{
                                source: languageOrUnknown(translated.summary.sourceLocale),
                                count: translated.summary.targets.filter(
                                  (target) => target.translatedUnits > 0,
                                ).length,
                              }}
                            />
                          ) : (
                            <FormattedMessage
                              {...messages.bilingualBadge}
                              values={{
                                source: languageOrUnknown(translated.summary.sourceLocale),
                                target: languageOrUnknown(translated.summary.targets[0]?.locale),
                              }}
                            />
                          )}
                        </Badge>
                      ) : null}
                    </Row>
                  }
                />
                {wrongSourceLocale ? (
                  <Box
                    tagName="p"
                    display="flex"
                    alignY="start"
                    spacing="1u"
                    textSize="xsmall"
                    textTone="critical"
                    paddingTop="1u"
                  >
                    <WarningIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <Box tagName="span" minWidth="0">
                      <FormattedMessage
                        {...messages.bilingualWrongSource}
                        values={{
                          fileLocale: <Language locale={wrongSourceLocale} show="code" />,
                          projectLocale: <Language locale={projectSourceLocale} show="code" />,
                        }}
                      />
                    </Box>
                  </Box>
                ) : translated ? (
                  <TranslatedUploadOption
                    upload={translated}
                    disabled={uploading}
                    onIncludeChange={(include) => translations?.onIncludeChange(file, include)}
                  />
                ) : null}
              </ListItem>
            );
          })}
        </List>
      </Box>
      {translations && [...translations.uploads.values()].some(({ include }) => include) ? (
        <Box paddingTop="1.5u">
          <TranslationImportOptions
            status={translations.status}
            onStatusChange={translations.onStatusChange}
            protections={translations.protections}
            onProtectionsChange={translations.onProtectionsChange}
            disabled={uploading}
            canApprove={translations.canApprove}
          />
        </Box>
      ) : null}
    </Box>
  );
}

/** The line under a file's name while the upload runs. */
function SendingFile({
  file,
  sending,
}: {
  file: File;
  sending: Exclude<FileSending, { state: "failed" }> | undefined;
}) {
  const intl = useIntl();
  const size = formatFileSize(intl, file.size);
  switch (sending?.state) {
    case undefined:
      return <FormattedMessage {...messages.fileWaiting} values={{ size }} />;
    case "sending":
      return (
        <Text tagName="span" size="inherit" numeric="tabular">
          <FormattedMessage
            {...messages.fileSending}
            values={{
              sent: formatFileSize(intl, sending.sent),
              size,
              percent: formatPercentDone(intl, percentOf(sending.sent, file.size)),
            }}
          />
        </Text>
      );
    case "finishing":
      return <FormattedMessage {...messages.fileFinishing} values={{ size }} />;
    case "uploaded":
      return <FormattedMessage {...messages.fileUploaded} values={{ size }} />;
  }
}

function UploadOptionCheckbox({
  checked,
  onCheckedChange,
  disabled,
  label,
  help,
  paddingTop = "1.5u",
}: UploadOption & {
  disabled: boolean;
  label: ReactNode;
  help: ReactNode;
  paddingTop?: "1u" | "1.5u";
}) {
  const id = useId();
  const helpId = `${id}-help`;
  return (
    <Box display="flex" alignY="start" spacing="1u" paddingTop={paddingTop}>
      <Checkbox
        id={id}
        aria-describedby={helpId}
        align="text"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(next === true)}
      />
      <Box minWidth="0">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <TypographyP id={helpId} size="small" tone="subtle">
          {help}
        </TypographyP>
      </Box>
    </Box>
  );
}

function TranslatedUploadOption({
  upload,
  disabled,
  onIncludeChange,
}: {
  upload: TranslatedUpload;
  disabled: boolean;
  onIncludeChange: (include: boolean) => void;
}) {
  const intl = useIntl();
  const skipped =
    upload.skippedLocales.length > 0 ? (
      <LanguageList locales={upload.skippedLocales} show="code" />
    ) : null;

  if (upload.locales.length === 0) {
    return (
      <Box
        tagName="p"
        display="flex"
        alignY="start"
        spacing="1u"
        textSize="xsmall"
        textTone="warn"
        paddingTop="1u"
      >
        <WarningIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        {skipped ? (
          <FormattedMessage
            {...messages.bilingualLocaleMissing}
            values={{ locale: skipped, count: upload.skippedLocales.length }}
          />
        ) : (
          <FormattedMessage {...messages.bilingualLocaleUnknown} />
        )}
      </Box>
    );
  }

  const [firstLocale] = upload.locales;
  return (
    <UploadOptionCheckbox
      checked={upload.include}
      onCheckedChange={onIncludeChange}
      disabled={disabled}
      paddingTop="1u"
      label={
        upload.locales.length === 1 && firstLocale ? (
          <FormattedMessage
            {...messages.bilingualAlsoImport}
            values={{ locale: <Language locale={firstLocale.locale} show="code" /> }}
          />
        ) : (
          <FormattedMessage
            {...messages.catalogAlsoImport}
            values={{
              count: upload.locales.length,
              locales: <LanguageList locales={upload.locales.map((entry) => entry.locale)} />,
            }}
          />
        )
      }
      help={
        <>
          {upload.summary.format === "xcstrings" ? (
            <FormattedMessage
              {...messages.catalogAlsoImportHelp}
              values={{
                details: intl.formatList(
                  upload.locales.map((entry) =>
                    intl.formatMessage(messages.catalogLocaleProgress, {
                      locale: entry.locale,
                      translated: entry.translatedUnits,
                      total: upload.summary.totalUnits,
                    }),
                  ),
                  { type: "unit" },
                ),
              }}
            />
          ) : (
            <FormattedMessage
              {...messages.bilingualAlsoImportHelp}
              values={{
                translated: firstLocale?.translatedUnits ?? 0,
                total: upload.summary.totalUnits,
              }}
            />
          )}
          {skipped ? (
            <>
              {" "}
              <FormattedMessage
                {...messages.bilingualLocalesSkipped}
                values={{ locales: skipped, count: upload.skippedLocales.length }}
              />
            </>
          ) : null}
        </>
      }
    />
  );
}
