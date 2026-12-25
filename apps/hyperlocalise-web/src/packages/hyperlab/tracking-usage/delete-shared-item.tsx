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
import { TrashIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { requestErrorReason } from "@/packages/hyperlab/explaining-failures/request-error";

import { ExperimentList } from "./experiment-list";
import { usageFromError, type HyperlabUsage, type RenderUsageLink } from "./usage";
import { deleteSharedItemMessages as messages } from "./delete-shared-item.messages";

/**
 * Deletes a shared item, or shows what still uses it. The server decides: an experiment may have
 * started using the item since the page loaded, and its answer then carries the new usage.
 */
export function DeleteSharedItem({
  renderExperimentLink,
  kind,
  name,
  usage,
  onDelete,
  onUsage,
  onReview,
  onDeleted,
}: {
  renderExperimentLink: RenderUsageLink;
  kind: "audience" | "flag" | "config";
  name: string;
  usage: HyperlabUsage;
  /** Sends the delete, and throws when it was refused. */
  onDelete: () => Promise<unknown>;
  onUsage: (usage: HyperlabUsage) => void;
  onReview?: () => void;
  onDeleted: () => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const inUse = usage.experiments.length > 0;
  const deletion = useAction({
    run: onDelete,
    onDone: () => {
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes with it.
      toast.success(intl.formatMessage(messages.deleted, { name }));
      onDeleted();
    },
    onFail: (_input: void, error) => {
      const current = usageFromError(error);
      if (current) {
        onUsage(current);
      }
    },
  });
  const isAudience = kind === "audience";
  const buttonLabel = (
    <FormattedMessage {...(isAudience ? messages.deleteAudience : messages.deleteFlag)} />
  );

  return (
    <Box
      tagName="section"
      display="flex"
      flexWrap="wrap"
      alignY="center"
      alignX="spaceBetween"
      spacing="1.5u"
      border="top"
      paddingTop="2u"
    >
      <TypographyP size="small" tone="subtle">
        <FormattedMessage
          {...(kind === "config"
            ? messages.deleteConfigHint
            : isAudience
              ? inUse
                ? messages.deleteAudienceUsed
                : messages.deleteUnusedAudience
              : inUse
                ? messages.deleteFlagUsed
                : messages.deleteUnusedFlag)}
        />
      </TypographyP>
      <Button
        type="button"
        size="sm"
        variant="outline"
        tone="critical"
        onClick={() => {
          deletion.clearError();
          setOpen(true);
        }}
      >
        <TrashIcon data-icon="inline-start" />
        {buttonLabel}
      </Button>
      <ConfirmDialog
        open={open && inUse}
        onOpenChange={setOpen}
        title={<FormattedMessage {...messages.blockedTitle} values={{ name }} />}
        description={
          <FormattedMessage {...(isAudience ? messages.blockedAudience : messages.blockedFlag)} />
        }
        confirmLabel={buttonLabel}
        cancelLabel={<FormattedMessage {...messages.close} />}
        insteadOfConfirm={
          onReview ? (
            <Button
              type="button"
              onClick={() => {
                setOpen(false);
                onReview();
              }}
            >
              <FormattedMessage {...messages.reviewAssignments} />
            </Button>
          ) : null
        }
        onConfirm={() => undefined}
      >
        <ScrollArea maxHeight="medium" frame="outline">
          <Box padding="1.5u">
            <ExperimentList
              renderExperimentLink={renderExperimentLink}
              experiments={usage.experiments}
            />
          </Box>
        </ScrollArea>
      </ConfirmDialog>
      <DeleteDialog
        open={open && !inUse}
        onOpenChange={setOpen}
        title={<FormattedMessage {...messages.deleteTitle} values={{ name }} />}
        description={
          <FormattedMessage
            {...(kind === "config"
              ? messages.deleteConfigBody
              : isAudience
                ? messages.deleteAudienceBody
                : messages.deleteFlagBody)}
          />
        }
        confirmLabel={buttonLabel}
        pending={deletion.isPending}
        failure={
          deletion.error && !inUse ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteFailedTitle, { name })}
              reason={
                requestErrorReason(deletion.error) ?? intl.formatMessage(messages.deleteFailed)
              }
            />
          ) : null
        }
        onConfirm={() => deletion.start()}
      />
    </Box>
  );
}
