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
import { ArrowSquareOutIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text, Title, TypographyP } from "@/components/ui/typography";

import { distributionSettingsDialogMessages as messages } from "./distribution-settings-dialog.messages";
import {
  draftFromDistribution,
  formatChangesFromPublished,
  isDestinationLocked,
  isDraftValid,
  removedValues,
  settingsPatch,
  type DistributionSettingsDraft,
  type DistributionSettingsPatch,
} from "./distribution-settings-model";
import { releaseDistributionsTabMessages as tabMessages } from "./release-distributions-tab.messages";
import type {
  OtaDistributionFormat,
  OtaDistributionView,
  OtaUnreleasedChange,
} from "./releases-overview-model";

const HOSTED_DESTINATION = "hosted";

export const DISTRIBUTION_FORMAT_MESSAGES = {
  json: tabMessages.formatJson,
  android_xml: tabMessages.formatAndroid,
  ios_strings: tabMessages.formatIos,
} as const satisfies Record<OtaDistributionFormat, MessageDescriptor>;

const CHANGE_MESSAGES = {
  format: messages.changeFormat,
  locales: messages.changeLocales,
  files: messages.changeFiles,
  languageMapping: messages.changeLanguageMapping,
} as const satisfies Record<OtaUnreleasedChange, MessageDescriptor>;

type FileOption = { id: string; sourcePath: string; branchName: string };
type DestinationOption = { id: string; name: string };

function toggleValue(current: string[], value: string) {
  return current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
}

/**
 * Edits a distribution's saved settings with the PATCH route. Saving never
 * publishes: the published version stays as it is until the next release.
 * Mount it with a `key` per distribution so each open starts from saved values.
 */
export function DistributionSettingsDialog({
  open,
  distribution,
  files,
  locales,
  destinations,
  canManage,
  onOpenChange,
  onSave,
  onCopy,
}: {
  open: boolean;
  distribution: OtaDistributionView;
  files: FileOption[];
  locales: string[];
  destinations: DestinationOption[];
  canManage: boolean;
  onOpenChange: (open: boolean) => void;
  /** Throws an Error whose message is shown in the dialog when the save fails. */
  onSave: (patch: DistributionSettingsPatch) => Promise<void>;
  onCopy: (value: string) => void;
}) {
  const intl = useIntl();
  // Fixed for this editing session: a list refresh must not turn another member's
  // changes into edits here, or saving would send the old values back.
  const [saved] = useState<DistributionSettingsDraft>(() => draftFromDistribution(distribution));
  const [draft, setDraft] = useState<DistributionSettingsDraft>(saved);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);

  const isRevoked = distribution.revokedAt !== null;
  const isEditable = canManage && !isRevoked;
  // Locked while saving so nothing typed after Save is dropped when the dialog closes.
  const fieldsDisabled = !isEditable || isSaving;
  const patch = settingsPatch(saved, draft);
  const isDirty = isEditable && Object.keys(patch).length > 0;
  const destinationLocked = isDestinationLocked(distribution);
  const published = distribution.latestRelease?.published;
  const unreleasedChanges = distribution.unreleasedChanges ?? [];

  const fileById = new Map(files.map((file) => [file.id, file]));
  const branchFiles = files.filter((file) => file.branchName === distribution.branchName);
  const missingFileIds = draft.fileIds.filter((fileId) => !fileById.has(fileId));
  const fileLabel = (fileId: string) =>
    fileById.get(fileId)?.sourcePath ?? intl.formatMessage(messages.missingFile);
  const removedFiles = removedValues(saved.fileIds, draft.fileIds).map(fileLabel);
  const removedLocales = removedValues(saved.locales, draft.locales);
  const localeOptions = [
    ...locales,
    ...saved.locales.filter((locale) => !locales.includes(locale)),
  ];

  function update(next: Partial<DistributionSettingsDraft>) {
    setDraft((current) => ({ ...current, ...next }));
    setSaveError(null);
  }

  function requestClose(nextOpen: boolean) {
    if (nextOpen) {
      onOpenChange(true);
      return;
    }
    if (isSaving) {
      return;
    }
    if (isDirty) {
      setIsDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  }

  async function handleSave() {
    setIsSaving(true);
    setSaveError(null);
    try {
      await onSave(patch);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : intl.formatMessage(tabMessages.actionFailed),
      );
    } finally {
      setIsSaving(false);
    }
  }

  const formatName = (format: OtaDistributionFormat) =>
    intl.formatMessage(DISTRIBUTION_FORMAT_MESSAGES[format]);

  return (
    <>
      <Dialog open={open} onOpenChange={requestClose}>
        <DialogContent scroll="content">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.title} />
            </DialogTitle>
            <DialogDescription>
              {isEditable ? (
                <FormattedMessage {...messages.description} />
              ) : (
                <FormattedMessage {...messages.readOnlyDescription} />
              )}
            </DialogDescription>
          </DialogHeader>

          <Box display="grid" spacing="2u">
            {isRevoked ? (
              <Alert announce="static" intent="neutral">
                <AlertTitle>
                  <FormattedMessage {...messages.revokedTitle} />
                </AlertTitle>
                <AlertDescription>
                  <FormattedMessage {...messages.revokedDescription} />
                </AlertDescription>
              </Alert>
            ) : null}

            {!isRevoked && unreleasedChanges.length > 0 ? (
              <Alert announce="static" intent="info">
                <AlertTitle>
                  <FormattedMessage {...messages.unreleasedTitle} />
                </AlertTitle>
                <AlertDescription>
                  <FormattedMessage
                    {...messages.unreleasedDescription}
                    values={{
                      changes: intl.formatList(
                        unreleasedChanges.map((change) =>
                          intl.formatMessage(CHANGE_MESSAGES[change]),
                        ),
                        { type: "conjunction" },
                      ),
                    }}
                  />
                </AlertDescription>
              </Alert>
            ) : null}

            <section
              className="grid gap-2 rounded-lg border bg-muted/40 px-4 py-3"
              aria-labelledby="distribution-published-heading"
            >
              <Row
                spacing="1u"
                alignX="spaceBetween"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
                width="auto"
              >
                <Title
                  tagName="h3"
                  id="distribution-published-heading"
                  size="xxsmall"
                  weight="medium"
                >
                  <FormattedMessage {...messages.publishedTitle} />
                </Title>
                {distribution.manifestUrl ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onCopy(distribution.manifestUrl!)}
                  >
                    <ArrowSquareOutIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.copyManifestUrl} />
                  </Button>
                ) : null}
              </Row>
              {published && distribution.latestRelease ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="col-span-2 text-muted-foreground">
                    <FormattedMessage
                      {...messages.publishedReleasedAt}
                      values={{
                        date: intl.formatDate(distribution.latestRelease.releasedAt, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }),
                      }}
                    />
                  </dt>
                  <dt className="text-muted-foreground">
                    <FormattedMessage {...messages.publishedFormat} />
                  </dt>
                  <dd>{formatName(published.format)}</dd>
                  <dt className="text-muted-foreground">
                    <FormattedMessage {...messages.publishedLocales} />
                  </dt>
                  <dd>{intl.formatList(published.locales, { type: "unit" })}</dd>
                  <dt className="text-muted-foreground">
                    <FormattedMessage {...messages.publishedFiles} />
                  </dt>
                  <dd className="font-mono text-xs break-all">
                    {intl.formatList(published.files, { type: "unit" })}
                  </dd>
                </dl>
              ) : (
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...messages.notPublished} />
                </TypographyP>
              )}
            </section>

            <Field className="gap-1.5">
              <FieldLabel htmlFor="cdn-distribution-settings-name">
                <FormattedMessage {...tabMessages.nameLabel} />
              </FieldLabel>
              <Input
                id="cdn-distribution-settings-name"
                value={draft.name}
                disabled={fieldsDisabled}
                onChange={(event) => update({ name: event.target.value })}
              />
            </Field>

            <Field className="gap-1.5">
              <FieldLabel htmlFor="cdn-distribution-settings-branch">
                <FormattedMessage {...tabMessages.branchLabel} />
              </FieldLabel>
              <Input
                id="cdn-distribution-settings-branch"
                value={distribution.branchName}
                disabled
              />
              <FieldDescription>
                <FormattedMessage {...messages.branchLockedHint} />
              </FieldDescription>
            </Field>

            <Field className="gap-1.5">
              <FieldLabel>
                <FormattedMessage {...tabMessages.formatLabel} />
              </FieldLabel>
              <Select
                value={draft.format}
                disabled={fieldsDisabled}
                onValueChange={(value) => {
                  if (value) {
                    update({ format: value as OtaDistributionFormat });
                  }
                }}
              >
                <SelectTrigger aria-label={intl.formatMessage(tabMessages.formatLabel)}>
                  <SelectValue>{formatName(draft.format)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(DISTRIBUTION_FORMAT_MESSAGES) as OtaDistributionFormat[]).map(
                    (format) => (
                      <SelectItem key={format} value={format}>
                        {formatName(format)}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
              {published && formatChangesFromPublished(distribution, draft.format) ? (
                <FieldDescription className="flex items-start gap-1.5 text-warning">
                  <WarningIcon className="mt-0.5 shrink-0" aria-hidden />
                  <FormattedMessage
                    {...messages.formatChangeWarning}
                    values={{
                      published: formatName(published.format),
                      next: formatName(draft.format),
                    }}
                  />
                </FieldDescription>
              ) : null}
            </Field>

            <Field className="gap-1.5">
              <FieldLabel>
                <FormattedMessage {...tabMessages.filesLabel} />
              </FieldLabel>
              <Box display="grid" spacing="1u">
                {branchFiles.length === 0 && missingFileIds.length === 0 ? (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...tabMessages.noFilesOnBranch} />
                  </TypographyP>
                ) : null}
                {branchFiles.map((file) => (
                  <label key={file.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={draft.fileIds.includes(file.id)}
                      disabled={fieldsDisabled}
                      onCheckedChange={() =>
                        update({ fileIds: toggleValue(draft.fileIds, file.id) })
                      }
                    />
                    <Text tagName="span" font="mono" size="xsmall">
                      {file.sourcePath}
                    </Text>
                  </label>
                ))}
                {missingFileIds.map((fileId) => (
                  <label key={fileId} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked
                      disabled={fieldsDisabled}
                      onCheckedChange={() =>
                        update({ fileIds: toggleValue(draft.fileIds, fileId) })
                      }
                    />
                    <Badge variant="outline">
                      <FormattedMessage {...messages.missingFile} />
                    </Badge>
                  </label>
                ))}
              </Box>
              {removedFiles.length > 0 ? (
                <FieldDescription className="text-warning">
                  <FormattedMessage
                    {...messages.removedFiles}
                    values={{ files: intl.formatList(removedFiles, { type: "conjunction" }) }}
                  />
                </FieldDescription>
              ) : null}
            </Field>

            <Field className="gap-1.5">
              <FieldLabel>
                <FormattedMessage {...tabMessages.localesLabel} />
              </FieldLabel>
              <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                {localeOptions.map((locale) => (
                  <label key={locale} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={draft.locales.includes(locale)}
                      disabled={fieldsDisabled}
                      onCheckedChange={() =>
                        update({ locales: toggleValue(draft.locales, locale) })
                      }
                    />
                    {locale}
                  </label>
                ))}
              </Row>
              {removedLocales.length > 0 ? (
                <FieldDescription className="text-warning">
                  <FormattedMessage
                    {...messages.removedLocales}
                    values={{ locales: intl.formatList(removedLocales, { type: "conjunction" }) }}
                  />
                </FieldDescription>
              ) : null}
            </Field>

            <Field className="gap-1.5">
              <FieldLabel>
                <FormattedMessage {...tabMessages.destinationLabel} />
              </FieldLabel>
              <Select
                value={draft.destinationId ?? HOSTED_DESTINATION}
                disabled={fieldsDisabled || destinationLocked}
                onValueChange={(value) => {
                  if (value) {
                    update({ destinationId: value === HOSTED_DESTINATION ? null : value });
                  }
                }}
              >
                <SelectTrigger aria-label={intl.formatMessage(tabMessages.destinationLabel)}>
                  <SelectValue>
                    {draft.destinationId === null
                      ? intl.formatMessage(tabMessages.hostedCdn)
                      : (destinations.find((item) => item.id === draft.destinationId)?.name ??
                        distribution.destinationName ??
                        draft.destinationId)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={HOSTED_DESTINATION}>
                    <FormattedMessage {...tabMessages.hostedCdn} />
                  </SelectItem>
                  {destinations.map((destination) => (
                    <SelectItem key={destination.id} value={destination.id}>
                      {destination.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {destinationLocked && !isRevoked ? (
                <FieldDescription>
                  <FormattedMessage {...messages.destinationLockedHint} />
                </FieldDescription>
              ) : null}
            </Field>

            {saveError ? (
              <Alert announce="urgent" intent="destructive">
                <AlertTitle>
                  <FormattedMessage {...messages.saveFailedTitle} />
                </AlertTitle>
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            ) : null}
          </Box>

          <DialogFooter>
            {isEditable ? (
              <>
                <Button type="button" variant="outline" onClick={() => requestClose(false)}>
                  <FormattedMessage {...tabMessages.cancel} />
                </Button>
                <Button
                  type="button"
                  disabled={isSaving || !isDirty || !isDraftValid(draft)}
                  onClick={() => void handleSave()}
                >
                  <FormattedMessage {...messages.save} />
                </Button>
              </>
            ) : (
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                <FormattedMessage {...messages.close} />
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={isDiscardOpen} onOpenChange={setIsDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.discardTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage {...messages.discardDescription} />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage {...messages.keepEditing} />
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setIsDiscardOpen(false);
                onOpenChange(false);
              }}
            >
              <FormattedMessage {...messages.discard} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
