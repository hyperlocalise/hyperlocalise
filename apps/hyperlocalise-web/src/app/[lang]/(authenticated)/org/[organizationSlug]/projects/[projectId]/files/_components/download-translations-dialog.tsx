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
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { useEffect, useState } from "react";
import {
  CheckCircleIcon,
  DownloadSimpleIcon,
  FilesIcon,
  FlaskIcon,
  GlobeIcon,
  TranslateIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Language, LanguageFlag } from "@/components/ui/language";
import { List, ListItem } from "@/components/ui/list";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OptionCheckbox, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { ResultList } from "@/components/ui/result-list";
import { Text } from "@/components/ui/typography";
import { readApiResponseError } from "@/lib/api-error";
import type { ProjectDeliveryRequirement } from "@/lib/go-svc/go-svc-client.types";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  DEFAULT_PSEUDO_LOCALE_REGION,
  isProjectLocale,
  PSEUDO_LOCALE_REGIONS,
  pseudoLocale,
} from "@/lib/projects/files/pseudo-translation";
import {
  startTranslationBuild,
  translationBuildDownloadHref,
  waitForTranslationBuild,
} from "@/lib/projects/files/translation-build-client";

import { DeliveryNeeds } from "../../_components/delivery-needs";
import { downloadTranslationsDialogMessages as messages } from "./download-translations-dialog.messages";

type DownloadTranslationsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePaths: readonly string[];
  initialSourcePath: string;
  sourceLocale: string;
  targetLocales: readonly string[];
  /** The files page's branch; the default branch when left out. */
  branch?: string | null;
  /**
   * The project's delivery requirement, once loaded, or `unknown` when it could not be. Above
   * `any` the server leaves out what is not ready whatever is asked, so the dialog says so
   * instead of offering the choice.
   */
  deliveryRequirement?: ProjectDeliveryRequirement | "unknown";
  /** Called once everything downloaded, with the words to show where people started it. */
  onDownloaded?: (label: string) => void;
};

/** The value that downloads every target locale. */
const ALL_LOCALES = "__all__";
/** The value that downloads a pseudo-translation, which no project language has. */
const PSEUDO = "__pseudo__";
/** What each pseudo-locale does to "Pay now". */
const PSEUDO_EXAMPLES = {
  XA: { message: messages.pseudoAccents, example: "Ṕâẏ ńŏẘ" },
  XB: { message: messages.pseudoBrackets, example: "[!! Ṕâẏẏẏ ńŏŏŏẘ !!]" },
  XC: { message: messages.pseudoLong, example: "မြ······Ṕâẏ ńŏẘ······မြ" },
  XD: { message: messages.pseudoReadable, example: "မြ······Pâẏ nŏw······မြ" },
} as const;

/** Most files the dialog names when a zip leaves some out; the rest are counted. */
const MAX_LEFT_OUT_FILES_SHOWN = 50;

export type DownloadTranslationsOptions = {
  branch?: string | null;
  approvedOnly: boolean;
  skipUntranslatedStrings: boolean;
  skipUntranslatedFiles: boolean;
  /** The locale is a pseudo-locale. */
  pseudo?: boolean;
};

const DEFAULT_OPTIONS: DownloadTranslationsOptions = {
  approvedOnly: false,
  skipUntranslatedStrings: false,
  skipUntranslatedFiles: false,
};

function buildDownloadHref(
  organizationSlug: string,
  projectId: string,
  sourcePath: string,
  locale: string,
  options: DownloadTranslationsOptions = DEFAULT_OPTIONS,
) {
  const params = new URLSearchParams({ sourcePath, locale });
  if (options.branch) params.set("branch", options.branch);
  if (options.pseudo) params.set("pseudo", "true");
  if (options.approvedOnly) params.set("approvedOnly", "true");
  if (options.skipUntranslatedStrings) params.set("skipUntranslatedStrings", "true");
  if (options.skipUntranslatedFiles) params.set("skipUntranslatedFiles", "true");
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files/translations/download?${params.toString()}`;
}

function parseDownloadFilename(contentDisposition: string | null, fallback: string) {
  if (!contentDisposition) {
    return fallback;
  }

  const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return fallback;
    }
  }

  const quotedMatch = contentDisposition.match(/filename="([^"]+)"/i);
  if (quotedMatch?.[1]) {
    return quotedMatch[1];
  }

  return fallback;
}

/** Saves the file at a same-origin URL under the name its response gives. */
async function saveDownload(href: string, fallbackName: string, failedMessage: string) {
  const response = await fetch(href);

  if (!response.ok) {
    throw await readApiResponseError(response, failedMessage);
  }

  const blob = await response.blob();
  const filename = parseDownloadFilename(response.headers.get("Content-Disposition"), fallbackName);
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }
}

/** Downloads one file in its own format. */
async function downloadTranslationFile(
  organizationSlug: string,
  projectId: string,
  sourcePath: string,
  locale: string,
  failedMessage: string,
  options: DownloadTranslationsOptions,
): Promise<void> {
  await saveDownload(
    buildDownloadHref(organizationSlug, projectId, sourcePath, locale, options),
    `${sourcePath}-${locale}`,
    failedMessage,
  );
}

/** Names the files and locales a zip does not have. */
function LeftOutFiles({ files }: { files: readonly { sourcePath: string; locale: string }[] }) {
  const more = files.length - MAX_LEFT_OUT_FILES_SHOWN;
  return (
    <List spacing="0">
      {files.slice(0, MAX_LEFT_OUT_FILES_SHOWN).map(({ sourcePath, locale }) => (
        <ListItem key={`${locale}:${sourcePath}`}>
          <Text tagName="span" breakBehavior="all" size="inherit">
            <FormattedMessage
              {...messages.buildLeftOutFile}
              values={{ sourcePath, locale: <Language locale={locale} show="code" /> }}
            />
          </Text>
        </ListItem>
      ))}
      {more > 0 ? (
        <ListItem>
          <FormattedMessage {...messages.buildLeftOutMore} values={{ count: more }} />
        </ListItem>
      ) : null}
    </List>
  );
}

export function DownloadTranslationsDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePaths,
  initialSourcePath,
  sourceLocale,
  targetLocales,
  branch,
  deliveryRequirement = "any",
  onDownloaded,
}: DownloadTranslationsDialogProps) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const clearFailure = failure.clear;
  const heldBackUntil =
    deliveryRequirement === "any" || deliveryRequirement === "unknown" ? null : deliveryRequirement;
  // What the person picked, or null for the default. The lists can load or refresh while the
  // dialog is open, which must not undo a choice.
  const [chosenLocale, setLocale] = useState<string | null>(null);
  const [chosenSourcePaths, setChosenSourcePaths] = useState<string[] | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  /** A zip that downloaded without some of the files. The dialog stays open to say which. */
  const [incompleteZip, setIncompleteZip] = useState<{
    fileCount: number;
    leftOut: readonly { sourcePath: string; locale: string }[];
  } | null>(null);
  const [chosenApprovedOnly, setApprovedOnly] = useState(false);
  const approvedOnly = heldBackUntil !== null || chosenApprovedOnly;
  const [skipUntranslatedStrings, setSkipUntranslatedStrings] = useState(false);
  const [skipUntranslatedFiles, setSkipUntranslatedFiles] = useState(false);
  const [chosenPseudoRegion, setPseudoRegion] = useState(DEFAULT_PSEUDO_LOCALE_REGION);

  useEffect(() => {
    if (open) {
      setLocale(null);
      setChosenSourcePaths(null);
      setIncompleteZip(null);
      clearFailure();
    }
  }, [clearFailure, initialSourcePath, open]);

  const locale =
    chosenLocale !== null &&
    (chosenLocale === ALL_LOCALES ||
      chosenLocale === PSEUDO ||
      targetLocales.includes(chosenLocale))
      ? chosenLocale
      : (targetLocales[0] ?? PSEUDO);
  const isPseudo = locale === PSEUDO;
  const pseudoRegions = PSEUDO_LOCALE_REGIONS.filter(
    (region) =>
      !isProjectLocale({ sourceLocale, targetLocales }, pseudoLocale(sourceLocale, region)),
  );
  const pseudoRegion = pseudoRegions.includes(chosenPseudoRegion)
    ? chosenPseudoRegion
    : (pseudoRegions[0] ?? chosenPseudoRegion);
  const exportLocale = isPseudo ? pseudoLocale(sourceLocale, pseudoRegion) : locale;
  const selectedSourcePaths =
    chosenSourcePaths?.filter((path) => sourcePaths.includes(path)) ??
    (sourcePaths.includes(initialSourcePath) ? [initialSourcePath] : sourcePaths.slice(0, 1));

  const toggleSourcePath = (sourcePath: string) => {
    setChosenSourcePaths(
      selectedSourcePaths.includes(sourcePath)
        ? selectedSourcePaths.filter((path) => path !== sourcePath)
        : [...selectedSourcePaths, sourcePath],
    );
  };

  const handleDownload = async () => {
    clearFailure();
    setIsDownloading(true);
    const options: DownloadTranslationsOptions = isPseudo
      ? { ...DEFAULT_OPTIONS, branch, pseudo: true }
      : { branch, approvedOnly, skipUntranslatedStrings, skipUntranslatedFiles };

    try {
      if (selectedSourcePaths.length === 1 && locale !== ALL_LOCALES) {
        const sourcePath = selectedSourcePaths[0]!;
        await downloadTranslationFile(
          organizationSlug,
          projectId,
          sourcePath,
          exportLocale,
          intl.formatMessage(messages.downloadFileFailed, { sourcePath }),
          options,
        );
        onOpenChange(false);
        onDownloaded?.(intl.formatMessage(messages.buildSuccess, { count: 1 }));
        return;
      }

      // Several files, or every locale, are built in the background into one zip.
      const failedMessage = intl.formatMessage(messages.buildFailed);
      const started = await startTranslationBuild({
        organizationSlug,
        projectId,
        locales: locale === ALL_LOCALES ? undefined : [exportLocale],
        sourcePaths: selectedSourcePaths,
        ...options,
        fallbackMessage: failedMessage,
      });
      const build = await waitForTranslationBuild({
        organizationSlug,
        projectId,
        buildId: started.id,
        fallbackMessage: failedMessage,
      });
      if (build.status === "failed") {
        throw new Error(failedMessage);
      }
      if (build.fileCount === 0) {
        failure.show(intl.formatMessage(messages.buildEmpty));
        return;
      }
      await saveDownload(
        translationBuildDownloadHref({ organizationSlug, projectId, buildId: build.id }),
        "translations.zip",
        failedMessage,
      );
      const leftOut = [...build.skipped, ...build.failures];
      if (leftOut.length > 0) {
        setIncompleteZip({ fileCount: build.fileCount, leftOut });
        return;
      }
      onOpenChange(false);
      onDownloaded?.(intl.formatMessage(messages.buildSuccess, { count: build.fileCount }));
    } catch (error) {
      failure.show(intl.formatMessage(messages.downloadFailed), error);
    } finally {
      setIsDownloading(false);
    }
  };

  const hasSourcePaths = sourcePaths.length > 0;
  const [firstSourcePath] = selectedSourcePaths;
  const otherFileCount = selectedSourcePaths.length - 1;
  const fileCount =
    selectedSourcePaths.length * (locale === ALL_LOCALES ? targetLocales.length : 1);
  const pseudoHelp = (region: keyof typeof PSEUDO_EXAMPLES) =>
    intl.formatMessage(PSEUDO_EXAMPLES[region].message, {
      example: PSEUDO_EXAMPLES[region].example,
      locale: pseudoLocale(sourceLocale, "XC"),
    });
  const sourceFilesLabel = intl.formatMessage(messages.sourceFilesLabel);
  const targetLocaleLabel = intl.formatMessage(messages.targetLocaleLabel);
  const stringsLabel = intl.formatMessage(messages.stringsLabel);

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      submitLabel={<FormattedMessage {...messages.download} />}
      submitIcon={<DownloadSimpleIcon data-icon="inline-start" />}
      submitDisabled={fileCount === 0}
      pending={isDownloading}
      failure={failure.notice}
      warning={
        deliveryRequirement === "unknown" && !isPseudo && !incompleteZip ? (
          <FormattedMessage {...messages.deliveryUnknown} />
        ) : null
      }
      note={
        !hasSourcePaths || incompleteZip ? null : fileCount === 0 ? (
          <FormattedMessage {...messages.selectSourceFile} />
        ) : (
          <FormattedMessage
            {...(skipUntranslatedFiles && !isPseudo
              ? messages.fileCountAtMost
              : messages.fileCount)}
            values={{ count: fileCount }}
          />
        )
      }
      closeOnly={incompleteZip ? <FormattedMessage {...messages.done} /> : null}
      onSubmit={() => void handleDownload()}
    >
      {incompleteZip ? (
        <ResultList
          lines={[
            {
              id: "downloaded",
              status: "done",
              text: (
                <FormattedMessage
                  {...messages.buildSuccess}
                  values={{ count: incompleteZip.fileCount }}
                />
              ),
            },
            {
              id: "left-out",
              status: "problem",
              text: (
                <FormattedMessage
                  {...messages.buildIncomplete}
                  values={{ count: incompleteZip.leftOut.length }}
                />
              ),
              detail: <LeftOutFiles files={incompleteZip.leftOut} />,
            },
          ]}
        />
      ) : !hasSourcePaths ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.noSourceFiles} />
        </Text>
      ) : (
        <Box>
          <OptionRow label={sourceFilesLabel}>
            <PropertyMenu
              multiple
              showCaret
              width="2xl"
              name={sourceFilesLabel}
              icon={
                otherFileCount > 0 || firstSourcePath === undefined ? (
                  <FilesIcon />
                ) : (
                  <FileKindIcon path={firstSourcePath} size="small" />
                )
              }
              empty={firstSourcePath === undefined}
              value={
                firstSourcePath === undefined ? (
                  intl.formatMessage(messages.sourceFilesPlaceholder)
                ) : otherFileCount > 0 && selectedSourcePaths.length === sourcePaths.length ? (
                  intl.formatMessage(messages.allFiles, { count: sourcePaths.length })
                ) : (
                  <Row tagName="span" spacing="0.5u" alignY="center">
                    <MiddleCutText>{firstSourcePath}</MiddleCutText>
                    {otherFileCount > 0 ? (
                      <Text tagName="span" size="small" tone="subtle" numeric="tabular">
                        {intl.formatNumber(otherFileCount, { signDisplay: "always" })}
                      </Text>
                    ) : null}
                  </Row>
                )
              }
              disabled={isDownloading}
              searchPlaceholder={intl.formatMessage(messages.searchFiles)}
              onSelectAll={
                sourcePaths.length > 1 && selectedSourcePaths.length < sourcePaths.length
                  ? () => setChosenSourcePaths([...sourcePaths])
                  : undefined
              }
              onClear={
                sourcePaths.length > 1 && selectedSourcePaths.length > 0
                  ? () => setChosenSourcePaths([])
                  : undefined
              }
              groups={[
                {
                  id: "files",
                  options: sourcePaths.map((sourcePath) => ({
                    value: sourcePath,
                    label: sourcePath,
                    cutLabel: "middle",
                    icon: <FileKindIcon path={sourcePath} size="small" />,
                    checked: selectedSourcePaths.includes(sourcePath),
                    onSelect: () => toggleSourcePath(sourcePath),
                  })),
                },
              ]}
            />
          </OptionRow>

          <OptionRow
            label={targetLocaleLabel}
            help={
              isPseudo ? (
                <>
                  {pseudoHelp(pseudoRegion)}
                  {targetLocales.length === 0 ? (
                    <Text size="xsmall" tone="subtle">
                      <FormattedMessage {...messages.noTargetLocales} />
                    </Text>
                  ) : null}
                </>
              ) : null
            }
          >
            <PropertyMenu
              showCaret
              width="xl"
              name={targetLocaleLabel}
              icon={
                isPseudo ? (
                  <FlaskIcon />
                ) : locale === ALL_LOCALES ? (
                  <GlobeIcon />
                ) : (
                  <LanguageFlag locale={locale} />
                )
              }
              value={
                isPseudo
                  ? intl.formatMessage(messages.pseudoValue, { locale: exportLocale })
                  : locale === ALL_LOCALES
                    ? intl.formatMessage(messages.allLocales, { count: targetLocales.length })
                    : formatLocaleDisplayName(intl, locale)
              }
              disabled={isDownloading}
              searchPlaceholder={intl.formatMessage(messages.searchLocales)}
              groups={[
                {
                  id: "all",
                  options:
                    targetLocales.length > 1
                      ? [
                          {
                            value: ALL_LOCALES,
                            label: intl.formatMessage(messages.allLocales, {
                              count: targetLocales.length,
                            }),
                            icon: <GlobeIcon />,
                            checked: locale === ALL_LOCALES,
                            onSelect: () => setLocale(ALL_LOCALES),
                          },
                        ]
                      : [],
                },
                {
                  id: "locales",
                  options: targetLocales.map((targetLocale) => ({
                    value: targetLocale,
                    label: formatLocaleDisplayName(intl, targetLocale),
                    keywords: [targetLocale],
                    detail: targetLocale,
                    icon: <LanguageFlag locale={targetLocale} />,
                    checked: locale === targetLocale,
                    onSelect: () => setLocale(targetLocale),
                  })),
                },
                {
                  id: "pseudo",
                  heading: intl.formatMessage(messages.pseudo),
                  options: pseudoRegions.map((region) => ({
                    value: pseudoLocale(sourceLocale, region),
                    label: pseudoLocale(sourceLocale, region),
                    keywords: [intl.formatMessage(messages.pseudo)],
                    description: pseudoHelp(region),
                    icon: <FlaskIcon />,
                    checked: isPseudo && region === pseudoRegion,
                    onSelect: () => {
                      setLocale(PSEUDO);
                      setPseudoRegion(region);
                    },
                  })),
                },
              ]}
            />
          </OptionRow>

          {isPseudo ? null : (
            <>
              {heldBackUntil ? (
                <OptionRow
                  label={stringsLabel}
                  help={<FormattedMessage {...messages.deliveryHint} />}
                >
                  <Box paddingStart="1u">
                    <DeliveryNeeds requirement={heldBackUntil} />
                  </Box>
                </OptionRow>
              ) : (
                <OptionRow
                  label={stringsLabel}
                  help={
                    <FormattedMessage
                      {...(approvedOnly ? messages.approvedOnlyNote : messages.allTranslationsNote)}
                    />
                  }
                >
                  <OptionSelect
                    label={stringsLabel}
                    value={approvedOnly ? "approved" : "all"}
                    disabled={isDownloading}
                    onValueChange={(value) => setApprovedOnly(value === "approved")}
                    options={[
                      {
                        value: "all",
                        label: intl.formatMessage(messages.allTranslations),
                        description: intl.formatMessage(messages.allTranslationsNote),
                        icon: <TranslateIcon aria-hidden className="size-4 text-primary" />,
                      },
                      {
                        value: "approved",
                        label: intl.formatMessage(messages.approvedOnly),
                        description: intl.formatMessage(messages.approvedOnlyNote),
                        icon: (
                          <CheckCircleIcon
                            aria-hidden
                            weight="fill"
                            className="size-4 text-success"
                          />
                        ),
                      },
                    ]}
                  />
                </OptionRow>
              )}
              <OptionRow label={<FormattedMessage {...messages.untranslatedLabel} />}>
                <OptionCheckbox
                  checked={skipUntranslatedStrings}
                  disabled={isDownloading}
                  onCheckedChange={setSkipUntranslatedStrings}
                >
                  <FormattedMessage {...messages.skipUntranslatedStrings} />
                </OptionCheckbox>
              </OptionRow>
              <OptionRow label={<FormattedMessage {...messages.emptyFilesLabel} />}>
                <OptionCheckbox
                  checked={skipUntranslatedFiles}
                  disabled={isDownloading}
                  onCheckedChange={setSkipUntranslatedFiles}
                >
                  <FormattedMessage {...messages.skipUntranslatedFiles} />
                </OptionCheckbox>
              </OptionRow>
            </>
          )}
        </Box>
      )}
    </FormDialog>
  );
}
