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
import { FormattedMessage, type MessageDescriptor, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import type {
  Distribution,
  RetiredLocation,
} from "@/packages/releases/browsing-distributions/distribution";
import {
  DistributionRefusal,
  type CleanupStatus,
} from "@/packages/releases/changing-distributions/distribution-change";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

import { distributionDetailMessages } from "./distribution-detail.messages";
import { DetailSection } from "./showing-overview/detail-section";

const LOCATION_REASON_MESSAGES = {
  moved: distributionDetailMessages.reasonMoved,
  rotated: distributionDetailMessages.reasonRotated,
  revoked: distributionDetailMessages.reasonRevoked,
} as const satisfies Record<RetiredLocation["reason"], MessageDescriptor>;

/** Addresses apps may still use, and the files left there. */
export function PreviousAddresses({
  distribution,
  canManage,
  onDeleteFiles,
  onCleanUp,
}: {
  distribution: Pick<Distribution, "retiredLocations" | "revokedAt">;
  canManage: boolean;
  /** Deletes the files at one address. Rejects with the reason. */
  onDeleteFiles: (locationId: string) => Promise<void>;
  /** Tries again to delete what a rotation or revoke left. Rejects with the reason, if known. */
  onCleanUp: () => Promise<CleanupStatus>;
}) {
  const intl = useIntl();
  const cleanUpFailure = useFailureNotice();
  const done = useDoneMark();
  const [deleting, setDeleting] = useState<RetiredLocation | null>(null);
  const locations = distribution.retiredLocations ?? [];
  const [deleteError, setDeleteError] = useState<unknown>(null);

  const deleteFiles = useAction({
    onStart: () => setDeleteError(null),
    run: onDeleteFiles,
    onDone: (_answer, locationId) => {
      setDeleting(null);
      done.show(intl.formatMessage(distributionDetailMessages.cleaned), locationId);
    },
    onFail: (_locationId, error) => setDeleteError(error),
  });
  const cleanUp = useAction({
    onStart: cleanUpFailure.clear,
    run: (_locationIds: string[]) => onCleanUp(),
    onDone: (cleanup, locationIds) => {
      if (cleanup === "incomplete") {
        cleanUpFailure.show(intl.formatMessage(distributionDetailMessages.cleanupIncomplete));
      } else {
        done.show(intl.formatMessage(distributionDetailMessages.cleaned), locationIds);
      }
    },
    onFail: (_locationIds, error) =>
      cleanUpFailure.show(
        intl.formatMessage(distributionDetailMessages.cleanUpFailed),
        error instanceof DistributionRefusal ? error : undefined,
      ),
  });
  // Rotating or revoking deletes the old files; what is left is a failure to try again.
  const leftOver = locations.filter(
    (location) =>
      location.reason !== "moved" && location.cleanedAt === null && !location.connectionRemoved,
  );

  return (
    <DetailSection
      title={distributionDetailMessages.previousAddresses}
      description={
        <FormattedMessage {...distributionDetailMessages.previousAddressesDescription} />
      }
    >
      <List variant="divided" frame="outline" size="small">
        {locations.map((location) => (
          <ListItem key={location.id} flash={Boolean(done.labelAt(location.id))}>
            <Rows spacing="0.5u">
              <Text tagName="span" font="mono" size="xsmall" breakBehavior="anywhere">
                {location.manifestUrl}
              </Text>
              <Row
                tagName="span"
                spacing="1u"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
                textSize="xsmall"
                textTone="subtle"
              >
                <FormattedMessage
                  {...LOCATION_REASON_MESSAGES[location.reason]}
                  values={{ date: formatFullDay(location.retiredAt, intl) }}
                />
                {location.cleanedAt ? (
                  (done.markAt(location.id) ?? (
                    <Badge variant="outline">
                      <FormattedMessage {...distributionDetailMessages.cleaned} />
                    </Badge>
                  ))
                ) : location.connectionRemoved ? (
                  <Text tagName="span" size="inherit">
                    <FormattedMessage
                      {...distributionDetailMessages.connectionRemoved}
                      values={{ bucket: location.bucket ?? "" }}
                    />
                  </Text>
                ) : (
                  <Badge intent="warning" appearance="muted">
                    <FormattedMessage
                      {...(location.reason === "moved"
                        ? distributionDetailMessages.stillServed
                        : distributionDetailMessages.leftOver)}
                    />
                  </Badge>
                )}
                {canManage &&
                location.reason === "moved" &&
                location.cleanedAt === null &&
                !location.connectionRemoved &&
                // The hosted address answers for every live hash, so only a rotation or revoke ends it.
                (!location.hosted || distribution.revokedAt !== null) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    selfAlign="end"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleting(location);
                    }}
                  >
                    <FormattedMessage {...distributionDetailMessages.deleteFiles} />
                  </Button>
                ) : null}
              </Row>
            </Rows>
          </ListItem>
        ))}
      </List>
      {canManage && leftOver.length > 0 ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          width="content"
          disabled={cleanUp.isPending}
          onClick={() => cleanUp.start(leftOver.map((location) => location.id))}
        >
          <FormattedMessage {...distributionDetailMessages.cleanUp} />
        </Button>
      ) : null}
      {cleanUpFailure.notice}

      <DeleteDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleting(null);
            setDeleteError(null);
          }
        }}
        title={<FormattedMessage {...distributionDetailMessages.deleteFilesTitle} />}
        description={<FormattedMessage {...distributionDetailMessages.deleteFilesDescription} />}
        confirmLabel={<FormattedMessage {...distributionDetailMessages.deleteFiles} />}
        pending={deleteFiles.isPending}
        failure={
          deleteError ? (
            <FailureNotice
              title={intl.formatMessage(distributionDetailMessages.deleteFilesFailed)}
              reason={deleteError instanceof Error ? deleteError.message : undefined}
            />
          ) : null
        }
        onConfirm={() => {
          if (deleting) {
            deleteFiles.start(deleting.id);
          }
        }}
      />
    </DetailSection>
  );
}
