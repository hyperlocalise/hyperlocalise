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
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";
import { XIcon } from "@phosphor-icons/react";

import { useFailureNotice, WithFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { StatusPanelControl, StatusPanelItem, StatusPanelRow } from "@/components/ui/status-panel";

import { useIssueDetailLinkScope } from "./issue-detail-link-scope";
import { buildIssueDetailHref } from "./issue-detail-utils";
import { isClosedIssueStatus } from "@/packages/queries/tracking-queries/issue-labels";
import { IssueRelationshipKindIcon, relationshipKindLabel } from "./issue-relationship-kind";
import { IssueRelationshipPicker } from "./issue-relationship-picker";
import { issueRelationshipRowsMessages as messages } from "./issue-relationship-rows.messages";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";
import { useIssueRelationshipMutations } from "./use-issue-relationship-mutations";
import type {
  IssueRelationship,
  IssueRelationshipPresentedKind,
} from "./use-issue-relationships-query";

/** What holds this query up comes first. */
const KIND_ORDER: IssueRelationshipPresentedKind[] = [
  "blocked_by",
  "blocks",
  "related",
  "duplicate_of",
  "duplicate",
];

/** The queries this one is linked to, as rows of a `StatusPanelGroup`: a row for each kind. */
export function IssueRelationshipRows({
  organizationSlug,
  projectId,
  issueId,
  relationships,
  isLoading = false,
  isError = false,
  disabled = false,
  canEdit = true,
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
  relationships: readonly IssueRelationship[];
  isLoading?: boolean;
  isError?: boolean;
  disabled?: boolean;
  canEdit?: boolean;
}) {
  const intl = useIntl();
  const addFailure = useFailureNotice();
  const removeFailure = useFailureNotice();
  const clearFailures = () => {
    addFailure.clear();
    removeFailure.clear();
  };
  const scope = useIssueDetailLinkScope();
  const { createRelationship, deleteRelationship, isPending } = useIssueRelationshipMutations({
    organizationSlug,
    projectId,
    issueId,
  });

  return (
    <>
      {isError ? (
        <StatusPanelRow status="failed" label={<FormattedMessage {...messages.loadError} />} />
      ) : null}
      {KIND_ORDER.map((kind) => {
        const ofKind = relationships.filter(({ presentedKind }) => presentedKind === kind);
        if (ofKind.length === 0) return null;
        const settled = ofKind.every(({ otherIssue }) => isClosedIssueStatus(otherIssue.status));
        return (
          <StatusPanelRow
            key={kind}
            icon={
              <IssueRelationshipKindIcon
                kind={kind}
                // A blocker that is closed holds nothing up, so it keeps no colour.
                className={settled ? "text-subtle-foreground" : undefined}
              />
            }
            label={relationshipKindLabel(intl, kind)}
          >
            {ofKind.map(({ id, otherIssue }) => (
              <StatusPanelItem
                key={id}
                failure={deleteRelationship.variables === id ? removeFailure.notice : null}
                media={<IssueStatusIcon status={otherIssue.status} />}
                action={
                  canEdit ? (
                    <Button
                      type="button"
                      variant="quiet"
                      size="icon-xs"
                      disabled={disabled || isPending}
                      aria-label={intl.formatMessage(messages.remove)}
                      onClick={() => {
                        clearFailures();
                        deleteRelationship.mutate(id, {
                          onError: (error) =>
                            removeFailure.show(intl.formatMessage(messages.removeError), error),
                        });
                      }}
                    >
                      <XIcon />
                    </Button>
                  ) : undefined
                }
              >
                <Link
                  href={buildIssueDetailHref({
                    organizationSlug,
                    projectId: otherIssue.projectId,
                    issueId: otherIssue.issueId,
                    scope,
                  })}
                  className="hover:underline"
                >
                  {otherIssue.title}
                </Link>
              </StatusPanelItem>
            ))}
          </StatusPanelRow>
        );
      })}
      {canEdit ? (
        <StatusPanelControl>
          <WithFailureNotice notice={addFailure.notice}>
            <IssueRelationshipPicker
              organizationSlug={organizationSlug}
              excludeIssueId={issueId}
              disabled={disabled || isLoading || isPending}
              onSelect={(input) => {
                clearFailures();
                createRelationship.mutate(input, {
                  onError: (error) => addFailure.show(intl.formatMessage(messages.addError), error),
                });
              }}
            />
          </WithFailureNotice>
        </StatusPanelControl>
      ) : null}
    </>
  );
}
