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
import { getLocaleLabel } from "@/lib/i18n/locales";

import {
  EmailFacts,
  EmailFrame,
  EmailHero,
  EmailLanguage,
  EmailLines,
  type EmailImages,
} from "./parts/email-parts";

type EmailedFile = EmailImages & {
  filename: string;
  requestId: string;
  /** Null when we found the language ourselves. */
  sourceLocale: string | null;
  targetLocale: string;
};

/** The answer to someone who emailed us a file: the translation is attached. */
export type TranslatedFileEmailProps = EmailedFile & {
  outputFilename: string;
  instructions: string | null;
};

/** The answer when the file could not be translated. */
export type UntranslatedFileEmailProps = EmailedFile & { reason: string };

function FileFrame({
  file: { imagesUrl, requestId },
  preview,
  children,
}: {
  file: EmailedFile;
  preview: string;
  children: React.ReactNode;
}) {
  return (
    <EmailFrame
      imagesUrl={imagesUrl}
      preview={preview}
      sender="Hyperlocalise"
      footer={`You get this because you emailed a file to translate. Request ${requestId}.`}
    >
      {children}
    </EmailFrame>
  );
}

function languageFacts({ imagesUrl, sourceLocale, targetLocale }: EmailedFile) {
  const language = (locale: string) => (
    <EmailLanguage
      imagesUrl={imagesUrl}
      locale={locale}
      readerLocale="en"
      name={getLocaleLabel(locale)}
      showCode
    />
  );
  return [
    { label: "From", value: sourceLocale ? language(sourceLocale) : "Found automatically" },
    { label: "Into", value: language(targetLocale) },
  ];
}

export function TranslatedFileEmail(props: TranslatedFileEmailProps) {
  const { imagesUrl, filename, outputFilename, instructions } = props;
  return (
    <FileFrame file={props} preview={`${outputFilename} is attached.`}>
      <EmailHero
        imagesUrl={imagesUrl}
        icon="done-green"
        status="Translation ready"
        title={filename}
        note="It is attached. Reply to this email if anything looks off, or if you need another language."
      />
      <EmailFacts
        facts={[
          ...languageFacts(props),
          { label: "Attached", value: outputFilename },
          ...(instructions
            ? [{ label: "You asked for", value: <EmailLines>{instructions}</EmailLines> }]
            : []),
        ]}
      />
    </FileFrame>
  );
}

export function UntranslatedFileEmail(props: UntranslatedFileEmailProps) {
  const { imagesUrl, filename, reason } = props;
  return (
    <FileFrame file={props} preview={`Couldn't translate ${filename}.`}>
      <EmailHero
        imagesUrl={imagesUrl}
        icon="failed-red"
        status="Couldn't translate"
        title={filename}
        note="Check the file and send it again. If it fails a second time, reply to this email and we'll look into it."
      />
      <EmailFacts
        facts={[
          { label: "Why", value: `${reason.charAt(0).toUpperCase()}${reason.slice(1)}` },
          ...languageFacts(props),
        ]}
      />
    </FileFrame>
  );
}

export function translatedFileText({
  filename,
  outputFilename,
  sourceLocale,
  targetLocale,
  instructions,
  requestId,
}: Omit<TranslatedFileEmailProps, "imagesUrl">): string {
  return [
    `Your translation is ready. ${filename} is now in ${getLocaleLabel(targetLocale)} (${targetLocale}), attached as ${outputFilename}.`,
    "",
    `From: ${sourceLocale ? `${getLocaleLabel(sourceLocale)} (${sourceLocale})` : "found automatically"}`,
    ...(instructions ? [`You asked for: ${instructions}`] : []),
    "",
    "Reply to this email if anything looks off, or if you need another language.",
    "",
    "Hyperlocalise Agent",
    `Request ID: ${requestId}`,
  ].join("\n");
}

export function untranslatedFileText({
  filename,
  reason,
  requestId,
}: Pick<UntranslatedFileEmailProps, "filename" | "reason" | "requestId">): string {
  return [
    `Sorry, I couldn't translate ${filename}.`,
    "",
    `What happened: ${reason}`,
    "Check the file and send it again. If it fails a second time, reply to this email and we'll look into it.",
    "",
    "Hyperlocalise Agent",
    `Request ID: ${requestId}`,
  ].join("\n");
}
