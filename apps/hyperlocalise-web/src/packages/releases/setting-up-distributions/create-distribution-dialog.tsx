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

import { type ReactNode, useState } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { BranchesIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { StatusBadge } from "@/components/ui/status-badge";
import { DISTRIBUTION_FORMAT_MESSAGES } from "@/packages/releases/browsing-distributions/distribution-formats";
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import type { ReleaseLoad } from "@/packages/releases/browsing-distributions/release-load";

import {
  DistributionDestinationMenu,
  DistributionFilesMenu,
  DistributionFormatSelect,
  DistributionLocalesMenu,
} from "./choosing-options/distribution-fields";
import { createDistributionDialogMessages as messages } from "./create-distribution-dialog.messages";
import {
  DestinationMissing,
  DISTRIBUTION_NAME_MAX_LENGTH,
  type DistributionDraft,
  type DistributionOptions,
  emptyDistributionDraft,
  findDuplicateExports,
  isDistributionDraftDirty,
  missingChoices,
  type ResourceNameCollision,
  type StorageDialog,
} from "./distribution-draft";
import { distributionFieldsMessages } from "./distribution-fields.messages";

const MAX_LISTED_COLLISIONS = 5;

/**
 * Sets up a distribution: what it delivers and where from. Creating publishes nothing. The choices
 * live here until the dialog closes, so connecting storage keeps them. Mount it when it opens.
 */
export function CreateDistributionDialog({
  options,
  check,
  onDraftChange,
  renderStorageDialog,
  onClose,
  onCreate,
}: {
  options: DistributionOptions;
  /** Keys that the chosen files would merge into one Android resource name. */
  check: ReleaseLoad<ResourceNameCollision[]> & { isFetching: boolean };
  /** Tells what is chosen, so that `check` can follow it. */
  onDraftChange: (draft: DistributionDraft) => void;
  /** Connects a new destination. Leave it out for a member who can only choose a saved one. */
  renderStorageDialog?: (dialog: StorageDialog) => ReactNode;
  onClose: () => void;
  /** Rejects with the reason. */
  onCreate: (draft: DistributionDraft) => Promise<void>;
}) {
  const intl = useIntl();
  const [initial] = useState(() => emptyDistributionDraft(options.branches));
  const [draft, setDraft] = useState(initial);
  const [showMissing, setShowMissing] = useState(false);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const [isStorageOpen, setIsStorageOpen] = useState(false);
  /** The destination just connected from here, for the notice about it. */
  const [connected, setConnected] = useState<{ id: string; name: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const canConnectStorage = renderStorageDialog !== undefined;

  const branchFiles = options.files.filter((file) => file.branchName === draft.branchName);
  const duplicates = findDuplicateExports(options.files, draft.fileIds);
  const isAndroid = draft.format === "android_xml";
  const collisions = isAndroid ? (check.data ?? []) : [];
  const missing = showMissing ? missingChoices(draft) : [];
  const hasConflict = duplicates.length > 0 || collisions.length > 0;
  const isChecking = isAndroid && check.isFetching;
  /** Apps download one file for each source file and language. */
  const fileTotal = draft.fileIds.length * draft.locales.length;
  const branchLabel = intl.formatMessage(distributionFieldsMessages.branchLabel);

  function update(next: Partial<DistributionDraft>) {
    setDraft((current) => ({ ...current, ...next }));
    onDraftChange({ ...draft, ...next });
    setCreateError(null);
  }

  function requestClose() {
    if (isSubmitting) {
      return;
    }
    if (isDistributionDraftDirty(initial, draft)) {
      setIsDiscardOpen(true);
    } else {
      onClose();
    }
  }

  async function create() {
    setIsSubmitting(true);
    setCreateError(null);
    try {
      await onCreate({ ...draft, name: draft.name.trim() });
    } catch (error) {
      if (error instanceof DestinationMissing) {
        // Someone removed the destination while this was open.
        setDraft((current) => ({ ...current, destinationId: null }));
      }
      setCreateError(
        error instanceof Error
          ? error.message
          : intl.formatMessage(distributionsMessages.actionFailed),
      );
      setIsSubmitting(false);
    }
  }

  const duplicateError = duplicates
    .map(({ exportName, sourcePaths }) =>
      intl.formatMessage(messages.duplicate, {
        files: intl.formatList(sourcePaths, { type: "conjunction" }),
        name: exportName,
      }),
    )
    .join(" ");
  const collisionErrors =
    collisions.length === 0
      ? []
      : [
          intl.formatMessage(messages.resourceNamesTitle),
          ...collisions.slice(0, MAX_LISTED_COLLISIONS).map((collision) =>
            intl.formatMessage(messages.resourceNameRow, {
              keys: intl.formatList(collision.keys, { type: "conjunction" }),
              name: collision.name,
              file: collision.sourcePath,
            }),
          ),
          collisions.length > MAX_LISTED_COLLISIONS
            ? intl.formatMessage(messages.moreCollisions, {
                count: collisions.length - MAX_LISTED_COLLISIONS,
              })
            : undefined,
          intl.formatMessage(messages.resourceNamesHelp),
        ];
  const chosenDestination = options.destinations.find((item) => item.id === draft.destinationId);

  return (
    <>
      <FormDialog
        open
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
        title={<FormattedMessage {...messages.dialogTitle} />}
        description={<FormattedMessage {...messages.description} />}
        errors={collisionErrors}
        failure={
          createError ? (
            <FailureNotice
              title={intl.formatMessage(messages.createFailed)}
              reason={createError}
              onDismiss={() => setCreateError(null)}
            />
          ) : isAndroid && check.isError ? (
            <FailureNotice
              title={intl.formatMessage(messages.checkFailed)}
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void check.refetch()}
                >
                  <FormattedMessage {...messages.retry} />
                </Button>
              }
            />
          ) : null
        }
        note={
          hasConflict ? (
            <FormattedMessage {...messages.resolveConflict} />
          ) : fileTotal > 0 ? (
            <FormattedMessage
              {...messages.outputSummary}
              values={{
                total: fileTotal,
                format: intl.formatMessage(DISTRIBUTION_FORMAT_MESSAGES[draft.format]),
              }}
            />
          ) : (
            <FormattedMessage {...messages.nothingPublished} />
          )
        }
        submitIcon={<PlusIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...messages.create} />}
        submitDisabled={hasConflict || isChecking}
        pending={isSubmitting}
        onSubmit={() => {
          setShowMissing(true);
          if (missingChoices(draft).length === 0) void create();
        }}
      >
        <FormDialogName
          label={intl.formatMessage(distributionFieldsMessages.nameLabel)}
          placeholder={intl.formatMessage(messages.namePlaceholder)}
          value={draft.name}
          maxLength={DISTRIBUTION_NAME_MAX_LENGTH}
          disabled={isSubmitting}
          error={missing.includes("name") ? intl.formatMessage(messages.nameRequired) : undefined}
          onValueChange={(name) => update({ name })}
        />
        <OptionRow label={branchLabel}>
          <PropertyMenu
            showCaret
            width="lg"
            name={branchLabel}
            icon={<BranchesIcon />}
            value={draft.branchName}
            disabled={isSubmitting}
            searchPlaceholder={intl.formatMessage(messages.searchBranches)}
            groups={[
              {
                id: "branches",
                options: (options.branches.length > 0
                  ? options.branches
                  : [{ name: draft.branchName, title: null }]
                ).map((branch) => ({
                  value: branch.name,
                  label: branch.name,
                  cutLabel: "middle",
                  icon: <BranchesIcon />,
                  description: branch.title ?? undefined,
                  checked: branch.name === draft.branchName,
                  onSelect: () => {
                    if (branch.name !== draft.branchName) {
                      update({ branchName: branch.name, fileIds: [] });
                    }
                  },
                })),
              },
            ]}
          />
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...distributionsMessages.filesLabel} />}
          error={
            missing.includes("files")
              ? intl.formatMessage(messages.filesRequired)
              : duplicateError || null
          }
        >
          <DistributionFilesMenu
            files={branchFiles}
            value={draft.fileIds}
            disabled={isSubmitting}
            onValueChange={(fileIds) => update({ fileIds })}
          />
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...distributionsMessages.localesLabel} />}
          error={missing.includes("locales") ? intl.formatMessage(messages.localesRequired) : null}
        >
          <DistributionLocalesMenu
            locales={options.locales}
            value={draft.locales}
            disabled={isSubmitting}
            onValueChange={(locales) => update({ locales })}
          />
        </OptionRow>
        <OptionRow label={<FormattedMessage {...distributionFieldsMessages.formatLabel} />}>
          <DistributionFormatSelect
            value={draft.format}
            disabled={isSubmitting}
            onValueChange={(format) => update({ format })}
          />
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...distributionsMessages.destinationLabel} />}
          help={
            chosenDestination ? (
              `${chosenDestination.bucket} · ${chosenDestination.region}`
            ) : canConnectStorage ? (
              <FormattedMessage {...distributionFieldsMessages.hostedDetail} />
            ) : (
              <FormattedMessage {...messages.selectStorageOnly} />
            )
          }
        >
          <DistributionDestinationMenu
            destinations={options.destinations}
            value={draft.destinationId}
            valueName={connected?.id === draft.destinationId ? connected?.name : null}
            disabled={isSubmitting}
            onValueChange={(destinationId) => update({ destinationId })}
            onConnect={canConnectStorage ? () => setIsStorageOpen(true) : undefined}
          />
          {connected && connected.id === draft.destinationId ? (
            <StatusBadge status="done">
              <FormattedMessage {...messages.storageVerified} />
            </StatusBadge>
          ) : null}
        </OptionRow>
      </FormDialog>

      {isStorageOpen
        ? renderStorageDialog?.({
            forDistribution: draft.name.trim(),
            onClose: () => setIsStorageOpen(false),
            onConnected: (destination) => {
              update({ destinationId: destination.id });
              setConnected(destination);
              setIsStorageOpen(false);
            },
          })
        : null}

      <ConfirmDialog
        open={isDiscardOpen}
        onOpenChange={setIsDiscardOpen}
        title={<FormattedMessage {...messages.discardTitle} />}
        description={<FormattedMessage {...messages.discardDescription} />}
        cancelLabel={<FormattedMessage {...messages.keepEditing} />}
        confirmLabel={<FormattedMessage {...messages.discard} />}
        destructive
        onConfirm={onClose}
      />
    </>
  );
}
