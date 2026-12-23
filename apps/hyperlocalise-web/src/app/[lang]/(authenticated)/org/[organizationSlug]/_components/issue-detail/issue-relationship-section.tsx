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
import { useMemo } from "react";
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";
import { TrashIcon, ArrowSquareOutIcon } from "@phosphor-icons/react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";

import { useIssueDetailLinkScope } from "./issue-detail-link-scope";
import { buildIssueDetailHref } from "./issue-detail-utils";
import { IssueRelationshipKindIcon, relationshipKindLabel } from "./issue-relationship-kind";
import { issueRelationshipSectionMessages as messages } from "./issue-relationship-section.messages";
import { IssueRelationshipPicker } from "./issue-relationship-picker";
import { IssueStatusIcon } from "./issue-status-icon";
import { useIssueRelationshipMutations } from "./use-issue-relationship-mutations";
import type {
  IssueRelationship,
  IssueRelationshipPresentedKind,
} from "./use-issue-relationships-query";

const GROUP_ORDER: IssueRelationshipPresentedKind[] = [
  "blocks",
  "blocked_by",
  "related",
  "duplicate_of",
  "duplicate",
];

function groupRelationships(relationships: IssueRelationship[]) {
  const groups = new Map<IssueRelationshipPresentedKind, IssueRelationship[]>();
  for (const relationship of relationships) {
    const list = groups.get(relationship.presentedKind) ?? [];
    list.push(relationship);
    groups.set(relationship.presentedKind, list);
  }
  return groups;
}

function RelationshipRow({
  relationship,
  organizationSlug,
  onRemove,
  disabled,
  canEdit,
}: {
  relationship: IssueRelationship;
  organizationSlug: string;
  onRemove: () => void;
  disabled: boolean;
  canEdit: boolean;
}) {
  const intl = useIntl();
  const detailScope = useIssueDetailLinkScope();
  return (
    <div className="group flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-accent-muted">
      <IssueStatusIcon status={relationship.otherIssue.status} />
      <Link
        href={buildIssueDetailHref({
          organizationSlug,
          projectId: relationship.otherIssue.projectId,
          issueId: relationship.otherIssue.issueId,
          scope: detailScope,
        })}
        className="min-w-0 flex-1 truncate text-sm text-foreground hover:underline"
      >
        {relationship.otherIssue.title}
      </Link>
      {canEdit ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          aria-label={intl.formatMessage(messages.remove)}
          className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
          onClick={onRemove}
        >
          <TrashIcon className="size-3.5" />
        </Button>
      ) : null}
    </div>
  );
}

function RelationshipSkeleton() {
  return (
    <Box display="grid" spacing="1.5u" aria-hidden>
      <Skeleton height={3} width={16} />
      <Skeleton height={6} width="full" />
    </Box>
  );
}

export function IssueRelationshipSection({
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
  relationships: IssueRelationship[];
  isLoading?: boolean;
  isError?: boolean;
  disabled?: boolean;
  canEdit?: boolean;
}) {
  const intl = useIntl();
  const { createRelationship, deleteRelationship, isPending } = useIssueRelationshipMutations({
    organizationSlug,
    projectId,
    issueId,
  });

  const groups = useMemo(() => groupRelationships(relationships), [relationships]);

  return (
    <Box paddingTop="1u">
      <Box tagName="section" display="grid" spacing="1.5u" border="top" paddingTop="2u">
        <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
          <TypographyP
            className="inline-flex items-center gap-1.5"
            size="small"
            weight="medium"
            tone="content"
          >
            <ArrowSquareOutIcon className="size-3.5 text-muted-foreground" />
            <FormattedMessage {...messages.heading} />
          </TypographyP>
          {canEdit ? (
            <IssueRelationshipPicker
              organizationSlug={organizationSlug}
              excludeIssueId={issueId}
              disabled={disabled || isPending}
              onSelect={(input) => {
                createRelationship.mutate(input, {
                  onError: (error) => {
                    toast.error(
                      error instanceof Error
                        ? error.message
                        : intl.formatMessage(messages.addError),
                    );
                  },
                });
              }}
            />
          ) : null}
        </Row>
        {isLoading ? (
          <RelationshipSkeleton />
        ) : isError ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.loadError} />
          </TypographyP>
        ) : relationships.length === 0 ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.empty} />
          </TypographyP>
        ) : (
          <Box display="grid" spacing="1.5u">
            {GROUP_ORDER.filter((kind) => groups.has(kind)).map((kind) => (
              <Box key={kind} display="grid" spacing="0.5u" data-testid="issue-relationship-group">
                <Box
                  tagName="span"
                  display="inline-flex"
                  alignY="center"
                  spacing="0.75u"
                  textSize="xsmall"
                  textTone="subtle"
                >
                  <IssueRelationshipKindIcon kind={kind} />
                  {relationshipKindLabel(intl, kind)}
                </Box>
                <Box display="grid">
                  {groups.get(kind)!.map((relationship) => (
                    <RelationshipRow
                      key={relationship.id}
                      relationship={relationship}
                      organizationSlug={organizationSlug}
                      disabled={disabled || isPending}
                      canEdit={canEdit}
                      onRemove={() => {
                        deleteRelationship.mutate(relationship.id, {
                          onError: (error) => {
                            toast.error(
                              error instanceof Error
                                ? error.message
                                : intl.formatMessage(messages.removeError),
                            );
                          },
                        });
                      }}
                    />
                  ))}
                </Box>
              </Box>
            ))}
          </Box>
        )}
      </Box>
    </Box>
  );
}
