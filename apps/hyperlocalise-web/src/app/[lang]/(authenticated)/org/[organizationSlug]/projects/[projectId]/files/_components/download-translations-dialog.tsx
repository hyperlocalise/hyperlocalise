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
import { useEffect, useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { readApiResponseError } from "@/lib/api-error";
import type { ProjectDeliveryRequirement } from "@/lib/go-svc/go-svc-client.types";
import { cn } from "@/lib/primitives/cn";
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
import { List, ListItem } from "@/components/ui/list";
import { Language } from "@/components/ui/language";

import { DeliveryNeeds } from "../../_components/delivery-needs";
import { downloadTranslationsDialogMessages as messages } from "./download-translations-dialog.messages";
import { DownloadSimpleIcon, WarningIcon } from "@phosphor-icons/react";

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
};

/** Past this many locales, the choices scroll in one list instead of a card each. */
const MAX_LOCALE_CARDS = 6;

/** The radio value that downloads every target locale. */
const ALL_LOCALES = "__all__";
/** The radio value that downloads a pseudo-translation, which no project language has. */
const PSEUDO = "__pseudo__";
/** What each pseudo-locale does to "Pay now". */
const PSEUDO_EXAMPLES = {
  XA: { message: messages.pseudoAccents, example: "Ṕâẏ ńŏẘ" },
  XB: { message: messages.pseudoBrackets, example: "[!! Ṕâẏẏẏ ńŏŏŏẘ !!]" },
  XC: { message: messages.pseudoLong, example: "မြ······Ṕâẏ ńŏẘ······မြ" },
  XD: { message: messages.pseudoReadable, example: "မြ······Pâẏ nŏw······မြ" },
} as const;

/** Most files the toast names when a zip leaves some out; the rest are counted. */
const MAX_LEFT_OUT_FILES_SHOWN = 5;
/** Longer than other toasts, so there is time to read the names. */
const LEFT_OUT_TOAST_DURATION_MS = 10_000;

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
}: DownloadTranslationsDialogProps) {
  const intl = useIntl();
  const deliveryHintId = useId();
  const heldBackUntil =
    deliveryRequirement === "any" || deliveryRequirement === "unknown" ? null : deliveryRequirement;
  // What the person picked, or null for the default. The lists can load or refresh while the
  // dialog is open, which must not undo a choice.
  const [chosenLocale, setLocale] = useState<string | null>(null);
  const [chosenSourcePaths, setChosenSourcePaths] = useState<string[] | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [chosenApprovedOnly, setApprovedOnly] = useState(false);
  const approvedOnly = heldBackUntil !== null || chosenApprovedOnly;
  const [skipUntranslatedStrings, setSkipUntranslatedStrings] = useState(false);
  const [skipUntranslatedFiles, setSkipUntranslatedFiles] = useState(false);
  const [chosenPseudoRegion, setPseudoRegion] = useState(DEFAULT_PSEUDO_LOCALE_REGION);

  useEffect(() => {
    if (open) {
      setLocale(null);
      setChosenSourcePaths(null);
    }
  }, [initialSourcePath, open]);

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
    if (selectedSourcePaths.length === 0) {
      toast.error(intl.formatMessage(messages.selectSourceFile));
      return;
    }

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
        toast.success(intl.formatMessage(messages.downloadSuccess, { count: 1 }));
        onOpenChange(false);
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
        toast.warning(intl.formatMessage(messages.buildEmpty));
        return;
      }
      await saveDownload(
        translationBuildDownloadHref({ organizationSlug, projectId, buildId: build.id }),
        "translations.zip",
        failedMessage,
      );
      toast.success(intl.formatMessage(messages.buildSuccess, { count: build.fileCount }));
      const leftOut = [...build.skipped, ...build.failures];
      if (leftOut.length > 0) {
        toast.warning(intl.formatMessage(messages.buildIncomplete, { count: leftOut.length }), {
          description: <LeftOutFiles files={leftOut} />,
          duration: LEFT_OUT_TOAST_DURATION_MS,
        });
      }
      onOpenChange(false);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.downloadFailed),
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const hasSourcePaths = sourcePaths.length > 0;
  const canDownload = hasSourcePaths && selectedSourcePaths.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent scroll="body">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          {!hasSourcePaths ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.noSourceFiles} />
            </Text>
          ) : (
            <Rows spacing="2u">
              <Rows spacing="1u">
                <Text size="small" weight="medium" tone="content">
                  <FormattedMessage {...messages.sourceFilesLabel} />
                </Text>
                <ScrollArea overscroll="contain" maxHeight="small">
                  <Box display="flex" flexDirection="column" spacing="1u" paddingEnd="0.5u">
                    {sourcePaths.map((sourcePath) => {
                      const checked = selectedSourcePaths.includes(sourcePath);
                      return (
                        <label
                          key={sourcePath}
                          className={cn(
                            "flex cursor-pointer items-start gap-2 rounded-md border border-border px-3 py-2 text-sm",
                            checked && "border-primary bg-muted/40",
                          )}
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5 size-4 shrink-0 border border-input accent-primary"
                            checked={checked}
                            onChange={() => toggleSourcePath(sourcePath)}
                          />
                          <Text
                            tagName="span"
                            minWidth="0"
                            font="mono"
                            size="xsmall"
                            breakBehavior="all"
                          >
                            {sourcePath}
                          </Text>
                        </label>
                      );
                    })}
                  </Box>
                </ScrollArea>
              </Rows>

              {targetLocales.length === 0 ? (
                <Text size="small" tone="subtle">
                  <FormattedMessage {...messages.noTargetLocales} />
                </Text>
              ) : null}
              <RadioGroup
                label={<FormattedMessage {...messages.targetLocaleLabel} />}
                variant={targetLocales.length > MAX_LOCALE_CARDS ? "list" : "card"}
                scroll={targetLocales.length > MAX_LOCALE_CARDS}
                value={locale}
                onValueChange={setLocale}
              >
                {targetLocales.map((targetLocale) => (
                  <RadioGroupItem key={targetLocale} value={targetLocale}>
                    <Language locale={targetLocale} />
                  </RadioGroupItem>
                ))}
                {targetLocales.length > 1 ? (
                  <RadioGroupItem value={ALL_LOCALES}>
                    <FormattedMessage {...messages.allLocales} />
                  </RadioGroupItem>
                ) : null}
                <RadioGroupItem
                  value={PSEUDO}
                  description={<FormattedMessage {...messages.pseudoDescription} />}
                >
                  <FormattedMessage {...messages.pseudo} />
                </RadioGroupItem>
              </RadioGroup>

              <Rows spacing="1u">
                <Text size="small" weight="medium" tone="content">
                  <FormattedMessage {...messages.optionsLabel} />
                </Text>
                {isPseudo ? (
                  <RadioGroup
                    label={<FormattedMessage {...messages.pseudoLocaleLabel} />}
                    variant="list"
                    value={pseudoRegion}
                    onValueChange={(value) => {
                      const region = pseudoRegions.find((offered) => offered === value);
                      if (region) setPseudoRegion(region);
                    }}
                  >
                    {pseudoRegions.map((region) => (
                      <RadioGroupItem
                        key={region}
                        value={region}
                        description={
                          <FormattedMessage
                            {...PSEUDO_EXAMPLES[region].message}
                            values={{
                              example: PSEUDO_EXAMPLES[region].example,
                              locale: pseudoLocale(sourceLocale, "XC"),
                            }}
                          />
                        }
                      >
                        {pseudoLocale(sourceLocale, region)}
                      </RadioGroupItem>
                    ))}
                  </RadioGroup>
                ) : (
                  (
                    [
                      [approvedOnly, setApprovedOnly, messages.approvedOnly],
                      [
                        skipUntranslatedStrings,
                        setSkipUntranslatedStrings,
                        messages.skipUntranslatedStrings,
                      ],
                      [
                        skipUntranslatedFiles,
                        setSkipUntranslatedFiles,
                        messages.skipUntranslatedFiles,
                      ],
                    ] as const
                  ).map(([checked, setChecked, message]) => {
                    const locked = message === messages.approvedOnly && heldBackUntil !== null;
                    return (
                      <Rows key={message.id} spacing="0.5u">
                        <label
                          className={cn(
                            "flex items-center gap-2 text-sm",
                            locked ? "cursor-not-allowed" : "cursor-pointer",
                          )}
                        >
                          <input
                            type="checkbox"
                            className="size-4 shrink-0 border border-input accent-primary"
                            checked={checked}
                            disabled={locked}
                            aria-describedby={locked ? deliveryHintId : undefined}
                            onChange={(event) => setChecked(event.target.checked)}
                          />
                          <Text tagName="span" size="inherit">
                            <FormattedMessage {...message} />
                          </Text>
                        </label>
                        {locked ? (
                          <Box id={deliveryHintId} paddingStart="3u">
                            <Rows spacing="0.5u">
                              <DeliveryNeeds requirement={heldBackUntil} />
                              <Text size="small" tone="subtle">
                                <FormattedMessage {...messages.deliveryHint} />
                              </Text>
                            </Rows>
                          </Box>
                        ) : null}
                      </Rows>
                    );
                  })
                )}
                {deliveryRequirement === "unknown" && !isPseudo ? (
                  <Alert announce="polite" intent="warning" appearance="muted" size="compact">
                    <WarningIcon />
                    <AlertDescription>
                      <Text size="inherit" tone="content">
                        <FormattedMessage {...messages.deliveryUnknown} />
                      </Text>
                    </AlertDescription>
                  </Alert>
                ) : null}
                <Text size="small" tone="subtle">
                  <FormattedMessage {...(isPseudo ? messages.pseudoZipHint : messages.zipHint)} />
                </Text>
              </Rows>
            </Rows>
          )}
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            pending={isDownloading}
            disabled={!canDownload}
            onClick={handleDownload}
          >
            <DownloadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.download} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
