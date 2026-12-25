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
"use client";

import { useState } from "react";
import { FloppyDiskIcon, InfoIcon, ProhibitIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { BranchesIcon, ReleasesIcon } from "@/components/ui/app-icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CopyButton } from "@/components/ui/copy-button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FileLabel } from "@/components/ui/file-label";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LockedNote } from "@/components/ui/locked";
import { OptionRow, OptionSection } from "@/components/ui/option-row";
import { PropertyPill } from "@/components/ui/property-menu";
import { Text, TypographyP } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type {
  DistributionFormat,
  Distribution,
  UnreleasedChange,
} from "@/packages/releases/browsing-distributions/distribution";
import { DISTRIBUTION_FORMAT_MESSAGES } from "@/packages/releases/browsing-distributions/distribution-formats";
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";

import {
  DistributionDestinationMenu,
  DistributionFilesMenu,
  DistributionFormatIcon,
  DistributionFormatSelect,
  DistributionLocalesMenu,
} from "./choosing-options/distribution-fields";
import { createDistributionDialogMessages as createMessages } from "./create-distribution-dialog.messages";
import { distributionFieldsMessages as fieldMessages } from "./distribution-fields.messages";
import {
  type DistributionSettingsDraft,
  type DistributionSettingsPatch,
  draftFromDistribution,
  formatChangesFromPublished,
  isDestinationLocked,
  isDraftValid,
  removedValues,
  settingsPatch,
} from "./distribution-settings";
import { distributionSettingsDialogMessages as messages } from "./distribution-settings-dialog.messages";

const CHANGE_MESSAGES = {
  format: messages.changeFormat,
  locales: messages.changeLocales,
  files: messages.changeFiles,
  languageMapping: messages.changeLanguageMapping,
} as const satisfies Record<UnreleasedChange, MessageDescriptor>;

type FileOption = { id: string; sourcePath: string; branchName: string };
type DestinationOption = { id: string; name: string };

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
}: {
  open: boolean;
  distribution: Distribution;
  files: FileOption[];
  locales: string[];
  destinations: DestinationOption[];
  canManage: boolean;
  onOpenChange: (open: boolean) => void;
  /** Throws an Error whose message is shown in the dialog when the save fails. */
  onSave: (patch: DistributionSettingsPatch) => Promise<void>;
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
  const fieldsDisabled = isSaving;
  const patch = settingsPatch(saved, draft);
  const isDirty = isEditable && Object.keys(patch).length > 0;
  const destinationLocked = isDestinationLocked(distribution);
  const published = distribution.latestRelease?.published;
  const unreleasedChanges = distribution.unreleasedChanges ?? [];

  const fileById = new Map(files.map((file) => [file.id, file]));
  const branchFiles = files.filter((file) => file.branchName === distribution.branchName);
  const missingCount = draft.fileIds.filter((fileId) => !fileById.has(fileId)).length;
  const fileLabel = (fileId: string) =>
    fileById.get(fileId)?.sourcePath ?? intl.formatMessage(fieldMessages.missingFile);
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
        error instanceof Error
          ? error.message
          : intl.formatMessage(distributionsMessages.actionFailed),
      );
    } finally {
      setIsSaving(false);
    }
  }

  const formatName = (format: DistributionFormat) =>
    intl.formatMessage(DISTRIBUTION_FORMAT_MESSAGES[format]);

  const invalid = !isDraftValid(draft);
  const nameError =
    draft.name.trim() === "" ? intl.formatMessage(createMessages.nameRequired) : undefined;
  const filesError =
    draft.fileIds.length === 0 ? intl.formatMessage(createMessages.filesRequired) : null;
  const localesError =
    draft.locales.length === 0 ? intl.formatMessage(createMessages.localesRequired) : null;
  const formatChanges = published && formatChangesFromPublished(distribution, draft.format);
  const localeNames = removedLocales.map((locale) => formatLocaleDisplayName(intl, locale));

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={requestClose}
        title={<FormattedMessage {...messages.title} />}
        description={
          <FormattedMessage
            {...(isEditable ? messages.description : messages.readOnlyDescription)}
          />
        }
        showDescription
        failure={
          saveError ? (
            <FailureNotice
              title={intl.formatMessage(messages.saveFailedTitle)}
              reason={saveError}
              onDismiss={() => setSaveError(null)}
            />
          ) : null
        }
        warning={
          formatChanges || removedFiles.length > 0 || removedLocales.length > 0 ? (
            <Rows spacing="0.5u">
              {formatChanges ? (
                <Text size="inherit" tone="inherit">
                  <FormattedMessage
                    {...messages.formatChangeWarning}
                    values={{
                      published: formatName(published.format),
                      next: formatName(draft.format),
                    }}
                  />
                </Text>
              ) : null}
              {removedFiles.length > 0 ? (
                <Text size="inherit" tone="inherit">
                  <FormattedMessage
                    {...messages.removedFiles}
                    values={{ files: intl.formatList(removedFiles, { type: "conjunction" }) }}
                  />
                </Text>
              ) : null}
              {removedLocales.length > 0 ? (
                <Text size="inherit" tone="inherit">
                  <FormattedMessage
                    {...messages.removedLocales}
                    values={{ locales: intl.formatList(localeNames, { type: "conjunction" }) }}
                  />
                </Text>
              ) : null}
            </Rows>
          ) : undefined
        }
        submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...messages.save} />}
        submitDisabled={!isDirty || invalid}
        pending={isSaving}
        closeOnly={isEditable ? undefined : <FormattedMessage {...messages.close} />}
        onSubmit={() => void handleSave()}
      >
        {canManage || isRevoked ? null : (
          <LockedNote kind="viewOnly">
            <FormattedMessage {...messages.viewOnly} />
          </LockedNote>
        )}
        {isRevoked ? (
          <Alert announce="static" intent="neutral" size="compact">
            <ProhibitIcon />
            <AlertTitle>
              <FormattedMessage {...messages.revokedTitle} />
            </AlertTitle>
            <AlertDescription>
              <FormattedMessage {...messages.revokedDescription} />
            </AlertDescription>
          </Alert>
        ) : unreleasedChanges.length > 0 ? (
          <Alert announce="static" intent="info" size="compact">
            <InfoIcon />
            <AlertTitle>
              <FormattedMessage {...messages.unreleasedTitle} />
            </AlertTitle>
            <AlertDescription>
              <FormattedMessage
                {...messages.unreleasedDescription}
                values={{
                  changes: intl.formatList(
                    unreleasedChanges.map((change) => intl.formatMessage(CHANGE_MESSAGES[change])),
                    { type: "conjunction" },
                  ),
                }}
              />
            </AlertDescription>
          </Alert>
        ) : null}

        <ViewOnlyFields when={!isEditable}>
          <FormDialogName
            label={intl.formatMessage(fieldMessages.nameLabel)}
            placeholder={intl.formatMessage(fieldMessages.nameLabel)}
            value={draft.name}
            disabled={fieldsDisabled}
            error={nameError}
            onValueChange={(name) => update({ name })}
          />
          <OptionRow
            label={<FormattedMessage {...fieldMessages.branchLabel} />}
            help={isEditable ? <FormattedMessage {...messages.branchLockedHint} /> : null}
          >
            <PropertyPill disabled icon={<BranchesIcon />}>
              {distribution.branchName}
            </PropertyPill>
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...distributionsMessages.filesLabel} />}
            error={filesError}
            help={
              missingCount > 0 ? (
                <FormattedMessage {...messages.missingFiles} values={{ count: missingCount }} />
              ) : null
            }
          >
            <DistributionFilesMenu
              files={branchFiles}
              value={draft.fileIds}
              disabled={fieldsDisabled}
              onValueChange={(fileIds) => update({ fileIds })}
            />
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...distributionsMessages.localesLabel} />}
            error={localesError}
          >
            <DistributionLocalesMenu
              locales={localeOptions}
              value={draft.locales}
              disabled={fieldsDisabled}
              onValueChange={(next) => update({ locales: next })}
            />
          </OptionRow>
          <OptionRow label={<FormattedMessage {...fieldMessages.formatLabel} />}>
            <DistributionFormatSelect
              value={draft.format}
              disabled={fieldsDisabled}
              onValueChange={(format) => update({ format })}
            />
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...distributionsMessages.destinationLabel} />}
            help={
              destinationLocked && !isRevoked ? (
                <FormattedMessage {...messages.destinationLockedHint} />
              ) : null
            }
          >
            <DistributionDestinationMenu
              destinations={destinations}
              value={draft.destinationId}
              valueName={distribution.destinationName}
              disabled={fieldsDisabled || destinationLocked}
              onValueChange={(destinationId) => update({ destinationId })}
            />
          </OptionRow>
        </ViewOnlyFields>

        <OptionSection
          title={<FormattedMessage {...messages.publishedTitle} />}
          actions={
            distribution.manifestUrl ? (
              <CopyButton value={distribution.manifestUrl}>
                <FormattedMessage {...messages.copyManifestUrl} />
              </CopyButton>
            ) : undefined
          }
        >
          {published && distribution.latestRelease ? (
            <>
              <OptionRow label={<FormattedMessage {...messages.publishedReleased} />}>
                <PropertyPill disabled icon={<ReleasesIcon />}>
                  {intl.formatDate(distribution.latestRelease.releasedAt, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </PropertyPill>
              </OptionRow>
              <OptionRow label={<FormattedMessage {...messages.publishedFiles} />}>
                <Box paddingX="1u" paddingY="0.5u">
                  <Rows spacing="0.5u">
                    {published.files.map((path) => (
                      <FileLabel key={path} path={path} />
                    ))}
                  </Rows>
                </Box>
              </OptionRow>
              <OptionRow label={<FormattedMessage {...messages.publishedLocales} />}>
                <Box paddingX="1u" paddingY="0.5u">
                  <LanguageList locales={published.locales} />
                </Box>
              </OptionRow>
              <OptionRow label={<FormattedMessage {...messages.publishedFormat} />}>
                <PropertyPill disabled icon={<DistributionFormatIcon format={published.format} />}>
                  {formatName(published.format)}
                </PropertyPill>
              </OptionRow>
            </>
          ) : (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.notPublished} />
            </TypographyP>
          )}
        </OptionSection>
      </FormDialog>

      <ConfirmDialog
        open={isDiscardOpen}
        onOpenChange={setIsDiscardOpen}
        title={<FormattedMessage {...messages.discardTitle} />}
        description={<FormattedMessage {...messages.discardDescription} />}
        cancelLabel={<FormattedMessage {...messages.keepEditing} />}
        confirmLabel={<FormattedMessage {...messages.discard} />}
        destructive
        onConfirm={() => {
          setIsDiscardOpen(false);
          onOpenChange(false);
        }}
      />
    </>
  );
}
