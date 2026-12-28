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
import { FormattedMessage, useIntl } from "react-intl";
import { useState, type ReactNode } from "react";
import { useAction } from "@/hooks/use-action";
import { XIcon } from "@phosphor-icons/react";

import { useFailureNotice, WithFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { StatusPanelControl, StatusPanelItem, StatusPanelRow } from "@/components/ui/status-panel";

import { isClosedIssueStatus } from "@/packages/queries/tracking-queries/issue-labels";
import {
  IssueRelationshipKindIcon,
  relationshipKindLabel,
} from "./linking/issue-relationship-kind";
import { IssueRelationshipPicker } from "./linking/issue-relationship-picker";
import { issueRelationshipRowsMessages as messages } from "./issue-relationship-rows.messages";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";
import type {
  IssueRelationship,
  IssueRelationshipPresentedKind,
  IssueRelationshipRequestKind,
  IssueRelationshipSearch,
} from "./issue-relationship";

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
  relationships,
  isLoading = false,
  isError = false,
  disabled = false,
  canEdit = true,
  renderIssueLink,
  search,
  onAdd,
  onRemove,
}: {
  relationships: readonly IssueRelationship[];
  isLoading?: boolean;
  isError?: boolean;
  disabled?: boolean;
  canEdit?: boolean;
  renderIssueLink: (link: {
    issue: IssueRelationship["otherIssue"];
    className: string;
    children: ReactNode;
  }) => ReactNode;
  search: IssueRelationshipSearch;
  onAdd: (input: { relatedIssueId: string; kind: IssueRelationshipRequestKind }) => Promise<void>;
  onRemove: (relationshipId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const addFailure = useFailureNotice();
  const removeFailure = useFailureNotice();
  const clearFailures = () => {
    addFailure.clear();
    removeFailure.clear();
  };
  const [removedId, setRemovedId] = useState<string | null>(null);
  const add = useAction({
    run: onAdd,
    onFail: (_, error) => addFailure.show(intl.formatMessage(messages.addError), error as Error),
  });
  const remove = useAction({
    onStart: clearFailures,
    run: onRemove,
    onFail: (_, error) =>
      removeFailure.show(intl.formatMessage(messages.removeError), error as Error),
  });
  const isPending = add.isPending || remove.isPending;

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
                failure={removedId === id ? removeFailure.notice : null}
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
                        setRemovedId(id);
                        remove.start(id);
                      }}
                    >
                      <XIcon />
                    </Button>
                  ) : undefined
                }
              >
                {renderIssueLink({
                  issue: otherIssue,
                  className: "hover:underline",
                  children: otherIssue.title,
                })}
              </StatusPanelItem>
            ))}
          </StatusPanelRow>
        );
      })}
      {canEdit ? (
        <StatusPanelControl>
          <WithFailureNotice notice={addFailure.notice}>
            <IssueRelationshipPicker
              search={search}
              disabled={disabled || isLoading || isPending}
              onSelect={(input) => {
                clearFailures();
                add.start(input);
              }}
            />
          </WithFailureNotice>
        </StatusPanelControl>
      ) : null}
    </>
  );
}
