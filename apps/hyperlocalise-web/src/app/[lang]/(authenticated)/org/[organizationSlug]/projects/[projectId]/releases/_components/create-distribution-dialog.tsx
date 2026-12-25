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
import { PlusIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { BranchesIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { StatusBadge } from "@/components/ui/status-badge";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { CdnDestinationFormSheet } from "../../../../settings/_components/cdn-destination-form-sheet";
import { createDistributionDialogMessages as messages } from "./create-distribution-dialog.messages";
import {
  DISTRIBUTION_NAME_MAX_LENGTH,
  emptyDistributionDraft,
  findDuplicateExports,
  isDistributionDraftDirty,
  missingChoices,
  type DistributionDraft,
} from "./create-distribution-model";
import {
  DistributionDestinationMenu,
  DistributionFilesMenu,
  DistributionFormatSelect,
  DistributionLocalesMenu,
} from "./distribution-fields";
import { distributionFieldsMessages as fieldMessages } from "./distribution-fields.messages";
import { DISTRIBUTION_FORMAT_MESSAGES } from "./distribution-formats";
import {
  DistributionRequestError,
  distributionsApi,
  requireOk,
  type DistributionsScope,
  type OtaDistributionsData,
} from "./distributions-api";
import { releaseDistributionsTabMessages as tabMessages } from "./release-distributions-tab.messages";

const MAX_LISTED_COLLISIONS = 5;

type ResourceNameCollision = { name: string; keys: string[]; sourcePath: string };

/** Keys the chosen files would merge into one Android resource name. */
function useResourceNameCheck(scope: DistributionsScope, draft: DistributionDraft) {
  const intl = useIntl();
  const fileIds = [...draft.fileIds].sort();
  return useQuery({
    queryKey: [
      "ota-distribution-check",
      scope.organizationSlug,
      scope.projectId,
      draft.branchName,
      fileIds,
    ],
    enabled: draft.format === "android_xml" && fileIds.length > 0,
    queryFn: async (): Promise<ResourceNameCollision[]> => {
      const response = await requireOk(
        await distributionsApi().check.$post({
          param: scope,
          json: { fileIds, branchName: draft.branchName },
        }),
        intl.formatMessage(tabMessages.actionFailed),
      );
      const body = (await response.json()) as {
        check: { resourceNameCollisions: ResourceNameCollision[] };
      };
      return body.check.resourceNameCollisions;
    },
  });
}

/**
 * Sets up a distribution: what it delivers and where from. Creating publishes nothing. The choices
 * live here until the dialog closes, so connecting storage keeps them. Mount it when it opens.
 */
export function CreateDistributionDialog({
  scope,
  data,
  canConnectStorage,
  onDestinationAdded,
  onClose,
  onCreated,
}: {
  scope: DistributionsScope;
  data: OtaDistributionsData;
  /** Whether the server lets this member save a destination. Others choose a saved one. */
  canConnectStorage: boolean;
  /** Reloads the saved destinations. */
  onDestinationAdded: () => Promise<void>;
  onClose: () => void;
  onCreated: (distributionId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [initial] = useState(() => emptyDistributionDraft(data.branches));
  const [draft, setDraft] = useState(initial);
  const [showMissing, setShowMissing] = useState(false);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const [isStorageOpen, setIsStorageOpen] = useState(false);
  /** The destination just connected from here, for the notice about it. */
  const [connected, setConnected] = useState<{ id: string; name: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const check = useResourceNameCheck(scope, draft);

  const branchFiles = data.files.filter((file) => file.branchName === draft.branchName);
  const duplicates = findDuplicateExports(data.files, draft.fileIds);
  const isAndroid = draft.format === "android_xml";
  const collisions = isAndroid ? (check.data ?? []) : [];
  const missing = showMissing ? missingChoices(draft) : [];
  const hasConflict = duplicates.length > 0 || collisions.length > 0;
  const isChecking = isAndroid && check.isFetching;
  /** Apps download one file for each source file and language. */
  const fileTotal = draft.fileIds.length * draft.locales.length;
  const branchLabel = intl.formatMessage(tabMessages.branchLabel);

  function update(next: Partial<DistributionDraft>) {
    setDraft((current) => ({ ...current, ...next }));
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
      const response = await requireOk(
        await distributionsApi().$post({
          param: scope,
          json: { ...draft, name: draft.name.trim() },
        }),
        intl.formatMessage(tabMessages.actionFailed),
      );
      const body = (await response.json()) as { distribution: { id: string } };
      await onCreated(body.distribution.id);
    } catch (error) {
      if (error instanceof DistributionRequestError && error.code === "destination_not_found") {
        // Someone removed the destination while this was open.
        await onDestinationAdded();
        setDraft((current) => ({ ...current, destinationId: null }));
      }
      setCreateError(
        error instanceof DistributionRequestError
          ? error.message
          : intl.formatMessage(tabMessages.actionFailed),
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
  const chosenDestination = data.destinations.find((item) => item.id === draft.destinationId);

  return (
    <>
      <FormDialog
        open
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
        title={<FormattedMessage {...tabMessages.dialogTitle} />}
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
          label={intl.formatMessage(tabMessages.nameLabel)}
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
                options: (data.branches.length > 0
                  ? data.branches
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
          label={<FormattedMessage {...tabMessages.filesLabel} />}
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
          label={<FormattedMessage {...tabMessages.localesLabel} />}
          error={missing.includes("locales") ? intl.formatMessage(messages.localesRequired) : null}
        >
          <DistributionLocalesMenu
            locales={data.locales}
            value={draft.locales}
            disabled={isSubmitting}
            onValueChange={(locales) => update({ locales })}
          />
        </OptionRow>
        <OptionRow label={<FormattedMessage {...tabMessages.formatLabel} />}>
          <DistributionFormatSelect
            value={draft.format}
            disabled={isSubmitting}
            onValueChange={(format) => update({ format })}
          />
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...tabMessages.destinationLabel} />}
          help={
            chosenDestination ? (
              `${chosenDestination.bucket} · ${chosenDestination.region}`
            ) : canConnectStorage ? (
              <FormattedMessage {...fieldMessages.hostedDetail} />
            ) : (
              <FormattedMessage {...messages.selectStorageOnly} />
            )
          }
        >
          <DistributionDestinationMenu
            destinations={data.destinations}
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

      {isStorageOpen ? (
        <CdnDestinationFormSheet
          forDistribution={draft.name.trim()}
          onClose={() => setIsStorageOpen(false)}
          onSubmit={async (input) => {
            const destination = await client.settings.createCdnDestination(
              scope.organizationSlug,
              input,
            );
            await onDestinationAdded();
            update({ destinationId: destination.id });
            setConnected({ id: destination.id, name: destination.name });
            setIsStorageOpen(false);
          }}
        />
      ) : null}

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
